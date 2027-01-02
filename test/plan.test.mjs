import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan, pickCats, pickRecall, HINTS } from '../js/plan.js';
import { groupOf, SHELVES } from '../js/shelf.js';
import { FORMATS } from '../js/formats.js';

const items = Array.from({ length: 40 }, (_, i) => ({ id: `${i}`, term: `語${i}`, note: '説明', gloss: '', cat: '国・国境・都市', created: 0 }));

test('4問なら3問、6問なら4問が新しい知識で、大分類が重ならない', () => {
  for (let k = 0; k < 200; k++) {
    for (const [size, fresh] of [[4, 3], [6, 4]]) {
      const p = buildPlan(items, { size });
      const cats = p.filter((x) => x.kind === 'new').map((x) => groupOf(x.cat));
      assert.equal(p.length, size);
      assert.equal(cats.length, fresh);
      assert.equal(new Set(cats).size, fresh);
    }
  }
});
test('メモがなくても組める', () => assert.equal(buildPlan([], { size: 4 }).length, 4));
test('続けて遊ぶと、どの大分類も回ってきて、歴史は日本史も世界史も出る', () => {
  const log = [];
  while (log.length < 120) log.push(...pickCats(3, log.slice(-40)));
  const g = Object.groupBy(log, groupOf);
  assert.equal(Object.keys(g).length, 14);
  assert.ok(g['企業・ブランド'].length >= 6, `${g['企業・ブランド'].length}`);
  assert.ok(g['歴史'].length >= 12 && g['歴史'].length <= 24, `${g['歴史'].length}`);
  const jp = log.filter((c) => c === '日本史').length;
  const w = log.filter((c) => c === '世界史').length;
  assert.ok(Math.abs(jp - w) <= 5, `${jp}/${w}`);
});
test('切り口は実在する棚に付き、歴史の時代や地域も企業の切り口もひと通り回る', () => {
  for (const c of Object.keys(HINTS)) assert.ok(SHELVES.includes(c), c);
  const log = [];
  while (log.length < 600) {
    const used = log.filter((x) => x.hint).slice(-80).map((x) => `${x.cat}/${x.hint}`);
    log.push(...buildPlan([], { size: 4, recent: log.slice(-40).map((x) => x.cat), fmts: log.slice(-40).map((x) => x.fmt), hints: used }));
  }
  for (const c of ['日本史', '企業・ブランド']) {
    const seen = log.filter((x) => x.cat === c && x.hint).map((x) => x.hint);
    assert.equal(new Set(seen).size, HINTS[c].length, c);
    assert.equal(new Set(seen.slice(0, 6)).size, 6, `${c} の切り口が続けて重なる`);
  }
});
test('昔の分野名の履歴も数える', () => {
  let n = 0;
  for (let k = 0; k < 300; k++) if (pickCats(3, Array(20).fill('地理')).some((c) => groupOf(c) === '地理')) n++;
  assert.equal(n, 0);
});
test('忘れていたメモは出やすい', () => {
  const list = items.map((i) => ({ ...i, forgot: i.id === '0' }));
  let hit = 0;
  for (let k = 0; k < 4000; k++) if (pickRecall(list, 2).some((i) => i.id === '0')) hit++;
  assert.ok(hit / 4000 > 0.09, `${hit}`);
});
test('形式を選ぶと全問その形式になり、向いている分野だけから出る', () => {
  for (const f of FORMATS) {
    const p = buildPlan(items, { size: 6, mode: f.id });
    assert.equal(p.length, 6, f.id);
    for (const x of p) assert.ok(x.fmt === f.id || x.kind === 'link', f.id);
    if (f.cats) for (const x of p) assert.ok(f.cats.includes(x.cat), `${f.id} ${x.cat}`);
  }
});
test('おまかせでは、どの形式も回ってくる', () => {
  const log = [];
  while (log.length < 80) log.push(...buildPlan(items, { size: 4, fmts: log.slice(-40).map((x) => x.fmt), recent: log.slice(-40).map((x) => x.cat) }));
  for (const f of FORMATS) assert.ok(log.filter((x) => x.fmt === f.id).length >= 2, f.id);
});
