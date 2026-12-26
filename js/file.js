// 取り込むファイルを文字として読む。文字コードは自動で見分ける。
export function decode(buf) {
  const b = new Uint8Array(buf);
  if (b[0] === 0x50 && b[1] === 0x4b) throw new Error('まとめられた（zip形式の）ファイルのようです。中の .md か .txt を選んでください。');
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  if (b.includes(0)) throw new Error('文字のファイルではないようです。.md か .txt を選んでください。');
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(b);
  } catch {
    return new TextDecoder('shift_jis').decode(b);
  }
}

export async function readText(file) {
  let buf;
  try {
    buf = await file.arrayBuffer();
  } catch {
    throw new Error('ファイルを開けませんでした。iCloudにある場合は「ファイル」アプリで一度開いてから、もう一度選んでください。');
  }
  return decode(buf);
}
