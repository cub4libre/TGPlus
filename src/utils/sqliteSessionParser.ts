/**
 * 100% Pure-Frontend Local Telegram Session Parser
 * Supports:
 *  1. Telethon SQLite3 `.session` binary files
 *  2. Pyrogram SQLite3 `.session` binary files
 *  3. GramJS / Telethon Base64 `StringSession` (in `.txt` or `.session` text files)
 *  4. JSON session exports (`.json`)
 *
 * Zero network calls — auth_key never leaves the user's browser.
 */

export interface ParsedTelegramSession {
  dcId: number;
  serverAddress: string;
  port: number;
  authKey: Uint8Array; // 256-byte MTProto auth_key
  phoneHint?: string;
  label: string;
}

/**
 * Official Telegram WebSocket Data Center domains used by GramJS in browser environments.
 * Browsers connect via `wss://<host>:443/apiws` and require valid TLS domain names rather than raw IPv4s.
 */
export const TELEGRAM_WEB_DC_HOSTS: Record<number, string> = {
  1: 'pluto.web.telegram.org',
  2: 'venus.web.telegram.org',
  3: 'aurora.web.telegram.org',
  4: 'vesta.web.telegram.org',
  5: 'flora.web.telegram.org',
};

export function getWebDcEndpoint(dcId: number): { serverAddress: string; port: number } {
  const host = TELEGRAM_WEB_DC_HOSTS[dcId];
  if (!host) {
    throw new Error(`Unsupported Telegram DC ID: ${dcId}`);
  }
  return { serverAddress: host, port: 443 };
}

function extractPhoneFromFilename(fileName: string): string | undefined {
  const base = fileName.replace(/\.[^.]+$/, '').trim();
  const cleaned = base.replace(/[\s()-]/g, '');
  if (/^\+?\d{7,15}$/.test(cleaned)) {
    return cleaned.startsWith('+') ? cleaned : `+${cleaned}`;
  }
  return undefined;
}

// ==================== SQLite3 Minimal Read-Only B-Tree Parser ====================

const SQLITE_MAGIC = 'SQLite format 3\0';

function readVarint(buf: Uint8Array, offset: number): { value: number; length: number } {
  let value = 0;
  for (let i = 0; i < 8; i++) {
    const byte = buf[offset + i];
    value = value * 128 + (byte & 0x7f);
    if ((byte & 0x80) === 0) {
      return { value, length: i + 1 };
    }
  }
  const last = buf[offset + 8];
  value = value * 256 + last;
  return { value, length: 9 };
}

function serialTypeByteLength(serialType: number): number {
  if (serialType === 0 || serialType === 8 || serialType === 9) return 0;
  if (serialType === 1) return 1;
  if (serialType === 2) return 2;
  if (serialType === 3) return 3;
  if (serialType === 4) return 4;
  if (serialType === 5) return 6;
  if (serialType === 6 || serialType === 7) return 8;
  if (serialType >= 12 && serialType % 2 === 0) return (serialType - 12) / 2;
  if (serialType >= 13 && serialType % 2 === 1) return (serialType - 13) / 2;
  return 0;
}

type SqlValue = null | number | string | Uint8Array;

function decodeIntBE(buf: Uint8Array, offset: number, len: number): number {
  if (len === 0) return 0;
  let val = buf[offset] & 0x80 ? -1 : 0;
  for (let i = 0; i < len; i++) {
    val = val * 256 + buf[offset + i];
  }
  return val;
}

