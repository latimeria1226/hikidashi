import { h, btn } from './dom.js';
import * as db from './db.js';
import * as ai from './ai.js';
import { parseMemo } from './parse.js';
import { buildPlan, pickRecall, shuffle } from './plan.js';
import { readText } from './file.js';
import * as wiki from './wiki.js';
import { drawMap, fitPins, mapCover, project, SPANS } from './map.js';
import { looks } from './looks.js';
import { cleanCard, CARD_VERSION } from './card.js';
import { chronicle, yearText, LINES } from './timeline.js';
import { SHELVES, GROUPS, SHELF_VERSION, shelfOf, exactShelf, groupOf } from './shelf.js';
import { STARTER } from './starter.js';
import { FORMATS, MIX, formatOf, hasOptions, isPhoto, keyOf } from './formats.js';

const $ = (id) => document.getElementById(id);

let items = [];
let quiz = [];
let hasKey = false;
let view = 'write';
let openCat = null;
let bookView = 'list'; // 図鑑の見方（list / map / time）
let mode = MIX; // 選んでいるクイズの形式

const VERSION = 13; // sw.js の番号と揃える
const NONE = '未分類';
const catOf = (i) => i.cat || NONE;
const titleOf = (i) => i.title || i.term;
const byNew = (a, b) => b.created - a.created || b.seq - a.seq;

let toastTimer;
function toast(msg) {
  // 開いている画面（dialog）の外に置くと裏に隠れるので、その中へ移す
  ($('sheet').open ? $('sheet') : document.body).append($('toast'));
  $('toast').textContent = msg;
  $('toast').classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('on'), 2600);
}
function status(msg) {
  $('status').textContent = msg || '';
  $('status').hidden = !msg;
}

/* ---- データ ---- */
let seq = 0;
const newItem = (x) => ({
  id: crypto.randomUUID(), term: '', note: '', heading: '', title: '', cat: '', sub: '', gloss: '', check: '', unsure: false,
  more: '', wiki: '', source: 'me', ai: 'todo', created: Date.now(), seq: seq++, ...x,
});

async function saveItem(item) {
  const at = items.findIndex((i) => i.id === item.id);
  if (at < 0) items.push(item);
  else items[at] = item;
  await db.put('items', item);
}

async function addMemo(text) {
  const have = new Set(items.map((i) => `${i.heading}\n${i.term}`));
  const parsed = parseMemo(text);
  const fresh = parsed.filter((p) => !p.cat || !have.has(`${p.cat}\n${p.term}`)).map((p) => newItem({ ...p, heading: p.cat, cat: shelfOf(p.cat) }));
  items.push(...fresh);
  await db.putAll('items', fresh);
  navigator.storage?.persist?.().catch(() => {});
  render();
  enrichAll();
  return { added: fresh.length, skipped: parsed.length - fresh.length };
}

/* ---- AIによる整理（アプリを開いている間に順番に進める） ---- */
let enriching = false;
async function enrichAll() {
  if (enriching || !hasKey || !navigator.onLine) return;
  enriching = true;
  try {
    for (;;) {
      const todo = items.filter((i) => i.ai === 'todo').sort((a, b) => a.created - b.created || a.seq - b.seq);
      if (!todo.length) break;
      status(`AIが整理しています（あと${todo.length}件）`);
      const batch = todo.slice(0, 20);
      const subs = [...new Set(items.filter((i) => i.sub).map((i) => `${i.cat}：${i.sub}`))];
      const out = await ai.enrich(batch.map((i, n) => ({ n, term: i.term, note: i.note, heading: i.heading || i.cat })), subs);
      const got = new Map(out.map((o) => [o.n, o]));
      for (const [n, sent] of batch.entries()) {
        const now = items.find((i) => i.id === sent.id);
        // 待っている間に消されたり書き直されたりしたものには反映しない
        if (!now || now !== sent) continue;
        const o = got.get(n);
        const tries = (now.tries || 0) + 1;
        if (o) await saveItem({ ...now, title: o.title, cat: now.catFixed ? now.cat : exactShelf(o.cat) || now.cat, sub: o.sub, wiki: o.wiki, sv: SHELF_VERSION, tv: TITLE_VERSION, gloss: o.gloss, check: o.check, unsure: o.unsure, ai: 'done' });
        else await saveItem({ ...now, tries, ai: tries >= 3 ? 'skip' : 'todo' });
      }
      render();
    }
    await resortAll();
    await tidyAll();
    await cardAll();
    status('');
  } catch (e) {
    status(`${e.message} メモは保存されています。`);
  } finally {
    enriching = false;
  }
}

// 文のままの見出しを短い語にそろえる。元のメモ（term と note）はそのまま残す
const TITLE_VERSION = 1;
async function tidyAll() {
  for (;;) {
    const list = items.filter((i) => i.ai === 'done' && (i.tv || 0) < TITLE_VERSION).sort((a, b) => a.created - b.created || a.seq - b.seq);
    if (!list.length) return;
    status(`AIが見出しをそろえています（あと${list.length}件）`);
    const batch = list.slice(0, 25);
    const got = new Map((await ai.tidy(batch.map((i, n) => ({ n, term: titleOf(i), memo: i.source === 'ai' ? '' : [i.term, i.note].filter(Boolean).join('\n'), cat: i.cat, gloss: i.gloss })))).map((o) => [o.n, o]));
    for (const [n, sent] of batch.entries()) {
      const now = items.find((i) => i.id === sent.id);
      if (!now || now.term !== sent.term || now.note !== sent.note || now.ai !== 'done') continue;
      const o = got.get(n);
      const tries = (now.tidyTries || 0) + 1;
      if (!o) { await saveItem({ ...now, tidyTries: tries, tv: tries >= 3 ? TITLE_VERSION : 0 }); continue; }
      const title = (o.title || '').trim();
      const ok = title && title !== titleOf(now) && title.length <= 24 && !title.includes('。');
      await saveItem({
        ...now, tv: TITLE_VERSION,
        // 見出しが変わったら、見どころも作り直す。写真や記事は付いているものを残す
        ...(ok && { title, gloss: o.gloss || now.gloss, wiki: now.wiki || now.ref || now.noRef ? now.wiki : o.wiki, cv: 0, cardTries: 0 }),
      });
    }
    render();
  }
}

// 分野ごとの見せ方に使う見どころを作る
async function cardAll() {
  for (;;) {
    const list = items.filter((i) => i.ai === 'done' && !i.unsure && (i.cv || 0) < CARD_VERSION).sort((a, b) => a.created - b.created || a.seq - b.seq);
    if (!list.length) return;
    status(`AIが見どころをまとめています（あと${list.length}件）`);
    const batch = list.slice(0, 12);
    const out = new Map((await ai.makeCards(batch.map((i, n) => ({ n, term: titleOf(i), cat: i.cat, gloss: i.gloss || i.note })))).map((o) => [o.n, o]));
    for (const [n, sent] of batch.entries()) {
      const now = items.find((i) => i.id === sent.id);
      if (!now || now.term !== sent.term || now.note !== sent.note || now.ai !== 'done') continue;
      const o = out.get(n);
      const tries = (now.cardTries || 0) + 1;
      await saveItem(o ? { ...now, card: cleanCard(o, now.cat), cv: CARD_VERSION } : { ...now, cardTries: tries, cv: tries >= 3 ? CARD_VERSION : 0 });
    }
    render();
  }
}

