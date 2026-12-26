// 自由形式のメモを { term, note, cat } の配列にする。
// 「## 見出し」「> 見出し」= 分野、「└」「→」「字下げ」= 直前の語の説明。
export function parseMemo(text, defaultCat = '') {
  const items = [];
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const h1Count = lines.filter((l) => /^#\s+\S/.test(l)).length;
  let cat = defaultCat;
  let cur = null;
  let afterBlank = true;

  const add = (term) => {
    cur = { term, note: '', cat };
    items.push(cur);
  };
  const addNote = (t) => {
    if (t) cur.note += (cur.note ? '\n' : '') + t;
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line) {
      afterBlank = true;
      continue;
    }
    const wasBlank = afterBlank;
    afterBlank = false;
    let m;

    if ((m = line.match(/^\s*>\s*(.*)$/))) {
      const name = m[1].replace(/^#+\s*/, '').trim();
      if (name) {
        cat = name;
        cur = null;
      }
      continue;
    }
    if ((m = line.match(/^(#{1,6})\s+(.+)$/))) {
      // 「# 学び」のようなメモ全体の題名は分野にしない
      if (m[1].length > 1 || h1Count > 1) cat = m[2].trim();
      cur = null;
      continue;
    }
    if (cur && (m = line.match(/^\s*└\s*(.*)$/))) {
      addNote(m[1]);
      continue;
    }
    if (cur && /^\s*→/.test(line)) {
      addNote(line.trim());
      continue;
    }
    if ((m = line.match(/^\s*(?:[・•]\s*|[-*]\s+)(.+)$/))) {
      add(m[1].trim());
      continue;
    }
    if (cur && !wasBlank && /^\s/.test(line)) {
      addNote(line.trim());
      continue;
    }
    // 短い語のすぐ下に「。」で終わる文があれば、その語の説明とみなす
    if (cur && !wasBlank && !cur.note && cur.term.length <= 12 && line.length >= 20 && line.endsWith('。')) {
      addNote(line.trim());
      continue;
    }
    add(line.trim().replace(/^└\s*/, ''));
  }
  return items.filter((i) => i.term);
}
