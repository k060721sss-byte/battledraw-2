// 온라인 대전용 결정론 도구
// 두 기기가 같은 배치·같은 시드로 각자 시뮬레이션해서 똑같은 전투를 보려면
//  1) 시뮬레이션 안의 Math.random 이 같은 순서의 같은 수를 내야 하고
//  2) Math.sin/cos/exp… 처럼 브라우저마다 끝자리가 다를 수 있는 함수가 같은 값을 내야 함
// → 온라인 대전 동안만 Math.* 를 사칙연산·sqrt(모든 브라우저에서 결과가 같음)로 만든 함수로 바꿔 끼운다.
//    Math.random 은 시뮬레이션 중(simRun 안)에만 시드 난수, 그림·소리 쪽은 원래 난수.

export const nativeRandom = Math.random;   // 그림·소리 전용 (시뮬레이션 결과에 영향 없는 곳)

const NATIVE = {};
for (const k of ['random', 'sin', 'cos', 'tan', 'atan2', 'atan', 'asin', 'acos', 'exp', 'log', 'pow', 'hypot', 'log2', 'log10', 'cbrt', 'expm1', 'log1p', 'sinh', 'cosh', 'tanh']) NATIVE[k] = Math[k];

// --- 시드 난수 (sfc32) ---
let a = 0, b = 0, c = 0, d = 1;
function sfc32() {
  a |= 0; b |= 0; c |= 0; d |= 0;
  const t = (((a + b) | 0) + d) | 0;
  d = (d + 1) | 0;
  a = b ^ (b >>> 9);
  b = (c + (c << 3)) | 0;
  c = (c << 21) | (c >>> 11);
  c = (c + t) | 0;
  return (t >>> 0) / 4294967296;
}
export function seed(s) {
  a = 0x9e3779b9; b = 0x243f6a88; c = 0xb7e15162; d = s | 0;
  for (let i = 0; i < 15; i++) sfc32();
}

// --- 결정론 수학 (fdlibm 계수, 사칙연산만) ---
const PIO2_1 = 1.57079632673412561417e+00, PIO2_1T = 6.07710050650619224932e-11;
const PIO2_2 = 6.07710050630396597660e-11, PIO2_2T = 2.02226624879595063154e-21;
const INV_PIO2 = 6.36619772367581382433e-01;
const S1 = -1.66666666666666324348e-01, S2 = 8.33333333332248946124e-03, S3 = -1.98412698298579493134e-04,
  S4 = 2.75573137070700676789e-06, S5 = -2.50507602534068634195e-08, S6 = 1.58969099521155010221e-10;
const C1 = 4.16666666666666019037e-02, C2 = -1.38888888888741095749e-03, C3 = 2.48015872894767294178e-05,
  C4 = -2.75573143513906633035e-07, C5 = 2.08757232129817482790e-09, C6 = -1.13596475577881948265e-11;
function ksin(x, y) {
  const z = x * x, v = z * x, r = S2 + z * (S3 + z * (S4 + z * (S5 + z * S6)));
  return x - ((z * (0.5 * y - v * r) - y) - v * S1);
}
function kcos(x, y) {
  const z = x * x, r = z * (C1 + z * (C2 + z * (C3 + z * (C4 + z * (C5 + z * C6)))));
  const hz = 0.5 * z, w = 1 - hz;
  return w + (((1 - w) - hz) + (z * r - x * y));
}
// x = n·π/2 + (y0 + y1)  (Cody-Waite: π/2 를 두 조각으로 나눠 오차 줄임)
const red = [0, 0];
function reduce(x) {
  const n = Math.round(x * INV_PIO2);   // round 는 정확한 연산
  let r = x - n * PIO2_1, w = n * PIO2_1T;
  let y0 = r - w;
  if (Math.abs(n) > 32) {   // 큰 값: 한 조각 더
    const t = r; w = n * PIO2_2; r = t - w; w = n * PIO2_2T - ((t - r) - w); y0 = r - w;
  }
  red[0] = y0; red[1] = (r - y0) - w;
  return n;
}
function dsin(x) {
  x = +x;
  if (!isFinite(x)) return NaN;
  if (Math.abs(x) < 0.7853981633974483) return ksin(x, 0);
  const n = reduce(x) & 3, y0 = red[0], y1 = red[1];
  return n === 0 ? ksin(y0, y1) : n === 1 ? kcos(y0, y1) : n === 2 ? -ksin(y0, y1) : -kcos(y0, y1);
}
function dcos(x) {
  x = +x;
  if (!isFinite(x)) return NaN;
  if (Math.abs(x) < 0.7853981633974483) return kcos(x, 0);
  const n = reduce(x) & 3, y0 = red[0], y1 = red[1];
  return n === 0 ? kcos(y0, y1) : n === 1 ? -ksin(y0, y1) : n === 2 ? -kcos(y0, y1) : ksin(y0, y1);
}
function dtan(x) { return dsin(x) / dcos(x); }

