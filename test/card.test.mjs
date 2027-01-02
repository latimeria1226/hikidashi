import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanCard, sizeRef, sizeText } from '../js/card.js';
import { around, eraOf, centuryOf, yearText } from '../js/timeline.js';
import { toSounds } from '../js/wiki.js';

test('おかしな値を落とす', () => {
  const c = cleanCard({ facts: [{ k: '国', v: 'ロシア' }, { k: '', v: 'x' }], year: 99999, codes: ['ru', 'Russia', 'RU'], sizeCm: 50, reading: '漢字', example: '例' }, '音楽');
  assert.deepEqual([c.facts.length, c.year, c.codes, c.sizeCm, c.reading, c.example], [1, 0, ['RU'], 0, '', '']);
  assert.equal(cleanCard({ sizeCm: 120 }, '動物').sizeCm, 120);
  assert.equal(cleanCard({ example: '例文' }, '日本語・ことわざ').example, '例文');
});
test('大きさは近いものと比べる', () => {
  assert.equal(sizeRef(120).name, '人の身長');
  assert.equal(sizeRef(1).name, '1円玉');
  assert.deepEqual([0.5, 42, 170, 33300, 377600].map(sizeText), ['5mm', '42cm', '1.7m', '333m', '3,776m']);
});
test('年表は前後3件ずつ、自分の知識を優先する', () => {
  const r = around(1863, [{ id: 'a', year: 1700, name: '遠いけれど自分の' }, { id: 'b', year: 1870, name: '自分の' }]);
  assert.equal(r.before.length, 3);
  assert.ok(r.before.some((x) => x.id === 'a') && r.after.some((x) => x.id === 'b'));
  const ys = [...r.before, ...r.after].map((x) => x.year);
  assert.deepEqual(ys, [...ys].sort((a, b) => a - b));
  assert.equal(around(-4000, []).before.length, 0);
});
test('時代と世紀', () => assert.deepEqual([eraOf(1700), centuryOf(1900), centuryOf(1901), centuryOf(-44), yearText(-44)], ['江戸時代', '19世紀', '20世紀', '紀元前1世紀', '紀元前44年']));
test('発音だけの音を除き、MP3版を使う', () => {
  const p = (title) => ({ title, videoinfo: [{ duration: 9, mime: 'application/ogg', derivatives: [{ type: 'audio/mpeg', src: 'https://upload.wikimedia.org/a.mp3' }] }] });
  assert.deepEqual(toSounds([p('File:Ru-балалайка.ogg'), p('ファイル:Theremin_play.ogg')]).map((s) => s.name), ['Theremin play']);
});