function decodeRecord(payload: Uint8Array): SqlValue[] {
  const hdrVar = readVarint(payload, 0);
  const headerSize = hdrVar.value;
  let hdrPos = hdrVar.length;
  const serialTypes: number[] = [];
  while (hdrPos < headerSize && hdrPos < payload.length) {
    const st = readVarint(payload, hdrPos);
    serialTypes.push(st.value);
    hdrPos += st.length;
  }

  let bodyPos = headerSize;
  const values: SqlValue[] = [];
  const decoder = new TextDecoder('utf-8');

  for (const st of serialTypes) {
    const len = serialTypeByteLength(st);
    if (st === 0) {
      values.push(null);
    } else if (st === 8) {
      values.push(0);
    } else if (st === 9) {
      values.push(1);
    } else if (st >= 1 && st <= 6) {
      values.push(decodeIntBE(payload, bodyPos, len));
    } else if (st === 7) {
      const dv = new DataView(payload.buffer, payload.byteOffset + bodyPos, 8);
      values.push(dv.getFloat64(0, false));
    } else if (st >= 12 && st % 2 === 0) {
      values.push(payload.slice(bodyPos, bodyPos + len));
    } else if (st >= 13 && st % 2 === 1) {
      values.push(decoder.decode(payload.subarray(bodyPos, bodyPos + len)));
    } else {
      values.push(null);
    }
    bodyPos += len;
  }
  return values;
}

interface SqliteRow {
  rowid: number;
  columns: SqlValue[];
}

function readCellPayload(
  db: Uint8Array,
  pageSize: number,
  usableSize: number,
  payloadSize: number,
  inlineStart: number
): Uint8Array {
  const maxLocal = usableSize - 35;
  if (payloadSize <= maxLocal) {
    return db.slice(inlineStart, inlineStart + payloadSize);
  }
  const minLocal = ((usableSize - 12) * 32) / 255 - 23;
  let localSize = minLocal + ((payloadSize - minLocal) % (usableSize - 4));
  localSize = Math.floor(localSize);
  if (localSize > maxLocal) {
    localSize = Math.floor(minLocal);
  }

  const out = new Uint8Array(payloadSize);
  out.set(db.subarray(inlineStart, inlineStart + localSize), 0);
  let copied = localSize;

  const dv = new DataView(db.buffer, db.byteOffset, db.byteLength);
  let overflowPage = dv.getUint32(inlineStart + localSize, false);

  while (overflowPage > 0 && copied < payloadSize) {
    const pageOffset = (overflowPage - 1) * pageSize;
    if (pageOffset + 4 > db.length) break;
    overflowPage = dv.getUint32(pageOffset, false);
    const chunkLen = Math.min(usableSize - 4, payloadSize - copied);
    out.set(db.subarray(pageOffset + 4, pageOffset + 4 + chunkLen), copied);
    copied += chunkLen;
  }
  return out;
}

function readTableBTree(
  db: Uint8Array,
  pageSize: number,
  usableSize: number,
  pageNumber: number,
  visited = new Set<number>()
): SqliteRow[] {
  if (pageNumber < 1 || visited.has(pageNumber)) return [];
  visited.add(pageNumber);

  const pageStart = (pageNumber - 1) * pageSize;
  if (pageStart >= db.length) return [];

  const headerOffset = pageNumber === 1 ? 100 : pageStart;
  const pageType = db[headerOffset];
  const dv = new DataView(db.buffer, db.byteOffset, db.byteLength);
  const cellCount = dv.getUint16(headerOffset + 3, false);

  const rows: SqliteRow[] = [];

  if (pageType === 0x0d) {
    // Leaf table b-tree page
    const cellPtrStart = headerOffset + 8;
    for (let i = 0; i < cellCount; i++) {
      const cellOffsetInPage = dv.getUint16(cellPtrStart + i * 2, false);
      let pos = pageStart + cellOffsetInPage;
      const pSizeVar = readVarint(db, pos);
      pos += pSizeVar.length;
      const rowidVar = readVarint(db, pos);
      pos += rowidVar.length;

      const payload = readCellPayload(db, pageSize, usableSize, pSizeVar.value, pos);
      rows.push({
        rowid: rowidVar.value,
        columns: decodeRecord(payload),
      });
    }
  } else if (pageType === 0x05) {
    // Interior table b-tree page
    const rightMostPage = dv.getUint32(headerOffset + 8, false);
    const cellPtrStart = headerOffset + 12;
    for (let i = 0; i < cellCount; i++) {
      const cellOffsetInPage = dv.getUint16(cellPtrStart + i * 2, false);
      const pos = pageStart + cellOffsetInPage;
      const leftChildPage = dv.getUint32(pos, false);
      rows.push(...readTableBTree(db, pageSize, usableSize, leftChildPage, visited));
    }
    rows.push(...readTableBTree(db, pageSize, usableSize, rightMostPage, visited));
  }

  return rows;
}

