// 게임 Sfx.js 대체: 재생하지 않고 (게임시간, 샘플이름, 게인) 기록
export const log = [];
const R = (name, gain = 1) => (x) => log.push({ t: globalThis.__gt || 0, name, gain, x });
export const unlock = () => {}, isMuted = () => false, setMuted = () => {}, setPan = () => {};
export const place = (type, x) => log.push({ t: globalThis.__gt || 0, name: 'place_' + type, gain: 1, x });
export const axeSwing = R('axe_swing'), axeChop = R('axe_chop');
export const apeSlam = R('ape_slam'), apeStep = R('ape_step', 0.7), apeRage = R('ape_rage');
export const rhinoCharge = R('rhino_charge'), rhinoStep = R('rhino_step'), rhinoRam = R('rhino_ram');
export const gunshot = R('gun'), hit = () => {}, bulletHit = () => {}, bite = R('bite');
export const peck = R('chicken_peck', 0.45);
export const bodyFall = (x, heavy) => log.push({ t: globalThis.__gt || 0, name: heavy ? 'fall_heavy' : 'fall', gain: heavy ? 1 : 0.5, x });
export const shieldPing = R('shield_ping'), shieldClang = R('shield_clang'), bash = R('bash');
export const shieldBreak = R('shield_break'), shieldDrop = R('shield_drop'), shieldPick = R('shield_pick');
export const win = () => {};
// 드래곤·석궁병·척탄병·영혼 주술사 (Sfx.js 샘플 이름과 같음)
export const dragonFire = R('dragon_fire');
export const bowShot = R('bow_shot'), crankClick = R('bow_crank'), boltHit = R('bolt_hit');
export const grenadeThrow = R('grenade_throw'), grenadeBoom = R('grenade_boom');
export const soulAbsorb = R('soul_absorb'), soulRaise = R('soul_raise'), soulBolt = R('soul_bolt'), soulHit = R('soul_hit');
