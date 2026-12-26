import test from 'node:test';
import assert from 'node:assert/strict';
import { decode, readText } from '../js/file.js';

const bytes = (...a) => new Uint8Array(a).buffer;
test('UTF-8', () => assert.equal(decode(new TextEncoder().encode('学び').buffer), '学び'));
test('Shift_JIS', () => assert.equal(decode(bytes(0x8a, 0x77, 0x82, 0xd1)), '学び'));
test('UTF-16', () => assert.equal(decode(bytes(0xff, 0xfe, 0x66, 0x5b)), '学'));
test('zip と画像は理由を伝える', () => {
  assert.throws(() => decode(bytes(0x50, 0x4b, 3, 4)), /zip/);
  assert.throws(() => decode(bytes(0x89, 0x50, 0, 1)), /文字のファイルではない/);
});
test('開けないファイル', () => assert.rejects(readText({ arrayBuffer: async () => { throw new Error('x'); } }), /iCloud/));
