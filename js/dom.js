// 文字は必ずテキストとして入れる（メモやAIの文をHTMLとして解釈させない）
export function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k in e) e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...kids.flat().filter((x) => x != null && x !== false && x !== ''));
  return e;
}
export const btn = (label, cls, onclick, extra = {}) => h('button', { type: 'button', className: cls, onclick, ...extra }, label);
