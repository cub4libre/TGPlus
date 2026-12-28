import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const releaseDir = path.join(rootDir, 'release');

const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
const version = pkg.version || '1.0.0';

if (!fs.existsSync(path.join(distDir, 'manifest.json'))) {
  console.error('Error: dist/manifest.json not found. Run "npm run build" first.');
  process.exit(1);
}

fs.mkdirSync(releaseDir, { recursive: true });

const outUnpackedZip = path.join(releaseDir, `TGPlus-Local-v${version}.zip`);
const outStoreZip = path.join(releaseDir, `TGPlus-Store-Upload-v${version}.zip`);
const outCrx = path.join(releaseDir, `TGPlus-Local-v${version}.crx`);
const keyPemPath = path.join(__dirname, '.crx-key.pem');

// ==================== Pure Node.js ZIP Writer (Zero External Dependencies) ====================

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZipBuffer(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const rawData = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data);
    const compressed = zlib.deflateRawSync(rawData, { level: 9 });
    const useDeflate = compressed.length < rawData.length;
    const body = useDeflate ? compressed : rawData;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(rawData);

    // Local file header (30 bytes + name)
    const localHdr = Buffer.alloc(30);
    localHdr.writeUInt32LE(0x04034b50, 0);
    localHdr.writeUInt16LE(20, 4); // version needed
    localHdr.writeUInt16LE(0x0800, 6); // UTF-8 flag
    localHdr.writeUInt16LE(method, 8);
    localHdr.writeUInt16LE(0, 10); // mod time
    localHdr.writeUInt16LE(0x599d, 12); // mod date
    localHdr.writeUInt32LE(crc, 14);
    localHdr.writeUInt32LE(body.length, 18);
    localHdr.writeUInt32LE(rawData.length, 22);
    localHdr.writeUInt16LE(nameBuf.length, 26);
    localHdr.writeUInt16LE(0, 28);

    localParts.push(localHdr, nameBuf, body);

    // Central directory header (46 bytes + name)
    const centralHdr = Buffer.alloc(46);
    centralHdr.writeUInt32LE(0x02014b50, 0);
    centralHdr.writeUInt16LE(20, 4);
    centralHdr.writeUInt16LE(20, 6);
    centralHdr.writeUInt16LE(0x0800, 8);
    centralHdr.writeUInt16LE(method, 10);
    centralHdr.writeUInt16LE(0, 12);
    centralHdr.writeUInt16LE(0x599d, 14);
    centralHdr.writeUInt32LE(crc, 16);
    centralHdr.writeUInt32LE(body.length, 20);
    centralHdr.writeUInt32LE(rawData.length, 24);
    centralHdr.writeUInt16LE(nameBuf.length, 28);
    centralHdr.writeUInt16LE(0, 30);
    centralHdr.writeUInt16LE(0, 32);
    centralHdr.writeUInt16LE(0, 34);
    centralHdr.writeUInt16LE(0, 36);
    centralHdr.writeUInt32LE(0, 38);
    centralHdr.writeUInt32LE(offset, 42);

    centralParts.push(centralHdr, nameBuf);
    offset += localHdr.length + nameBuf.length + body.length;
  }

  const centralBuffer = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuffer.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuffer, eocd]);
}

function walkFiles(dir, baseDir = dir) {
  const results = [];
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, item.name);
    if (item.isDirectory()) {
      results.push(...walkFiles(full, baseDir));
    } else {
      const rel = path.relative(baseDir, full).replace(/\\/g, '/');
      results.push({ rel, data: fs.readFileSync(full) });
    }
  }
  return results.sort((a, b) => a.rel.localeCompare(b.rel));
}

const guideText = `====================================================
   TGPlus Local - Chrome / Edge Extension Setup Guide
====================================================

[Step 1: Unzip to a permanent folder]
Extract the "TGPlus-Local" folder to a permanent location on your computer
(e.g., D:\\TGPlus-Local or Documents\\TGPlus-Local).
IMPORTANT: Do not delete or move the extracted folder after installation!

[Step 2: Load into Chrome / Edge]
1. Open Chrome and navigate to: chrome://extensions/
   (Or edge://extensions/ on Microsoft Edge)
2. Enable "Developer mode" in the top-right corner.
3. Click "Load unpacked" in the top-left corner.
4. Select the extracted "TGPlus-Local" folder (the directory containing manifest.json).

[Step 3: Configure Telegram API ID & Hash (One-time setup)]
1. Visit https://my.telegram.org/apps and create an application to obtain your api_id and api_hash.
2. Open the extension, click "API Config" in the top-right, and save your credentials (stored 100% locally).
3. Click "Detach Window" in the top-right when running long scraping/messaging tasks.

====================================================
⚠️⚠️⚠️活不起了，求老板打赏：USDT · TRC20 == TPJSPviHoXFsPfnjzmTbAZxpJNYvkVGksR⚠️⚠️⚠️
====================================================
`;

