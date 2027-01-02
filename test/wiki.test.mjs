import test from 'node:test';
import assert from 'node:assert/strict';
import { toFigures, pageURL, geoFrom } from '../js/wiki.js';

const img = (title, o = {}) => ({ title, type: 'image', showInGallery: true, srcset: [{ src: `//upload.wikimedia.org/${title}` }], ...o });
test('旗や案内の絵、音声、よそのサイトの画像を除く', () => {
  const r = toFigures([img('ファイル:Flag_of_Japan.svg'), img('ファイル:a.ogg'), img('ファイル:b.jpg', { srcset: [{ src: 'https://evil.example/b.jpg' }] }), img('ファイル:ok.jpg')]);
  assert.deepEqual(r.map((f) => f.src), ['https://upload.wikimedia.org/%E3%83%95%E3%82%A1%E3%82%A4%E3%83%AB:ok.jpg']);
});
test('先頭の写真、説明の付いた図の順に並ぶ', () => {
  const r = toFigures([img('ファイル:x.jpg'), img('ファイル:y.jpg', { caption: { text: '図解' } }), img('ファイル:z.jpg', { leadImage: true })]);
  assert.deepEqual(r.map((f) => f.src.at(-5)), ['z', 'y', 'x']);
});
test('記事の場所', () => assert.equal(pageURL('A B'), 'https://ja.wikipedia.org/wiki/A_B'));
test('地球の座標だけを使う', () => {
  assert.deepEqual(geoFrom({ coordinates: [{ lat: 1, lon: 2, globe: 'earth' }] }), { lat: 1, lon: 2 });
  assert.equal(geoFrom({ coordinates: [{ lat: 1, lon: 2, globe: 'mars' }] }), null);
  assert.equal(geoFrom({}), null);
});
