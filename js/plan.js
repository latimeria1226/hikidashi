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

// 同じ分野の中でも、有名なものや同じ切り口に寄らないように向きを決める
const AREAS = ['東アジア', '東南アジア', '南アジア', '中央アジア', '中東', 'アフリカ', '西ヨーロッパ', '東ヨーロッパ', '北欧', '北アメリカ', '中南米', 'オセアニア'];
export const HINTS = {
  日本史: ['縄文〜古墳', '飛鳥・奈良', '平安', '鎌倉・室町', '戦国・安土桃山', '江戸', '幕末・明治', '大正・昭和', '文化や暮らしの歴史', '意外な素顔を持つ人物'],
  世界史: [...AREAS, '古代文明', '古代ギリシャ・ローマ', '中世', '大航海時代', '革命と近代', '20世紀', '発明や物が変えた歴史', '意外な素顔を持つ人物'],
  '国・国境・都市': AREAS,
  '地形・自然': AREAS,
  日本の地理: ['北海道・東北', '関東', '中部', '近畿', '中国・四国', '九州・沖縄', '離島'],
  '企業・ブランド': ['社名やブランド名の由来', '創業時は別の商売だった会社', 'ロゴやマークの意味', 'ロングセラー商品の誕生秘話', '日本の老舗企業', '自動車・機械のメーカー', '食品・飲料のメーカー', 'IT・ゲーム・家電の会社', '文具・日用品・化粧品のブランド', '海外の有名ブランドの出身国や歩み', '普通の言葉になった商標', '大きな失敗や方向転換'],
  '経済・ビジネス': ['お金や通貨の歴史', '市場や景気の言葉', '商売の仕組み', '行動経済学', '経済の事件やバブル'],
  ファッション: ['ブランド名の由来や創業者', '服や靴の起源', '生地や柄の名前', '服の部位の名前', '時計・宝飾・かばん'],
  '銘菓・お店': ['地方の銘菓', '老舗の創業話', '海外の菓子ブランド', '商品名の由来', '外食・喫茶のチェーン'],
  '料理・食材': ['料理名の由来', '世界の料理', '日本の郷土料理', '飲み物・酒・茶', '香辛料・調味料', '調理のしくみ'],
  '技術・発明・IT': ['偶然の発明', '身近な機械のしくみ', 'コンピューターの歴史', '通信とインターネット', '素材や製法'],
  乗り物: ['鉄道', '船', '飛行機', '自動車・二輪'],
  '美術・デザイン': ['西洋絵画', '日本美術', '彫刻・工芸', '近現代美術', '色やデザイン'],
  音楽: ['クラシック', '楽器', '世界の民族音楽', 'ジャズ・ロック・ポップス', '音楽用語'],
  '映画・舞台・芸能': ['外国映画', '日本映画', '演劇・ミュージカル', '落語・歌舞伎・能などの伝統芸能', 'テレビ・アニメ・漫画', '撮影や舞台の用語'],
  文学: ['日本の近現代文学', '日本の古典', 'ヨーロッパの文学', 'アメリカ・中南米の文学', '児童文学・絵本', '推理・SF'],
  スポーツ: ['ルールや用語の由来', '五輪の歴史', '球技', '格闘技・武道', '冬の競技', '珍しい競技', '記録と名選手'],
};
// 最近使っていない切り口から選ぶ。写真や漢字では、切り口が題材選びの邪魔になるので付けない
function hint(cat, fmt, used, rnd) {
  const list = HINTS[cat];
  if (!list || (['photo', 'kanji'].includes(fmt) && !PLACES.includes(cat))) return {};
  const pick = list.map((x) => [x, used.filter((u) => u === `${cat}/${x}`).length + rnd() * 0.9]).sort((a, b) => a[1] - b[1])[0][0];
  used.push(`${cat}/${pick}`);
  return { hint: pick };
}
const PLACES = ['日本史', '世界史', '国・国境・都市', '地形・自然', '日本の地理'];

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
export function buildPlan(items, { recent = [], fmts = [], hints = [], size = 6, mode = MIX } = {}, rnd = Math.random, now = Date.now()) {
  const mix = mode === MIX;
  const extra = !mix && !RECALL.includes(mode) ? 0 : size >= 6 ? 2 : 1;
  const link = (mix || mode === 'text') && items.length >= 20 && rnd() < extra / 4 ? 1 : 0;
  const recall = pickRecall(items.filter((i) => !i.unsure && (i.note || i.gloss)), extra - link, now, rnd);
  const used = [...fmts];
  const angles = [...hints];
  const fmt = (cat, ids) => {
    const f = mix ? pickFormat(cat, used, rnd, ids) : mode;
    used.push(f);
    return f;
  };
  const allowed = mix ? null : FORMATS.find((f) => f.id === mode).cats;
  const plan = pickCats(size - recall.length - link, recent, rnd, allowed).map((cat) => {
    const f = fmt(cat);
    return { kind: 'new', fmt: f, cat, ...hint(cat, f, angles, rnd) };
  });
  recall.forEach((i) => plan.push({ kind: 'recall', fmt: fmt(i.cat, RECALL), cat: i.cat, item: { term: i.title || i.term, note: i.note, gloss: i.gloss }, id: i.id }));
  if (link) plan.push({ kind: 'link', fmt: 'text', cat: '' });
  return shuffle(plan, rnd);
}
