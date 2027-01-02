// クイズの組み立て。分野の散らし方はAI任せにせず、ここで決める。
import { GROUPS, shelfOf, groupOf } from './shelf.js';
import { FORMATS, MIX, pickFormat } from './formats.js';

export function shuffle(a, rnd = Math.random) {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

const count = (list) => list.reduce((m, x) => m.set(x, (m.get(x) || 0) + 1), new Map());

// 最近出した分を数え、割合のわりに出ていない大分類から順に選ぶ。
// 運任せにしないので、どの分野も必ず回ってくる。同じ組に同じ大分類はなるべく出ない。
export function pickCats(n, recent = [], rnd = Math.random, allowed = null) {
  const shelves = count(recent.map(shelfOf));
  const groups = count(recent.map(groupOf));
  const low = (list, score) => list.map((x) => [x, score(x)]).sort((a, b) => a[1] - b[1]).map(([x]) => x);
  const pool = GROUPS.map((g) => ({ ...g, shelves: g.shelves.filter((s) => !allowed || allowed.includes(s)) })).filter((g) => g.shelves.length);
  const order = low(pool, (g) => ((groups.get(g.name) || 0) + rnd()) / g.weight);
  return Array.from({ length: n }, (_, k) => {
    const cat = low(order[k % order.length].shelves, (s) => (shelves.get(s) || 0) + rnd())[0];
    shelves.set(cat, (shelves.get(cat) || 0) + 1);
    return cat;
  });
}

// 同じ分野の中でも、有名な地域や時代に寄らないように向きを決める
const AREAS = ['東アジア', '東南アジア', '南アジア', '中央アジア', '中東', 'アフリカ', '西ヨーロッパ', '東ヨーロッパ', '北欧', '北アメリカ', '中南米', 'オセアニア'];
const HINTS = {
  日本史: ['縄文〜古墳', '飛鳥・奈良', '平安', '鎌倉・室町', '戦国・安土桃山', '江戸', '幕末・明治', '大正・昭和', '文化や暮らしの歴史'],
  世界史: [...AREAS, '古代文明', '大航海時代', '20世紀'],
  '国・国境・都市': AREAS,
  '地形・自然': AREAS,
  日本の地理: ['北海道・東北', '関東', '中部', '近畿', '中国・四国', '九州・沖縄', '離島'],
};
const hint = (cat, rnd) => (HINTS[cat] ? { hint: HINTS[cat][Math.floor(rnd() * HINTS[cat].length)] } : {});

// 忘れていたもの、しばらく見ていないものほど出やすい
export function pickRecall(items, n, now = Date.now(), rnd = Math.random) {
  const w = (i) => {
    const days = (now - (i.seenAt || i.created)) / 864e5;
    return (0.3 + Math.min(days, 60) / 10) * (i.forgot ? 3 : 1) / (1 + (i.knew || 0));
  };
  return items.map((i) => [i, rnd() ** (1 / w(i))]).sort((a, b) => b[1] - a[1]).slice(0, n).map(([i]) => i);
}

// 復習やつながりの問題に使える形式
const RECALL = ['text', 'choice', 'hints'];

// 4問なら新しい知識3問、6問なら4問。残りは復習か、メモ同士のつながり
export function buildPlan(items, { recent = [], fmts = [], size = 6, mode = MIX } = {}, rnd = Math.random, now = Date.now()) {
  const mix = mode === MIX;
  const extra = !mix && !RECALL.includes(mode) ? 0 : size >= 6 ? 2 : 1;
  const link = (mix || mode === 'text') && items.length >= 20 && rnd() < extra / 4 ? 1 : 0;
  const recall = pickRecall(items.filter((i) => !i.unsure && (i.note || i.gloss)), extra - link, now, rnd);
  const used = [...fmts];
  const fmt = (cat, ids) => {
    const f = mix ? pickFormat(cat, used, rnd, ids) : mode;
    used.push(f);
    return f;
  };
  const allowed = mix ? null : FORMATS.find((f) => f.id === mode).cats;
  const plan = pickCats(size - recall.length - link, recent, rnd, allowed).map((cat) => ({ kind: 'new', fmt: fmt(cat), cat, ...hint(cat, rnd) }));
  recall.forEach((i) => plan.push({ kind: 'recall', fmt: fmt(i.cat, RECALL), cat: i.cat, item: { term: i.title || i.term, note: i.note, gloss: i.gloss }, id: i.id }));
  if (link) plan.push({ kind: 'link', fmt: 'text', cat: '' });
  return shuffle(plan, rnd);
}
