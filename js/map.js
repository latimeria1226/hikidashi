// 場所の地図。地図データはアプリに入っているので、圏外でも描ける
let world;
// 差分で詰めた座標を戻し、外枠を添えておく
export const unpack = (raw) => raw.map(([name, rings, code]) => ({
  name,
  code,
  rings: rings.map((r) => {
    const p = new Float32Array(r.length);
    let x = 0; let y = 0; let w = 999; let s = 999; let e = -999; let n = -999;
    for (let i = 0; i < r.length; i += 2) {
      x += r[i]; y += r[i + 1];
      p[i] = x / 100; p[i + 1] = y / 100;
      w = Math.min(w, p[i]); e = Math.max(e, p[i]); s = Math.min(s, p[i + 1]); n = Math.max(n, p[i + 1]);
    }
    return { p, w, s, e, n, size: (e - w) * (n - s) };
  }),
}));
const load = () => (world ??= fetch('data/world.json').then((r) => r.json()).then(unpack).catch((e) => { world = null; throw e; }));

function inside(p, x, y) {
  let hit = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    if (p[i + 1] > y !== p[j + 1] > y && x < ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) hit = !hit;
  }
  return hit;
}
// 輪の重なりが奇数なら中（穴や飛地も正しく扱える）
const covers = (c, lat, lon) => c.rings.reduce((n, r) => n + [lon - 360, lon, lon + 360]
  .filter((x) => x >= r.w && x <= r.e && lat >= r.s && lat <= r.n && inside(r.p, x, lat)).length, 0) % 2 === 1;
export const countryAt = (list, lat, lon) => list.find((c) => covers(c, lat, lon)) || null;

// その場所の国と、すぐ近くの国（国境の話題で、片方だけが出ないように）
export function countriesNear(list, lat, lon, d = 0.15) {
  const dx = d / Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const spots = [[0, 0], [0, 1], [1, 0], [0, -1], [-1, 0], [0.7, 0.7], [0.7, -0.7], [-0.7, 0.7], [-0.7, -0.7]];
  return [...new Set(spots.map(([a, b]) => countryAt(list, lat + a * d, lon + b * dx)).filter((c) => c?.name))].slice(0, 3);
}
export const placeName = (near) => (near.length > 1 ? `${near.map((c) => c.name).join('と')}の国境付近` : near[0]?.name || '');

export const SPANS = [150, 60, 22, 8]; // 横幅（経度の度数）。広い順
const FONT = '"Hiragino Sans","Yu Gothic UI",sans-serif';

// 指定した国々が収まる中心と幅。離れすぎていたら世界全体
export async function viewOf(codes) {
  const big = (await load()).filter((c) => codes.includes(c.code)).map((c) => c.rings.reduce((a, b) => (b.size > a.size ? b : a)));
  if (!big.length) return null;
  const w = Math.min(...big.map((r) => r.w)); const e = Math.max(...big.map((r) => r.e));
  const s = Math.min(...big.map((r) => r.s)); const n = Math.max(...big.map((r) => r.n));
  const lat = (s + n) / 2;
  const span = Math.max((e - w) * 1.3, ((n - s) * 2.2) / Math.max(0.35, Math.cos((lat * Math.PI) / 180)), 40);
  return span > 230 ? { lat: 12, lon: 150, span: 360 } : { lat, lon: (w + e) / 2, span };
}

// 印が全部入る、いちばん狭い範囲。日付変更線をまたいでもよい
export function fitPins(pins) {
  const lats = pins.map((p) => p.lat);
  const s = Math.min(...lats); const n = Math.max(...lats);
  const best = pins.map((p) => ({ from: p.lon, wide: Math.max(...pins.map((q) => (((q.lon - p.lon) % 360) + 360) % 360)) })).sort((a, b) => a.wide - b.wide)[0];
  return { lat: (s + n) / 2, lon: ((best.from + best.wide / 2 + 540) % 360) - 180, span: Math.max(24, Math.min(360, Math.max(best.wide * 1.25, (n - s) * 1.3))) };
}

