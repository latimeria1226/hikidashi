// 年表。よく知られた出来事を目印に、図鑑の知識を時代の中に置く
const EVENTS = [
  [-2560, 'ギザの大ピラミッドができる（ごろ）'], [-776, '最初の古代オリンピック（伝承）'], [-551, '孔子が生まれる（ごろ）'], [-399, 'ソクラテスが死刑になる'],
  [-221, '秦の始皇帝が中国を統一'], [79, 'ヴェスヴィオ山の噴火でポンペイが埋まる'], [239, '卑弥呼が魏に使いを送る', '日本史'], [395, 'ローマ帝国が東西に分かれる'],
  [645, '乙巳の変、大化の改新が始まる', '日本史'], [710, '平城京へ都が移る', '日本史'], [794, '平安京へ都が移る', '日本史'], [1066, 'ノルマン人がイングランドを征服'], [1192, '源頼朝が征夷大将軍になる', '日本史'],
  [1206, 'チンギス・ハンがモンゴルを統一'], [1274, '元寇（文永の役）', '日本史'], [1347, 'ヨーロッパでペストの大流行が始まる'], [1453, '東ローマ帝国が滅びる'], [1467, '応仁の乱が始まる', '日本史'],
  [1492, 'コロンブスがアメリカ大陸の島に着く'], [1543, '種子島に鉄砲が伝わる', '日本史'], [1600, '関ヶ原の戦い', '日本史'], [1687, 'ニュートンが『プリンキピア』を出版'], [1776, 'アメリカ独立宣言'], [1789, 'フランス革命が始まる'],
  [1853, 'ペリーの黒船が浦賀に来る', '日本史'], [1868, '明治時代が始まる', '日本史'], [1889, 'エッフェル塔が完成'], [1903, 'ライト兄弟が初飛行'], [1914, '第一次世界大戦が始まる'], [1923, '関東大震災', '日本史'],
  [1945, '第二次世界大戦が終わる'], [1964, '東京オリンピック', '日本史'], [1969, '人類が初めて月に立つ'], [1989, 'ベルリンの壁が崩れる'], [1995, '阪神・淡路大震災', '日本史'], [2001, 'アメリカ同時多発テロ'], [2011, '東日本大震災', '日本史'], [2020, '新型コロナウイルスが世界で流行'],
].map(([year, name, line = '世界史']) => ({ year, name, line }));

// 年表の流れ。混ぜずに、1つずつ見せる
export const LINES = ['日本史', '世界史', '文化・芸術', '科学・技術', '建築・遺産'];

const ERAS = [[-14000, '縄文時代'], [-400, '弥生時代'], [250, '古墳時代'], [592, '飛鳥時代'], [710, '奈良時代'], [794, '平安時代'], [1185, '鎌倉時代'], [1336, '室町時代'], [1573, '安土桃山時代'], [1603, '江戸時代'], [1868, '明治'], [1912, '大正'], [1926, '昭和'], [1989, '平成'], [2019, '令和']];
const AGES = [[-5000, '古代'], [476, '中世'], [1453, '近世'], [1789, '近代'], [1914, '現代']];
export const eraOf = (y) => ERAS.findLast(([from]) => y >= from)?.[1] || '';
export const yearText = (y) => (y < 0 ? `紀元前${-y}年` : `${y}年`);

// year の前後を n 件ずつ。自分の知識があればそれを優先して混ぜる
export function around(year, mine, n = 3) {
  const near = (list) => {
    const own = list.filter((x) => x.id).slice(0, 2);
    return [...own, ...list.filter((x) => !own.includes(x))].slice(0, n).sort((a, b) => a.year - b.year);
  };
  // 同じ年の目印は、同じ出来事が二重に並ぶので外す
  const all = [...EVENTS.filter((x) => x.year !== year), ...mine];
  return {
    before: near(all.filter((x) => x.year < year).sort((a, b) => b.year - a.year)),
    after: near(all.filter((x) => x.year >= year).sort((a, b) => a.year - b.year)),
  };
}

// 流れごとの年表。自分の知識がある時代だけを、有名な出来事を目印に添えて並べる
export function chronicle(line, mine) {
  const ages = line === '日本史' ? ERAS : AGES;
  const own = mine.filter((x) => x.line === line);
  const years = new Set(own.map((x) => x.year));
  const marks = EVENTS.filter((x) => x.line === line && !years.has(x.year));
  return ages.map(([from, name], n) => {
    const to = ages[n + 1]?.[0] ?? Infinity;
    const within = (x) => (n === 0 || x.year >= from) && x.year < to;
    const list = own.filter(within);
    const span = `${n ? yearText(from) : ''}〜${to === Infinity ? '' : yearText(to)}`;
    return { name, span, list: list.length ? [...list, ...marks.filter(within)].sort((a, b) => a.year - b.year) : [] };
  }).filter((x) => x.list.length);
}
