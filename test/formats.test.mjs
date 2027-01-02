import test from 'node:test';
import assert from 'node:assert/strict';
import { FORMATS, fit, keyOf, kanjiWord, mend } from '../js/formats.js';
import { SHELVES } from '../js/shelf.js';

const o = ['甲', '乙', '丙', '丁'];
test('向いている棚はすべて実在する', () => FORMATS.forEach((f) => f.cats?.forEach((c) => assert.ok(SHELVES.includes(c), c))));
test('選択肢に正解がない、足りない問題は捨てる', () => {
  assert.equal(fit({ fmt: 'choice', q: '問', a: '戊', options: o }), null);
  assert.equal(fit({ fmt: 'choice', q: '問', a: '甲', options: ['甲', '乙', '甲'] }), null);
  assert.equal(fit({ fmt: 'photo', q: '問', a: '丙', options: [...o, '戊'] }).options.length, 4);
  assert.ok(fit({ fmt: 'photo', q: '問', a: '戊', options: [...o, '戊'] }).options.includes('戊'));
});
test('ウソとホントの書き方のゆれをそろえる', () => {
  assert.equal(fit({ fmt: 'tf', q: '文', a: '本当', options: [] }).a, 'ホント');
  assert.equal(fit({ fmt: 'tf', q: '文', a: 'どちらでもない', options: [] }), null);
});
test('答えを漏らすヒントを除く', () => {
  assert.deepEqual(fit({ fmt: 'hints', q: '何？', a: '金星', options: ['金星の隣', '一', '二', '三'] }).options, ['一', '二', '三']);
  assert.equal(fit({ fmt: 'text', q: '金星とは？', a: '金星' }), null);
});
test('難読漢字は漢字の問いとかなの答えだけ', () => {
  assert.ok(fit({ fmt: 'kanji', q: '石楠花', a: 'しゃくなげ', options: [] }));
  assert.equal(fit({ fmt: 'kanji', q: 'しゃくなげ', a: '石楠花', options: [] }), null);
});
test('難読漢字の問題文は漢字の単語だけにする', () => {
  for (const t of ['石楠花', '「石楠花」の読み方は？', '石楠花の読みは？', '石楠花（植物）', '次の植物「石楠花」は何と読む？']) assert.equal(kanjiWord(t), '石楠花', t);
  for (const t of ['山に咲く石楠花は？', '「石楠花」と「紫陽花」は？', '次の漢字の読みは？', '']) assert.equal(kanjiWord(t), '', t);
});
test('前の版の出題待ちを今の形に直す', () => {
  assert.equal(mend({ state: 'wait', fmt: 'zoom', q: '名前は？' }).fmt, 'photo');
  assert.equal(mend({ state: 'wait', fmt: 'kanji', q: '「海豚」の読みは？' }).q, '海豚');
  assert.equal(mend({ state: 'wait', fmt: 'kanji', q: '海にいる海豚は何と読む' }), null);
  assert.equal(mend({ state: 'done', fmt: 'zoom', q: '名前は？' }).fmt, 'zoom');
});
test('並べ替えの答えは正しい順から作る', () => assert.equal(fit({ fmt: 'order', q: '古い順に', a: '', options: o }).a, '甲 → 乙 → 丙 → 丁'));
test('ウソホントは問題文で見分ける', () => assert.equal(keyOf({ fmt: 'tf', q: '文', a: 'ホント' }), '文'));
