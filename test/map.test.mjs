import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { unpack, countryAt, countriesNear, placeName, fitPins } from '../js/map.js';

const world = unpack(JSON.parse(readFileSync(new URL('../data/world.json', import.meta.url))));
const at = (lat, lon) => countryAt(world, lat, lon)?.name;
test('座標から国が分かる', () => {
  assert.equal(at(35.7, 139.6), '日本');
  assert.equal(at(33.455, 132.25), '日本'); // 佐田岬半島
  assert.equal(at(17.99, -92.92), 'メキシコ');
  assert.equal(at(-29.5, 28.5), 'レソト'); // 国の中の国
  assert.equal(at(-29, 26), '南アフリカ');
  assert.equal(at(67, -175), 'ロシア'); // 日付変更線の向こう
  assert.equal(at(66.5, 178), 'ロシア');
  assert.equal(at(0, -30), undefined); // 海
});
test('国境の近くでは両方の国を挙げる', () => {
  const n = placeName(countriesNear(world, 54.2, 23.4));
  assert.ok(n.includes('ポーランド') && n.includes('リトアニア'), n);
  assert.equal(placeName(countriesNear(world, 35.7, 139.6)), '日本');
  assert.equal(placeName(countriesNear(world, 0, -30)), '');
});
test('印が全部入る範囲', () => {
  const a = fitPins([{ lat: 35, lon: 170 }, { lat: 40, lon: -170 }]);
  assert.ok(Math.abs(Math.abs(a.lon) - 180) < 1e-9 && a.span < 40, JSON.stringify(a));
  assert.equal(fitPins([{ lat: 35, lon: 139 }]).lon, 139);
});
