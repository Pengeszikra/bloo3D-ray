// The body: a skeleton built straight into the pose, the clothes lofted along it in layers. Because every ring is placed on the
// posed bones (nothing is bent afterwards) elbows and knees keep their width, and the hands are led to the figure's own outline:
// "hands on the hips" finds the hips of a thin and of a very heavy figure alike. The same spec has the same mesh in every pose.
// The cut is of large flat planes: a boxy section, a waist, cloth that breaks at the elbow and the knee, and then the things that make
// a uniform a uniform (a yoke, pockets, a belt, straps), each lying on the planes of what is under it.
import { add, sub, mul, mad, unit, cross, dot, len, lerp, mix, clamp, smooth, along, rad, at, turn, hash, surface } from './mesh.mjs';
import { buildHead } from './head.mjs';

const UP = [0, 1, 0];
/** Elbow or knee: from a to a target with two bones, bending toward `pole`. Out of reach: stretched toward it. */
const twoBone = (a, target, l1, l2, pole) => {
  let d = sub(target, a);
  const reach = clamp(len(d), Math.abs(l1 - l2) * 1.05 + 1e-4, (l1 + l2) * 0.998);
  d = unit(d);
  const x = (l1 * l1 - l2 * l2 + reach * reach) / (2 * reach);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const side = unit(sub(pole, mul(d, dot(pole, d))));
  return { mid: add(mad(a, d, x), mul(side, h)), end: mad(a, d, reach) };
};

/**
 * What the garments are: ease (metres on a 1.8 m figure), how low they go, their collar and sleeves. `belted`: it ends in the trousers,
 * under a belt; `yoke`: the shoulders in a second colour; `chest`: pockets there; `fold`: how much the cloth creases (1 is a work suit).
 */
export const TOPS = {
  tee: { ease: 0.012, hem: 'hip', sleeve: 0.5, collar: 'crew' }, tank: { ease: 0.006, hem: 'hip', sleeve: 0, collar: 'crew' }, shirt: { ease: 0.014, hem: 'hip', sleeve: 1, collar: 'shirt', buttons: 1 },
  polo: { ease: 0.014, hem: 'hip', sleeve: 0.52, collar: 'shirt' }, sweater: { ease: 0.022, hem: 'hip', sleeve: 1, collar: 'crew', rib: true }, turtleneck: { ease: 0.012, hem: 'hip', sleeve: 1, collar: 'turtle' },
  hoodie: { ease: 0.026, hem: 'hip', sleeve: 1, collar: 'hood', rib: true, pouch: true }, dress: { ease: 0.01, hem: 'dress', sleeve: 0.42, collar: 'crew' }, crop: { ease: 0.008, hem: 'waist', sleeve: 0.35, collar: 'crew' },
  flightsuit: { ease: 0.018, belted: true, sleeve: 1, collar: 'ring', yoke: true, zip: true, chest: true, cuffs: true, fold: 1 }, coverall: { ease: 0.02, belted: true, sleeve: 1, collar: 'open', yoke: true, zip: true, chest: true, cuffs: true, fold: 1.1 },
  tunic: { ease: 0.014, belted: true, sleeve: 1, collar: 'high', yoke: true, zip: true, chest: true, cuffs: true, fold: 0.8 }, blouse: { ease: 0.014, belted: true, sleeve: 1, collar: 'shirt', cuffs: true, buttons: 1 },
};
export const OUTERS = {
  none: null, denim: { ease: 0.026, hem: 'hip', open: 20, collar: 'shirt', chest: true, cuffs: true, thick: 0.012 }, bomber: { ease: 0.032, hem: 'hip', open: 24, collar: 'band', rib: true, thick: 0.016 },
  puffer: { ease: 0.056, hem: 'hip', open: 0, collar: 'stand', puff: true, zip: true, thick: 0.03 }, longpuffer: { ease: 0.056, hem: 'thigh', open: 0, collar: 'stand', puff: true, zip: true, thick: 0.03 },
  parka: { ease: 0.045, hem: 'thigh', open: 16, collar: 'fur', pockets: 'low', flare: 0.04, thick: 0.02 }, raincoat: { ease: 0.035, hem: 'thigh', open: 0, collar: 'hood', zip: true, pockets: 'low', flare: 0.06, thick: 0.014 },
  blazer: { ease: 0.022, hem: 'crotch', open: 11, collar: 'lapel', pockets: 'low', button: true, thick: 0.012, fold: 0.35 }, peacoat: { ease: 0.034, hem: 'crotch', open: 0, collar: 'lapel', buttons: 2, flare: 0.02, thick: 0.02, fold: 0.5 },
  coat: { ease: 0.034, hem: 'knee', open: 12, collar: 'lapel', flare: 0.05, pockets: 'low', thick: 0.018, fold: 0.6 }, longcoat: { ease: 0.034, hem: 'shin', open: 0, collar: 'lapel', buttons: 1, flare: 0.08, thick: 0.018, fold: 0.6 },
  cardigan: { ease: 0.024, hem: 'crotch', open: 26, collar: 'none', thick: 0.014 }, vest: { ease: 0.05, hem: 'hip', open: 18, collar: 'stand', puff: true, sleeve: 0, thick: 0.026 }, waistcoat: { ease: 0.02, hem: 'hip', open: 9, collar: 'none', button: true, sleeve: 0, thick: 0.01, fold: 0.3 },
  uniform: { ease: 0.022, hem: 'thigh', open: 0, slit: true, collar: 'high', plastron: true, boards: true, cuffs: true, belt: true, flare: 0.05, thick: 0.014, fold: 0.5 }, crewjacket: { ease: 0.022, hem: 'belt', open: 0, collar: 'open', yoke: true, chest: true, cuffs: true, belt: true, thick: 0.012, fold: 0.8 },
  spacesuit: { ease: 0.05, hem: 'belt', open: 0, collar: 'ring', shells: true, controls: true, tank: true, cuffs: true, belt: true, thick: 0.02, fold: 0.8 }, utility: { ease: 0.03, hem: 'hip', open: 15, collar: 'none', sleeve: 0, chest: true, pockets: 'low', tape: true, thick: 0.014, fold: 0.6 },
  flannel: { ease: 0.024, hem: 'hip', open: 17, collar: 'shirt', chest: true, rolled: true, thick: 0.01, fold: 1 },
};
export const BOTTOMS = {
  trousers: { ease: 0.012, low: 0.02, fold: 0.6 }, slim: { ease: 0.005, low: 0.006, fold: 0.8 }, wide: { ease: 0.026, low: 0.05, fold: 0.6 }, cargo: { ease: 0.022, low: 0.026, pockets: true, blouse: true, fold: 1 }, rolled: { ease: 0.016, low: 0.024, cuff: true, fold: 0.8 },
  flight: { ease: 0.018, low: 0.02, pockets: true, blouse: true, fold: 1.1 }, uniformtrousers: { ease: 0.012, low: 0.012, blouse: true, fold: 0.6 }, dungarees: { ease: 0.02, low: 0.03, bib: true, pockets: true, fold: 1 },
  shorts: { ease: 0.026, to: 'knee', fold: 0.6 }, 'short-shorts': { ease: 0.02, to: 'thigh', fold: 0.5 }, skirt: { skirt: 'knee', flare: 0.05 }, miniskirt: { skirt: 'thigh', flare: 0.06 }, longskirt: { skirt: 'shin', flare: 0.09 }, pencil: { skirt: 'knee', flare: -0.01 }, leggings: { ease: 0.002, low: 0.002, fold: 0 },
};
export const SHOES = ['sneakers', 'hightops', 'boots', 'tallboots', 'formal', 'flats', 'sandals'];
export const POSES = ['stand', 'hips', 'hip-left', 'hip-right', 'crossed', 'pockets', 'walk', 'wave', 'phone', 'cup', 'cane', 'shy', 'strap', 'a-pose', 't-pose'];
export const PROPS = ['none', 'backpack', 'handbag', 'tote', 'crossbody', 'ball', 'medkit'];
const AZ = [0, 28, 58, 90, 122, 152, 180, 208, 238, 270, 302, 332];

