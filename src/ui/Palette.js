// 아래쪽 도구 바: 분류 탭(사람/동물) + 해당 분류의 유닛 버튼
export function createPalette(el, groups, onSelect) {
  el.innerHTML = '';
  const cats = document.createElement('div'); cats.className = 'cats';
  const units = document.createElement('div'); units.className = 'units';
  const sep = document.createElement('i');
  el.append(cats, sep, units);
  let gi = 0, current = null;
  const last = {}; // 분류별 마지막 선택
  const pick = (g, id) => { current = id; last[g] = id; render(); onSelect(id); };
  const render = () => {
    [...cats.children].forEach((b, i) => b.classList.toggle('on', i === gi));
    units.innerHTML = '';
    groups[gi].items.forEach((t) => {
      const b = document.createElement('button');
      if (t.icon) { const im = new Image(); im.src = t.icon; b.appendChild(im); }
      if (!t.icon) b.appendChild(document.createTextNode(t.label));
      b.dataset.tip = t.label;
      b.dataset.id = t.id;
      b.setAttribute('aria-label', t.label);
      b.classList.toggle('on', t.id === current);
      b.onclick = () => pick(gi, t.id);
      units.appendChild(b);
    });
  };
  groups.forEach((g, i) => {
    const b = document.createElement('button');
    b.textContent = g.label;
    b.onclick = () => { gi = i; pick(i, last[i] || g.items[0].id); };
    cats.appendChild(b);
  });
  pick(0, groups[0].items[0].id);
}
