import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMemo } from '../js/parse.js';

test('見出し・箇条書き・└ を読む', () => {
  assert.deepEqual(parseMemo('# 学び\n\n> ## 地理  \n\n・カルデラ  \n　└火山のくぼ地\n三角州\n└'), [
    { term: 'カルデラ', note: '火山のくぼ地', cat: '地理' },
    { term: '三角州', note: '', cat: '地理' },
  ]);
});
test('## のない引用も分野になる', () => {
  assert.equal(parseMemo('> 化学\n\n触媒')[0].cat, '化学');
});
test('字下げと → は説明の続き', () => {
  assert.equal(parseMemo('三名園\n└後楽園\n　兼六園\n→まとめ')[0].note, '後楽園\n兼六園\n→まとめ');
});
test('語中の・では分割しない', () => {
  assert.equal(parseMemo('レオナルド・ダ・ヴィンチ')[0].term, 'レオナルド・ダ・ヴィンチ');
});
test('短い語の下の文は説明になる', () => {
  const r = parseMemo('プラトン\nソクラテスの考えを体系化して著書に残した人物。');
  assert.equal(r.length, 1);
  assert.match(r[0].note, /体系化/);
});
test('空の入力', () => assert.deepEqual(parseMemo(' \n\n'), []));