export const buildBody = (P, B, spec) => {
  const { y, w } = B, k = B.H / 1.8;
  const top = TOPS[spec.top], outer = OUTERS[spec.outer], bottom = BOTTOMS[spec.bottom];
  const pose = spec.pose, seed = spec.seed ?? 0;
  const child = B.age === 'child';
  // --- the legs carry the pelvis: how high it stands follows from where the feet are
  const walk = pose === 'walk', tight = pose === 'a-pose' || pose === 't-pose';
  const hipX = Math.max(w.hip * 0.5, w.hip - w.thigh * 1.02), hipY = lerp(y.crotch, y.hip, 0.4);
  const l1 = hipY - y.knee, l2 = y.knee - y.ankle;
  const foot = (m) => [m * (tight ? hipX : walk ? hipX * 0.8 : spec.bottom === 'pencil' ? hipX * 0.92 : w.hip * 0.62 * B.stance + w.ankle * 0.5), y.ankle + (walk && m < 0 ? 0.05 * k : 0), walk ? m * 0.3 * (l1 + l2) * 0.8 : (hash(seed, 'foot', m) - 0.4) * 0.05 * k * (tight ? 0 : 1)];
  const bent = 1 - 0.035 * B.stoop - (walk ? 0.01 : 0.0015);
  const drop = Math.max(...[1, -1].map((m) => { const f = foot(m), dx = f[0] - m * hipX, dz = f[2] + 0.02 * k; return hipY - f[1] - Math.sqrt(((l1 + l2) * bent) ** 2 - dx * dx - dz * dz); }));
  const back = -0.075 * B.H * B.stoop; // a bent figure's hips go back, to stay over its feet
  const leg = Object.fromEntries([1, -1].map((m) => {
    const h = [m * hipX, hipY - drop, back], f = foot(m);
    const { mid, end } = twoBone(h, f, l1, l2, [m * 0.18, 0, 1]);
    return [m, { hip: h, knee: mid, ankle: end }];
  }));
  // --- the spine: upright to the hips, then bent forward by the stoop
  const lean = walk ? 0.05 : B.belly > 0.4 ? -0.05 : 0.0, bend = 1.02 * B.stoop;
  const pitchAt = (v) => { const u = clamp((v - y.hip) / (y.neck - y.hip)); return lean * smooth(u * 2) + bend * smooth(u * 0.92 + 0.04); };
  const twist = walk ? 0.12 : pose === 'hip-left' ? 0.05 : pose === 'hip-right' ? -0.05 : 0;
  const N = 28, path = [];
  for (let i = 0, o = [0, y.hip - drop, back]; i <= N; i++) {
    const v = lerp(y.hip, y.neck, i / N), t = pitchAt(v);
    path.push(o);
    o = add(o, mul([0, Math.cos(t), Math.sin(t)], (y.neck - y.hip) / N));
  }
  const spine = (v) => {
    if (v <= y.hip) return { o: [0, v - drop, back], x: [1, 0, 0], y: UP, z: [0, 0, 1] };
    const u = Math.min(((v - y.hip) / (y.neck - y.hip)) * N, N), i = Math.min(Math.floor(u), N - 1);
    const o = v > y.neck ? add(path[N], mul([0, Math.cos(pitchAt(v)), Math.sin(pitchAt(v))], v - y.neck)) : mix(path[i], path[i + 1], u - i);
    return turn({ o, x: [1, 0, 0], y: UP, z: [0, 0, 1] }, { pitch: pitchAt(v), yaw: twist * smooth(u / N) });
  };
  // --- the body's outline at a height: half width, front, back
  const yb = lerp(y.waist, y.hip, 0.45), yt = lerp(y.shoulder, y.neck, 0.55);
  const rear = B.butt * (1 - 0.7 * clamp(B.belly));
  const big = clamp(B.belly * 1.7); // how much of this is a heavy figure: a barrel from the front, the neck running down into the shoulders
  const C = w.chest, H_ = w.hip, S_ = w.shoulder;
  const rows = [
    [y.crotch - 0.01 * k, H_ * 0.66, H_ * 0.48, H_ * 0.52], [lerp(y.crotch, y.hip, 0.45), H_ * (0.98 - 0.06 * big), H_ * 0.64 + B.belly * C * 0.2, H_ * (0.6 + rear)],
    [y.hip, H_ * (1 - 0.08 * big), H_ * 0.64 + B.belly * C * 0.5, H_ * (0.6 + rear * 0.8)], [yb, Math.max(w.belly * 0.96, lerp(w.waist, H_, 0.5)), w.waist * 0.68 + B.belly * C * 0.82, lerp(w.waist, H_, 0.4) * 0.64 + B.belly * C * 0.08],
    [y.waist, w.waist * (1 + 0.05 * big), w.waist * 0.68 + B.belly * C * 0.8, w.waist * (0.62 + 0.12 * B.belly)], [lerp(y.waist, y.chest, 0.52), lerp(w.waist, C, 0.66 - 0.5 * big), C * (0.67 + 0.66 * B.belly + 0.16 * B.bust), C * 0.59],
    [y.chest, C, C * (0.7 + 0.24 * B.belly + 0.46 * B.bust), C * 0.64], [lerp(y.chest, y.shoulder, 0.62), Math.max(C, S_ + w.upperArm * 0.12), C * (0.62 + 0.14 * B.bust + 0.08 * B.belly), C * 0.64],
    [y.shoulder + w.upperArm * 0.32, S_ + w.upperArm * lerp(0.02, -0.3, big), C * 0.45, C * 0.55], [lerp(y.shoulder + w.upperArm * 0.32, y.neck, 0.68), lerp(S_, w.neck * 1.1, 0.56), C * 0.36, C * 0.45], [y.neck + 0.012 * k, w.neck * 1.2, w.neck * 1.05, w.neck * 1.14],
  ].sort((a, b) => a[0] - b[0]);
  // a big belly is round: more rings between the hips and the chest, on a smooth curve through the measured ones
  const curve = (i, c, t) => { const g = (j) => { const [p, q, s] = [rows[j - 1], rows[j], rows[j + 1]]; if (!p || !s) return 0; const a = (q[c] - p[c]) / (q[0] - p[0]), b = (s[c] - q[c]) / (s[0] - q[0]); return a * b <= 0 ? 0 : (2 * a * b) / (a + b); }; const h = rows[i + 1][0] - rows[i][0], u = t * t * (3 - 2 * t); return lerp(rows[i][c], rows[i + 1][c], u) + h * (g(i) * t * (1 - t) ** 2 - g(i + 1) * t * t * (1 - t)); };
  const table = rows.flatMap((q, i) => (B.belly > 0.3 && i > 0 && rows[i + 1] && rows[i + 1][0] <= y.chest + 1e-9 ? [q, [lerp(q[0], rows[i + 1][0], 0.5), ...[1, 2, 3].map((c) => curve(i, c, 0.5))]] : [q]));
  const round = lerp(0.8, 0.94, big); // the section: 1 is an ellipse, less is squarer
  const pick3 = (i) => table.map((r) => [r[0], r[i]]);
  const [tw, tf, tb] = [pick3(1), pick3(2), pick3(3)];
  const legAt = (m, v) => { // the middle and the radius of a leg at a height
    const L = leg[m], vy = v - drop;
    const p = vy > L.knee[1] ? mix(L.hip, L.knee, clamp((L.hip[1] - vy) / (L.hip[1] - L.knee[1]))) : mix(L.knee, L.ankle, clamp((L.knee[1] - vy) / (L.knee[1] - L.ankle[1])));
    return { p, r: along([[y.ankle, w.ankle], [lerp(y.ankle, y.knee, 0.62), w.calf], [y.knee, w.knee], [y.crotch, w.thigh]], v) };
  };
  const hull = (v, ease = 0, flare = 0) => {
    let a = along(tw, v), f = along(tf, v), b = along(tb, v);
    if (v < y.hip) for (const m of [1, -1]) { // what hangs lower goes round the legs
      const { p, r } = legAt(m, v);
      a = Math.max(a * (v < y.crotch ? 0 : 1), Math.abs(p[0]) + r); f = Math.max(f * (v < y.crotch ? 0.8 : 1), p[2] - back + r); b = Math.max(b * (v < y.crotch ? 0.8 : 1), back - p[2] + r);
    }
    if (v < y.crotch) { a = Math.max(a, along(tw, y.hip) * 0.94); f = Math.max(f, along(tf, y.hip) * 0.92); b = Math.max(b, along(tb, y.hip) * 0.92); } // cloth hangs from the widest place above it
    const g = flare * k * smooth((y.waist - v) / (y.waist - y.knee));
    return { w: a + ease + g, f: f + ease + g, b: b + ease + g };
  };
  const skin = (v, deg, e = 0, fl = 0) => { // a point on the outline
    const h = hull(v, e, fl), s = Math.sin(rad(deg)), c = Math.cos(rad(deg));
    const q = (t) => Math.sign(t) * Math.abs(t) ** round;
    return at(spine(v), q(s) * h.w, 0, q(c) * (c > 0 ? h.f : h.b));
  };
  const innerEase = top.ease * k, outerEase = outer ? outer.ease * k + innerEase * 0.6 : innerEase;
  const beltY = lerp(y.hip, y.waist, B.belly > 0.3 ? 0.5 : 0.86);
  const hems = { belt: beltY - 0.012 * k, waist: lerp(y.waist, y.hip, 0.25), hip: lerp(y.hip, y.crotch, 0.45), crotch: lerp(y.crotch, y.knee, 0.12), thigh: lerp(y.crotch, y.knee, 0.55), knee: y.knee + 0.02 * k, shin: lerp(y.knee, y.ankle, 0.5), dress: lerp(y.crotch, y.knee, child ? 0.5 : 0.8) };
  // --- arms: where the wrists go
  const wear = outer ?? top, sleeveEase = (outer && outer.sleeve !== 0 ? outer.ease * 0.62 + top.ease * 0.4 : top.ease * 0.8) * k;
  const [a1, a2] = B.arm, chestF = spine(y.chest), hip = hull(lerp(y.hip, y.crotch, 0.2), outerEase, outer?.flare ?? 0);
  const outside = (v, deg, more) => { const f = spine(v), h = hull(v, outerEase, outer?.flare ?? 0); return at(f, Math.sin(rad(deg)) * (h.w + more), 0, Math.cos(rad(deg)) * ((Math.cos(rad(deg)) > 0 ? h.f : h.b) + more)); };
  const arms = {};
  const cane = spec.cane || pose === 'cane';
  const caneX = w.shoulder * 0.9;
  const act = (m) => { // what this arm does
    if (cane && m > 0) return 'cane';
    if (pose === 'cane') return B.stoop > 0.75 ? 'cane2' : 'stand';
    if (pose === 'hip-left') return m > 0 ? 'hips' : 'stand';
    if (pose === 'hip-right') return m < 0 ? 'hips' : 'stand';
    if (pose === 'wave') return m < 0 ? 'wave' : 'stand';
    if (pose === 'phone' || pose === 'cup' || pose === 'strap') return m > 0 ? pose : 'stand';
    return pose;
  };
  for (const m of [1, -1]) {
    const S = at(spine(y.shoulder), m * w.shoulder, 0, 0);
    const does = act(m), fr = w.forearm + sleeveEase;
    let T, pole = [m * 0.5, -0.1, -1], dir = [0, -1, 0.12], palm = [-m, 0, 0], curl = 0.35, hide = false;
    const down = (z = 0.03) => { // hanging, clear of the hips and the belly
      const L = (a1 + a2) * 0.985, v = Math.max(S[1] + drop - L, y.knee), h = hull(clamp(v, y.crotch, y.hip), outerEase, outer?.flare ?? 0), mw = hull(yb, outerEase).w;
      const x = Math.max(w.shoulder + 0.02 * k, h.w + w.wrist * 1.1 + 0.012 * k, mw + fr * 0.6);
      return [m * x, S[1] - Math.sqrt(Math.max(0.01, L * L - (x - w.shoulder) ** 2)), S[2] + z * k];
    };
    if (does === 'stand') T = down(0.04);
    else if (does === 'walk') { T = down(0); T = [T[0], T[1] + 0.03 * k, S[2] - m * 0.22 * (a1 + a2)]; dir = [0, -1, -m * 0.35]; curl = 0.6; }
    else if (does === 'hips') { const v = lerp(y.hip, y.waist, 0.32); T = outside(v, m * 80, w.wrist * 0.9); T = mad(T, [m, 0, 0.1], 0.012 * k); pole = [m, 0.05, -0.55]; dir = [-m * 0.25, -0.55, 0.85]; palm = [-m, -0.1, -0.1]; curl = 0.25; }
    else if (does === 'pockets') { T = outside(lerp(y.hip, y.crotch, 0.1), m * 66, w.wrist * 0.25); pole = [m, 0, -0.7]; dir = [-m * 0.5, -1, 0.3]; hide = true; }
    else if (does === 'crossed') { // the elbow under the shoulder, the forearm level across the front, one over the other
      const v = Math.max(y.waist, y.shoulder - a1 * (m > 0 ? 0.8 : 0.86)), h = hull(v, outerEase), x = w.shoulder + a1 * 0.16 - a2 * 0.96;
      T = at(spine(v), m * x, 0, h.f + fr * (m > 0 ? 1.7 : 0.55)); pole = [m * 0.75, -1, -0.12]; dir = [-m, 0.12, -0.3]; palm = [0, 0, -1]; curl = 0.12;
    }
    else if (does === 'wave') { T = add(S, [m * a1 * 0.75, a2 * 0.92, 0.08 * k]); pole = [m * 0.4, -1, -0.1]; dir = [m * 0.12, 1, 0]; palm = [0, 0, 1]; curl = 0.05; }
    else if (does === 'phone') { const v = y.chest; T = at(spine(v), m * w.shoulder * 0.62, 0.0, hull(v, outerEase).f + 0.15 * k); pole = [m * 0.6, -1, -0.2]; dir = [-m * 0.35, 0.6, 0.3]; palm = [-m * 0.5, 0.3, -0.7]; curl = 0.75; }
    else if (does === 'cup') { const v = lerp(y.chest, y.waist, 0.35); T = at(spine(v), m * w.shoulder * 0.86, 0, hull(v, outerEase).f + 0.13 * k); pole = [m * 0.7, -1, -0.3]; dir = [-m * 0.3, 0.12, 1]; palm = [-m, 0, 0]; curl = 0.9; }
    else if (does === 'strap') { const v = lerp(y.chest, y.shoulder, 0.35); T = at(spine(v), m * w.shoulder * 0.62, 0, hull(v, outerEase).f + 0.04 * k); pole = [m * 0.8, -1, -0.1]; dir = [-m * 0.35, 0.8, -0.05]; palm = [0, 0, -1]; curl = 0.9; }
    else if (does === 'shy') { const v = y.crotch; T = at(spine(v), m * w.wrist * 1.3, 0.01, hull(v, outerEase, outer?.flare ?? 0).f + fr); pole = [m, -0.2, -0.5]; dir = [-m * 0.6, -0.9, 0.05]; palm = [0, 0, -1]; }
    else if (does === 'cane' || does === 'cane2') { const h = Math.min(y.hip * 1.08, S[1] - 0.12 * k); T = [does === 'cane2' ? caneX * 0.86 : caneX, h + (does === 'cane2' ? 0.035 * k : 0), S[2] + (a1 + a2) * 0.62]; if (does === 'cane2') T[0] = caneX - 0.03 * k; pole = [m * 0.6, -1, -0.5]; dir = [0, -0.35, 1]; palm = [0, -1, -0.2]; curl = 0.95; }
    else if (does === 'a-pose') { T = add(S, mul(unit([m * 0.72, -1, 0]), (a1 + a2) * 0.99)); dir = [m * 0.72, -1, 0]; palm = [-m, -0.72, 0]; curl = 0.12; }
    else { T = add(S, [m * (a1 + a2) * 0.997, 0, 0]); dir = [m, 0, 0]; palm = [0, -1, 0]; curl = 0.05; }
    const { mid: E, end: W } = twoBone(S, T, a1, a2, pole);
    if (does === 'stand') dir = unit(add(mul(unit(sub(W, E)), 1.5), [-m * 0.18, 0, 0.12]));
    arms[m] = { S, E, W, dir: unit(dir), palm, curl, hide, does };
  }

  // ================= clothes
  const ringsOf = (ys, ease, fl, arc, dy = () => 0) => ys.map((v, i) => arc(v, i).map(([deg, de], j) => skin(v + dy(v, i, j), deg, ease(v, i, j) + de, fl)));
  const shades = (base, i, a, j) => { // a cloth's pattern
    const p = spec.pattern;
    if (!p || p === 'plain' || base.replace('Sleeve', '') !== spec.patternOn) return base;
    if (p === 'stripes') return a % 2 ? 'accent' : base;
    if (p === 'check') return (a + j) % 2 ? 'accent' : base;
    if (p === 'spots') return hash(seed, 'p', a, j) > 0.66 ? 'accent' : base;
    return p === 'print' && a > i * 0.45 && a < i * 0.8 && (j === 0 || j === 11) ? 'accent' : base;
  };
  const crease = (...n) => hash(seed, 'fold', ...n) * 2 - 1; // where cloth gives way: -1…1, always the same for the same figure
  const belted = !!top.belted || !!outer?.belt || !!bottom.bib || (spec.tuck && top.hem === 'hip' && !top.rib);
  // --- what lies on cloth
  /** A piece on a surface: rows [height, from, to] in degrees round the body; it bends where the cloth under it bends. */
  const sheetOn = (S, rows, off, mat, { deep = 0.012, by = 'v' } = {}) => {
    const n = S.count, full = rows.flatMap((q, i) => { // a row at every ring it crosses
      const next = rows[i + 1]; if (!next) return [q];
      const lo = Math.min(q[0], next[0]), hi = Math.max(q[0], next[0]), at_ = S.keys.filter((v) => v > lo + 0.004 * k && v < hi - 0.004 * k);
      if (next[0] < q[0]) at_.reverse();
      return [q, ...at_.map((v) => { const t = (v - q[0]) / (next[0] - q[0]); return [v, lerp(q[1], next[1], t), lerp(q[2], next[2], t)]; })];
    });
    const span = ([v, a, b]) => { const u0 = by === 'u' ? a : S.place(v, a); let u1 = by === 'u' ? b : S.place(v, b); if (u1 < u0 - 1e-6 && b > a) u1 += n; return [u0, u1]; };
    const [f0, f1] = span(full[Math.floor(full.length / 2)]), cuts = [0, 1];
    for (let i = Math.ceil(f0 + 0.05); i < f1 - 0.05; i++) cuts.push((i - f0) / (f1 - f0));
    cuts.sort((a, b) => a - b);
    const put = (o) => full.map((q) => { const [u0, u1] = span(q); return cuts.map((t) => S.on(q[0], 0, o, lerp(u0, u1, t))); });
    P.sheet(put(off * k), put(-deep * k), S.inside(full[0][0]), mat);
  };
  /** A band all the way round a sleeve, a boot or the waist. */
  const ringOn = (S, v0, v1, off, mat) => {
    const vs = [v0, ...S.keys.filter((v) => v > v0 + 1e-3 && v < v1 - 1e-3), v1], ring = (v, o) => Array.from({ length: S.count }, (_, i) => S.on(v, 0, o * k, i));
    P.loft([ring(v0, -0.006), ...vs.map((v) => ring(v, off)), ring(v1, -0.006)], mat, { loop: true });
  };
  /** A strap along a way of [height, azimuth]. */
  const strapOn = (S, way, half, off, mat) => {
    const fine = way.flatMap(([v, a], i) => { const q = way[i + 1]; return q ? [0, 0.34, 0.67].map((t) => [lerp(v, q[0], t), lerp(a, q[1], t)]) : [[v, a]]; });
    const mid = fine.map(([v, a]) => S.on(v, a, 0)), nor = fine.map(([v, a], i) => unit(sub(S.on(v, a, 0.01), mid[i])));
    P.loft(mid.map((p, i) => {
      const t = unit(sub(mid[Math.min(i + 1, mid.length - 1)], mid[Math.max(i - 1, 0)])), c = unit(cross(nor[i], t));
      return [[-1, -0.006], [1, -0.006], [1, off], [-1, off]].map(([a, o]) => add(p, add(mul(c, a * half * k), mul(nor[i], o * k))));
    }), mat);
  };
  // --- the trunk
  const neckTop = y.neck + 0.004 * k, yokeV = lerp(y.chest, y.shoulder, 0.42);
  const trunk = (name, mat, ease, hemY, { flare = 0, puff = false, rib = false, open = 0, button = false, thick = 0.012, topY = neckTop, fold = 0.6, yoke = false, toBelt = false, bottomY = null } = {}) => {
    let ys = [hemY, ...table.map((r) => r[0]).filter((v) => v > hemY + 0.03 * k && v < topY - 0.012 * k), topY];
    if (toBelt) ys = ys.flatMap((v, i) => (i === 0 ? [v, beltY + 0.012 * k, beltY + 0.062 * k] : v < beltY + 0.1 * k ? [] : [v]));
    if (hemY < y.crotch - 0.1 * k) ys.splice(1, 0, lerp(hemY, y.crotch, 0.5));
    if (yoke) { ys = ys.filter((v) => Math.abs(v - yokeV) > 0.022 * k); ys.push(yokeV); ys.sort((a, b) => a - b); }
    if (puff) { // the quilting: a seam, a bulge, a seam …
      const a = hemY, b = lerp(y.chest, y.shoulder, 0.75), n = Math.max(3, Math.round((b - a) / (0.085 * k)));
      ys = [...Array.from({ length: n * 2 + 1 }, (_, i) => lerp(a, b, i / (n * 2))), ...ys.filter((v) => v > b + 0.02 * k)];
    }
    const quilt = (v, i) => (puff && v < y.shoulder && i % 2 === 0 ? -0.024 * k : 0);
    const drape = (v, i) => (rib && i === 0 ? -0.55 * ease : 0) + (v > yt ? -0.5 * ease * clamp((v - yt) / (y.neck - yt)) : 0) + (toBelt ? (i < 2 ? -0.35 * ease : i === 2 ? 0.006 * k : 0) : 0);
    // below the waist a garment also clears what is worn under it
    const under = ((bottom.ease ?? 0.012) * (bottom.to ? 1.7 : 1) + (name === 'top' ? 0.016 : 0.03)) * k, wider = Math.max(0, (bottom.flare ?? 0) - flare) * k;
    const clear = (v) => Math.max(0, under - Math.max(0, ease - 0.012 * k)) * smooth((y.waist - v) / (y.waist - y.hip) / 0.6) + wider * smooth((y.waist - v) / (y.waist - y.knee));
    // the creases: most just over the waist, hardly any at the neck; what hangs free falls in long folds
    const soft = puff ? 0 : fold * 0.0085 * k, much = (v) => (v > y.shoulder ? 0.25 : v > y.chest ? 0.7 : v > beltY + 0.03 * k ? 1.15 : toBelt ? 0.2 : 0.7), n = AZ.length;
    const hang = (v, j) => (v < y.crotch + 0.02 * k ? fold * 0.011 * k * (j % 2 ? 1 : -0.6) * smooth((y.crotch + 0.02 * k - v) / (0.25 * k)) : 0);
    const give = (v, i, j) => (j % n === 0 && !open ? 0.3 : 1) * soft * much(v) * crease(name, i, j % n) + hang(v, j);
    const e = (v, i, j = 0) => ease + quilt(v, i) + drape(v, i) + (toBelt ? 0 : clear(v)) + give(v, i, j);
    const dy = (v, i, j) => (i === 0 || v >= topY || Math.abs(v - yokeV) < 1e-6 ? 0 : 1.5 * soft * much(v) * crease(name, 'y', i, j % n)), T_ = thick * k;
    P.part(name);
    const m_ = (r, i) => (rib && r <= 1 ? 'trim' : yoke && ys[r] >= yokeV - 1e-6 ? 'yoke' : shades(mat, ys.length, r, i % AZ.length));
    if (!open) {
      const R = ringsOf(ys, e, flare, () => AZ.map((a) => [a, 0]), dy);
      P.loft([ringsOf([hemY + 0.035 * k], () => (toBelt || B.belly > 0.3 ? -0.012 * k : Math.max(0, ease - T_ - 0.004 * k)), flare, () => AZ.map((a) => [a, 0]))[0], ...R], (r, i) => m_(Math.max(0, r - 1), i), { bulge1: 0.01 * k });
      return Object.assign(surface(R, ys, AZ, (v) => spine(v).o), { count: n });
    }
    const arc = (v) => { const a0 = gapAt(v), a = [a0, ...[0.28, 0.58].map((t) => lerp(a0, 90, t)), 90, 122, 152, 180]; return [...a, ...a.slice(0, -1).reverse().map((q) => 360 - q)]; };
    const both = (v) => { const a = arc(v); return [...a.map((q) => [q, 0]), ...a.map((q) => [q, -T_]).reverse()]; };
    const pair = (f) => (v, i, j) => f(v, i, j > 12 ? 25 - j : j); // (the lining creases with the cloth)
    const R = ringsOf(ys, pair(e), flare, both, pair(dy));
    P.loft(R, (r, i) => (i > 12 && i < 25 ? 'lining' : rib && r === 0 ? 'trim' : yoke && ys[r] >= yokeV - 1e-6 ? 'yoke' : shades(mat, ys.length, r, i)), { cap: 'strip' });
    return Object.assign(surface(R.map((q) => q.slice(0, 13)), ys, (i) => arc(ys[i]), (v) => spine(v).o), { count: 13 });
  };
  /** Half the opening of a coat at a height: a buttoned one is shut at the waist and opens to the shoulders. */
  const gapAt = (v) => {
    const o = outer?.slit ? 3 : outer.open;
    if (outer?.slit) return lerp(3, 17, clamp((beltY - v) / (0.5 * k)));
    if (outer.button) return v < y.waist ? lerp(2.5, 11, clamp((y.waist - v) / (0.3 * k))) : lerp(2.5, 20, smooth((v - y.waist) / (y.neck - y.waist)) ** 0.8);
    return o * (v < y.crotch ? 0.8 : v > y.chest ? lerp(1.25, 2.1, clamp((v - y.chest) / (y.neck - y.chest))) : 1);
  };
  const collar = (kind, mat, ease) => {
    if (!kind || kind === 'none') return;
    const f = spine(y.neck), rx = w.neck * 1.1 + ease * 0.75, rf = w.neck * 1.0 + ease * 0.75, rb = w.neck * 1.12 + ease * 0.75;
    const pt = (deg, out, dy) => { const s = Math.sin(rad(deg)), c = Math.cos(rad(deg)); return at(f, s * (rx + out), dy, c * ((c > 0 ? rf : rb) + out)); };
    const c1 = (deg) => Math.max(0, Math.cos(rad(deg))), e = k;
    P.part(mat === 'top' ? 'top_collar' : 'outer_collar');
    const loop = (sec, mt = mat) => P.loft(AZ.map((a) => sec(a).map(([o, dy]) => pt(a, o * e, dy * e))), mt, { loop: true });
    if (kind === 'crew') loop((a) => [[-0.01, -0.016 - 0.012 * c1(a)], [0.004, 0.006 - 0.016 * c1(a)], [0.018, 0.002 - 0.018 * c1(a)], [0.026, -0.022 - 0.014 * c1(a)]], mat === 'top' ? 'topTrim' : mat);
    if (kind === 'turtle') loop((a) => [[-0.012, -0.03], [0.0, 0.05], [0.014, 0.052], [0.024, 0.012], [0.02, -0.03]]);
    if (kind === 'band') loop(() => [[-0.004, -0.03], [0.002, 0.03], [0.018, 0.03], [0.028, -0.03]], 'trim');
    if (kind === 'stand') loop((a) => [[-0.004, -0.04], [0.004, 0.052], [0.026, 0.06], [0.05, 0.02], [0.05, -0.04]]);
    if (kind === 'ring') { // the lock ring of a helmet
      loop(() => [[0.0, -0.03], [0.0, 0.014], [0.036, 0.014], [0.044, -0.01], [0.044, -0.03]], 'dark');
      loop(() => [[0.004, 0.012], [0.006, 0.038], [0.034, 0.038], [0.040, 0.030], [0.040, 0.012]], 'metalPale');
    }
    if (kind === 'high') { // a uniform's collar, closed in front
      loop((a) => [[0.004, -0.02], [0.004, 0.064], [0.016, 0.066], [0.016, 0.03], [0.034, -0.03]], 'collar');
      P.plate([[-7, 0.02], [7, 0.02], [7, 0.066], [-7, 0.066]].map(([a, dy]) => pt(a, 0.022 * e, dy * e)), mul(f.z, -0.012 * k), 'trim');
    }
    if (kind === 'fur') { P.part('fur'); loop((a) => { const q = 0.03 + 0.012 * hash(seed, 'f', a) + 0.02 * (1 - c1(a)) * 0.6, dy = -0.05 * c1(a) + 0.01; return [[0.004, dy - q], [-0.006, dy + q * 0.7], [0.03, dy + q * 1.25], [0.03 + q * 1.4, dy + q * 0.3], [0.03 + q, dy - q]]; }, 'fur'); }
    if (kind === 'hood' || kind === 'fur') { // the hood lying on the back
      P.part('hood_down');
      const az = [100, 126, 152, 180, 208, 234, 260];
      P.loft(az.map((a) => { const q = Math.sin(rad((a - 80) * 0.9)); return [[0.0, -0.01], [0.012, 0.035 * q + 0.012], [0.05 + 0.03 * q, 0.03 * q], [0.055 + 0.035 * q, -0.05 * q - 0.02], [0.03, -0.12 * q - 0.02]].map(([o, dy]) => pt(a, o * e, dy * e)); }), mat);
      if (kind === 'hood') { P.part(mat === 'top' ? 'top_collar' : 'outer_collar'); loop((a) => [[-0.006, -0.025 - 0.02 * c1(a)], [0.002, 0.028 - 0.05 * c1(a)], [0.026, 0.028 - 0.05 * c1(a)], [0.034, -0.03 - 0.02 * c1(a)]]); }
    }
    if (kind === 'shirt' || kind === 'lapel' || kind === 'open') {
      const g = kind === 'shirt' ? 12 : kind === 'open' ? 30 : 26, az = [g, 48, 84, 122, 152, 180, 208, 238, 276, 312, 360 - g], big = kind === 'shirt' ? 1 : 1.35;
      P.loft(az.map((a) => { const d = -0.03 * c1(a) * big; return [[-0.004, -0.012 + d], [0.004, 0.034 + d * 0.5], [0.014 * big, 0.036 + d * 0.5], [0.034 * big, -0.012 * big + d]].map(([o, dy]) => pt(a, o * e, dy * e)); }), kind === 'open' ? 'collar' : mat);
    }
  };
  // --- sleeves. Along the arm: inside the shoulder, its cap, and then a ring where the cloth bunches, leans and is drawn in again
  const armPts = ({ S, E, W }, m, u, f, { to = 1, rolled = false, cloth = true } = {}) => {
    const fr = spine(y.shoulder), a = (t) => mix(S, E, t), b = (t) => mix(E, W, t);
    const all = [
      [at(fr, m * (w.shoulder - u * 0.85), u * (0.14 - 0.22 * big), 0), u * 0.96, u * 0.8, 0], [add(mix(S, a(0.05), 1), mul(fr.y, -u * 0.08)), u * 1.1, u, 0.006], [a(0.24), u * 1.08, u * 1.0, 0.016], [a(0.52), u * 0.97, u * 0.91, -0.01], [a(0.83), u * 0.93, u * 0.87, 0.02],
      [E, u * 0.98, u * 0.9, -0.016], [b(0.24), f * 1.06, f, 0.016],
    ];
    if (to < 1) return [all[0], all[1], [a(to * 0.6), u * 1.08, u * 1.02, 0.004], [a(to * 1.2), u * 1.1, u * 1.06, 0.01], [a(to * 1.2 + 0.004), u * 0.8, u * 0.76, 0]];
    if (rolled) return [...all, [b(0.33), f * 1.18, f * 1.12, 0.006], [b(0.43), f * 1.18, f * 1.12, 0.004], [b(0.435), f * 0.72, f * 0.7, 0]];
    return cloth ? [...all, [b(0.52), f * 1.0, f * 0.95, -0.008], [b(0.8), f * 1.03, f * 0.98, 0.014], [b(0.95), f * 0.84, f * 0.8, 0], [b(0.955), f * 0.6, f * 0.58, 0]] : [...all, [b(0.6), f * 0.86, f * 0.82, 0], [W, w.wrist, w.wrist * 0.92, 0]];
  };
  const side = (m) => (m > 0 ? 'L' : 'R');
  const sleeve = (part, mat, m, ease, { to = 1, puff = false, rolled = false, fold = 0.6, cuff = null, cap = null, capTo = 2 } = {}) => {
    const q = armPts(arms[m], m, w.upperArm * 0.92 + ease * 0.62, w.forearm * 0.95 + ease * 0.6, { to, rolled });
    P.part(`${part}.${side(m)}`);
    let pts = q.map((a) => a[0]), rr = q.map((a) => [a[1], a[2]]), sh = q.map((a) => a[3] * k * Math.min(1.1, fold * 1.2));
    if (puff && to >= 1) { // more rings: seams and bulges
      const pp = pts.slice(0, 2), r2 = rr.slice(0, 2);
      for (let i = 2; i < pts.length - 1; i++) { pp.push(mix(pts[i - 1], pts[i], 0.5)); r2.push([0, 1].map((c) => (rr[i - 1][c] + rr[i][c]) / 2 - 0.014 * k)); pp.push(pts[i]); r2.push(rr[i]); }
      [pts, rr, sh] = [pp, r2, pp.map(() => 0)];
    }
    const opt = { side: [0, 0, 1], n: 8, shear: sh, fold: (i, j) => (i < 1 || puff || (to < 1 && i > 2) ? [0, 0, 0] : [0, 1, 2].map((c) => 0.006 * k * fold * crease(part, m, i, j, c))) };
    const rings = P.tubeRings(pts, rr, opt);
    P.loft(rings, (s, i) => (cap && s < capTo ? cap : shades(mat, 8, s, i)), { bulge1: to < 1 || rolled ? -0.02 * k : 0 });
    const S = Object.assign(surface(rings, rings.map((_, i) => i), Array.from({ length: 8 }, (_, i) => i * 45), (v) => mix(pts[Math.floor(v)], pts[Math.min(Math.floor(v) + 1, pts.length - 1)], v % 1)), { count: 8 });
    if (cuff && to >= 1 && !rolled) { const { E, W } = arms[m], r = w.forearm * 0.95 + ease * 0.6; P.part(`${part}_cuff.${side(m)}`).tube([mix(E, W, 0.87), mix(E, W, 1.01)], [Math.max(r * 0.92, w.wrist + 0.008 * k), Math.max(r * 0.86, w.wrist + 0.006 * k)].map((a) => [a, a * 0.95]), cuff, { side: [0, 0, 1] }); }
    return S;
  };
  const LEG = { side: [1, 0, 0], n: 8 };
  const legPts = (m) => { // a bare leg, or a stocking (a narrow skirt holds the thighs in)
    const w = spec.bottom === 'pencil' ? { ...B.w, thigh: B.w.thigh * 0.88 } : B.w, L = leg[m], d1 = unit(sub(L.knee, L.hip)), d2 = unit(sub(L.ankle, L.knee)), q = Math.min(w.knee * 0.8, l2 * 0.2, l1 * 0.22);
    return [[add(L.hip, [-m * w.thigh * 0.08, w.thigh * 0.35, 0]), w.thigh * 0.94], [mad(L.hip, d1, l1 * 0.16), w.thigh], [mad(L.hip, d1, l1 * 0.55), lerp(w.thigh, w.knee, 0.45)], [mad(L.knee, d1, -q), w.knee], [L.knee, w.knee], [mad(L.knee, d2, q), w.knee * 0.94], [mad(L.knee, d2, l2 * 0.36), w.calf], [mad(L.ankle, d2, -0.012 * k), w.ankle]];
  };
  const tubeOf = (q, mat, o) => P.tube(q.map((a) => a[0]), q.map((a) => a[1]), mat, o);
  // --- below the waist
  const seatOf = (mat, ease, to = lerp(y.hip, y.waist, B.belly > 0.3 ? 0.2 : 0.55)) => P.part('underwear').loft([[y.crotch - 0.03 * k, 0.55], [y.crotch + 0.005 * k, 0.92], [lerp(y.crotch, y.hip, 0.5), 1], [y.hip, 1], [to, 1]].map(([v, s]) => AZ.map((a) => { const h = hull(Math.max(v, y.crotch + 0.004), ease), q = (t) => Math.sign(t) * Math.abs(t) ** round, c = Math.cos(rad(a)); return at(spine(v), q(Math.sin(rad(a))) * h.w * s, 0, q(c) * (c > 0 ? h.f : h.b) * s); })), mat);
  // trousers in one piece: the seat's last ring parts into the two legs, so there is no seam to see
  const tall = spec.shoes === 'boots' || spec.shoes === 'tallboots', tucked = tall && !bottom.to && (bottom.blouse || (spec.shoes === 'tallboots' && (bottom.low ?? 0) < 0.03)); // in the boots
  const shaftTop = spec.shoes === 'tallboots' ? 0.8 : 0.62; // of the shin
  const pants = (ease, low, to) => {
    const wide = ease * 0.7, top_ = belted ? beltY + 0.012 * k : lerp(y.hip, y.waist, B.belly > 0.3 ? 0.2 : 0.55), fork = y.crotch - 0.02 * k, fold = bottom.fold ?? 0.6;
    const levels = [[top_, 0], [y.hip, 0], [lerp(y.crotch, y.hip, 0.5), 0.15], [lerp(y.crotch, y.hip, 0.12), 0.3]];
    if (belted) levels.splice(1, 0, [lerp(y.hip, top_, 0.5), 0]);
    const last = levels.length - 1, pts = levels.flatMap(([v, t], r) => AZ.map((a, j) => skin(v, a, lerp(wide, ease, t) + (r && r < last ? 0.006 * k * fold * crease('seat', r, j) : 0))));
    const n = AZ.length, faces = [], q = (r, i) => r * n + ((i + n) % n);
    for (let r = 0; r < last; r++) for (let i = 0; i < n; i++) faces.push({ v: [q(r, i), q(r, i + 1), q(r + 1, i + 1), q(r + 1, i)], mat: shades('bottom', 7, r, i) });
    const lid = (ring, o) => { pts.push(o); const c = pts.length - 1; ring.forEach((a, i) => faces.push({ v: [ring[(i + 1) % ring.length], a, c], mat: shades('bottom', 7, 6, i) })); };
    lid(Array.from({ length: n }, (_, i) => q(0, i)), at(spine(top_), 0, 0, 0));
    const fc = pts.push(at(spine(fork), 0, 0, 0)) - 1, made = {};
    for (const m of [1, -1]) {
      const L = leg[m], d1 = unit(sub(L.knee, L.hip)), d2 = unit(sub(L.ankle, L.knee));
      const y0 = Math.min(fork - 0.012 * k - drop, L.hip[1] - l1 * 0.12), t0 = (L.hip[1] - y0) / (L.hip[1] - L.knee[1]);
      const thigh = (t, more, lean = 0, deep = 1.07) => { const r = lerp(w.thigh, w.knee, clamp((t - t0) / (1 - t0)) ** 1.15) + more; return [mix(L.hip, L.knee, t), r * 0.97, r * deep, lean]; }; // down the thigh, evenly from where the legs part
      const shin = (t, r, lean = 0) => [mix(L.knee, L.ankle, t), r * 0.97, r * 1.05, lean], bar = l1 * 0.13 / l1, c = w.calf, a = w.ankle, cut = Math.max(to, t0 + 0.2);
      const chain = to < 1 ? [thigh(t0, ease * 1.1), thigh((t0 + cut) / 2, ease * 1.3, 0.006), thigh(cut, ease * 1.6, 0.004)]
        : [thigh(t0, ease * 0.8), thigh(lerp(t0, 1, 0.42), ease * 0.9, 0.014), thigh(1 - bar, ease * 0.95, -0.014), [L.knee, w.knee * 1.03 + ease, w.knee * 1.12 + ease, 0.02], shin(0.17, w.knee * 0.9 + ease * 0.8 + low * 0.15, -0.012),
          ...(tucked ? [shin(1 - shaftTop - 0.13, Math.max(c, w.knee * 0.92) + ease * 0.7 + low * 0.25, 0.01), shin(1 - shaftTop - 0.02, Math.max(c, w.knee * 0.92) + ease * 0.8 + low * (bottom.blouse ? 0.75 : 0.1), 0.018), shin(1 - shaftTop + 0.05, c * 0.82, 0)]
            : [shin(0.42, c * 0.97 + ease * 0.55 + low * 0.35, 0.01), shin(0.72, lerp(c, a, 0.5) + ease * 0.5 + low * 0.65, -0.01), shin(0.9, a * 1.12 + ease * 0.45 + low * 0.9, 0.012), shin(1.0, a * 1.1 + ease * 0.4 + low * 0.95, 0)])];
      let ring = m > 0 ? [0, 1, 2, 3, 4, 5, 6].map((i) => q(last, i)) : [6, 7, 8, 9, 10, 11, 0].map((i) => q(last, i));
      ring.push(fc);
      const from = m > 0 ? -45 : 135, rings = []; // where round the leg the ring's first point is
      chain.forEach(([p, rx, rz, lean], j) => {
        const a1_ = j ? unit(sub(p, chain[j - 1][0])) : null, b = chain[j + 1] ? unit(sub(chain[j + 1][0], p)) : null, own = unit(a1_ && b ? add(a1_, b) : (a1_ ?? b)), d = unit(mix([0, -1, 0], own, Math.min(1, j * 0.2))); // the first ring lies level, the next ones tilt little by little: on a short thick thigh they would cut into each other
        const sx = unit(sub([1, 0, 0], mul(d, d[0]))), sz = cross(sx, d);
        const next = ring.map((_, i) => {
          const g = rad(from + i * 45), z = Math.cos(g), f_ = j && j < chain.length - 1 ? 0.0065 * k * fold : 0;
          const c_ = add(p, add(add(mul(sx, Math.sin(g) * rx + f_ * crease('leg', m, j, i)), mul(sz[2] > 0 ? sz : mul(sz, -1), z * rz + f_ * crease('leg', m, j, i, 'z'))), mul(d, lean * k * fold * Math.sin(g * m + 0.6))));
          if (p[1] > L.knee[1] + l1 * 0.3) c_[0] = m * Math.max(m * c_[0], 0.003 * k); // the thighs meet in the middle and stay on their sides
          return pts.push(c_) - 1;
        });
        const outer_ = (i) => (m > 0 ? i === 2 || i === 3 : i === 2 || i === 3); // the faces on the outside of the leg
        ring.forEach((v, i) => { const i2 = (i + 1) % ring.length; faces.push({ v: [v, ring[i2], next[i2], next[i]], mat: spec.stripe && j && outer_(i) ? 'stripe' : shades('bottom', 7, 3 + j, m > 0 ? i : i + 6) }); });
        ring = next; rings.push(next.map((i) => pts[i]));
      });
      const [e, f_] = [chain.at(-1)[0], chain.at(-2)[0]];
      lid([...ring].reverse(), mad(e, unit(sub(f_, e)), 0.03 * k));
      made[m] = Object.assign(surface(rings, rings.map((_, i) => i), Array.from({ length: 8 }, (_, i) => from + i * 45), (v) => mix(chain[Math.floor(v)][0], chain[Math.min(Math.floor(v) + 1, chain.length - 1)][0], v % 1)), { count: 8 });
    }
    P.part('bottom').solid(pts, faces);
    return made;
  };
  const bare = spec.legs === 'tights' ? 'tights' : 'skin';
  const dressed = spec.top === 'dress';
  if (bottom.skirt || dressed) {
    seatOf('tights', 0.002 * k);
    for (const m of [1, -1]) { P.part(`leg.${side(m)}`); tubeOf(legPts(m), bare, LEG); }
    if (!dressed) {
      const hem = { knee: hems.knee, thigh: hems.thigh, shin: hems.shin }[bottom.skirt], ys = [hem, lerp(hem, y.crotch, 0.55), lerp(y.crotch, y.hip, 0.3), y.hip, belted ? beltY + 0.012 * k : lerp(y.hip, y.waist, 0.6)], narrow = bottom.flare < 0;
      const fold = (v, j) => (v < y.hip ? (narrow ? 0.002 : 0.009) * k * (j % 2 ? 1 : -0.7) * smooth((y.hip - v) / (y.hip - hem) + 0.2) : 0);
      P.part('skirt').loft([AZ.map((a) => skin(hem + 0.04 * k, a, 0.004 * k, bottom.flare)), ...ys.map((v) => AZ.map((a, j) => skin(v, a, (v < y.hip ? (narrow ? 0.03 : 0.024) : 0.01) * k + fold(v, j), bottom.flare)))], (r, i) => shades('bottom', 5, r, i));
    }
  } else {
    const to = bottom.to === 'knee' ? 0.86 : bottom.to === 'thigh' ? 0.42 : 1, more = spec.outer === 'spacesuit' ? 0.016 : 0;
    const legs_ = pants((bottom.ease + more) * k, Math.max(bottom.low ?? 0, to < 1 || tucked ? 0 : tall ? 0.034 : 0.013) * k, to);
    for (const m of [1, -1]) {
      const n = side(m), S = legs_[m], L = leg[m];
      if (to < 1) { // the bare leg starts inside the shorts
        const q = legPts(m).slice(3), t = 1 - Math.min(w.knee * 0.8, l2 * 0.2, l1 * 0.22) / l1 - (to < 0.6 ? 0.3 : 0.1);
        P.part(`leg.${n}`); tubeOf([[mix(L.hip, L.knee, t), lerp(w.thigh, w.knee, to < 0.6 ? 0.45 : 0.8)], ...q], bare, LEG);
        continue;
      }
      if (bottom.cuff) { P.part(`cuff.${n}`); ringOn(S, S.keys.length - 2.1, S.keys.length - 1.02, 0.008, 'cuff'); }
      if (bottom.pockets) { P.part(`cargo.${n}`); const c = m * 90; sheetOn(S, [[1.72, c - 34, c + 34], [0.92, c - 34, c + 34]], 0.014, 'pocket'); sheetOn(S, [[1.1, c - 38, c + 38], [0.84, c - 38, c + 38]], 0.021, 'flapLow'); }
      if (spec.kneepads) { P.part(`knee.${n}`); sheetOn(S, [[4.15, -52, 52], [2.35, -54, 54]], 0.017, 'knee'); }
    }
  }
  // --- feet: slices from the heel to the toe on a sole
  const F = B.foot / 0.292;
  for (const m of [1, -1]) {
    const L = leg[m], n = side(m), sh = spec.shoes, step = walk && m < 0;
    const f = turn({ o: [L.ankle[0], L.ankle[1] - y.ankle, L.ankle[2]], x: [1, 0, 0], y: UP, z: [0, 0, 1] }, { yaw: m * (tight || walk ? 0.08 : 0.2), pitch: step ? 0.5 : 0 });
    if (step) f.o = sub(L.ankle, mul(f.y, y.ankle));
    const low = sh === 'flats' || sh === 'sandals', thin = low || sh === 'formal', wf = Math.max(F, w.ankle * 1.15 / 0.05) * (thin ? 0.88 : 1), up = y.ankle / 0.105, sole = (thin ? 0.014 : sh === 'boots' ? 0.026 : 0.03) * F;
    const slice = (z, a, h, lo) => [[-1, 0], [-1, 0.6], [-0.55, 1], [0.55, 1], [1, 0.6], [1, 0]].map(([x, t]) => at(f, x * a * wf, lo + Math.max(0.006 * k, h - lo) * t, z * F));
    const deep = thin ? 0.86 : 1, long = !(bottom.skirt || dressed || bottom.to), d2 = unit(sub(L.ankle, L.knee));
    if (low) { // the foot shows
      P.part(`foot.${n}`).loft([[-0.08, 0.026, 0.07], [-0.045, 0.036, 0.128], [0.03, 0.038, 0.12], [0.1, 0.042, 0.06], [0.165, 0.040, 0.04], [0.192, 0.028, 0.032]].map(([z, a, h]) => slice(z, a, h * up, sole * 0.8)), bare);
      P.part(`shoe.${n}`);
      if (sh === 'flats') { P.loft([[-0.088, 0.031, 0.06], [-0.05, 0.043, 0.062], [0.02, 0.043, 0.05]].map(([z, a, h]) => slice(z, a, h * up, sole * 0.6)), 'shoe'); P.loft([[0.09, 0.047, 0.062], [0.165, 0.046, 0.048], [0.2, 0.030, 0.038]].map(([z, a, h]) => slice(z, a, h * up, sole * 0.6)), 'shoe'); }
      else for (const [z, h] of [[-0.01, 0.112], [0.11, 0.064]]) P.loft([z, z + 0.036].map((q) => slice(q, z < 0.05 ? 0.043 : 0.047, up * h, sole * 0.7)), 'shoe');
    } else {
      P.part(`shoe.${n}`).loft([[-0.085, 0.034, 0.075], [-0.05, 0.046, 0.12], [0.04, 0.050, 0.115], [0.1, 0.054, 0.078], [0.165, 0.048, 0.056], [sh === 'formal' ? 0.21 : 0.195, sh === 'formal' ? 0.022 : 0.030, 0.040]].map(([z, a, h]) => slice(z, a, h * up * deep, sole * 0.8)), (r) => (r === 4 && (sh === 'sneakers' || sh === 'hightops') ? 'shoeTrim' : 'shoe'));
    }
    P.part(`sole.${n}`).loft([[-0.095, 0.036], [-0.05, 0.052], [0.04, 0.055], [0.1, 0.060], [0.17, 0.054], [sh === 'formal' ? 0.219 : 0.207, sh === 'formal' ? 0.025 : 0.030]].map(([z, a]) => [[1, 0], [1, sole], [-1, sole], [-1, 0]].map(([x, h]) => at(f, x * a * wf, h, z * F))), 'sole');
    if ((sh === 'sneakers' || sh === 'formal') && !(spec.legs === 'tights' && !long)) { const t = long ? 0.1 : spec.socks; P.part(`sock.${n}`).tube([mad(L.ankle, d2, 0.02 * k), mad(L.ankle, d2, -l2 * t)], [w.ankle * (long ? 0.98 : 1.06), w.ankle * (long ? 0.98 : 1.08) + (w.calf - w.ankle) * clamp(t * 1.5)].map((r) => r + 0.003 * k), 'sock', LEG); }
    const shaft = { boots: long && !tucked ? 0.2 : shaftTop, hightops: 0.2, tallboots: shaftTop }[sh];
    if (shaft) {
      const r1 = w.ankle * 1.12 + 0.006 * k, r2 = tucked || !long ? Math.max(w.calf * 0.93, w.knee * 0.8) + 0.004 * k : w.ankle * 1.14 + 0.004 * k, R = [[-0.03 * k, r1 * 1.02, r1 * 1.3], [l2 * shaft * 0.22, r1, r1 * 1.16], [l2 * shaft * 0.6, lerp(r1, r2, 0.75), lerp(r1, r2, 0.75) * 1.09], [l2 * shaft * 0.96, r2, r2 * 1.08], [l2 * shaft, r2 * 0.8, r2 * 0.88]];
      const pts = R.map(([t]) => mad(L.ankle, d2, -t)), rings = P.tubeRings(pts, R.map((q) => [q[1], q[2]]), LEG);
      P.part(`shoe.${n}`).loft(rings, 'shoe', { bulge1: -0.02 * k });
      if (tall && shaft > 0.3) { const S = Object.assign(surface(rings, [0, 1, 2, 3, 4], Array.from({ length: 8 }, (_, i) => i * 45), (v) => pts[Math.round(v)]), { count: 8 }); P.part(`shoe_top.${n}`); ringOn(S, 2.45, 2.95, 0.007, 'strap'); if (sh === 'boots') ringOn(S, 0.7, 1.05, 0.007, 'strap'); }
    }
  }
  // --- above the waist
  const covered = !!outer, topFold = covered ? 0 : (top.fold ?? 0.6), topHem = belted ? hems.belt : hems[top.hem];
  const topS = trunk('top', 'top', innerEase, topHem, { rib: top.rib, flare: dressed ? 0.05 : 0, fold: topFold, yoke: top.yoke && !covered, toBelt: belted });
  collar(top.collar === 'hood' && outer ? (spec.hat === 'hood' ? 'crew' : 'hood') : covered && !outer.open && ['ring', 'open', 'high'].includes(top.collar) ? 'none' : top.collar, 'top', innerEase);
  const beltAt = (ease) => { // the belt and its buckle
    P.part('belt').loft([[-0.022, 0.0], [-0.022, 0.012], [0.022, 0.012], [0.022, 0.0]].map(([dy, e]) => AZ.map((a) => skin(beltY + dy * k, a, ease * 0.75 + e * k))), 'belt', { loop: true });
    const c = skin(beltY, 0, ease * 0.75 + 0.014 * k); P.part('belt_buckle').box({ ...spine(beltY), o: c }, [0, 0, 0], [0.028 * k, 0.022 * k, 0.008 * k], 'buckle');
    if (spec.pouches && !(outer && !outer.belt)) for (const a of [48, 76, -48, -76]) {
      const h = hull(beltY, ease), g = turn({ ...spine(beltY), o: skin(beltY, a, ease * 0.75 + 0.026 * k) }, { yaw: Math.atan2(Math.sin(rad(a)) * h.f, Math.cos(rad(a)) * h.w) });
      P.part('belt_pouches').box(g, [0, -0.03 * k, 0], [0.034 * k, 0.044 * k, 0.021 * k], 'pouch', 0.96); P.box(g, [0, 0.014 * k, 0.002 * k], [0.037 * k, 0.013 * k, 0.025 * k], 'flap');
    }
  };
  if (belted && !bottom.bib && !(outer && (outer.belt || outer.button || !outer.open))) beltAt(Math.max(innerEase, (bottom.ease ?? 0.012) * k));
  let wear_ = topS, wearEase = innerEase;
  const outSleeve = outer && outer.sleeve !== 0, S_arm = {};
  for (const m of [1, -1]) {
    const n = side(m), g = outSleeve ? outer : top, rolled = (g.rolled || spec.rolled) && (outSleeve || top.sleeve >= 1);
    if (rolled || (!outSleeve && top.sleeve < 1)) { P.part(`arm.${n}`); const q = armPts(arms[m], m, w.upperArm * 0.8, w.forearm * 0.84, { cloth: false }).slice(rolled ? 5 : top.sleeve ? 2 : 0); P.tube(q.map((a) => a[0]), q.map((a) => [a[1], a[2]]), 'skin', { side: [0, 0, 1] }); }
    const cap = g.boards ? 'band' : g.yoke ? 'yoke' : null, cuff = g.rib ? 'trim' : g.cuffs ? 'cuffs' : null;
    if (outSleeve) S_arm[m] = sleeve('sleeve', 'outerSleeve', m, sleeveEase * 1.1, { puff: outer.puff, cuff, rolled, fold: outer.fold ?? 0.7, cap, capTo: outer.boards ? 1 : 2 });
    else if (top.sleeve) S_arm[m] = sleeve('sleeve', 'topSleeve', m, innerEase, { to: top.sleeve, cuff: cuff ?? (top.sleeve >= 1 && top.collar === 'shirt' ? 'topSleeve' : null), rolled, fold: top.fold ?? 0.6, cap });
    if (spec.band && S_arm[m] && (outSleeve || top.sleeve >= 1)) { P.part(`sleeve_band.${n}`); ringOn(S_arm[m], 2.45, 3.0, 0.007, 'band'); }
  }
  const front = (deg, v, ease, off) => skin(v, deg, ease + off * k, outer?.flare ?? 0);
  const button = (S, deg, v, mat, h = 0.0075) => { const d = (h * k) / hull(v).f * 57; sheetOn(S, [[v - h * k, deg - d, deg + d], [v + h * k, deg - d, deg + d]], 0.018, mat); };
  if (top.buttons && !(outer && !outer.open) && !spec.tie) { P.part('buttons'); for (let i = 0; i < 5; i++) button(topS, 0, lerp(belted ? beltY + 0.05 * k : y.hip, y.shoulder, 0.08 + i * 0.2), 'button', 0.0055); }
  if (top.pouch && !outer) P.part('pouch').loft([[lerp(y.hip, y.waist, -0.15), 46], [lerp(y.hip, y.waist, 0.35), 46], [lerp(y.hip, y.waist, 0.75), 24]].map(([v, d]) => [[-d, 0.0], [d, 0], [d, 0.026], [0, 0.026], [-d, 0.026]].map(([a, e]) => front(a, v, innerEase, e))), 'top');
  if (spec.tie && top.collar === 'shirt') { // the knot and the blade
    const v0 = y.neck - 0.012 * k, shut = outer?.button, tip = shut ? y.waist + 0.012 * k : beltY + 0.035 * k, deg = (h, v) => Math.min(((h * k) / hull(v, innerEase).f) * 57, shut ? gapAt(v) + 1.5 : 90); // (in a buttoned jacket it stays in the opening)
    P.part('tie'); sheetOn(topS, [[v0, -deg(0.017, v0), deg(0.017, v0)], [v0 - 0.034 * k, -deg(0.011, v0), deg(0.011, v0)]], 0.026, 'tieKnot');
    sheetOn(topS, [[v0 - 0.03 * k, -deg(0.013, v0), deg(0.013, v0)], ...[0.4, 0.75].map((t) => { const v = lerp(v0, tip, t), d = deg(lerp(0.013, 0.034, t), v); return [v, -d, d]; }), [tip, -deg(0.034, tip), deg(0.034, tip)], [tip - (shut ? 0.01 : 0.034) * k, -0.4, 0.4]], 0.015, 'tie');
  }
  // --- the chest of a garment: the same pieces for a work suit, a uniform and a jacket
  const chest = (S, g, pocketMat) => {
    const o = g.open ? gapAt(y.chest) : 0, vc = y.chest;
    if (g.zip && !g.open) { P.part('zip'); sheetOn(S, [[Math.max(S.keys[0], g.belted ? beltY + 0.02 * k : 0) + 0.004 * k, -2.4, 2.4], [y.neck - 0.022 * k, -3.4, 3.4]], 0.006, g.yoke ? 'dark' : 'zip'); }
    if (g.collar === 'open') { // an open neck: the shirt in it, and two flaps of collar beside it
      const vb = lerp(vc, y.shoulder, -0.1), vt = y.neck - 0.012 * k;
      P.part('shirt_front'); sheetOn(S, [[vb, -1.5, 1.5], [lerp(vb, vt, 0.55), -13, 13], [vt, -34, 34]], 0.005, 'shirt');
      P.part('lapels'); for (const m of [1, -1]) sheetOn(S, [[vb, 0.5, 3], [lerp(vb, vt, 0.4), 9, 27], [lerp(vb, vt, 0.7), 17, 42], [vt, 32, 62]].map(([v, a, b]) => (m > 0 ? [v, a, b] : [v, -b, -a])), 0.014, 'collar');
    }
    if (g.chest) for (const m of [1, -1]) { // a pocket and its flap
      const a = o + 14, b = o + 43, q = (v, d = 0) => (m > 0 ? [v, a - d, b + d] : [v, -b - d, -a + d]), v0 = vc - 0.036 * k;
      P.part('pockets'); sheetOn(S, [q(v0), q(v0 + 0.09 * k)], 0.011, pocketMat); sheetOn(S, [q(v0 + 0.064 * k, 2), q(v0 + 0.1 * k, 2)], 0.018, 'flap');
    }
    if (g.pockets === 'low') for (const m of [1, -1]) { const v0 = Math.max(lerp(y.crotch, y.hip, 0.15), S.keys[0] + 0.03 * k), v1 = v0 + (g.tape ? 0.1 : 0.05) * k; P.part('pockets'); sheetOn(S, [[v0, m > 0 ? 38 : -72, m > 0 ? 72 : -38], [v1, m > 0 ? 38 : -72, m > 0 ? 72 : -38]], 0.011, g.tape ? pocketMat : 'outerTrim'); }
    if (g.plastron) { // the panel of an officer with its two rows of buttons
      P.part('plastron'); sheetOn(S, [[beltY + 0.035 * k, -24, 24], [vc, -33, 33], [lerp(y.shoulder, y.neck, 0.1), -36, 36]], 0.009, 'plastron');
      P.part('buttons'); for (const t of [0.1, 0.38, 0.66, 0.93]) for (const d of [-1, 1]) button(S, d * lerp(19, 27, t), lerp(beltY + 0.035 * k, y.shoulder, t), 'trim', 0.0105);
    }
    if (g.tape) { P.part('tape'); for (const v of [lerp(y.hip, y.waist, 0.75), lerp(y.waist, vc, 0.62)]) sheetOn(S, [[v, gapAt(v) + 1, 359 - gapAt(v)], [v + 0.034 * k, gapAt(v) + 1, 359 - gapAt(v)]], 0.007, 'tape'); }
    if (spec.badge) { P.part('badge'); const v = lerp(vc, y.shoulder, 0.72); sheetOn(S, [[v - 0.013 * k, o + 22, o + 34], [v + 0.013 * k, o + 22, o + 34]], 0.013, 'badge'); }
  };
  if (outer) {
    const hem = outer.slit ? hems.belt : hems[outer.hem], fl = outer.flare ?? 0, shut = spec.closed && !outer.button;
    wearEase = outerEase;
    wear_ = trunk('outer', 'outer', outerEase, hem, { flare: outer.slit ? 0 : fl, puff: outer.puff, rib: outer.rib, open: shut ? 0 : outer.open, thick: outer.thick, fold: outer.fold ?? 0.7, yoke: outer.yoke, toBelt: !!outer.belt });
    if (outer.slit) trunk('outer_tail', 'outer', outerEase * 0.8, hems[outer.hem], { flare: fl, open: 1, thick: outer.thick, topY: beltY + 0.008 * k, fold: 0.8 });
    if (outer.belt) beltAt(outerEase);
    if (spec.hat !== 'hood' || !['hood', 'fur'].includes(outer.collar)) collar(outer.collar, outer.collar === 'shirt' ? 'outerTrim' : 'outer', outerEase);
    else if (outer.collar === 'fur') collar('stand', 'outer', outerEase);
    if (outer.collar === 'lapel') for (const m of [1, -1]) { // the lapels: turned back along the opening, wide at the chest, a notch under the collar
      const open = !!outer.open && !shut, g = (v) => (open ? gapAt(v) : lerp(2, 24, clamp((v - y.waist) / (y.neck - y.waist)))), vl = outer.button ? y.waist + 0.035 * k : lerp(y.waist, y.chest, 0.4), q = (v, a, b) => (m > 0 ? [v, g(v) + a, g(v) + b] : [v, -g(v) - b, -g(v) - a]);
      P.part('lapels'); sheetOn(wear_, [q(vl, 0.2, 1.4), q(lerp(vl, y.shoulder, 0.55), 0.2, 21), q(lerp(vl, y.shoulder, 0.86), 0.2, 30), q(lerp(vl, y.neck, 0.86), 0.2, 15), q(y.neck - 0.012 * k, 0.2, 20)], 0.012, 'lapel');
    }
    if (outer.zip || (shut && !outer.buttons)) { P.part('zip'); sheetOn(wear_, [[hem + 0.012 * k, -2.2, 2.2], [y.neck - 0.014 * k, -3.4, 3.4]], 0.007, 'zip'); }
    if (outer.buttons) { P.part('buttons'); for (const d of outer.buttons === 2 ? [15, -15] : [3]) for (let i = 0; i < 4; i++) button(wear_, d, lerp(lerp(y.hip, y.crotch, 0.2), lerp(y.waist, y.chest, 0.5), i / 3), 'button', 0.01); }
    if (outer.button) { P.part('buttons'); button(wear_, 6.5, y.waist + 0.012 * k, 'button', 0.009); }
    chest(wear_, shut ? { ...outer, open: 0 } : outer, 'pocketOuter');
    if (outer.shells) for (const m of [1, -1]) { // hard shells on the shoulders
      const { S } = arms[m], r = (w.upperArm + sleeveEase) * 1.02, f = spine(y.shoulder);
      P.part(`shell.${side(m)}`).loft([[-0.72, 0.98, 1.06], [-0.1, 1.06, 1.14], [0.42, 0.8, 0.86], [0.62, 0.36, 0.4]].map(([h, a, b]) => Array.from({ length: 10 }, (_, i) => { const t = rad(i * 36 + 18); return at({ ...f, o: S }, m * 0.022 * k + Math.sin(t) * a * r, h * r, Math.cos(t) * b * r); })), 'shell');
    }
    if (outer.controls) { // the box on the chest, two hoses to the back
      const v = lerp(y.waist, y.chest, 0.62), f = { ...spine(v), o: wear_.on(v, 0, 0.03 * k) };
      P.part('chestpack').box(f, [0, 0, 0], [0.095 * k, 0.062 * k, 0.036 * k], 'pack', 0.92);
      for (const [x, h, a, b, c] of [[-0.042, 0.018, 0.026, 0.019, 'screen'], [0.04, 0.024, 0.012, 0.011, 'trim'], [0.04, -0.02, 0.026, 0.01, 'dark']]) P.box(f, [x * k, h * k, 0.036 * k], [a * k, b * k, 0.006 * k], c);
      for (const m of [1, -1]) P.part('hoses').tube([[0, 0.02], [0.25, 0.018], [0.55, 0.014], [0.8, 0.013], [1, 0.012]].map(([t, o], i) => (i ? wear_.on(lerp(v, y.chest - 0.03 * k, t), m * lerp(26, 104, t), o * k) : at(f, m * 0.085 * k, -0.02 * k, 0))), 0.0095 * k, 'pack', { n: 6 });
    }
    if (outer.tank) {
      const f = spine(lerp(y.waist, y.chest, 0.72)), h = hull(y.chest, outerEase).b;
      P.part('backpack').box(f, [0, 0.01 * k, -h - 0.062 * k], [0.15 * k, 0.205 * k, 0.074 * k], 'outer', 0.9); P.box(f, [0, -0.02 * k, -h - 0.142 * k], [0.095 * k, 0.11 * k, 0.012 * k], 'dark'); P.box(f, [0, 0.226 * k, -h - 0.05 * k], [0.095 * k, 0.024 * k, 0.042 * k], 'trim');
      for (const m of [1, -1]) P.box(f, [m * 0.165 * k, -0.05 * k, -h - 0.056 * k], [0.022 * k, 0.13 * k, 0.045 * k], 'pack');
    }
  } else chest(topS, top, 'pocketTop');
  if (bottom.bib && !outer) { // the bib of the dungarees and its two straps
    const b = lerp(y.chest, y.shoulder, 0.12), off = 0.013 + 0.016 * clamp(B.belly);
    P.part('bib'); sheetOn(topS, [[Math.max(topS.keys[0], beltY - 0.05 * k), -64, 64], [y.waist + 0.03 * k, -52, 52], [b, -33, 33]], off, 'bottom');
    sheetOn(topS, [[b - 0.105 * k, -15, 15], [b - 0.03 * k, -15, 15]], off + 0.008, 'pocket');
    sheetOn(topS, [[Math.max(topS.keys[0], beltY - 0.05 * k), 128, 232], [lerp(y.waist, y.chest, 0.45), 156, 204]], 0.01, 'bottom');
    for (const m of [1, -1]) { P.part('bib_straps'); strapOn(topS, [[b - 0.02 * k, m * 28], [y.shoulder, m * 40], [lerp(y.shoulder, y.neck, 0.62), m * 74], [lerp(y.shoulder, y.neck, 0.55), m * 118], [y.chest, m * 152], [lerp(y.waist, y.chest, 0.4), m * 170]], 0.018, 0.012, 'bottom'); P.part('buttons'); sheetOn(topS, [[b - 0.034 * k, m * 28 - 5, m * 28 + 5], [b - 0.008 * k, m * 28 - 5, m * 28 + 5]], 0.022, 'buckle'); }
  }
  if (spec.harness) { // a pilot's: two straps over the shoulders, one across, the lock in the middle
    P.part('harness');
    for (const m of [1, -1]) strapOn(wear_, [[beltY + 0.02 * k, m * 30], [y.chest, m * 31], [y.shoulder, m * 42], [lerp(y.shoulder, y.neck, 0.62), m * 74], [lerp(y.shoulder, y.neck, 0.55), m * 118], [y.chest, m * 150], [beltY + 0.02 * k, m * 156]], 0.017, 0.013, 'harness');
    const v = lerp(y.waist, y.chest, 0.62); strapOn(wear_, [[v, -54], [v, -27], [v, 0], [v, 27], [v, 54]], 0.013, 0.015, 'harness');
    P.part('harness_lock').box({ ...spine(v), o: wear_.on(v, 0, 0.02 * k) }, [0, 0, 0], [0.026 * k, 0.022 * k, 0.009 * k], 'buckle');
  }
  const strapAcross = () => { P.part('bag_strap'); strapOn(wear_, [[y.hip + 0.04 * k, 84], [lerp(y.hip, y.waist, 0.8), 52], [lerp(y.waist, y.chest, 0.6), 10], [lerp(y.chest, y.shoulder, 0.5), -28], [lerp(y.shoulder, y.neck, 0.6), -74], [lerp(y.shoulder, y.neck, 0.5), -118], [lerp(y.waist, y.chest, 0.8), -180], [lerp(y.hip, y.waist, 0.8), -236], [y.hip + 0.04 * k, -272]], 0.017, 0.013, 'bagTrim'); };
  // --- hands
  const hl = B.skull * 0.7, hw = Math.max(hl * 0.225, w.wrist * 0.95), hold = {};
  for (const m of [1, -1]) {
    const A = arms[m], n = m > 0 ? 'L' : 'R', d = A.dir;
    let pn = unit(sub(A.palm, mul(d, dot(A.palm, d))));
    const s = mul(cross(d, pn), m); // toward the thumb: forward on a hanging hand
    const thumb = pn && dot(s, [0, 0, 1]) < 0 && ['stand', 'walk', 'hips'].includes(A.does) ? mul(s, -1) : s;
    const H = (x, a, b) => add(A.W, add(add(mul(d, x), mul(thumb, a)), mul(pn, b)));
    hold[m] = { at: H(hl * 0.42, 0, hl * 0.12), d, n: pn, s: thumb };
    if (A.hide) continue;
    const mat = spec.gloves ? 'gloves' : 'skin', t = hw * 0.42;
    P.part(`hand.${n}`);
    const block = (x, a, h, off = 0) => [[-1, -0.7], [1, -0.7], [1, 0.6], [0.6, 1], [-0.6, 1], [-1, 0.6]].map(([q, r]) => H(x, q * a, -r * h + off));
    P.loft([block(-0.02 * k, w.wrist * 0.85, w.wrist * 0.7), block(hl * 0.14, hw * 0.86, t), block(hl * 0.42, hw, t * 0.95), block(hl * 0.5, hw * 0.96, t * 0.8)], mat);
    for (let i = 0; i < 4; i++) {
      const a = hw * (0.74 - i * 0.49), l = hl * [0.44, 0.5, 0.47, 0.37][i], q = hw * 0.225, c = A.curl * 1.5 + i * 0.05;
      const p0 = [hl * 0.47, 0], p1 = [p0[0] + Math.cos(c * 0.6) * l * 0.5, Math.sin(c * 0.6) * l * 0.5], p2 = [p1[0] + Math.cos(c * 1.6) * l * 0.5, p1[1] + Math.sin(c * 1.6) * l * 0.5];
      const ring = ([x, b], ang, z) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => H(x - Math.sin(ang) * v * q * z, a + u * q * 0.96 * z, b + Math.cos(ang) * v * q * z));
      P.loft([ring(p0, c * 0.3, 1.04), ring(p1, c * 1.1, 1), ring(p2, c * 1.6, 0.68)], mat);
    }
    const g = 0.3 + A.curl * 0.5;
    P.tube([H(hl * 0.1, hw * 0.55, t * 0.2), H(hl * 0.3, hw * (1.35 - 0.3 * g), t * (0.5 + g)), H(hl * 0.5, hw * (1.42 - 0.75 * g), t * (0.6 + 2 * g))], [hw * 0.36, hw * 0.3, hw * 0.18], mat, { n: 4, side: pn });
  }
  // --- neck and head
  const fn = spine(y.neck), s = B.skull / 303, tl = pitchAt(y.neck);
  const nd = turn({ o: [0, 0, 0], x: fn.x, y: UP, z: [0, 0, 1] }, { pitch: tl * 0.95 }).y;
  const pivot = add(mad(fn.o, nd, Math.max(0.012, y.chin + 55 * s - y.neck)), [0, 0, 0.008 * k]);
  const nod = pose === 'phone' ? 0.24 : (spec.nod ?? 0);
  const hf = turn({ o: [0, 0, 0], x: [1, 0, 0], y: UP, z: [0, 0, 1] }, { pitch: tl * 0.2 + nod + 0.02, yaw: spec.turn ?? 0, roll: spec.tilt ?? 0 });
  hf.o = add(pivot, mul(hf.y, 112 * s)); // (the eye line)
  P.part('neck').tube([mad(fn.o, fn.y, -0.05 * k), mad(fn.o, nd, 0.004), add(mad(pivot, hf.y, 34 * s), mul(hf.z, -10 * s))], [[w.neck * 1.12, w.neck * 1.05], [w.neck * 0.96, w.neck * 0.94], [Math.min(w.neck * 0.92, 66 * s), Math.min(w.neck * 0.92, 60 * s)]], 'skin', { side: [1, 0, 0] });
  buildHead(P, hf, B, spec);

  // --- things
  const collarOut = (outer && outer.collar !== 'none' ? 0.045 : 0.02) * k;
  if (spec.scarf) {
    const rs = w.neck * 1.05 + collarOut + 0.01 * k, pt = (a, o, dy) => at(fn, Math.sin(rad(a)) * (rs + o), dy, Math.cos(rad(a)) * (rs + o) * 0.98);
    P.part('scarf').loft(AZ.map((a) => { const q = (0.026 + 0.008 * hash(seed, 's', a)) * k, dy = (0.022 - 0.018 * Math.cos(rad(a))) * k; return [[-0.6, -1.3], [-0.8, 0.6], [0, 1.5], [1.3, 0.7], [1.4, -0.8]].map(([o, v]) => pt(a, o * q, dy + v * q)); }), (r) => (r % 3 ? 'scarf' : 'scarf2'), { loop: true });
    const ys = [y.neck + 0.0, lerp(y.neck, y.chest, 0.5), y.chest, lerp(y.chest, y.waist, 0.6), lerp(y.waist, y.hip, 0.2)];
    P.part('scarf').loft(ys.map((v, i) => { const c = front(15, v, wearEase, 0.014 + (i ? 0.004 : 0.02)), f = spine(v), h = (0.036 + 0.004 * i) * k; return [[-h, -0.012 * k], [h, -0.012 * k], [h, 0.01 * k], [-h, 0.01 * k]].map(([x, z]) => add(c, add(mul(f.x, x), mul(f.z, z)))); }), (r) => (r === 3 ? 'scarf2' : 'scarf'));
  }
  if (cane) { const g = hold[1], x = g.at[0], z = g.at[2], h = g.at[1]; P.part('cane').tube([[x, 0.004, z + 0.03 * k], [x, h * 0.5, z + 0.015 * k], [x, h, z]], 0.011 * k, 'wood', { n: 6 }); P.tube([[x, h, z - 0.055 * k], [x, h + 0.004, z], [x, h - 0.006 * k, z + 0.05 * k]], [0.012, 0.016, 0.012].map((r) => r * k), 'wood', { n: 6 }); }
  if (pose === 'phone') { const g = hold[1]; P.part('phone').box({ o: g.at, x: g.s, y: g.d, z: g.n }, [0, hl * 0.18, hl * 0.12], [0.036 * k, 0.072 * k, 0.005 * k], 'phone'); }
  if (pose === 'cup') { const g = hold[1], f = { o: g.at, x: [1, 0, 0], y: UP, z: [0, 0, 1] }, r = (q, v) => Array.from({ length: 8 }, (_, i) => at(f, Math.cos(rad(i * 45)) * q * k, v * k, Math.sin(rad(i * 45)) * q * k)); P.part('cup').loft([r(0.026, -0.055), r(0.036, 0.055)], 'cup'); P.part('cup_lid').loft([r(0.039, 0.053), r(0.039, 0.062), r(0.03, 0.07)], 'accent'); }
  const free = arms[-1].hide || !['stand', 'walk'].includes(arms[-1].does) ? null : hold[-1];
  const prop = spec.prop;
  if (prop === 'medkit') { // the medic's box on the hip, its strap across the chest
    strapAcross();
    const f = spine(y.hip), g = { ...f, x: f.z, z: f.x }, out = hull(y.hip, wearEase).w + 0.045 * k;
    P.part('bag').box(g, [0.01 * k, -0.02 * k, out], [0.085 * k, 0.07 * k, 0.036 * k], 'bag', 0.93);
    P.part('bag_flap').box(g, [0.01 * k, 0.018 * k, out + 0.036 * k], [0.07 * k, 0.034 * k, 0.007 * k], 'trim');
    for (const [a, b] of [[0.022, 0.007], [0.007, 0.022]]) P.part('bag_cross').box(g, [0.01 * k, 0.018 * k, out + 0.044 * k], [a * k, b * k, 0.004 * k], 'white');
  }
  if ((prop === 'handbag' || prop === 'tote') && free) {
    const f = { o: [free.at[0], free.at[1], free.at[2]], x: [0, 0, 1], y: UP, z: [1, 0, 0] }, big = prop === 'tote' ? 1.25 : 0.9, hy = -0.16 * k * big;
    P.part('bag').box(f, [0, hy - 0.1 * k * big, 0], [0.14 * k * big, 0.1 * k * big * (prop === 'tote' ? 1.2 : 1), 0.045 * k], 'bag', 0.86);
    for (const z of [-0.022, 0.022]) P.part('bag_strap').tube([[-0.07, hy / k], [-0.045, -0.03], [0, 0.005], [0.045, -0.03], [0.07, hy / k]].map(([a, b]) => at(f, a * k * big, b * k, z * k)), 0.0055 * k, 'bagTrim', { n: 4 });
  }
  if (prop === 'ball' && free) P.part('ball').blob({ o: add(free.at, [-0.03 * k, -0.12 * k, 0.06 * k]), x: [1, 0, 0], y: UP, z: [0, 0, 1] }, [0, 0, 0], 0.12 * k, 'ball', 9);
  if (prop === 'backpack') {
    const f = spine(lerp(y.waist, y.chest, 0.7)), h = hull(y.chest, outerEase), hh = (y.shoulder - y.waist) * 0.52, bw = Math.min(w.chest * 0.8, 0.17 * k);
    P.part('backpack').loft([[-1, 0.86, 0.1], [-0.8, 1, 0.16], [0.35, 1, 0.15], [0.85, 0.86, 0.1], [1, 0.6, 0.05]].map(([v, a, d]) => [[-1, 0.02], [1, 0.02], [1, -d * 0.7], [0.7, -d], [-0.7, -d], [-1, -d * 0.7]].map(([x, z]) => at(f, x * a * bw, v * hh, -h.b + 0.01 * k + z * k))), 'bag');
    P.part('backpack_pocket').box(f, [0, -hh * 0.36, -h.b - 0.16 * k], [bw * 0.66, hh * 0.34, 0.03 * k], 'bagTrim', 0.9);
    for (const m of [1, -1]) P.part('backpack_straps').loft([[y.waist, 74, 0.0], [lerp(y.waist, y.chest, 0.6), 48, 0.006], [lerp(y.chest, y.shoulder, 0.6), 40, 0.01], [lerp(y.shoulder, y.neck, 0.62), 62, 0.03], [lerp(y.shoulder, y.neck, 0.45), 128, 0.02], [y.shoulder, 148, 0.012]].map(([v, a, e]) => { const c = skin(v, m * a, outerEase + e * k), q = spine(v); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, t]) => add(c, add(mul(q.x, u * 0.02 * k), mul(a > 60 && a < 120 ? q.y : q.z, t * 0.007 * k * (a > 90 ? -1 : 1))))); }), 'bagTrim');
  }
  if (prop === 'crossbody') {
    strapAcross();
    const f = spine(y.hip); P.part('bag').box({ ...f, x: f.z, z: f.x }, [0.02 * k, -0.07 * k, hull(y.hip, wearEase).w + 0.035 * k], [0.12 * k, 0.085 * k, 0.036 * k], 'bag', 0.92);
  }
  if (spec.necklace && !outer) P.part('necklace').hoop(AZ.map((a) => at(fn, Math.sin(rad(a)) * (w.neck * 1.25 + 0.01 * k), (-0.012 - 0.05 * Math.max(0, Math.cos(rad(a)))) * k, Math.cos(rad(a)) * (w.neck * 1.3 + 0.022 * k))), 0.0035 * k, 'metal');
  if (spec.watch && !outSleeve) { const A = arms[1], d = unit(sub(A.W, A.E)); P.part('watch').tube([mad(A.W, d, -0.03 * k), mad(A.W, d, -0.008 * k)], w.wrist * 1.14, 'belt', { side: [0, 0, 1] }); }
  const skeleton = { size: k, root: spine(y.hip).o, spine: spine(lerp(y.hip, y.waist, 0.4)).o, neck: fn.o, head: pivot };
  for (const m of [1, -1]) { const n = m > 0 ? 'L' : 'R', A = arms[m], L = leg[m]; Object.assign(skeleton, { [`shoulder${n}`]: A.S, [`elbow${n}`]: A.E, [`wrist${n}`]: A.W, [`hip${n}`]: L.hip, [`knee${n}`]: L.knee, [`ankle${n}`]: L.ankle }); }
  // (the way the hands point: not joints, for the skin of the hands)
  return { skeleton, hands: { L: arms[1].dir, R: arms[-1].dir }, hanging: ['stand', 'walk'].includes(arms[1].does) && ['stand', 'walk'].includes(arms[-1].does) };
};