// 前の棚のままのものを、新しい棚へ移す
async function resortAll() {
  for (;;) {
    const old = items.filter((i) => i.ai !== 'todo' && (i.sv || 1) < SHELF_VERSION).sort((a, b) => a.created - b.created || a.seq - b.seq);
    if (!old.length) return;
    status(`AIが図鑑を新しい棚に並べ直しています（あと${old.length}件）`);
    const batch = old.slice(0, 20);
    const subs = [...new Set(items.filter((i) => i.sub && i.sv === SHELF_VERSION).map((i) => `${i.cat}：${i.sub}`))];
    const met = (i) => i.from || quiz.find((q) => q.keptId === i.id);
    const out = await ai.resort(batch.map((i, n) => ({ n, term: titleOf(i), note: i.note, gloss: i.gloss, question: met(i)?.q || '' })), subs);
    const got = new Map(out.map((o) => [o.n, o]));
    for (const [n, sent] of batch.entries()) {
      const now = items.find((i) => i.id === sent.id);
      if (!now || now.term !== sent.term || now.note !== sent.note) continue;
      const o = got.get(n);
      const tries = (now.sortTries || 0) + 1;
      if (!o) { await saveItem({ ...now, sortTries: tries, sv: tries >= 3 ? SHELF_VERSION : now.sv }); continue; }
      // 自分で決めた分野は動かさない。ただし、なくなった棚の名前は選び直す
      const keep = now.catFixed && !GONE.includes(now.cat);
      const q = met(now);
      await saveItem({
        ...now, cat: keep ? now.cat : exactShelf(o.cat) || shelfOf(now.cat) || now.cat, catFixed: keep, sub: o.sub, wiki: now.wiki || o.wiki,
        gloss: o.gloss || now.gloss, from: q && { q: q.q, a: q.a }, sv: SHELF_VERSION,
      });
    }
    render();
  }
}
const GONE = ['建築・遺産', '地理', '歴史', '言葉', '生きもの', 'からだ・医学', '宇宙・気象', '科学・技術', '思想・信仰・心', '社会・経済', '文学・美術', '映画・芸能', '食べもの', '暮らし・雑学'];

/* ---- 書く・図鑑 ---- */
function row(i, showCat = true) {
  const src = thumbOf(i);
  return tint(h('button', { type: 'button', className: 'row', onclick: () => openItem(i.id) },
    h('span', { className: 'body' },
      showCat && h('span', { className: 'meta dot' }, catOf(i)),
      h('b', {}, titleOf(i)),
      (i.gloss || i.note) && h('span', { className: 'sum' }, i.gloss || i.note),
      i.unsure && h('span', { className: 'tag' }, 'AI・自信なし')),
    src && photo(src, 'thumb')), catOf(i));
}

function renderWrite() {
  const list = [...items].sort(byNew).slice(0, 30);
  $('recent').replaceChildren(...(list.length ? list.map((i) => row(i))
    : [h('p', { className: 'empty' }, 'まだありません。今あるメモは、右上の設定からまとめて取り込めます。')]));
}

// 大分類ごとの色。自分で作った分野は名前から決める
const HUES = { 歴史: 28, 地理: 182, 生きもの: 152, 建築: 48, 'からだ・医学': 10, '宇宙・地球': 280, '科学・技術': 258, 言葉: 335, '思想・心': 305, 社会: 232, '文化・芸術': 355, スポーツ: 38, 暮らし: 205 };
const tint = (el, cat) => { el.style.setProperty('--h', HUES[groupOf(cat)] ?? hue(cat || NONE)); return el; };
// 表紙。選んだものがあればそれ、なければ記事の代表写真
const thumbOf = (i) => i.cover || i.ref?.photo || i.ref?.figs?.[0]?.src || '';
// 地理のものは、場所が分かるように地図を最初の表紙にする
async function withMapCover(i) {
  if (i.cover || i.coverOf || !i.ref?.geo || groupOf(catOf(i)) !== '地理') return i;
  const cover = await mapCover(i.ref.geo, SPANS[1]).catch(() => '');
  return cover ? { ...i, cover, coverOf: 'map', coverAuto: true } : i;
}
const photo = (src, cls) => h('img', { src, alt: '', className: cls, loading: 'lazy', referrerPolicy: 'no-referrer', onerror: (e) => e.target.remove() });

function hue(s) {
  let n = 7;
  for (const c of s) n = (n * 31 + c.codePointAt(0)) % 360;
  return n;
}

// 小分類ごとに見出しを付けて並べる。1件だけのものは「そのほか」へ
function bySub(list) {
  const m = new Map();
  for (const i of list) m.set(i.sub, [...(m.get(i.sub) || []), i]);
  const main = [...m].filter(([s, l]) => s && l.length > 1).sort((a, b) => b[1].length - a[1].length);
  if (!main.length) return list.map((i) => row(i, false));
  const rest = list.filter((i) => !main.some(([s]) => s === i.sub));
  return [...main, ...(rest.length ? [['そのほか', rest]] : [])]
    .flatMap(([s, l]) => [h('h3', {}, s), ...l.map((i) => row(i, false))]);
}

function renderBook(force = true) {
  const box = $('book');
  // 地図を動かしている途中で、裏の処理に描き直されないようにする
  if (bookView === 'map' && !force && box.querySelector('.bigmap')) return;
  const word = $('search').value.trim().toLowerCase();
  if (word) {
    const hit = items.filter((i) => [i.title, i.term, i.note, i.gloss, i.more, i.sub, catOf(i)].join('\n').toLowerCase().includes(word)).sort(byNew);
    box.replaceChildren(h('p', { className: 'small' }, `${hit.length}件`), ...hit.slice(0, 100).map((i) => row(i)));
    return;
  }
  const groups = Map.groupBy ? Map.groupBy(items, catOf) : items.reduce((m, i) => m.set(catOf(i), [...(m.get(catOf(i)) || []), i]), new Map());
  if (openCat && groups.has(openCat)) {
    const list = groups.get(openCat).sort((a, b) => a.created - b.created || a.seq - b.seq);
    box.replaceChildren(
      h('div', { className: 'bar' }, h('h2', { className: 'big' }, openCat, h('small', {}, `${list.length}件`)), btn('棚へ戻る', 'text', () => { openCat = null; bookView = 'list'; renderBook(); scrollTo(0, 0); })),
      viewSwitch(list),
      ...(bookView === 'map' ? mapPage(list) : bookView === 'time' ? [bigTime(list)] : bySub(list)));
    return;
  }
  openCat = null;
  if (!items.length) {
    box.replaceChildren(h('p', { className: 'empty' }, 'メモを書くと、分野ごとの引き出しがここに並びます。'));
    return;
  }
  const total = h('p', { className: 'total' }, h('b', {}, String(items.length)), 'の知識');
  const views = viewSwitch(items);
  if (bookView !== 'list') {
    box.replaceChildren(total, views, ...(bookView === 'map' ? mapPage(items) : [bigTime(items)]));
    return;
  }
  const order = (c) => (SHELVES.includes(c) ? SHELVES.indexOf(c) : 999);
  const cats = [...groups].sort((a, b) => order(a[0]) - order(b[0]) || b[1].length - a[1].length);
  const section = (c) => (SHELVES.includes(c) ? groupOf(c) : 'そのほか');
  // 引き出し。中に写真があれば表に貼る。半端な段は、いちばん多い棚を広くして埋める
  const drawers = (name) => {
    const list = cats.filter(([c]) => section(c) === name);
    const big = list.length % 2 ? list.reduce((a, b) => (b[1].length > a[1].length ? b : a))[0] : '';
    return h('div', { className: 'chest' }, list.map(([c, l]) => {
      const src = l.find((i) => i.cover && !i.coverAuto)?.cover
        || l.map((i) => i.ref?.photo || i.ref?.figs?.find((f) => f.lead && /\.jpe?g/i.test(f.src))?.src).find(Boolean) || l.find((i) => i.cover)?.cover;
      const b = btn('', `drawer${c === big ? ' wide' : ''}${src ? ' pic' : ''}`, () => { openCat = c; renderBook(); scrollTo(0, 0); });
      b.append(...[src && photo(src, ''), h('b', {}, c.replaceAll(/[/・]/g, '$&\u200b')), h('span', {}, String(l.length), h('small', {}, '件'))].filter(Boolean));
      return tint(b, c);
    }));
  };
  box.replaceChildren(total, views, h('div', { id: 'gather' }),
    ...[...GROUPS.map((g) => g.name), 'そのほか'].filter((n) => cats.some(([c]) => section(c) === n))
      .flatMap((n) => [h('h2', {}, n), drawers(n)]));
  renderGather();
}

