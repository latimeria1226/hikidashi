import test from 'node:test';
import assert from 'node:assert/strict';
import { SHELVES, shelfOf } from '../js/shelf.js';
import { pickCats } from '../js/plan.js';

test('見出しを棚に振り分ける', () => {
  assert.equal(shelfOf('植物/花/果物'), '生きもの');
  assert.equal(shelfOf('料理/食べ物/栄養学'), '食べもの');
  assert.equal(shelfOf('地理'), '地理');
  assert.equal(shelfOf('謎の見出し'), '');
});
test('クイズの分野はすべてどこかの棚に入る', () => {
  for (const c of pickCats(99)) assert.ok(SHELVES.includes(shelfOf(c)), c);
});
