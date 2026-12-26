// クイズの組み立て。分野の散らし方はAI任せにせず、ここで決める。
const WIDE = ['地理', '歴史', '生物', '宇宙', '物理・化学', '人体・医学', '言語・語源', '文学', '美術', '建築', '音楽',
  '映画・芸能', 'スポーツ', '食べ物', '服飾・ブランド', '経済・ビジネス', '政治・法律', '哲学', '心理学', '宗教・神話',
  '数学', 'テクノロジー', '乗り物', '気象', '年中行事・風習', '身近な物の名前', '発明・由来'];
const LIKED = /地理|生物/;

export function shuffle(a, rnd = Math.random) {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

export function pickCats(n, rnd = Math.random) {
  // 重み付き抽選。同じ組に同じ分野は出ない
  return WIDE.map((c) => [c, rnd() ** (1 / (LIKED.test(c) ? 2 : 1))])
    .sort((a, b) => b[1] - a[1]).slice(0, n).map(([c]) => c);
}

// 忘れていたもの、しばらく見ていないものほど出やすい
export function pickRecall(items, n, now = Date.now(), rnd = Math.random) {
  const w = (i) => {
    const days = (now - (i.seenAt || i.created)) / 864e5;
    return (0.3 + Math.min(days, 60) / 10) * (i.forgot ? 3 : 1) / (1 + (i.knew || 0));
  };
  return items.map((i) => [i, rnd() ** (1 / w(i))]).sort((a, b) => b[1] - a[1]).slice(0, n).map(([i]) => i);
}

export function buildPlan(items, rnd = Math.random, now = Date.now()) {
  const recall = pickRecall(items.filter((i) => !i.unsure && (i.note || i.gloss)), 2, now, rnd);
  const link = items.length >= 20 ? 1 : 0;
  const plan = pickCats(10 - recall.length - link, rnd).map((cat) => ({ kind: 'new', cat }));
  recall.forEach((i) => plan.push({ kind: 'recall', cat: i.cat, item: { term: i.term, note: i.note, gloss: i.gloss }, id: i.id }));
  if (link) plan.push({ kind: 'link', cat: '' });
  return shuffle(plan, rnd);
}