const distFiles = walkFiles(distDir);

// 1. Store ZIP (manifest.json at root)
const storeZipBuffer = buildZipBuffer(
  distFiles.map((f) => ({ name: f.rel, data: f.data }))
);
fs.writeFileSync(outStoreZip, storeZipBuffer);

// 2. Unpacked Share ZIP (TGPlus-Local/ subfolder + setup guide)
const shareZipBuffer = buildZipBuffer([
  { name: 'INSTALL_GUIDE.txt', data: Buffer.from(guideText, 'utf8') },
  ...distFiles.map((f) => ({ name: `TGPlus-Local/${f.rel}`, data: f.data })),
]);
fs.writeFileSync(outUnpackedZip, shareZipBuffer);

// 3. Signed CRX3 Package
let privateKeyPem;
if (fs.existsSync(keyPemPath)) {
  privateKeyPem = fs.readFileSync(keyPemPath, 'utf8');
} else {
  const { privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  privateKeyPem = privateKey;
  fs.writeFileSync(keyPemPath, privateKeyPem, { mode: 0o600 });
}

const pubKeyDer = crypto
  .createPublicKey(privateKeyPem)
  .export({ type: 'spki', format: 'der' });

const crxIdBytes = crypto.createHash('sha256').update(pubKeyDer).digest().subarray(0, 16);
const extId = Array.from(crxIdBytes)
  .map((b) => String.fromCharCode(97 + (b >> 4)) + String.fromCharCode(97 + (b & 0x0f)))
  .join('');

function encodeVarint(num) {
  const bytes = [];
  let n = num >>> 0;
  while (n >= 0x80) {
    bytes.push((n & 0x7f) | 0x80);
    n >>>= 7;
  }
  bytes.push(n);
  return Buffer.from(bytes);
}

function encodeLengthDelimited(fieldNumber, payload) {
  const tag = (fieldNumber << 3) | 2;
  return Buffer.concat([encodeVarint(tag), encodeVarint(payload.length), payload]);
}

const signedHeaderData = encodeLengthDelimited(1, crxIdBytes);
const sigPrefix = Buffer.from('CRX3 SignedData\x00', 'utf8');
const signedLenBuf = Buffer.alloc(4);
signedLenBuf.writeUInt32LE(signedHeaderData.length, 0);

const signer = crypto.createSign('RSA-SHA256');
signer.update(sigPrefix);
signer.update(signedLenBuf);
signer.update(signedHeaderData);
signer.update(storeZipBuffer);
const signature = signer.sign(privateKeyPem);

const rsaProof = Buffer.concat([
  encodeLengthDelimited(1, pubKeyDer),
  encodeLengthDelimited(2, signature),
]);

const crxHeader = Buffer.concat([
  encodeLengthDelimited(2, rsaProof),
  encodeLengthDelimited(10000, signedHeaderData),
]);

const crxPrefix = Buffer.alloc(12);
crxPrefix.write('Cr24', 0, 4, 'ascii');
crxPrefix.writeUInt32LE(3, 4);
crxPrefix.writeUInt32LE(crxHeader.length, 8);

const crxBytes = Buffer.concat([crxPrefix, crxHeader, storeZipBuffer]);
fs.writeFileSync(outCrx, crxBytes);

console.log(`Extension ID : ${extId}`);
console.log(`CRX3 Package : ${outCrx} (${(crxBytes.length / 1024).toFixed(1)} KB)`);
console.log(`Store ZIP    : ${outStoreZip} (${(storeZipBuffer.length / 1024).toFixed(1)} KB)`);
console.log(`Share ZIP    : ${outUnpackedZip} (${(shareZipBuffer.length / 1024).toFixed(1)} KB)`);
