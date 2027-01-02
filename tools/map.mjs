// world-atlas（Natural Earth、パブリックドメイン）から、アプリ用の軽い地図を作る
// 形式: [[国名, [輪, ...], 国コード], ...]。輪は 0.01度単位の [経度, 緯度, 差分...]
import { readFileSync, writeFileSync } from 'node:fs';

const read = (n) => JSON.parse(readFileSync(new URL(`../node_modules/world-atlas/${n}.json`, import.meta.url)));
const ja = new Intl.DisplayNames(['ja'], { type: 'region' });
const EXTRA = { Kosovo: 'コソボ', Somaliland: 'ソマリランド', 'N. Cyprus': '北キプロス', 'Siachen Glacier': '', 'Indian Ocean Ter.': '', 'Ashmore and Cartier Is.': '' };
const codeOf = (g) => (g.properties.name in EXTRA ? '' : new Intl.Locale(Intl.getCanonicalLocales(`und-${g.id}`)[0]).region);
const nameOf = (g) => {
  if (g.properties.name in EXTRA) return EXTRA[g.properties.name];
  const region = codeOf(g);
  const n = ja.of(region);
  if (/^[0-9A-Z]{2,3}$/.test(n)) throw new Error(`国名が分からない: ${g.id} ${g.properties.name}`);
  return n.replace('中華人民共和国香港特別行政区', '香港').replace('中華人民共和国マカオ特別行政区', 'マカオ');
};

function decode(t) {
  const { scale: [sx, sy], translate: [tx, ty] } = t.transform;
  const arcs = t.arcs.map((a) => { let x = 0; let y = 0; return a.map(([dx, dy]) => [(x += dx) * sx + tx, (y += dy) * sy + ty]); });
  const ring = (ids) => ids.flatMap((i, k) => { const a = i < 0 ? [...arcs[~i]].reverse() : arcs[i]; return k ? a.slice(1) : a; });
  return t.objects.countries.geometries.map((g) => ({
    g, rings: (g.type === 'Polygon' ? [g.arcs] : g.arcs ?? []).flatMap((p) => p.map(ring)),
  }));
}
// 日付変更線をまたぐ輪は、180度の先へ続けてつなぐ（南極は極を囲むのでそのまま）
function pack(ring, wrap) {
  const out = [];
  let px; let py; let turn = 0;
  for (const [x, y] of ring) {
    if (wrap && px !== undefined) {
      if (x * 100 + turn - px > 18000) turn -= 36000;
      else if (x * 100 + turn - px < -18000) turn += 36000;
    }
    const a = Math.round(x * 100) + turn; const b = Math.round(y * 100);
    if (px === undefined) out.push(a, b);
    else if (a === px && b === py) continue;
    else out.push(a - px, b - py);
    px = a; py = b;
  }
  return out;
}

const fine = decode(read('countries-10m')).find((c) => c.g.id === '392');
const world = decode(read('countries-50m')).map((c) => (c.g.id === '392' ? fine : c))
  .map(({ g, rings }) => [nameOf(g), rings.map((r) => pack(r, g.id !== '010')).filter((r) => r.length >= 8), codeOf(g)]);
writeFileSync(new URL('../data/world.json', import.meta.url), JSON.stringify(world));
console.log(world.length, '件', world.map(([n]) => n).slice(0, 30).join(' '));
