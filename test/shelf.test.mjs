import test from 'node:test';
import assert from 'node:assert/strict';
import { SHELVES, shelfOf, exactShelf, groupOf } from '../js/shelf.js';
import { STARTER } from '../js/starter.js';

test('見出しを棚に振り分ける', () => {
  assert.equal(shelfOf('植物/花/果物'), '植物・きのこ');
  assert.equal(shelfOf('料理/食べ物/栄養学'), '料理・食材');
  assert.equal(shelfOf('地政学/地理'), '国・国境・都市');
  assert.equal(shelfOf('化学'), '化学');
  assert.equal(shelfOf('心理学'), '心理');
  assert.equal(shelfOf('謎の見出し'), '');
});
test('棚の名前は重複せず、それぞれ自分の大分類に入る', () => {
  assert.equal(new Set(SHELVES).size, SHELVES.length);
  for (const s of SHELVES) assert.ok(shelfOf(s) === s && groupOf(s), s);
});
test('AIが大文字小文字を変えても同じ棚とみなす', () => assert.equal(exactShelf('技術・発明・it'), '技術・発明・IT'));
test('見本の分野は棚にある', () => { for (const s of STARTER) assert.ok(SHELVES.includes(s.cat), s.cat); });