const ATANHI = [4.63647609000806093515e-01, 7.85398163397448278999e-01, 9.82793723247329054082e-01, 1.57079632679489655800e+00];
const ATANLO = [2.26987774529616870924e-17, 3.06161699786838301793e-17, 1.39033110312309984516e-17, 6.12323399573676603587e-17];
const AT = [3.33333333333329318027e-01, -1.99999999998764832476e-01, 1.42857142725034663711e-01, -1.11111104054623557880e-01,
  9.09088713343650656196e-02, -7.69187620504482999495e-02, 6.66107313738753120669e-02, -5.83357013379057348645e-02,
  4.97687799461593236017e-02, -3.65315727442169155270e-02, 1.62858201153657823623e-02];
function datan(x) {
  x = +x;
  if (x !== x) return NaN;
  const sign = x < 0 ? -1 : 1;
  let ax = Math.abs(x), id = -1;
  if (ax > 1e17) return sign * 1.5707963267948966;
  if (ax >= 0.4375) {
    if (ax < 1.1875) {
      if (ax < 0.6875) { id = 0; ax = (2 * ax - 1) / (2 + ax); } else { id = 1; ax = (ax - 1) / (ax + 1); }
    } else if (ax < 2.4375) { id = 2; ax = (ax - 1.5) / (1 + 1.5 * ax); } else { id = 3; ax = -1 / ax; }
  }
  const z = ax * ax, w = z * z;
  const s1 = z * (AT[0] + w * (AT[2] + w * (AT[4] + w * (AT[6] + w * (AT[8] + w * AT[10])))));
  const s2 = w * (AT[1] + w * (AT[3] + w * (AT[5] + w * (AT[7] + w * AT[9]))));
  if (id < 0) return sign * (ax - ax * (s1 + s2));
  const r = ATANHI[id] - ((ax * (s1 + s2) - ATANLO[id]) - ax);
  return sign * r;
}
const PI = 3.141592653589793;
function datan2(y, x) {
  y = +y; x = +x;
  if (x !== x || y !== y) return NaN;
  if (x === 0 && y === 0) return (1 / x < 0) ? (1 / y < 0 ? -PI : PI) : (1 / y < 0 ? -0 : 0);
  if (x === 0) return y > 0 ? PI / 2 : -PI / 2;
  if (!isFinite(x) || !isFinite(y)) return NATIVE.atan2(y, x);
  const t = datan(Math.abs(y / x));
  if (x > 0) return y < 0 ? -t : t;
  return y < 0 ? -(PI - t) : PI - t;
}
function dasin(x) { x = +x; if (x > 1 || x < -1) return NaN; return datan2(x, Math.sqrt((1 - x) * (1 + x))); }
function dacos(x) { x = +x; if (x > 1 || x < -1) return NaN; return datan2(Math.sqrt((1 - x) * (1 + x)), x); }

// 2^k (정확: 지수 비트를 직접 씀)
const f64 = new Float64Array(1), u32 = new Uint32Array(f64.buffer);
const HI = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1 ? 1 : 0;   // 리틀엔디안이면 상위 워드가 [1]
function pow2(k) {
  if (k > 1023) return pow2(1023) * pow2(k - 1023);
  if (k < -1022) return pow2(-1022) * pow2(k + 1022);
  u32[HI] = (k + 1023) << 20; u32[1 - HI] = 0;
  return f64[0];
}
const LN2HI = 6.93147180369123816490e-01, LN2LO = 1.90821492927058770002e-10, INV_LN2 = 1.44269504088896338700e+00;
const P1 = 1.66666666666666019037e-01, P2 = -2.77777777770155933842e-03, P3 = 6.61375632143793436117e-05,
  P4 = -1.65339022054652515390e-06, P5 = 4.13813679705723846039e-08;
function dexp(x) {
  x = +x;
  if (x !== x) return NaN;
  if (x > 709.78) return Infinity;
  if (x < -745.2) return 0;
  if (Math.abs(x) < 1e-300) return 1 + x;
  const k = Math.round(x * INV_LN2);
  const hi = x - k * LN2HI, lo = k * LN2LO, r = hi - lo;
  const t = r * r, c = r - t * (P1 + t * (P2 + t * (P3 + t * (P4 + t * P5))));
  const y = 1 - ((lo - (r * c) / (2 - c)) - hi);
  return y * pow2(k);
}
const LG1 = 6.666666666666735130e-01, LG2 = 3.999999999940941908e-01, LG3 = 2.857142874366239149e-01, LG4 = 2.222219843214978396e-01,
  LG5 = 1.818357216161805012e-01, LG6 = 1.531383769920937332e-01, LG7 = 1.479819860511658591e-01;
