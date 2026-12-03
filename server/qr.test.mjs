import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';
import { encodeQr } from '../src/screens/Online/qr.ts';

function png(grid, scale = 8, quiet = 4) {
  const n = (grid.length + quiet * 2) * scale;
  const rows = [];
  for (let y = 0; y < n; y++) {
    const row = Buffer.alloc(n + 1);
    for (let x = 0; x < n; x++) {
      const gy = Math.floor(y / scale) - quiet;
      const gx = Math.floor(x / scale) - quiet;
      row[x + 1] = grid[gy]?.[gx] ? 0 : 255;
    }
    rows.push(row);
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(n, 0); header.writeUInt32BE(n, 4); header[8] = 8; header[9] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}

const samples = [
  'A', 'https://x.tw', 'http://100.74.126.52:8787/?room=ABCDEFGHJ',
  'https://social-monopoly.cyclonetw-4d7.workers.dev/?room=RY7ZH6YQU',
  'https://example.com/' + 'a'.repeat(90), 'https://example.com/' + 'b'.repeat(130),
  'https://example.com/' + 'c'.repeat(170), 'https://example.com/?中文=社交心任務', 'x'.repeat(213),
];

test('QR Code 尺寸隨長度增加，過長時拒絕', () => {
  assert.equal(encodeQr('A').length, 21);
  assert.equal(encodeQr('x'.repeat(213)).length, 57);
  assert.throws(() => encodeQr('x'.repeat(214)), /qr_too_long/);
});

test('macOS 內建解碼器讀回的內容與原文一致（版本 1～10）', { skip: process.platform !== 'darwin' && '需要 macOS CoreImage' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'qr-'));
  const files = samples.map((text, i) => {
    const file = join(dir, i + '.png');
    writeFileSync(file, png(encodeQr(text)));
    return file;
  });
  const decoded = execFileSync('swift', [new URL('../scripts/decode-qr.swift', import.meta.url).pathname, ...files], { encoding: 'utf8' }).trim().split('\n');
  assert.deepEqual(decoded, samples);
});