/* ---- 1件の詳細 ---- */
function sheet(...kids) {
  $('sheet-body').replaceChildren(h('div', { className: 'bar' }, h('h2', {}, kids.shift()), btn('閉じる', 'text', () => $('sheet').close())), ...kids.filter(Boolean));
  if (!$('sheet').open) $('sheet').showModal();
  $('sheet').scrollTop = 0;
}

/* ---- 記事と写真・図 ---- */
const link = (label, href, cls = 'link') => h('a', { href, target: '_blank', rel: 'noopener noreferrer', className: cls }, label);
// 図は1枚を大きく、残りは横に並べる。pick があれば、タップで表紙に選べる
const badge = () => h('span', { className: 'badge' }, '表紙');
function figure(f, pick) {
  const img = h('img', { src: f.src, alt: f.caption || '記事の写真', loading: 'lazy', referrerPolicy: 'no-referrer', onerror: () => fig.remove() });
  const b = pick && btn('', 'pick', () => pick(f.src, f.src));
  if (b) { b.dataset.key = f.src; b.append(img, badge()); }
  const fig = h('figure', {}, b || link(img, f.page, ''),
    h('figcaption', {}, f.caption, pick ? [f.caption ? '　' : '', link('出典', f.page)] : ''));
  return fig;
}
function articleBox(ref, pick) {
  return h('div', { className: 'box wiki' }, h('span', { className: 'meta' }, 'Wikipedia'), h('b', {}, ref.title),
    ref.figs.length > 0 && h('div', { className: 'figs' }, ref.figs.map((f) => figure(f, pick))),
    ref.text && h('p', {}, ref.text),
    h('p', { className: 'small' }, link('記事を読む', wiki.pageURL(ref.title)), `　文：CC BY-SA 4.0${pick ? '' : '。写真は押すと出典が開きます'}`));
}
// 場所の地図
function mapBox(geo, pick) {
  const c = h('canvas', { width: 1080, height: 720 });
  const where = h('b', {}, '地図');
  let at = 1;
  const wide = btn('広く見る', 'quiet', () => go(-1));
  const near = btn('近くを見る', 'quiet', () => go(1));
  const go = async (d) => {
    at += d;
    wide.disabled = at === 0;
    near.disabled = at === SPANS.length - 1;
    try {
      const name = await drawMap(c, geo, SPANS[at]);
      where.textContent = name ? `場所：${name}` : '場所';
      c.setAttribute('role', 'img');
      c.setAttribute('aria-label', `${name || '海上'}にある場所の地図`);
    } catch { box.remove(); }
  };
  const view = pick ? btn('', 'pick', async () => pick('map', await mapCover(geo, SPANS[at]))) : h('div', {});
  if (pick) view.dataset.key = 'map';
  view.append(c, pick ? badge() : '');
  const box = h('div', { className: 'box map' }, where, view,
    h('div', { className: 'acts three' }, wide, near, link('地図アプリ', `https://www.google.com/maps/search/?api=1&query=${geo.lat},${geo.lon}`, 'quiet')));
  go(0);
  return box;
}
const searchLinks = (word) => h('div', { className: 'acts' },
  link('図や写真を探す', `https://www.google.com/search?udm=2&q=${encodeURIComponent(word)}`, 'quiet'),
  link('解説サイトを探す', `https://www.google.com/search?q=${encodeURIComponent(`${word} とは`)}`, 'quiet'));

const SOUND = ['音楽', '動物', '海の生きもの', '昆虫・クモ', '乗り物', '行事・工芸・しきたり'];
// 記事を取ってきて項目に付ける。なければ null、通信できなければ例外
async function attachRef(id, title, chosen) {
  const get = () => items.find((x) => x.id === id);
  const ref = await wiki.article(title, { sound: SOUND.includes(get()?.cat) });
  const now = get();
  if (!now) return null;
  // 待っている間に書き直されていたら付けない
  if (ref && (chosen || now.wiki === title || now.ref?.title === title)) {
    const next = { ...now, ref, wiki: ref.title, noRef: false, ...(chosen ? { cover: '', coverOf: '', coverAuto: false } : {}) };
    await saveItem(next);
    const covered = await withMapCover(next);
    // 地図を描く間に書き換わっていたら、上書きしない
    if (covered !== next && get() === next) await saveItem(covered);
  } else if (!ref && !now.ref) await saveItem({ ...now, wiki: '' });
  return ref;
}

/* ---- 写真・地図・音をまとめて取り込む ---- */
const noRefYet = () => items.filter((i) => !i.noRef && (i.ref ? (i.ref.v || 1) < wiki.REF_VERSION : i.wiki));
let gathering = false;
const nap = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function gather() {
  if (gathering) { gathering = false; renderGather(); return; }
  gathering = true;
  const skip = new Set();
  let bad = 0;
  let failed = '';
  while (gathering) {
    const i = noRefYet().find((x) => !skip.has(x.id));
    if (!i) break;
    renderGather();
    try {
      // 取り直しで記事が見つからなくなったものは、次へ進む
      if (!await attachRef(i.id, i.ref?.title || i.wiki)) skip.add(i.id);
      bad = 0;
      // 取り込めた分から見られるようにする
      if (view === 'book' && bookView === 'list' && !openCat && !$('search').value && !$('sheet').open) renderBook();
      await nap(5000); // Wikipediaに負担をかけない間隔
    } catch {
      if (failed === i.id) skip.add(i.id);
      failed = i.id;
      if (++bad >= 4) { toast('Wikipediaにつながりにくいようです。時間をおいて続きから取り込めます。'); break; }
      await nap(20000 * bad);
    }
  }
  gathering = false;
  if (view === 'book') renderBook();
}
function renderGather() {
  const box = $('gather');
  if (!box) return;
  const n = noRefYet().length;
  box.replaceChildren(...(n ? [h('p', {}, gathering ? `取り込んでいます（あと${n}件）` : `写真・地図・音をまだ取り込んでいないものが${n}件あります。`,
    h('small', {}, gathering ? 'アプリを開いたままにしてください。途中でやめても続きから進みます。' : `無料です。${Math.max(1, Math.round(n / 8))}分ほどかかります。`)),
  btn(gathering ? '止める' : 'まとめて取り込む', 'quiet', gather)] : []));
  box.hidden = !n;
}

/* ---- 図鑑を地図と年表で見る ---- */
// 見どころを作り直すまでの間は、歴史の棚のものだけを年表に載せる
const lineOf = (i) => i.card?.line ?? (LINES.includes(catOf(i)) ? catOf(i) : '');
const withYear = (list) => list.filter((i) => i.card?.year && lineOf(i)).map((i) => ({ id: i.id, year: i.card.year, name: titleOf(i), what: i.card.yearWhat, cat: catOf(i), line: lineOf(i) }));
// 地図の分け方。大分類のほか、世界遺産と名所は独立させる
const SITES = '遺跡・世界遺産・名所';
const placeOf = (i) => (catOf(i) === SITES ? '世界遺産・名所' : groupOf(catOf(i)) || catOf(i));
let mapKind = '';
let mapShelf = '';
let timeLine = '';
const countBy = (list, key) => list.reduce((m, i) => m.set(key(i), (m.get(key(i)) || 0) + 1), new Map());
// 横に流せる1段の札。選んだものが見える位置へ寄せる
function chips(names, count, now, set, cls = '') {
  const row = h('div', { className: `chips ${cls}`, role: 'group', ariaLabel: '分野' }, names.map((n) => {
    const b = btn(n || 'すべて', '', () => { set(n); renderBook(); }, { ariaPressed: String(n === now) });
    b.append(h('small', {}, String(count(n))));
    return b;
  }));
  requestAnimationFrame(() => {
    const on = row.querySelector('[aria-pressed=true]');
    if (on) row.scrollLeft = on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
  });
  return row;
}