function dlog(x) {
  x = +x;
  if (x !== x || x < 0) return NaN;
  if (x === 0) return -Infinity;
  if (x === Infinity) return Infinity;
  // x = m·2^k, m ∈ [√2/2, √2)
  f64[0] = x;
  let hx = u32[HI], k = 0;
  if (hx < 0x00100000) { f64[0] = x * 18014398509481984; hx = u32[HI]; k = -54; }   // 비정규수
  k += (hx >> 20) - 1023;
  hx &= 0x000fffff;
  const i = (hx + 0x95f64) & 0x100000;
  u32[HI] = hx | (i ^ 0x3ff00000);
  k += i >> 20;
  const f = f64[0] - 1, s = f / (2 + f), z = s * s, w = z * z;
  const t1 = w * (LG2 + w * (LG4 + w * LG6)), t2 = z * (LG1 + w * (LG3 + w * (LG5 + w * LG7)));
  const R = t2 + t1, hfsq = 0.5 * f * f;
  return k * LN2HI - ((hfsq - (s * (hfsq + R) + k * LN2LO)) - f);
}
function dpow(x, y) {
  x = +x; y = +y;
  if (y === 0) return 1;
  if (x !== x || y !== y) return NaN;
  if (y === 1) return x;
  if (y === 2) return x * x;
  if (y === 0.5 && x >= 0) return Math.sqrt(x);
  if (Number.isInteger(y) && Math.abs(y) <= 64) {
    let n = Math.abs(y), r = 1, p = x;
    while (n) { if (n & 1) r *= p; p *= p; n >>= 1; }
    return y < 0 ? 1 / r : r;
  }
  if (x === 0 || !isFinite(x) || !isFinite(y)) return NATIVE.pow(x, y);
  if (x < 0) return NaN;   // 음수 밑 + 비정수 지수
  return dexp(y * dlog(x));
}
function dhypot(...v) {
  let s = 0;
  for (let i = 0; i < v.length; i++) { const t = +v[i]; if (t === Infinity || t === -Infinity) return Infinity; s += t * t; }
  return Math.sqrt(s);
}
function dhypot2(x, y) {
  if (arguments.length !== 2) return dhypot(...arguments);
  x = +x; y = +y;
  return Math.sqrt(x * x + y * y);
}

// 지금은 안 쓰지만 나중에 쓰일 수 있는 함수들도 막아둠 (정밀도보다 같은 값이 중요)
const dlog2 = (x) => dlog(x) / 0.6931471805599453;
const dlog10 = (x) => dlog(x) / 2.302585092994046;
function dcbrt(x) {
  x = +x;
  if (x === 0 || !isFinite(x)) return x;
  const a = Math.abs(x);
  let y = dexp(dlog(a) / 3);
  y = y - (y * y * y - a) / (3 * y * y);   // 뉴턴 한 번
  return x < 0 ? -y : y;
}
const dexpm1 = (x) => (Math.abs(x) < 1e-5 ? x + x * x / 2 + x * x * x / 6 : dexp(x) - 1);
const dlog1p = (x) => (Math.abs(x) < 1e-5 ? x - x * x / 2 + x * x * x / 3 : dlog(1 + x));
const dsinh = (x) => (dexp(x) - dexp(-x)) / 2;
const dcosh = (x) => (dexp(x) + dexp(-x)) / 2;
const dtanh = (x) => { if (x > 20) return 1; if (x < -20) return -1; const e = dexp(2 * x); return (e - 1) / (e + 1); };

// --- 설치 ---
let simDepth = 0, installed = false;
function rand() { return simDepth ? sfc32() : NATIVE.random(); }
export function installDeterminism() {
  if (installed) return;
  installed = true;
  Object.assign(Math, { random: rand, sin: dsin, cos: dcos, tan: dtan, atan2: datan2, atan: datan, asin: dasin, acos: dacos, exp: dexp, log: dlog, pow: dpow, hypot: dhypot2,
    log2: dlog2, log10: dlog10, cbrt: dcbrt, expm1: dexpm1, log1p: dlog1p, sinh: dsinh, cosh: dcosh, tanh: dtanh });
}
export function uninstallDeterminism() {
  if (!installed) return;
  installed = false;
  Object.assign(Math, NATIVE);
}
export const isDeterministic = () => installed;
// 시뮬레이션 구간: 이 안에서만 Math.random 이 시드 난수
export function simRun(fn) {
  simDepth++;
  try { return fn(); } finally { simDepth--; }
}
export const __test = { dsin, dcos, datan2, dexp, dlog, dpow, dasin, dacos };
