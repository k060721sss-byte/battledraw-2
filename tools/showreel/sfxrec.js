// 게임 Sfx.js 대체: 재생하지 않고 (영상 시간, 샘플 이름, 크기, x)를 기록 → compose.py가 나중에 믹스
export const log = [];
const last = {};
// 게임의 gate()와 같은 역할: 같은 소리가 gap초 안에 겹치면 버림
const put = (name, gain, x, gap = 0.05) => {
  const t = globalThis.__vt || 0;
  if (globalThis.__warm || t - (last[name] ?? -9) < gap) return;
  last[name] = t; log.push({ t, name, gain, x });
};
const R = (name, gain = 1, gap) => (x) => put(name, gain, x, gap);
export const unlock = () => {}, isMuted = () => false, setMuted = () => {}, setPan = () => {}, dlog = () => {};
export const place = (type, x) => put('place_' + type, 1, x);
export const axeSwing = R('axe_swing'), axeChop = R('axe_chop');
export const apeSlam = R('ape_slam'), apeStep = R('ape_step', 0.7, 0.08), apeRage = R('ape_rage', 1, 0.5);
export const rhinoCharge = R('rhino_charge', 1, 0.4), rhinoStep = R('rhino_step', 1, 0.08), rhinoRam = R('rhino_ram', 1, 0.08);
export const dragonFire = R('dragon_fire', 1, 0.5), gunshot = R('gun', 0.8, 0.04), bite = R('bite');
export const bowShot = R('bow_shot', 1, 0.09), crankClick = R('bow_crank', 0.5, 0.1), boltHit = R('bolt_hit', 0.8);
export const grenadeThrow = R('grenade_throw', 0.8), grenadeBoom = R('grenade_boom', 1, 0.06);
export const soulAbsorb = R('soul_absorb', 1, 0.12), soulRaise = R('soul_raise', 1, 0.2), soulBolt = R('soul_bolt'), soulHit = R('soul_hit');
export const peck = R('chicken_peck', 0.4, 0.14), hit = () => {}, bulletHit = () => {};
export const bodyFall = (x, heavy) => put(heavy ? 'fall_heavy' : 'fall', heavy ? 1 : 0.5, x, 0.08);
export const shieldPing = R('shield_ping', 0.7), shieldClang = R('shield_clang'), bash = R('bash');
export const shieldBreak = R('shield_break'), shieldDrop = R('shield_drop'), shieldPick = R('shield_pick');
export const win = () => {}, countTick = () => {}, tension = () => {};
