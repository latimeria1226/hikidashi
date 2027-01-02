// 日本語版Wikipediaから、記事の書き出しと写真・図を借りる（無料、鍵は不要）
const HOST = 'https://ja.wikipedia.org';
const EN = 'https://en.wikipedia.org';

async function getJSON(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(12000), referrerPolicy: 'no-referrer', credentials: 'omit' });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Wikipedia ${r.status}`);
  return r.json();
}
const query = (p) => getJSON(`${HOST}/w/api.php?${new URLSearchParams({ origin: '*', format: 'json', formatversion: 2, action: 'query', ...p })}`);
export const pageURL = (title, host = HOST) => `${host}/wiki/${encodeURIComponent(title.replaceAll(' ', '_'))}`;

// 記事の飾り（旗、地図の印、案内用の絵）は図として役に立たない
const DECOR = /flag[ _]of|icon|logo|symbol|question_book|ambox|disambig|edit-clear|searchtool|red_pog|nuvola|crystal|wiki(pedia|source|quote|data)|\.(ogg|oga|ogv|webm|mid|pdf)$/i;

export function toFigures(items = [], host = HOST) {
  return items
    .filter((m) => m.type === 'image' && m.showInGallery !== false && m.srcset?.length && !DECOR.test(m.title))
    .map((m) => ({
      src: new URL(m.srcset[0].src, HOST).href,
      caption: (m.caption?.text || '').replace(/\[[^\]]{1,6}\]/g, '').trim().slice(0, 120),
      page: pageURL(m.title, host),
      lead: !!m.leadImage,
    }))
    .filter((f) => /^https:\/\/[a-z]+\.wikimedia\.org\//.test(f.src))
    // 先頭の写真、説明の付いた図、説明のない図の順
    .sort((a, b) => b.lead - a.lead || !!b.caption - !!a.caption)
    .slice(0, 6);
}

// 混雑などで取れなかったときは、図なしと決めつけずに失敗として扱う（次に開いたときに取り直す）
const figures = async (title, host) => toFigures(
  (await getJSON(`${host}/api/rest_v1/page/media-list/${encodeURIComponent(title.replaceAll(' ', '_'))}`))?.items, host);

// 記事の代表写真。クイズに使うので、地図や図表（svg・png）は除く
const photoFrom = (p) => (/\.jpe?g$/i.test(p.pageimage || '') && /^https:\/\/[a-z]+\.wikimedia\.org\//.test(p.thumbnail?.source) ? p.thumbnail.source : '');

// 記事名がはっきり一致したときだけ返す。なければ null
export async function article(title) {
  const d = await query({ titles: title, redirects: 1, prop: 'extracts|pageprops|langlinks|pageimages', piprop: 'thumbnail|name', pithumbsize: 960, lllang: 'en', exintro: 1, explaintext: 1, ppprop: 'disambiguation' });
  const p = d?.query?.pages?.[0];
  if (!p || p.missing || p.invalid || p.pageprops?.disambiguation !== undefined) return null;
  let figs = await figures(p.title, HOST);
  const en = p.langlinks?.[0]?.title;
  // 日本語版に図がなければ、英語版の図を借りる
  if (!figs.length && en) figs = (await figures(en, EN)).map((f) => ({ ...f, caption: `英語版の図${f.caption ? `：${f.caption}` : ''}` }));
  const text = (p.extract || '').replace(/\s*\n\s*/g, '\n').trim();
  return { title: p.title, text: text.length > 220 ? `${text.slice(0, 220)}…` : text, figs, photo: photoFrom(p) };
}

export async function candidates(word) {
  const d = await query({ list: 'search', srsearch: word, srlimit: 6, srprop: '' });
  return (d?.query?.search || []).map((x) => x.title);
}