// 印の画面上の位置。描くときと、押された印を探すときに使う
export function project({ width: W, height: H }, { lat, lon }, span, p) {
  const kx = W / span;
  const ky = kx / Math.max(0.35, Math.cos((lat * Math.PI) / 180));
  const half = H / 2 / ky;
  const mid = half >= 88 ? 0 : Math.max(-88 + half, Math.min(88 - half, lat));
  let d = p.lon - lon;
  d -= Math.round(d / 360) * 360;
  return [W / 2 + d * kx, H / 2 - (p.lat - mid) * ky];
}

// lat, lon を真ん中にして描き、場所の呼び名を返す
// codes：場所の印のかわりに塗る国々、pins：名前付きの印
export async function drawMap(canvas, { lat, lon }, span, { simple = false, codes = null, pins = null } = {}) {
  const list = await load();
  const g = canvas.getContext('2d');
  const { width: W, height: H } = canvas;
  const unit = W / (simple ? 300 : 360); // 文字や線の大きさの基準
  const kx = W / span;
  const ky = kx / Math.max(0.35, Math.cos((lat * Math.PI) / 180));
  // 広い地図では、極の先の空白が入らないように中心を寄せる
  const half = H / 2 / ky;
  const mid = half >= 88 ? 0 : Math.max(-88 + half, Math.min(88 - half, lat));
  const X = (x) => W / 2 + (x - lon) * kx;
  const Y = (y) => H / 2 - (y - mid) * ky;
  const near = codes ? list.filter((c) => c.code && codes.includes(c.code)) : pins ? [] : countriesNear(list, lat, lon);
  g.fillStyle = '#c9dfec';
  g.fillRect(0, 0, W, H);
  g.lineJoin = 'round';
  const labels = [];
  for (const c of list) {
    g.beginPath();
    let best = null;
    for (const r of c.rings) {
      for (const d of [-360, 0, 360]) {
        const x0 = X(r.w + d); const x1 = X(r.e + d); const y0 = Y(r.n); const y1 = Y(r.s);
        if (x1 < 0 || x0 > W || y1 < 0 || y0 > H) continue;
        g.moveTo(X(r.p[0] + d), Y(r.p[1]));
        for (let i = 2; i < r.p.length; i += 2) g.lineTo(X(r.p[i] + d), Y(r.p[i + 1]));
        g.closePath();
        if (!best || r.size > best.size) best = { size: r.size, x0: Math.max(0, x0), x1: Math.min(W, x1), y0: Math.max(0, y0), y1: Math.min(H, y1) };
      }
    }
    if (!best) continue;
    g.fillStyle = near.includes(c) ? (codes || c === near[0] ? '#ffd27a' : '#ffe9bd') : '#fbf9f3';
    g.strokeStyle = '#98a3ae';
    g.lineWidth = 0.8 * unit;
    g.fill('evenodd');
    g.stroke();
    if (!c.name) continue;
    // 見えている範囲のうち、国の中にある点で真ん中に近い所へ国名を置く
    const mx = (best.x0 + best.x1) / 2;
    const my = (best.y0 + best.y1) / 2;
    let spot = null;
    for (let a = 1; a < 8; a++) {
      for (let b = 1; b < 8; b++) {
        const x = best.x0 + ((best.x1 - best.x0) * a) / 8;
        const y = best.y0 + ((best.y1 - best.y0) * b) / 8;
        const far = (x - mx) ** 2 + (y - my) ** 2;
        if ((!spot || far < spot.far) && covers(c, mid - (y - H / 2) / ky, lon + (x - W / 2) / kx)) spot = { x, y, far };
      }
    }
    const home = near.includes(c);
    if (!spot && !home) continue;
    labels.push({ name: c.name, home, x: spot?.x ?? mx, y: spot?.y ?? my, w: best.x1 - best.x0, h: best.y1 - best.y0 });
  }
  const px = X(lon); const py = Y(lat);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  // 国名は重ならないものだけ。大きく見えている国から置く
  const placed = codes || pins ? [] : [[px - 12 * unit, py - 12 * unit, px + 12 * unit, py + 12 * unit]];
  const dot = (x, y, R) => {
    g.beginPath();
    g.arc(x, y, R, 0, Math.PI * 2);
    g.fillStyle = '#e0311f';
    g.fill();
    g.lineWidth = R * 0.4;
    g.strokeStyle = '#fff';
    g.stroke();
  };
  const spotsOf = (pins || []).map((p) => ({ p, at: project(canvas, { lat, lon }, span, p) })).filter(({ at: [x, y] }) => x > -20 && x < W + 20 && y > -20 && y < H + 20);
  for (const { at: [x, y] } of spotsOf) placed.push([x - 6 * unit, y - 6 * unit, x + 6 * unit, y + 6 * unit]);
  for (const { p, at: [x, y] } of spotsOf) {
    const size = 12.5 * unit;
    g.font = `700 ${size}px ${FONT}`;
    const w = g.measureText(p.name).width;
    for (const cy of [y + 16 * unit, y - 16 * unit]) {
      const b = [x - w / 2, cy - size * 0.6, x + w / 2, cy + size * 0.6];
      if (b[0] < 0 || b[2] > W || placed.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1])) continue;
      placed.push(b);
      g.lineWidth = 3.5 * unit;
      g.strokeStyle = '#fffffff0';
      g.strokeText(p.name, x, cy);
      g.fillStyle = '#16181d';
      g.fillText(p.name, x, cy);
      break;
    }
  }
  for (const l of labels.sort((a, b) => b.home - a.home || b.w * b.h - a.w * a.h)) {
    if (simple && l.name !== near[0]?.name) continue;
    const size = (l.home ? (simple ? 24 : 15) : 11.5) * unit;
    g.font = `${l.home ? 800 : 600} ${size}px ${FONT}`;
    const w = g.measureText(l.name).width;
    if (!l.home && (l.w < w * 0.8 || l.h < size)) continue;
    const x = Math.max(w / 2 + 4 * unit, Math.min(W - w / 2 - 4 * unit, l.x));
    const spots = simple ? [-1, py - 36 * unit] : codes && l.home ? [l.y, l.y - 15 * unit, l.y + 15 * unit] : [l.y, py + 30 * unit, py - 30 * unit].slice(0, l.home ? 3 : 1);
    for (const [k, y0] of spots.entries()) {
      if (y0 < 0) continue;
      const y = Math.max(size, Math.min(H - size, y0));
      const cx = k && !codes ? Math.max(w / 2 + 4 * unit, Math.min(W - w / 2 - 4 * unit, px)) : x;
      const b = [cx - w / 2, y - size * 0.6, cx + w / 2, y + size * 0.6];
      if (placed.some((p) => b[0] < p[2] && b[2] > p[0] && b[1] < p[3] && b[3] > p[1])) continue;
      placed.push(b);
      g.lineWidth = 3.5 * unit;
      g.strokeStyle = '#fffffff0';
      g.strokeText(l.name, cx, y);
      g.fillStyle = l.home ? '#16181d' : '#5b606b';
      g.fillText(l.name, cx, y);
      break;
    }
  }
  if (pins) for (const { at: [x, y] } of spotsOf) dot(x, y, 6 * unit);
  else if (!codes) dot(px, py, (simple ? 11 : 7.5) * unit);
  return codes ? near.map((c) => c.name).join('、') : placeName(near);
}

// 表紙にする小さな地図。画像として項目に保存する
export async function mapCover(geo, span) {
  const c = document.createElement('canvas');
  c.width = 300;
  c.height = 300;
  await drawMap(c, geo, Math.min(span, 60), { simple: true });
  return c.toDataURL('image/jpeg', 0.85);
}
