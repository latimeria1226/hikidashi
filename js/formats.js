// クイズの形式。guide はAIへの作り方の指示、cats は向いている棚（なければ全部）
const LOOKS = ['動物', '海の生きもの', '昆虫・クモ', '植物・きのこ', '遺跡・世界遺産・名所', '建築・土木', '地形・自然', '美術・デザイン', '音楽', '料理・食材', '行事・工芸・しきたり', '物の名前・道具', '乗り物'];
export const FORMATS = [
  { id: 'text', name: '一問一答', w: 2, guide: '答えは一つに決まる短い語句。options は空' },
  { id: 'choice', name: '四択', w: 1.5, guide: 'options に正解を含む4つ。外れも同じ種類のもっともらしいものにし、a は options の中の正解と同じ文字列' },
  { id: 'photo', name: '写真当て', w: 2, cats: LOOKS, guide: '答えの写真を見せて名前を当てる。q は「この生きものの名前は？」「この世界遺産は？」のような短い問い。見た目に特徴があり、日本語版Wikipediaに独立した記事と写真があるものを選ぶ。a はその記事名。options は見た目や種類が近いものを含む4つ。音楽の棚では楽器、美術の棚では著作権の切れた作品にする' },
  { id: 'hints', name: '連想ヒント', w: 1.5, guide: 'q は「これは何？」「この人物は誰？」など。options に答えを絞り込むヒントを4つ、難しいものから易しいものの順に入れる。ヒントに答えの言葉を含めない' },
  { id: 'tf', name: 'ウソ？ホント？', w: 1.5, guide: 'q は本当かどうか迷う意外な一文。a は「ホント」か「ウソ」。両方をまぜる。ウソのときは explain に正しい事実を書く。options は空。term と gloss は正しい事実のほうについて書く' },
  { id: 'odd', name: '仲間はずれ', w: 1, guide: 'options の4つのうち、3つに共通し1つだけ当てはまらない、はっきりした事実を見つける。q は「仲間はずれはどれ？」に、着目点のヒントを短く添える。a は仲間はずれのもの。explain に3つの共通点を書く。別の見方で答えが変わるものは避ける' },
  { id: 'order', name: '並べ替え', w: 1, cats: ['日本史', '世界史', '国・国境・都市', '地形・自然', '日本の地理', '動物', '進化・生態・古生物', '建築・土木', '宇宙・星座', '物理', '化学', '技術・発明・IT', '乗り物', '文学', '美術・デザイン', '音楽', '映画・舞台・芸能'], guide: 'q で「古い順に」「大きい順に」など並べる基準を示す。options に4つを正しい順で入れる。差がはっきりしていて、順番に争いのないものだけを使う。options に年や数値は書かず、explain に書く。a は空でよい' },
  { id: 'kanji', name: '難読漢字', w: 1, cats: ['動物', '海の生きもの', '昆虫・クモ', '植物・きのこ', '日本の地理', '気象・地球のしくみ', '日本語・ことわざ', '料理・食材', '行事・工芸・しきたり', '物の名前・道具'], guide: 'q は読みを当てる漢字の単語を一つだけ、漢字5字以内で書く（例：石楠花）。「読み方は？」などの問いかけ、文、送りがな、かっこ書き、説明は付けない。a はひらがなの読み。由来の面白いものを選ぶ。options は空' },
];
export const MIX = 'mix';
const byId = new Map(FORMATS.map((f) => [f.id, f]));
export const formatOf = (q) => byId.get(q?.fmt) || FORMATS[0];
export const isPhoto = (q) => q.fmt === 'photo';
export const hasOptions = (q) => ['choice', 'photo', 'odd', 'tf'].includes(q.fmt);
// 同じ問題かどうか。答えが「ホント」などの形式は問題文で見分ける
export const keyOf = (q) => (['tf', 'odd', 'order'].includes(q.fmt) ? q.q : q.a);

// 最近少ない形式から選ぶ。ids を渡すとその中から選ぶ
export function pickFormat(cat, recent, rnd = Math.random, ids = null) {
  return FORMATS.filter((f) => (!f.cats || f.cats.includes(cat)) && (!ids || ids.includes(f.id)))
    .map((f) => [f.id, (recent.filter((r) => r === f.id).length + rnd()) / f.w])
    .sort((a, b) => a[1] - b[1])[0][0];
}

// 難読漢字の問題文から、漢字の単語だけを取り出す。取り出せなければ空文字
const WORD = /^[\p{Script=Han}々〆ヶ]{1,5}$/u;
export function kanjiWord(text) {
  const t = text.trim();
  const inside = [...t.matchAll(/[「『“"【]([^」』”"】]+)[」』”"】]/g)].map((m) => m[1].trim());
  const bare = t.replace(/[（(].*?[)）]/g, '').replace(/の?(読み方?|よみ方?)(は|を.*)?[？?。]*$/, '').trim();
  return (inside.length ? (inside.length === 1 ? inside : []) : [bare]).find((w) => WORD.test(w)) || '';
}

// 前の版で作って、まだ出していない問題を今の形に直す。直せないものは null
export function mend(q) {
  if (q.state !== 'wait') return q;
  if (q.fmt === 'zoom') return { ...q, fmt: 'photo' };
  if (q.fmt !== 'kanji') return q;
  const word = kanjiWord(q.q);
  return word ? { ...q, q: word } : null;
}

// AIの返事が形式どおりか確かめて整える。遊べないものは null
export function fit(x) {
  let q = (x.q || '').trim();
  let a = (x.a || '').trim();
  let options = [...new Set((x.options || []).map((o) => o.trim()).filter(Boolean))];
  const fmt = byId.has(x.fmt) ? x.fmt : 'text';
  if (!q) return null;
  if (fmt === 'tf') {
    a = /^(ホント|ほんと|本当|正しい|○|true)/i.test(a) ? 'ホント' : /^(ウソ|うそ|嘘|誤り|×|false)/i.test(a) ? 'ウソ' : '';
    options = ['ホント', 'ウソ'];
  } else if (fmt === 'order') {
    if (options.length < 3 || options.length > 5) return null;
    a = options.join(' → ');
  } else if (fmt === 'hints') {
    options = options.filter((o) => !a || !o.includes(a)).slice(0, 5);
    if (options.length < 3) return null;
  } else if (fmt === 'kanji') {
    q = kanjiWord(q);
    if (!q || !/^[ぁ-ゖァ-ヶー・\s]+$/.test(a)) return null;
    options = [];
  } else if (fmt === 'text') {
    options = [];
  } else {
    if (!options.includes(a)) return null;
    options = [a, ...options.filter((o) => o !== a)].slice(0, 4);
    if (options.length < 4) return null;
  }
  if (!a || (!['tf', 'odd', 'order'].includes(fmt) && q.includes(a))) return null;
  return { ...x, fmt, q, a, options };
}