// 分野ごとの地図。一度に見せるのは1つの分野だけ
function mapPage(list) {
  const on = list.filter((i) => i.ref?.geo);
  if (openCat) return [bigMap(on)];
  const kinds = countBy(on, placeOf);
  const order = [...GROUPS.flatMap((g) => (g.name === '建築' ? ['世界遺産・名所', '建築'] : [g.name]))];
  const at = (k) => (order.includes(k) ? order.indexOf(k) : 99);
  const names = [...kinds.keys()].sort((a, b) => at(a) - at(b));
  if (!kinds.has(mapKind)) { mapKind = names.includes('地理') ? '地理' : names[0]; mapShelf = ''; }
  const inKind = on.filter((i) => placeOf(i) === mapKind);
  const shelves = countBy(inKind, catOf);
  if (!shelves.has(mapShelf)) mapShelf = '';
  return [
    chips(names, (n) => kinds.get(n), mapKind, (n) => { mapKind = n; mapShelf = ''; }),
    shelves.size > 1 && chips(['', ...shelves.keys()], (n) => (n ? shelves.get(n) : inKind.length), mapShelf, (n) => { mapShelf = n; }, 'sub'),
    bigMap(inKind.filter((i) => !mapShelf || catOf(i) === mapShelf)),
  ].filter(Boolean);
}
function viewSwitch(list) {
  const n = { map: list.filter((i) => i.ref?.geo).length, time: withYear(list).length };
  if (bookView !== 'list' && !n[bookView]) bookView = 'list';
  if (!n.map && !n.time) return '';
  return h('div', { className: 'views', role: 'group', ariaLabel: '見方' }, [['list', '一覧'], ['map', '地図'], ['time', '年表']].filter(([v]) => v === 'list' || n[v])
    .map(([v, label]) => btn(label, '', () => { bookView = v; renderBook(); }, { ariaPressed: String(bookView === v) })));
}

// 指で動かせる地図。印を押すと項目が開く
function bigMap(list) {
  const pins = list.filter((i) => i.ref?.geo).map((i) => ({ ...i.ref.geo, id: i.id, name: titleOf(i) }));
  const c = h('canvas', { width: 1080, height: 1200, role: 'img', ariaLabel: `${pins.length}件の場所の地図` });
  const at = fitPins(pins);
  let busy = false;
  const draw = () => {
    if (busy) return;
    busy = true;
    requestAnimationFrame(async () => { busy = false; await drawMap(c, at, at.span, { pins }).catch(() => {}); });
  };
  const zoom = (k) => { at.span = Math.max(4, Math.min(360, at.span * k)); draw(); };
  const hold = new Map();
  let moved = 0;
  const gap = () => { const [a, b] = [...hold.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  c.onpointerdown = (e) => { c.setPointerCapture(e.pointerId); if (!hold.size) moved = 0; hold.set(e.pointerId, { x: e.clientX, y: e.clientY }); };
  c.onpointermove = (e) => {
    const p = hold.get(e.pointerId);
    if (!p) return;
    const before = hold.size === 2 ? gap() : 0;
    const dx = e.clientX - p.x; const dy = e.clientY - p.y;
    hold.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved += Math.abs(dx) + Math.abs(dy);
    if (before) { zoom(before / Math.max(1, gap())); return; }
    const deg = at.span / c.clientWidth;
    at.lon = ((((at.lon - dx * deg) + 180) % 360) + 360) % 360 - 180;
    at.lat = Math.max(-75, Math.min(80, at.lat + dy * deg * Math.max(0.35, Math.cos((at.lat * Math.PI) / 180))));
    draw();
  };
  c.onpointercancel = (e) => hold.delete(e.pointerId);
  c.onpointerup = (e) => {
    hold.delete(e.pointerId);
    if (moved > 8 || hold.size) return;
    const box = c.getBoundingClientRect();
    const k = c.width / box.width;
    const [x, y] = [(e.clientX - box.x) * k, (e.clientY - box.y) * k];
    const near = pins.map((p) => { const [a, b] = project(c, at, at.span, p); return [Math.hypot(a - x, b - y), p]; }).sort((a, b) => a[0] - b[0])[0];
    if (near && near[0] < 24 * k) openItem(near[1].id);
  };
  draw();
  return h('div', { className: 'bigmap' }, c, h('div', { className: 'zoom' }, btn('＋', '', () => zoom(0.55), { ariaLabel: '近くを見る' }), btn('−', '', () => zoom(1.8), { ariaLabel: '広く見る' })),
    h('p', { className: 'small' }, `${pins.length}件。指で動かせます。印を押すと開きます。`));
}

function bigTime(list) {
  const all = withYear(list);
  const n = countBy(all, (x) => x.line);
  const names = LINES.filter((l) => n.has(l));
  const line = n.has(timeLine) ? timeLine : names[0];
  const item = (x) => {
    if (!x.id) return h('li', { className: 'mark' }, h('span', { className: 'yr' }, yearText(x.year)), h('span', {}, x.name));
    const src = thumbOf(items.find((i) => i.id === x.id));
    return tint(h('li', {}, h('span', { className: 'yr' }, yearText(x.year), x.what && h('small', {}, x.what)), h('button', { type: 'button', className: 'mine', onclick: () => openItem(x.id) }, x.name, src && photo(src, 'mini'))), x.cat);
  };
  return h('div', { className: 'bigtime' },
    names.length > 1 && chips(names, (l) => n.get(l), line, (l) => { timeLine = l; }),
    chronicle(line, all).flatMap((a) => [h('h3', {}, a.name, h('small', {}, a.span)), h('ol', { className: 'time' }, a.list.map(item))]),
    h('p', { className: 'small' }, `色付きが図鑑の知識${/史/.test(line) ? '、灰色は目印の出来事' : ''}です。年はAIがまとめたものです。`));
}

// 図鑑の1件に付ける記事。一度取ったものは端末に残す
function itemArticle(id) {
  const box = h('div');
  const get = () => items.find((x) => x.id === id);
  const choose = async () => {
    box.replaceChildren(h('p', { className: 'small' }, '記事を探しています…'));
    try {
      const word = titleOf(get());
      const list = await wiki.candidates(word);
      box.replaceChildren(h('div', { className: 'box' }, h('b', {}, list.length ? 'どの記事を載せますか' : '合いそうな記事がありませんでした'),
        h('div', { className: 'acts' }, list.map((t) => btn(t, 'quiet', () => load(t, true))),
          btn('載せない', 'text', async () => { await saveItem({ ...get(), ref: null, wiki: '', noRef: true, cover: '', coverOf: '', coverAuto: false }); draw(); }))), searchLinks(word));
    } catch { draw('記事を探せませんでした。通信状況を確認してください。'); }
  };
  // タップしたものを表紙にする。もう一度タップすると元に戻る
  const mark = () => {
    const i = get();
    const key = i.coverOf || (i.ref?.figs.find((f) => f.lead) || i.ref?.figs[0])?.src;
    box.querySelectorAll('.pick').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.key === key)));
  };
  const pick = async (key, src) => {
    const i = get();
    const off = i.coverOf === key && !i.coverAuto;
    await saveItem({ ...i, cover: off ? '' : src, coverOf: off ? '' : key, coverAuto: false });
    mark();
    toast(off ? '表紙を元に戻しました' : '表紙にしました');
  };
  const draw = (msg) => {
    const i = get();
    if (!i) return;
    const change = btn(i.ref ? '別の記事にする' : '記事を探して載せる', 'text', choose);
    box.replaceChildren(...[i.ref?.geo && mapBox(i.ref.geo, pick), i.ref && articleBox(i.ref, pick),
      i.ref && (i.ref.geo || i.ref.figs.length > 0) && h('p', { className: 'small' }, '写真や地図をタップすると、一覧の表紙になります。'), msg && h('p', { className: 'small' }, msg), searchLinks(titleOf(i)), change].filter(Boolean));
    mark();
  };
  const load = async (title, chosen, quietly) => {
    if (!quietly) box.replaceChildren(h('p', { className: 'small' }, '写真と記事を読み込んでいます…'));
    try {
      const ref = await attachRef(id, title, chosen);
      if (!ref && quietly) return;
      // 音が見つかったら、上の見どころにも出す
      if (ref?.sounds?.length && box.isConnected && $('sheet').open && !$('sheet').querySelector('audio')) { openItem(id); return; }
      draw(chosen && !ref ? 'この記事は載せられませんでした。' : '');
    } catch { if (!quietly) draw('写真と記事を読み込めませんでした。通信状況を確認してください。'); }
  };
  const i = get();
  if (!i.ref && i.wiki && !i.noRef && navigator.onLine) load(i.wiki);
  else {
    draw();
    // 前に取った記事に地図の情報がなければ、静かに取り直す
    if (i.ref && (i.ref.v || 1) < wiki.REF_VERSION && navigator.onLine) load(i.ref.title, false, true);
  }
  return box;
}

