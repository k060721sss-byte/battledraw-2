// 게임 Sfx.js 대체: 소리를 내지 않고 (영상 시각, 샘플 이름, 크기)를 기록 → mix.py가 섞음
export const log = [];
const R = (name, gain = 1) => () => log.push({ t: globalThis.__vt || 0, name, gain });
const N = () => {};
export const unlock = N, isMuted = () => false, setMuted = N, setPan = N, win = N, countTick = N, tension = N, dlog = N, hit = N, bulletHit = N;
export const place = (type) => R('place_' + type)();
export const axeSwing = R('axe_swing'), axeChop = R('axe_chop'), apeSlam = R('ape_slam'), apeStep = R('ape_step', 0.7), apeRage = R('ape_rage');
export const rhinoCharge = R('rhino_charge'), rhinoStep = R('rhino_step', 0.7), rhinoRam = R('rhino_ram'), dragonFire = R('dragon_fire');
export const gunshot = R('gun'), bowShot = R('bow_shot'), crankClick = R('bow_crank'), boltHit = R('bolt_hit');
export const grenadeThrow = R('grenade_throw'), grenadeBoom = R('grenade_boom');
export const soulAbsorb = R('soul_absorb'), soulRaise = R('soul_raise'), soulBolt = R('soul_bolt'), soulHit = R('soul_hit');
export const bite = R('bite', 0.7), peck = R('chicken_peck', 0.45);
export const bodyFall = (x, heavy) => R(heavy ? 'fall_heavy' : 'fall', heavy ? 1 : 0.5)();
export const shieldPing = N, shieldClang = N, bash = R('bash'), shieldBreak = N, shieldDrop = N, shieldPick = N;
