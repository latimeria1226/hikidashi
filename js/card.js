// 分野ごとの見どころ（AIがまとめた短いデータ）を整える
import { groupOf } from './shelf.js';
import { LINES } from './timeline.js';

export const CARD_VERSION = 2; // 内容を変えたら上げる。自動で作り直される
export const CARD_GUIDE = `- facts: ひと目で分かる基本情報を2つから4つ。k は6字以内の項目名、v は20字以内。分野に合う項目を選ぶ。
  例）人物：国・時代・代表作。作品：作者・発表・舞台。生きもの：分類・食べもの・すみか。建物：場所・完成・様式。からだ：場所・はたらき。病気：原因・うつり方。天体：種類・距離・見ごろ。物質や法則：分野・発見者・身近な例。ことわざ：意味・似た言葉・反対の言葉。経済や政治：ひとことで・具体例。競技や選手：国・人数・記録。料理：主な材料・食べ方。店：本店・名物・創業。会社やブランド：創業・本社・代表的な商品
- year: 出来事、完成、発表、発明、創業などを代表する西暦の年。人物は生まれた年。紀元前は負の数。年が意味を持たないものや、あやふやなときは 0
- yearWhat: year が何の年か。「完成」「誕生」「発表」など6字以内
- line: 教科書や博物館の年表に1行で載せて自然なものだけ、合う流れを1つ選ぶ。歴史の出来事・人物・王朝・条約は「日本史」か「世界史」、作家・画家・音楽家と代表作は「文化・芸術」、発見・発明・科学者・宇宙開発は「科学・技術」、建てられた年がはっきりした建物や遺跡は「建築・遺産」。
  言葉、生きもの、からだ、地形、国や都市、料理、店、道具、競技、概念、しくみなど、年が付いていても時代の流れの中で語るものでなければ「なし」。迷ったら「なし」
- codes: 関係の深い国。ISO 3166-1 の2文字コード。料理・楽器・道具・競技は発祥の国、生きものは野生で主にすむ国（多いときは代表的な10か国まで。世界中や海なら空）、人物は出身の国。はっきりしなければ空
- codesWhat: codes の意味。「発祥」「生息地」「出身」など
- sizeCm: 生きもの・建物・山・乗り物だけ、代表的な大きさをセンチメートルで。それ以外や不確かなときは 0
- sizeWhat: 「体長」「全長」「高さ」「標高」など、何の大きさか
- reading: 漢字を含む見出しの、ひらがなの読み。漢字がなければ空
- example: 日本語の言葉・慣用句・ことわざだけ、自然な使い方の例文を1つ。それ以外は空`;

const num = (x) => (Number.isFinite(x) ? x : 0);
const text = (x, n) => String(x || '').trim().slice(0, n);

// AIの返事のうち、表示に耐えるものだけを残す
export function cleanCard(o, cat) {
  const group = groupOf(cat);
  const year = Math.trunc(num(o.year));
  const sized = ['生きもの', '建築', '地理'].includes(group) || cat === '乗り物';
  const reading = text(o.reading, 40);
  return {
    facts: (o.facts || []).map(({ k, v }) => ({ k: text(k, 10), v: text(v, 40) })).filter((f) => f.k && f.v).slice(0, 4),
    year: year >= -5000 && year <= 2100 ? year : 0,
    yearWhat: text(o.yearWhat, 10),
    line: LINES.includes(o.line) ? o.line : '',
    codes: [...new Set((o.codes || []).map((c) => text(c, 9).toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c)))].slice(0, 12),
    codesWhat: text(o.codesWhat, 10),
    sizeCm: sized && num(o.sizeCm) > 0 && o.sizeCm < 1e6 ? o.sizeCm : 0,
    sizeWhat: text(o.sizeWhat, 10) || '大きさ',
    reading: /^[ぁ-ゖー・、\s]+$/.test(reading) ? reading : '',
    example: groupOf(cat) === '言葉' ? text(o.example, 120) : '',
  };
}

const REFS = [[2, '1円玉'], [9, '名刺の横幅'], [30, '30cmのものさし'], [170, '人の身長'], [1100, '大型バス'], [2500, '25mプール'], [33300, '東京タワー'], [377600, '富士山']];
// いちばん近い大きさの、身近なもの
export const sizeRef = (cm) => REFS.map(([c, name]) => ({ cm: c, name, far: Math.abs(Math.log(c / cm)) })).sort((a, b) => a.far - b.far)[0];
export function sizeText(cm) {
  const r = (x) => String(x >= 100 ? Math.round(x) : Math.round(x * 10) / 10);
  if (cm < 1) return `${r(cm * 10)}mm`;
  if (cm < 100) return `${r(cm)}cm`;
  return `${Number(r(cm / 100)).toLocaleString('ja-JP')}m`;
}
