// 分野ごとの見せ方。図鑑の1件に付ける部品
import { h, btn } from './dom.js';
import { drawMap, viewOf } from './map.js';
import { around, eraOf, yearText } from './timeline.js';
import { sizeRef, sizeText } from './card.js';
import { groupOf } from './shelf.js';

const AI = () => h('span', { className: 'tag' }, 'AI');

const factsBox = (c) => c.facts.length > 0 && h('dl', { className: 'facts' }, c.facts.map((f) => h('div', {}, h('dt', {}, f.k), h('dd', {}, f.v))));

// 言葉：縦書きで見せ、読み上げる
function wordBox(c, title) {
  if (!c.reading && !c.example) return null;
  const say = btn('読み上げる', 'quiet', () => {
    speechSynthesis.cancel();
    for (const t of [c.reading || title, c.example].filter(Boolean)) {
      const u = new SpeechSynthesisUtterance(t);
      u.lang = 'ja-JP';
      u.rate = 0.9;
      speechSynthesis.speak(u);
    }
  });
  return h('div', { className: 'box word' },
    h('div', { className: 'tate' }, h('strong', {}, title), c.reading && h('span', {}, c.reading)),
    h('div', { className: 'side' }, c.example && h('p', {}, AI(), '使い方'), c.example && h('p', { className: 'ex' }, `「${c.example.replace(/^「|」$/g, '')}」`),
      'speechSynthesis' in window && say));
}

function soundBox(ref) {
  if (!ref?.sounds?.length) return null;
  const list = ref.sounds.map((s) => h('div', { className: 'sound' },
    h('audio', { src: s.src, controls: true, preload: 'none', title: s.name }),
    h('p', { className: 'small' }, s.name, '　', h('a', { href: s.page, target: '_blank', rel: 'noopener noreferrer', className: 'link' }, '出典'))));
  return h('div', { className: 'box' }, h('b', {}, '音を聴く'), list);
}

// 大きさ比べ。高さなら縦、長さなら横に棒が伸びる
function sizeBox(c, title) {
  if (!c.sizeCm) return null;
  const ref = sizeRef(c.sizeCm);
  const max = Math.max(ref.cm, c.sizeCm);
  const tall = /高|標/.test(c.sizeWhat);
  const bar = (name, cm, cls) => {
    const b = h('i', { className: cls });
    b.style.setProperty('--r', Math.max(0.015, cm / max));
    return h('div', {}, h('span', {}, name, h('em', {}, sizeText(cm))), b);
  };
  const times = c.sizeCm / ref.cm;
  const say = times >= 1.3 ? `${ref.name}のおよそ${times >= 10 ? Math.round(times) : Math.round(times * 10) / 10}倍` : times <= 0.75 ? `${ref.name}のおよそ${Math.max(1, Math.round(times * 100))}%` : `${ref.name}と同じくらい`;
  return h('div', { className: 'box' }, h('b', {}, `${c.sizeWhat} ${sizeText(c.sizeCm)}`), h('p', { className: 'small' }, AI(), say),
    h('div', { className: `sizes${tall ? ' tall' : ''}` }, bar(title, c.sizeCm, 'me'), bar(ref.name, ref.cm, '')));
}

// 年表。図鑑の仲間は押すと開く
function timeBox(c, title, mine, open) {
  // 年表で語るものだけに付ける。並べるのも同じ流れの知識だけ
  if (!c.year || !c.line) return null;
  const { before, after } = around(c.year, mine.filter((x) => x.line === c.line));
  const gap = (y) => (Math.abs(y - c.year) ? `${Math.abs(y - c.year)}年${y < c.year ? '前' : '後'}` : '同じ年');
  const line = (x) => h('li', {}, h('span', { className: 'yr' }, yearText(x.year), h('small', {}, gap(x.year))),
    x.id ? btn(x.name, 'mine', () => open(x.id)) : h('span', {}, x.name));
  const era = eraOf(c.year);
  return h('div', { className: 'box' }, h('b', {}, `${yearText(c.year)}　${c.yearWhat}`), h('p', { className: 'small' }, AI(), era && `日本では${era}`),
    h('ol', { className: 'time' }, before.map(line), h('li', { className: 'now' }, h('span', { className: 'yr' }, yearText(c.year)), h('strong', {}, title)), after.map(line)));
}

// 発祥の国や生息地を塗った地図
function landBox(c) {
  if (!c.codes.length) return null;
  const canvas = h('canvas', { width: 1080, height: 720 });
  const name = h('b', {}, c.codesWhat || '関係の深い国');
  const box = h('div', { className: 'box map', hidden: true }, name, canvas, h('p', { className: 'small' }, AI(), 'おおよその範囲です'));
  viewOf(c.codes).then(async (v) => {
    if (!v) return;
    const names = await drawMap(canvas, v, v.span, { codes: c.codes });
    name.textContent = `${c.codesWhat || '関係の深い国'}：${names}`;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', name.textContent);
    box.hidden = false;
  }).catch(() => {});
  return box;
}

// 分野によって、先に見せるものを変える
export function looks(i, title, mine, open) {
  const c = i.card;
  const sound = soundBox(i.ref);
  if (!c) return [sound].filter(Boolean);
  const isWord = groupOf(i.cat) === '言葉';
  const parts = {
    word: isWord && wordBox(c, title), sound, size: sizeBox(c, title), time: timeBox(c, title, mine, open),
    // 場所そのものの地図があるときは重ねて出さない
    land: !i.ref?.geo && landBox(c),
  };
  const order = { 歴史: ['time', 'land'], 生きもの: ['sound', 'size', 'land'], 言葉: ['word', 'time', 'land'], 暮らし: ['land', 'time'] }[groupOf(i.cat)] || ['sound', 'size', 'time', 'land'];
  return [factsBox(c), ...order.map((k) => parts[k])].filter(Boolean);
}