// クイズの答えに付ける記事
function quizArticle(q) {
  const box = h('div');
  const put = () => q.ref && box.replaceChildren(...[q.ref.geo && mapBox(q.ref.geo), articleBox(q.ref)].filter(Boolean));
  if (q.ref) put();
  else if (q.wiki && navigator.onLine) wiki.article(q.wiki).then((ref) => { q.ref = ref; if (!ref) q.wiki = ''; put(); }).catch(() => {});
  return box;
}

function openItem(id) {
  const i = items.find((x) => x.id === id);
  if (!i) return;
  saveItem({ ...i, seenAt: Date.now() });
  const related = h('div');
  const digBtn = btn(i.more ? 'もう一度聞く' : 'もっと知る', 'quiet', async () => {
    if (!needKey()) return;
    digBtn.disabled = true;
    digBtn.textContent = '調べています…';
    try {
      const r = await ai.dig({ term: i.term, note: i.note, cat: i.cat, gloss: i.gloss }, knownTerms());
      const now = items.find((x) => x.id === id);
      if (now) await saveItem({ ...now, more: r.more });
      more.replaceChildren(aiBox('もっと知る', r.more));
      related.replaceChildren(h('h2', {}, '次に気になりそうなこと'), ...r.related.map((x) => {
        const add = btn('図鑑に入れる', 'quiet', async () => {
          add.disabled = true;
          add.textContent = '入れました';
          await saveItem(newItem({ term: x.term, gloss: x.gloss, cat: shelfOf(x.cat), wiki: x.wiki, sv: SHELF_VERSION, source: 'ai', ai: 'done' }));
          render();
          enrichAll();
        });
        return h('div', { className: 'box' }, h('b', {}, x.term), h('p', {}, x.gloss), h('div', { className: 'acts' }, add));
      }));
    } catch (e) { toast(e.message); }
    digBtn.disabled = false;
    digBtn.textContent = 'もう一度聞く';
  });
  const more = h('div', {}, i.more && aiBox('もっと知る', i.more));
  tint($('sheet'), catOf(i));
  const mine = i.source !== 'ai' && i.title && i.title !== i.term ? [i.term, i.note].filter(Boolean).join('\n') : i.note;
  sheet(titleOf(i),
    h('p', { className: 'small crumb' }, [catOf(i), i.sub].filter(Boolean).join('・'), i.source === 'ai' ? '・AIが教えてくれた知識' : ''),
    i.gloss && aiBox(i.unsure ? '自信なし。確かめてください' : '説明', i.gloss),
    h('div', {}, looks(i, titleOf(i), withYear(items).filter((x) => x.id !== id), openItem)),
    itemArticle(id),
    i.from && h('div', { className: 'box' }, h('span', { className: 'meta' }, '出会ったクイズ'), h('p', {}, i.from.q), h('p', {}, `答え：${i.from.a}`)),
    mine && h('div', { className: 'box' }, h('span', { className: 'meta' }, '自分が書いたメモ'), h('p', {}, mine)),
    i.check && h('div', { className: 'box warn' }, h('span', { className: 'tag' }, 'AI'), '確かめてみては', h('p', {}, i.check),
      h('div', { className: 'acts' }, btn('この指摘を消す', 'quiet', async () => {
        await saveItem({ ...items.find((x) => x.id === id), check: '' });
        openItem(id);
      }))),
    more, related,
    h('div', { className: 'acts' }, digBtn, btn('編集', 'quiet', () => editItem(id))));
}
const aiBox = (label, text) => h('div', { className: 'box' }, h('span', { className: 'tag' }, 'AI'), label, h('p', {}, text));

function editItem(id) {
  const i = items.find((x) => x.id === id);
  const term = h('input', { value: i.term });
  const note = h('textarea', { rows: 4, value: i.note });
  const cat = h('input', { value: i.cat });
  cat.setAttribute('list', 'cats');
  let sure = false;
  const rm = btn('削除', 'text', async () => {
    if (!sure) { sure = true; rm.textContent = '本当に削除する'; return; }
    items = items.filter((x) => x.id !== id);
    await db.del('items', id);
    $('sheet').close();
    render();
    toast('削除しました');
  });
  sheet('編集',
    h('label', {}, '言葉', term), h('label', {}, '自分の説明', note), h('label', {}, '分野', cat),
    h('datalist', { id: 'cats' }, [...new Set([...SHELVES, ...items.map((x) => x.cat).filter(Boolean)])].map((c) => h('option', { value: c }))),
    btn('保存', 'primary', async () => {
      const t = term.value.trim();
      if (!t) return toast('言葉を入れてください');
      const now = items.find((x) => x.id === id);
      const changed = t !== now.term || note.value.trim() !== now.note;
      const newCat = cat.value.trim();
      const next = { ...now, catFixed: newCat ? now.catFixed || newCat !== now.cat : false, term: t, note: note.value.trim(), cat: newCat };
      // 内容が変わったら、AIの解説は作り直す
      if (changed || !next.cat) Object.assign(next, { ai: 'todo', tries: 0 }, changed && { title: '', gloss: '', check: '', more: '', unsure: false, wiki: '', ref: null, cover: '', coverOf: '', coverAuto: false, noRef: false, from: undefined });
      if (changed || next.cat !== now.cat) Object.assign(next, { card: null, cv: 0, cardTries: 0 });
      await saveItem(next);
      render();
      openItem(id);
      enrichAll();
    }),
    h('div', { className: 'acts' }, rm));
}

/* ---- クイズ ---- */
const knownTerms = () => shuffle(items).slice(0, 120).map(titleOf);
let current = null;
let revealed = false;
let quizError = '';

const canRecall = (i) => i.note.length >= 8 && !i.note.includes(i.term) && i.term.length <= 20;
function localRecall() {
  const pool = items.filter((i) => canRecall(i) && i.id !== current?.itemId);
  const [i] = pickRecall(pool, 1);
  return i && {
    id: crypto.randomUUID(), kind: 'recall', cat: i.cat, q: `これは何のこと？\n「${i.note}」`, a: i.term, explain: i.gloss, itemId: i.id, local: true,
  };
}

const waiting = () => quiz.filter((q) => q.state === 'wait' && (mode === MIX || formatOf(q).id === mode));
// 選択肢の並び。並べ替えの問題で、最初から正しい順にならないようにする
function mixUp(list) {
  let r = shuffle(list);
  while (r.join() === list.join()) r = shuffle(list);
  return r;
}

