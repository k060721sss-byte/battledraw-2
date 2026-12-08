// 아래쪽 도구 탭
export function createPalette(el, tools, onSelect) {
  let current = tools[0].id;
  const btns = tools.map((t) => {
    const b = document.createElement('button');
    b.textContent = t.label;
    b.onclick = () => { current = t.id; btns.forEach((x) => x.classList.toggle('on', x === b)); onSelect(t.id); };
    el.appendChild(b);
    return b;
  });
  btns[0].classList.add('on');
  onSelect(current);
}