export function parseSqliteSessionBytes(bytes: Uint8Array, fileName = 'account.session'): ParsedTelegramSession {
  const headerText = new TextDecoder('ascii').decode(bytes.subarray(0, 16));
  if (headerText !== SQLITE_MAGIC) {
    throw new Error('Not a valid SQLite3 .session file');
  }

  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pageSize = dv.getUint16(16, false);
  if (pageSize === 1) pageSize = 65536;
  const reservedSpace = bytes[20];
  const usableSize = pageSize - reservedSpace;

  // Page 1 is sqlite_master (type, name, tbl_name, rootpage, sql)
  const masterRows = readTableBTree(bytes, pageSize, usableSize, 1);
  const sessionsTable = masterRows.find(
    (r) => r.columns[0] === 'table' && String(r.columns[1]).toLowerCase() === 'sessions'
  );

  if (!sessionsTable || typeof sessionsTable.columns[3] !== 'number') {
    throw new Error('SQLite file does not contain a "sessions" table');
  }

  const rootPage = sessionsTable.columns[3];
  const sessionRows = readTableBTree(bytes, pageSize, usableSize, rootPage);
  if (sessionRows.length === 0) {
    throw new Error('The "sessions" table in .session file is empty');
  }

  const row = sessionRows[0];
  const cols = row.columns;

  // Telethon schema: (dc_id INTEGER PRIMARY KEY, server_address TEXT, port INTEGER, auth_key BLOB, takeout_id INTEGER)
  // Note: When dc_id is INTEGER PRIMARY KEY, SQLite stores null in cols[0] and puts dc_id in row.rowid!
  // Pyrogram schema: (dc_id INTEGER, api_id INTEGER, test_mode INTEGER, auth_key BLOB, date INTEGER, user_id INTEGER, is_bot INTEGER)
  const rawDcId = typeof cols[0] === 'number' && cols[0] > 0 ? cols[0] : row.rowid;
  const authKeyCol = cols.find((c): c is Uint8Array => c instanceof Uint8Array && c.length === 256);

  if (!authKeyCol) {
    throw new Error('Could not find a valid 256-byte auth_key in .session file');
  }
  if (!TELEGRAM_WEB_DC_HOSTS[rawDcId]) {
    throw new Error(`Invalid DC ID (${rawDcId}) in .session file`);
  }

  const { serverAddress, port } = getWebDcEndpoint(rawDcId);
  return {
    dcId: rawDcId,
    serverAddress,
    port,
    authKey: authKeyCol,
    phoneHint: extractPhoneFromFilename(fileName),
    label: fileName,
  };
}

// ==================== StringSession & JSON Parsers ====================