// 写真の問題には写真を付ける。答えの記事に代表写真がないものは出さない
async function withPhoto(q) {
  const plain = (t) => t.replace(/[（(].*?[)）]|[\s・=＝]/g, '');
  let ref = await wiki.article(q.a).catch(() => null);
  if (!ref?.photo && q.wiki && q.wiki !== q.a) {
    const other = await wiki.article(q.wiki).catch(() => null);
    // 別のものの写真を出さないよう、記事名が答えと重なるときだけ使う
    if (other && (plain(other.title).includes(plain(q.a)) || plain(q.a).includes(plain(other.title)))) ref = other;
  }
  return ref?.photo ? { ...q, ref, photo: ref.photo, wiki: ref.title } : null;
}
// Wikipediaは続けて頼むと断られるので、写真だけは1件ずつ順番に探す
let photoTurn = Promise.resolve();
const queuePhoto = (q) => (photoTurn = photoTurn.then(() => withPhoto(q)));

/* 1問を1件の仕事として同時に頼み、できたものから出す。手元が減る前に次を頼んでおく */
const KEEP = 5; // 手元がこの数以下になったら
const ORDER = 4; // この数だけ頼む
const GIVE_UP = 4; // 続けてこの数だめなら、いったん止める
const jobs = new Set();
const tried = new Set();
let dry = 0;
let lastError = '';
const busy = () => [...jobs].filter((j) => mode === MIX || j.fmt === mode);
const freshStart = () => { quizError = ''; dry = 0; tried.clear(); };

async function stockUp() {
  if (!hasKey || !navigator.onLine || document.hidden || dry >= GIVE_UP) return;
  const mine = busy().length;
  const live = [...quiz, ...jobs];
  const recent = live.filter((q) => q.kind !== 'recall').slice(-40).map((q) => q.cat);
  const fmts = live.slice(-40).map((q) => formatOf(q).id);
  if (mine <= 2 && waiting().length + mine <= KEEP) {
    buildPlan(items, { recent, fmts, mode, size: ORDER }).forEach(startJob);
    return;
  }
  // 手が空いていたら、形式を切り替えてもすぐ出せるよう、まだない形式を1問ずつ用意する
  if (jobs.size || ((await db.getKV('model')) || ai.DEFAULT_MODEL) !== ai.DEFAULT_MODEL || jobs.size) return;
  FORMATS.filter((f) => !tried.has(f.id) && !quiz.some((q) => q.state === 'wait' && formatOf(q).id === f.id)).slice(0, 3).forEach((f) => {
    tried.add(f.id);
    buildPlan([], { recent, fmts, mode: f.id, size: 1 }).forEach(startJob);
  });
}

async function startJob(plan) {
  const job = { fmt: plan.fmt, cat: plan.cat, kind: plan.kind, at: Date.now(), ctl: new AbortController(), state: {} };
  jobs.add(job);
  const { signal } = job.ctl;
  try {
    const { id, ...p } = plan;
    const rated = (r) => quiz.filter((q) => q.rate === r).slice(-15).map((q) => q.q);
    const [made] = await ai.makeQuiz({
      request: (await db.getKV('wish')) || '',
      plan: [p],
      knownTerms: knownTerms(),
      asked: quiz.slice(-80).map((q) => (keyOf(q) === q.a ? q.a : q.term || q.q)),
      liked: rated('good'),
      disliked: rated('bad'),
    }, signal, job.state);
    const again = () => made.kind !== 'recall' && quiz.some((q) => keyOf(q) === keyOf(made));
    const none = () => { throw new Error('良い問題が残りませんでした。もう一度お試しください。'); };
    // 頼んだ形式と違うものを受け取ると、その形式が足りないまま頼み続けてしまう
    if (made.fmt !== plan.fmt || again()) none();
    const [[ok], pic] = await Promise.all([ai.checkQuiz([made], signal, job.state), isPhoto(made) ? queuePhoto(made) : made]);
    if (signal.aborted) throw new Error('中断しました。');
    if (!ok || !pic || again()) none();
    const { planIndex, ...x } = { ...pic, unchecked: ok.unchecked };
    const q = {
      ...x, show: x.fmt === 'tf' ? x.options : x.options.length && x.fmt !== 'hints' ? mixUp(x.options) : undefined,
      cat: exactShelf(x.cat) || plan.cat || '', id: crypto.randomUUID(), at: Date.now(), state: 'wait', itemId: x.kind === 'recall' ? id : undefined,
    };
    quiz.push(q);
    dry = 0;
    await db.put('quiz', q);
  } catch (e) {
    if (!signal.aborted) {
      console.warn(e);
      dry++;
      lastError = e?.message || '問題を用意できませんでした。もう一度お試しください。';
    }
  }
  jobs.delete(job);
  if (dry >= GIVE_UP && !busy().length) quizError = lastError;
  if (view === 'quiz' && !current) nextQuiz();
  else stockUp();
}

// iPhoneは画面を離れると通信を止めるので、戻ってもしばらく届かなければ頼み直す
let hiddenAt = 0;
function resumeQuiz() {
  const old = [...jobs];
  if (!old.length) return stockUp();
  if (!hiddenAt || Date.now() - hiddenAt < 15000) return;
  setTimeout(() => { if (!document.hidden) old.forEach((j) => jobs.has(j) && j.ctl.abort()); }, 5000);
}

// 待っている間、どの段階かを見せる
function waitText() {
  const list = busy();
  if (!list.length) return '';
  const step = list.some((j) => j.state.label === '事実確認') ? '事実確認' : '問題作り';
  return `${list.length}問を同時に用意しています・${step}・${Math.round((Date.now() - Math.min(...list.map((j) => j.at))) / 1000)}秒`;
}
setInterval(() => { const e = $('quiz-wait'); if (e) e.textContent = waitText(); }, 1000);

function nextQuiz() {
  const last = current?.fmt;
  revealed = false;
  play = { shown: 1, zoom: 0, order: [] };
  if (hasKey) {
    const wait = waiting();
    // 同じ形式が続かないように選ぶ
    current = wait.find((q) => mode !== MIX || q.fmt !== last) || wait[0] || null;
    stockUp();
    // 次の写真は先に読み込んでおく
    wait.filter((q) => q !== current && q.photo).slice(0, 2).forEach((q) => { Object.assign(new Image(), { referrerPolicy: 'no-referrer', src: q.photo }); });
    if (!current && (quizError || !navigator.onLine)) current = localRecall() || null;
  } else {
    // 見本とメモからの出題を交互に
    const left = STARTER.filter((s) => !quiz.some((q) => q.q === s.q));
    const recall = current?.kind === 'recall' ? null : localRecall();
    current = recall || (left[0] && { ...left[0], id: crypto.randomUUID() }) || localRecall() || null;
  }
  renderQuiz();
}

async function finish(result) {
  const q = current;
  const i = items.find((x) => x.id === q.itemId);
  if (i && q.kind === 'recall') {
    await saveItem({ ...i, seenAt: Date.now(), forgot: result === 'forgot', knew: result === 'knew' ? (i.knew || 0) + 1 : 0 });
  }
  if (!q.local) {
    const done = { ...q, state: 'done', at: Date.now() };
    const at = quiz.findIndex((x) => x.id === q.id);
    if (at < 0) quiz.push(done);
    else { quiz.splice(at, 1); quiz.push(done); }
    await db.put('quiz', done);
  }
  freshStart();
  nextQuiz();
  scrollTo(0, 0);
}

/* ---- クイズの画面 ---- */
let play = {};
let shownId = null;
const KIND = { new: '', recall: '前に書いたメモから', link: 'メモとメモのつながり' };

