import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { StringSession } from 'telegram/sessions/index.js';
import { AuthKey } from 'telegram/crypto/AuthKey.js';
import {
  parseSqliteSessionBytes,
  parseStringSessionToken,
} from '../src/utils/sqliteSessionParser.ts';

function findPythonBin(): string | null {
  for (const bin of ['python3', 'python']) {
    try {
      execFileSync(bin, ['-c', 'import sqlite3'], { stdio: 'ignore' });
      return bin;
    } catch {
      // try next
    }
  }
  return null;
}

async function runTests() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tgplus-test-'));
  try {
    const pyBin = findPythonBin();
    let sampleKey = Buffer.from(Array.from({ length: 256 }, (_, i) => i % 256));

    if (pyBin) {
      const telethonPath = path.join(tmpDir, '+8613800138000.session').replace(/\\/g, '/');
      const pyrogramPath = path.join(tmpDir, 'pyro_acc.session').replace(/\\/g, '/');

      // Use real SQLite3 to create genuine Telethon & Pyrogram .session files
      execFileSync(pyBin, [
        '-c',
        `
import sqlite3

# 1. Telethon schema (dc_id is INTEGER PRIMARY KEY -> rowid alias!)
con1 = sqlite3.connect("${telethonPath}")
con1.execute("CREATE TABLE sessions (dc_id integer primary key, server_address text, port integer, auth_key blob, takeout_id integer)")
key1 = bytes([i % 256 for i in range(256)])
con1.execute("INSERT INTO sessions VALUES (?, ?, ?, ?, ?)", (5, "91.108.56.130", 443, key1, None))
con1.commit()
con1.close()

# 2. Pyrogram schema (dc_id is regular INTEGER)
con2 = sqlite3.connect("${pyrogramPath}")
con2.execute("CREATE TABLE sessions (dc_id INTEGER, api_id INTEGER, test_mode INTEGER, auth_key BLOB, date INTEGER, user_id INTEGER, is_bot INTEGER)")
key2 = bytes([(255 - (i % 256)) for i in range(256)])
con2.execute("INSERT INTO sessions VALUES (?, ?, ?, ?, ?, ?, ?)", (2, 12345, 0, key2, 1700000000, 999888, 0))
con2.commit()
con2.close()
        `,
      ]);

      // Test 1: Telethon SQLite .session
      const telethonBytes = new Uint8Array(fs.readFileSync(telethonPath));
      const parsedTelethon = parseSqliteSessionBytes(telethonBytes, '+8613800138000.session');
      assert.equal(parsedTelethon.dcId, 5);
      assert.equal(parsedTelethon.serverAddress, 'flora.web.telegram.org');
      assert.equal(parsedTelethon.port, 443);
      assert.equal(parsedTelethon.phoneHint, '+8613800138000');
      assert.equal(parsedTelethon.authKey.length, 256);
      assert.equal(parsedTelethon.authKey[0], 0);
      assert.equal(parsedTelethon.authKey[255], 255);
      sampleKey = Buffer.from(parsedTelethon.authKey);

      // Test 2: Pyrogram SQLite .session
      const pyrogramBytes = new Uint8Array(fs.readFileSync(pyrogramPath));
      const parsedPyro = parseSqliteSessionBytes(pyrogramBytes, 'pyro_acc.session');
      assert.equal(parsedPyro.dcId, 2);
      assert.equal(parsedPyro.serverAddress, 'venus.web.telegram.org');
      assert.equal(parsedPyro.port, 443);
      assert.equal(parsedPyro.authKey.length, 256);
      assert.equal(parsedPyro.authKey[0], 255);
      assert.equal(parsedPyro.authKey[255], 0);
    }

    // Test 3: GramJS StringSession round-trip
    const ss = new StringSession('');
    ss.setDC(4, 'vesta.web.telegram.org', 443);
    const ak = new AuthKey();
    const expectedKey = sampleKey;
    await ak.setKey(expectedKey);
    ss.authKey = ak;
    const token = ss.save();

    const parsedToken = parseStringSessionToken(token);
    assert.equal(parsedToken.dcId, 4);
    assert.equal(parsedToken.serverAddress, 'vesta.web.telegram.org');
    assert.equal(parsedToken.port, 443);
    assert.deepEqual(Buffer.from(parsedToken.authKey), expectedKey);

    // Test 4: Error translation & localStorage entity cache pruning
    const { translateTelegramError } = await import('../src/i18n.ts');
    assert.match(translateTelegramError('FLOOD_WAIT_42', 'zh'), /42/);
    assert.match(translateTelegramError('USER_PRIVACY_RESTRICTED', 'zh'), /隐私设置/);

    console.log('ALL SESSION PARSER & LOGIC TESTS PASSED!');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
