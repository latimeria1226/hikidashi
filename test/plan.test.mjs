import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan, pickCats, pickRecall } from '../js/plan.js';

const items = Array.from({ length: 40 }, (_, i) => ({ id: `${i}`, term: `語${i}`, note: '説明', gloss: '', cat: '地理', created: 0 }));

test('10問のうち7問が新しい知識で、分野が重ならない', () => {
  for (let k = 0; k < 200; k++) {
    const p = buildPlan(items);
    const fresh = p.filter((x) => x.kind === 'new');
    assert.equal(p.length, 10);
    assert.equal(fresh.length, 7);
    assert.equal(new Set(fresh.map((x) => x.cat)).size, 7);
  }
});
test('メモがなくても10問組める', () => assert.equal(buildPlan([]).length, 10));
test('地理と生物は少しだけ多い', () => {
  const n = {};
  for (let k = 0; k < 6000; k++) pickCats(7).forEach((c) => { n[c] = (n[c] || 0) + 1; });
  const ratio = n['地理'] / n['音楽'];
  assert.ok(ratio > 1.3 && ratio < 2.3, `${ratio}`);
});
test('忘れていたメモは出やすい', () => {
  const list = items.map((i) => ({ ...i, forgot: i.id === '0' }));
  let hit = 0;
  for (let k = 0; k < 4000; k++) if (pickRecall(list, 2).some((i) => i.id === '0')) hit++;
  assert.ok(hit / 4000 > 0.09, `${hit}`);
});