function renderModes() {
  $('modes').hidden = !hasKey;
  $('modes').replaceChildren(...[{ id: MIX, name: 'おまかせ' }, ...FORMATS].map((f) => btn(f.name, 'chip', () => setMode(f.id), { ariaPressed: String(mode === f.id) })));
  $('modes').querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}
async function setMode(id) {
  if (id === mode) return;
  mode = id;
  await db.setKV('mode', id);
  freshStart();
  current = null;
  renderModes();
  nextQuiz();
}

function answer(pick, ok) {
  play.pick = pick;
  play.ok = ok;
  revealed = true;
  renderQuiz();
}

// 写真。ズームアップは寄った状態から、押すたびに引いていく
const ZOOM = [7, 4, 2.2, 1];
function photoView(q) {
  const big = h('img', { src: q.photo, alt: revealed ? q.a : '問題の写真', referrerPolicy: 'no-referrer' });
  const say = h('p', { className: 'small', hidden: true }, '写真を表示できませんでした。「次へ」で別の問題に進めます。');
  big.onerror = () => { big.hidden = true; say.hidden = false; };
  const box = h('div', { className: 'photo' }, big, say);
  if (q.fmt === 'zoom' && !revealed) {
    const set = () => { big.style.transform = `scale(${ZOOM[play.zoom]})`; };
    const out = btn('引いて見る', 'pill', () => {
      play.zoom++;
      set();
      out.hidden = play.zoom >= ZOOM.length - 1;
    });
    out.hidden = play.zoom >= ZOOM.length - 1;
    set();
    box.append(out);
  }
  return box;
}

function optionList(q) {
  return h('div', { className: q.fmt === 'tf' ? 'opts two' : 'opts' }, q.show.map((o) => {
    const mark = revealed && (o === q.a ? 'right' : o === play.pick ? 'wrong' : 'rest');
    return btn('', `opt ${mark || ''}`, () => answer(o, o === q.a), { disabled: revealed });
  }).map((b, n) => {
    b.append(h('span', {}, q.show[n]), revealed && q.show[n] === q.a ? h('i', {}, '正解') : revealed && q.show[n] === play.pick ? h('i', {}, '選んだ答え') : '');
    return b;
  }));
}

// 押した順に番号が付く。もう一度押すと外れる
function orderList(q) {
  if (revealed) return h('ol', { className: 'steps' }, q.options.map((o) => h('li', {}, o)));
  return h('div', { className: 'opts' }, q.show.map((o) => {
    const at = play.order.indexOf(o);
    const b = btn('', `opt${at < 0 ? '' : ' on'}`, () => {
      play.order = at < 0 ? [...play.order, o] : play.order.filter((x) => x !== o);
      if (play.order.length === q.options.length) answer(play.order.join(' → '), play.order.join() === q.options.join());
      else renderQuiz();
    }, { ariaLabel: at < 0 ? o : `${at + 1}番目 ${o}` });
    b.append(h('em', {}, at < 0 ? '' : String(at + 1)), h('span', {}, o));
    return b;
  }));
}

function renderQuiz() {
  const box = $('quiz');
  const q = current;
  const loading = busy().length > 0;
  if (!q) {
    shownId = null;
    const msg = loading ? '面白そうな問題を探しています'
      : quizError || (hasKey ? '今は出せる問題がありません。' : '見本はここまでです。設定でAPIキーを入れると、新しい問題が出続けます。');
    const card = h('div', { className: `q blank${loading ? ' busy' : ''}` },
      h('p', { className: 'ask' }, msg),
      loading && h('p', { id: 'quiz-wait', className: 'kind' }, waitText()),
      loading && h('div', { className: 'foot' },
        items.some(canRecall) && btn('待つ間、メモから1問', 'primary', () => { current = localRecall() || null; revealed = false; play = { shown: 1, zoom: 0, order: [] }; renderQuiz(); }),
        btn('やり直す', 'ghost', () => { freshStart(); busy().forEach((j) => j.ctl.abort()); })),
      !loading && h('div', { className: 'foot' }, hasKey ? btn('もう一度探す', 'primary', () => { freshStart(); nextQuiz(); }) : btn('設定を開く', 'primary', openSettings)));
    box.replaceChildren(card);
    return;
  }
  const foot = h('div', { className: 'foot' });
  const card = h('div', { className: `q f-${formatOf(q).id}${shownId === q.id ? '' : ' enter'}` },
    q.local && quizError && h('p', { className: 'small' }, `新しい問題を用意できませんでした。${quizError}`),
    h('p', { className: 'kind' }, h('b', {}, formatOf(q).name), [q.cat, KIND[q.kind], q.sample && '見本', q.unchecked && '事実確認なし'].filter(Boolean).join('・')),
    isPhoto(q) && photoView(q),
    h('p', { className: 'ask note' }, q.q));
  tint(card, q.cat);
  shownId = q.id;

  if (q.fmt === 'hints') {
    const n = revealed ? q.options.length : play.shown;
    card.append(h('ol', { className: 'hints' }, q.options.slice(0, n).map((o) => h('li', {}, o))));
  }
  if (!revealed) {
    if (hasOptions(q)) card.append(optionList(q));
    if (q.fmt === 'order') card.append(h('p', { className: 'small' }, '順番に押してください'), orderList(q));
    if (q.fmt === 'hints' && play.shown < q.options.length) foot.append(btn(`次のヒント（あと${q.options.length - play.shown}つ）`, 'ghost', () => { play.shown++; renderQuiz(); }));
    const open = () => { revealed = true; renderQuiz(); };
    foot.append(hasOptions(q) || q.fmt === 'order' ? btn('わからない', 'ghost', open) : btn('答えを見る', 'primary', open));
  } else {
    const verdict = play.ok === true ? '正解！' : play.ok === false ? '残念' : '答え';
    card.append(h('div', { className: 'ans', role: 'status' }, h('p', { className: `verdict ${play.ok === true ? 'yes' : ''}` }, verdict),
      q.fmt === 'order' ? orderList(q) : h('strong', {}, q.a),
      play.ok === false && q.fmt !== 'odd' && q.fmt !== 'tf' && h('p', { className: 'small' }, `あなたの答え：${play.pick}`),
      q.explain && h('p', {}, q.explain)));
    if (q.fmt === 'odd') card.append(optionList(q));
    if (q.kind === 'recall') {
      if (play.ok != null) foot.append(btn('次へ', 'primary', () => finish(play.ok ? 'knew' : 'forgot')));
      else foot.append(h('div', { className: 'pair' }, btn('忘れてた', 'ghost', () => finish('forgot')), btn('覚えてた', 'primary', () => finish('knew'))));
    } else {
      const rate = (r, label) => btn(label, 'ghost', () => { q.rate = q.rate === r ? '' : r; renderQuiz(); }, { ariaPressed: String(q.rate === r) });
      const kept = items.some((i) => i.id === q.keptId);
      foot.append(btn('次へ', 'primary', () => finish()),
        btn(kept ? '図鑑に入れました' : '図鑑に入れる', 'ghost', async () => {
          const it = newItem({ term: q.term || q.a, gloss: q.gloss || q.explain, cat: shelfOf(q.cat) || q.cat, wiki: q.wiki || '', ref: q.ref || null,
            from: { q: isPhoto(q) ? `（写真を見て）${q.q}` : q.q, a: q.a }, sv: q.gloss ? SHELF_VERSION : 1, source: 'ai', ai: 'done' });
          q.keptId = it.id;
          await saveItem(it);
          const covered = await withMapCover(it);
          if (covered !== it && items.includes(it)) await saveItem(covered);
          render();
          enrichAll();
        }, { disabled: kept }),
        h('div', { className: 'pair' }, rate('good', '面白い'), rate('bad', 'いまいち')));
    }
  }
  card.append(foot);
  box.replaceChildren(card, ...(revealed ? [quizArticle(q)] : []));
}

/* ---- 設定 ---- */
function needKey() {
  if (!hasKey) toast('設定でAPIキーを入れると使えます');
  return hasKey;
}

