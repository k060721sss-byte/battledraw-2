import { tr } from '../lang.js';
// 대결 공유 링크: 편성(배치 묶음마다 종류·팀·위치)을 주소 #b= 뒤에 짧게 담는다. 서버 없음.
// 결과는 열 때마다 새로 싸우므로 같은 편성이라도 달라질 수 있음.
// 형식 v1: [버전 1바이트] + 묶음마다 [종류(하위 7비트)|팀(최상위 비트), x(0~255), y(0~255)]
const VERSION = 1;
const TYPES = ['soldier', 'tanker', 'viking', 'ape', 'rhino', 'dog', 'chicken', 'dragon', 'ballista', 'grenadier', 'soulmage', 'eagle'];   // 뒤에만 추가할 것

// snap: [{ type, team, nx, ny, g }] (유닛 단위) → 같은 묶음(g)은 평균 위치 하나로
export function encode(snap) {
  const groups = new Map();
  for (const s of snap) {
    const k = s.g ?? Symbol();
    const e = groups.get(k);
    if (e) { e.nx += s.nx; e.ny += s.ny; e.n++; } else groups.set(k, { type: s.type, team: s.team, nx: s.nx, ny: s.ny, n: 1 });
  }
  const bytes = [VERSION];
  for (const e of groups.values()) {
    const ti = TYPES.indexOf(e.type);
    if (ti < 0) continue;
    const q = (v) => Math.max(0, Math.min(255, Math.round((v / e.n) * 255)));
    bytes.push(ti | (e.team ? 128 : 0), q(e.nx), q(e.ny));
  }
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// → [{ type, team, nx, ny }] (배치 묶음 단위) 또는 null
export function decode(str) {
  try {
    const bin = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
    if (bin.charCodeAt(0) !== VERSION) return null;
    const out = [];
    for (let i = 1; i + 2 < bin.length; i += 3) {
      const a = bin.charCodeAt(i), type = TYPES[a & 127];
      if (!type) continue;
      out.push({ type, team: a & 128 ? 1 : 0, nx: bin.charCodeAt(i + 1) / 255, ny: bin.charCodeAt(i + 2) / 255 });
    }
    return out.length ? out : null;
  } catch { return null; }
}

export function linkFor(snap) {
  return `${location.origin}${location.pathname}#b=${encode(snap)}`;
}
export function readHash() {
  const m = /[#&]b=([A-Za-z0-9_-]+)/.exec(location.hash);
  return m ? decode(m[1]) : null;
}

// 폰: 시스템 공유창 / PC: 링크 복사
export async function shareLink(url) {
  window.gtag?.('event', 'share_battle');
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ title: 'What If Wars', text: tr('이 대결, 누가 이길까?'), url }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); toast('링크를 복사했어요'); }
  catch { prompt(tr('링크를 복사하세요'), url); }
}

let toastEl = null, toastT = 0;
export function toast(msg) {
  if (!toastEl) { toastEl = document.createElement('div'); toastEl.id = 'toast'; document.body.appendChild(toastEl); }
  toastEl.textContent = tr(msg);
  toastEl.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => toastEl.classList.remove('show'), 2200);
}