function base64ToBytes(b64: string): Uint8Array {
  const normalized = b64.trim().replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim().replace(/^0x/i, '');
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function parseStringSessionToken(token: string, label = 'string-session'): ParsedTelegramSession {
  const trimmed = token.trim();
  if (!trimmed.startsWith('1') || trimmed.length < 340) {
    throw new Error('Invalid StringSession format');
  }
  const body = trimmed.slice(1);
  const raw = base64ToBytes(body);
  const dcId = raw[0];
  if (!TELEGRAM_WEB_DC_HOSTS[dcId]) {
    throw new Error(`Invalid DC ID (${dcId}) in StringSession`);
  }

  let authKey: Uint8Array;
  if (body.length === 352 && raw.length === 263) {
    // Telethon 1 + base64(1B dc + 4B ipv4 + 2B port + 256B key = 263B)
    authKey = raw.slice(7, 263);
  } else {
    // GramJS 1 + base64(1B dc + 2B addrLen + addr + 2B port + 256B key)
    const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    const addrLen = dv.getInt16(1, false);
    const keyOffset = addrLen > 100 ? 1 + 16 + 2 : 1 + 2 + addrLen + 2;
    authKey = raw.slice(keyOffset, keyOffset + 256);
  }

  if (authKey.length !== 256) {
    throw new Error(`Decoded StringSession auth_key length is ${authKey.length}, expected 256`);
  }

  const { serverAddress, port } = getWebDcEndpoint(dcId);
  return {
    dcId,
    serverAddress,
    port,
    authKey,
    label,
  };
}

function parseJsonSessionContent(text: string, fileName: string): ParsedTelegramSession[] {
  const parsed = JSON.parse(text);
  const items = Array.isArray(parsed) ? parsed : [parsed];
  const out: ParsedTelegramSession[] = [];

  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const phoneHint =
      typeof item.phone === 'string' && item.phone.trim()
        ? item.phone.trim().startsWith('+')
          ? item.phone.trim()
          : `+${item.phone.trim()}`
        : extractPhoneFromFilename(fileName);

    if (typeof item.session_string === 'string' || typeof item.string_session === 'string') {
      const s = parseStringSessionToken(item.session_string || item.string_session, fileName);
      s.phoneHint = phoneHint;
      out.push(s);
      continue;
    }

    const dcId = Number(item.dc_id ?? item.dcId);
    let authKey: Uint8Array | null = null;
    const rawKey = item.auth_key ?? item.authKey;
    if (Array.isArray(rawKey) && rawKey.length === 256) {
      authKey = new Uint8Array(rawKey);
    } else if (rawKey && Array.isArray(rawKey.data) && rawKey.data.length === 256) {
      authKey = new Uint8Array(rawKey.data);
    } else if (typeof rawKey === 'string') {
      if (/^[0-9a-fA-F]{512}$/.test(rawKey.trim())) {
        authKey = hexToBytes(rawKey);
      } else {
        const b = base64ToBytes(rawKey);
        if (b.length === 256) authKey = b;
      }
    }

    if (dcId && TELEGRAM_WEB_DC_HOSTS[dcId] && authKey && authKey.length === 256) {
      const { serverAddress, port } = getWebDcEndpoint(dcId);
      out.push({
        dcId,
        serverAddress,
        port,
        authKey,
        phoneHint,
        label: fileName,
      });
    }
  }

  if (out.length === 0) {
    throw new Error('No valid Telegram session credentials found in JSON file');
  }
  return out;
}

export async function parseAnySessionFile(file: File): Promise<ParsedTelegramSession[]> {
  const buf = new Uint8Array(await file.arrayBuffer());

  // 1. Check SQLite3 binary header
  if (buf.length >= 100) {
    const magic = new TextDecoder('ascii').decode(buf.subarray(0, 16));
    if (magic === SQLITE_MAGIC) {
      return [parseSqliteSessionBytes(buf, file.name)];
    }
  }

  // 2. Decode as UTF-8 text (JSON or StringSession lines)
  const text = new TextDecoder('utf-8').decode(buf).trim();
  if (text.startsWith('{') || text.startsWith('[')) {
    return parseJsonSessionContent(text, file.name);
  }

  // 3. One or multiple StringSession tokens per line (supports `phone:1BVts...` or bare `1BVts...`)
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const results: ParsedTelegramSession[] = [];

  for (const line of lines) {
    let phoneHint = extractPhoneFromFilename(file.name);
    let token = line;
    const sepMatch = line.match(/^(\+?\d{7,15})[\s,:;|]+(1[A-Za-z0-9+/=_-]{340,})$/);
    if (sepMatch) {
      phoneHint = sepMatch[1].startsWith('+') ? sepMatch[1] : `+${sepMatch[1]}`;
      token = sepMatch[2];
    }
    const parsed = parseStringSessionToken(token, file.name);
    parsed.phoneHint = phoneHint;
    results.push(parsed);
  }

  if (results.length === 0) {
    throw new Error(`Unrecognized session file format: ${file.name}`);
  }
  return results;
}