async function openSettings() {
  const [key, model, wish, usage] = await Promise.all(['apiKey', 'model', 'wish', 'usage'].map(db.getKV));
  const keyIn = h('input', { type: 'password', value: key || '', placeholder: 'sk-ant-…', autocomplete: 'off' });
  const sel = h('select', {}, Object.entries(ai.MODELS).map(([v, m]) => h('option', { value: v }, m.label)));
  sel.value = model || ai.DEFAULT_MODEL;
  const wishIn = h('textarea', { rows: 3, value: wish || '', placeholder: '例：映画の話を多めに。スポーツは野球が好き。' });
  const saveBtn = btn('保存して確認', 'primary', async () => {
    await Promise.all([db.setKV('apiKey', keyIn.value.trim()), db.setKV('model', sel.value), db.setKV('wish', wishIn.value.trim())]);
    hasKey = !!keyIn.value.trim();
    if (!hasKey) { status(''); return toast('保存しました'); }
    saveBtn.disabled = true;
    saveBtn.textContent = '確認中…';
    try {
      await ai.testKey();
      toast('AIにつながりました');
      freshStart();
      current = null;
      enrichAll();
    } catch (e) { toast(e.message); }
    saveBtn.disabled = false;
    saveBtn.textContent = '保存して確認';
  });

  const paste = h('textarea', { rows: 5, placeholder: 'メモ帳の中身をそのまま貼り付け' });
  const result = h('p', { id: 'import-result', role: 'status' });
  // iPhoneでは形式を絞ると .md が選べないことがあるので、絞らずに中身で判断する
  const pick = (fn, say) => h('input', { type: 'file', onchange: async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    say('読み込んでいます…');
    try { await fn(await readText(f)); } catch (err) { say(err.message); }
    e.target.value = '';
  } });
  const say = (t) => { result.textContent = t; };
  const doImport = async (t) => {
    const r = await addMemo(t);
    paste.value = '';
    if (r.added) say(`${r.added}件を取り込みました。${r.skipped ? `重複していた${r.skipped}件は除きました。` : ''}${hasKey ? 'AIが順番に整理していきます。' : ''}`);
    else say(r.skipped ? `${r.skipped}件すべて、もう取り込み済みです。図鑑で見られます。` : 'メモが見つかりませんでした。ファイルの中身を確認してください。');
  };

  sheet('設定',
    h('div', { className: 'box' }, h('b', {}, 'AI'),
      h('label', {}, 'Claude APIキー', keyIn),
      h('p', { className: 'small' }, 'この端末の中だけに保存され、AIへの接続にだけ使います。'),
      h('p', { className: 'small' }, '写真と記事はWikipediaから無料で取ります。そのとき、記事名だけをWikipediaに送ります。'),
      h('label', {}, 'モデル', sel),
      h('label', {}, 'クイズへの要望', wishIn), saveBtn,
      h('p', { className: 'small' }, `これまでの利用：${usage?.calls || 0}回、約${(usage?.usd || 0).toFixed(3)}ドル（概算）`)),
    h('div', { className: 'box' }, h('b', {}, '今あるメモを取り込む'),
      h('label', {}, '貼り付け', paste),
      btn('取り込む', 'primary', () => (paste.value.trim() ? doImport(paste.value) : toast('メモを貼り付けてください'))),
      h('label', {}, 'またはファイル（.md / .txt）', pick(doImport, say)), result),
    h('div', { className: 'box' }, h('b', {}, 'バックアップ'),
      h('p', { className: 'small' }, 'メモはこの端末の中だけにあります。アプリを消すと一緒に消えるので、ときどき書き出してください。APIキーは含みません。'),
      btn('書き出す', 'primary', exportData),
      h('label', {}, 'バックアップから戻す', pick(importData, toast)),
    h('p', { className: 'small' }, `バージョン ${VERSION}`)));
}

async function exportData() {
  const name = `hikidashi-${new Date().toLocaleDateString('sv')}.json`;
  const file = new File([JSON.stringify({ app: 'hikidashi', v: 1, items, quiz, wish: (await db.getKV('wish')) || '' })], name, { type: 'application/json' });
  try {
    if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer:coarse)').matches) {
      await navigator.share({ files: [file] });
    } else {
      const a = h('a', { href: URL.createObjectURL(file), download: name });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
    }
  } catch (e) { if (e.name !== 'AbortError') toast('書き出せませんでした'); }
}

async function importData(text) {
  try {
    const d = JSON.parse(text);
    if (d.app !== 'hikidashi' || !Array.isArray(d.items)) throw 0;
    const good = d.items.filter((i) => i && typeof i.id === 'string' && typeof i.term === 'string').map((i) => newItem(i));
    await db.putAll('items', good);
    await db.putAll('quiz', (d.quiz || []).filter((q) => typeof q?.id === 'string'));
    if (d.wish) await db.setKV('wish', d.wish);
    await load();
    render();
    enrichAll();
    toast(`${good.length}件を戻しました`);
  } catch { toast('このファイルは読み込めませんでした'); }
}

/* ---- 起動 ---- */
function render() {
  if (view === 'write') renderWrite();
  if (view === 'book') renderBook(false);
  if (view === 'quiz') renderQuiz();
}
function show(v) {
  if (v === view && v === 'book') { openCat = null; bookView = 'list'; $('search').value = ''; }
  view = v;
  for (const n of ['write', 'book', 'quiz']) $(`v-${n}`).hidden = n !== v;
  document.querySelectorAll('nav button').forEach((b) => (b.dataset.v === v ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  $('title').textContent = { write: '書く', book: '図鑑', quiz: 'クイズ' }[v];
  if (v === 'quiz') renderModes();
  if (v === 'quiz' && !current) nextQuiz();
  else render();
  scrollTo(0, 0);
}
async function load() {
  [items, quiz] = await Promise.all([db.all('items'), db.all('quiz')]);
  quiz.sort((a, b) => a.at - b.at);
  seq = Math.max(0, ...items.map((i) => (i.seq || 0) + 1));
  hasKey = !!(await db.getKV('apiKey'));
  mode = (await db.getKV('mode')) || MIX;
  if (mode !== MIX && !FORMATS.some((f) => f.id === mode)) mode = MIX;
}

const DRAFT = 'hikidashi-draft';
$('memo').value = localStorage.getItem(DRAFT) || '';
$('memo').addEventListener('input', () => localStorage.setItem(DRAFT, $('memo').value));
$('write').addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = $('memo').value;
  if (!text.trim()) return;
  const r = await addMemo(text);
  $('memo').value = '';
  localStorage.removeItem(DRAFT);
  toast(r.added ? 'しまいました' : 'もう入っています');
});
$('search').addEventListener('input', () => renderBook());
$('gear').addEventListener('click', openSettings);
$('sheet').addEventListener('click', (e) => { if (e.target === $('sheet')) $('sheet').close(); });
$('sheet').addEventListener('close', () => { window.speechSynthesis?.cancel(); document.querySelectorAll('audio').forEach((a) => a.pause()); if (view === 'quiz') renderModes(); if (view === 'quiz' && !current) nextQuiz(); else render(); });
document.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => show(b.dataset.v)));
addEventListener('online', () => { enrichAll(); stockUp(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  resumeQuiz();
  enrichAll();
});

await load();
show('write');
enrichAll();
// クイズを開く前から用意しておく。新しい版への切り替えが先に済むよう、少し待つ
setTimeout(stockUp, 4000);
// 新しい版が届いたら、書きかけや開いている画面がないときだけ切り替える
const hadWorker = !!navigator.serviceWorker?.controller;
navigator.serviceWorker?.addEventListener('controllerchange', () => {
  if (hadWorker && !enriching && !jobs.size && !gathering && !$('sheet').open) location.reload();
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.warn);
