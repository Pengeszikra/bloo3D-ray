// The head, its hair and what is worn on it. One closed skull of large planes: ten points round, nine rings, a flat front for the
// face. Everything on it is measured from those rings: the face lies on them, and hair is the skull itself moved outward along its
// own planes, ring for ring and point for point, so no skull can come through any hair (test/figure.test.mjs looks from all round).
// Measures are in head units: a head is 0.236 high, chin -0.004, eyes 0.126, crown 0.232; x to its left, z forward.
import { add, sub, mul, mad, unit, cross, lerp, rad, clamp, hash, at, mix, along } from './mesh.mjs';

const EYES = 0.126, TOP = 0.232;
// height, half width, front, back
const SKULL = [[-0.004, 0.030, 0.082, -0.030], [0.022, 0.050, 0.092, 0.030], [0.055, 0.066, 0.093, 0.072], [0.092, 0.074, 0.093, 0.094], [0.122, 0.076, 0.086, 0.104], [0.150, 0.078, 0.096, 0.108], [0.188, 0.074, 0.086, 0.103], [0.218, 0.054, 0.056, 0.078], [0.232, 0.026, 0.022, 0.042]];
const AZ = [18, 54, 90, 126, 162, 198, 234, 270, 306, 342]; // round the head, from the front to its left
const HAIR_AZ = [0, 18, 36, 54, 72, 90, 108, 126, 144, 162, 180, 198, 216, 234, 252, 270, 288, 306, 324, 342]; // the same corners, and the middles between them
/** Face features: every one -1…1, 0 = plain. */
export const FEATURES = ['jaw', 'chin', 'cheeks', 'nose', 'noseWidth', 'eyes', 'brow', 'browTilt', 'ears', 'mouth', 'smile', 'lids'];

/** The skull of a figure: `ring(h)` its section, `on(h, deg, off)` a point on its planes (off: how far out, along the plane), as [x, height, z]. */
export const skullOf = (body, spec) => {
  const f = spec.features ?? {}, g = clamp(spec.femme ?? body.face), child = body.age === 'child' ? 1 : body.age === 'teen' ? 0.4 : 0, old = body.age === 'old' ? 1 : 0;
  const wide = clamp(body.w.head / body.skull / 0.372, 0.94, 1.14) * lerp(1, 0.93, g) * (1 + 0.05 * child);
  const jaw = lerp(1, 0.82, g) * (1 + 0.2 * (f.jaw ?? 0)) * (1 - 0.05 * old) * (1 + 0.12 * body.fat);
  const rows = SKULL.map(([h, w, a, b], i) => {
    const low = [1, 1, 0.5, 0.12][i] ?? 0;
    const full = [0.1, 0.5, 1, 0.8, 0.2][i] ?? 0;
    return [i < 2 ? h - (0.007 * (f.chin ?? 0) - 0.006 * child) * (i ? 0.6 : 1) : h, w * wide * lerp(1, jaw, low) * (1 + full * (0.08 * (f.cheeks ?? 0) + 0.07 * child + 0.07 * body.fat - 0.05 * old)), a + (i < 2 ? 0.006 * (f.chin ?? 0) - 0.006 * child : 0), b];
  });
  const box = (t) => Math.sign(t) * Math.abs(t) ** 0.86;
  const corner = ([h, w, a, b], deg) => { const s = Math.sin(rad(deg)), c = Math.cos(rad(deg)); return [box(s) * w, h, box(c) * (c > 0 ? a : b)]; };
  const row = (h) => { let i = 0; while (i < rows.length - 2 && h > rows[i + 1][0]) i++; const t = clamp((h - rows[i][0]) / (rows[i + 1][0] - rows[i][0])); return rows[i].map((v, c) => lerp(v, rows[i + 1][c], t)); };
  const point = (h, deg) => { // on the flat between two corners
    const d = (((deg - AZ[0]) % 360) + 360) % 360, i = Math.floor(d / 36 + 1e-9) % 10, r = row(h);
    return mix(corner(r, AZ[i]), corner(r, AZ[(i + 1) % 10]), d / 36 - Math.floor(d / 36 + 1e-9));
  };
  const out = (h, deg) => { // the way out of the skull there
    const e = 0.012, a = sub(point(Math.min(h + e, TOP), deg), point(Math.max(h - e, rows[0][0]), deg)), b = sub(point(h, deg + 12), point(h, deg - 12));
    return unit(cross(b, a));
  };
  return { rows, wide, jaw, g, child, old, f, corner, point, out, on: (h, deg, off = 0) => (off ? mad(point(h, deg), out(h, deg), off) : point(h, deg)) };
};

export const buildHead = (P, frame, body, spec) => {
  const { hair, hat, facial, glasses } = spec, K = body.skull / 0.236, seed = spec.seed ?? 0;
  const skull = skullOf(body, spec), { rows, wide, g, child, old, f, point, on, corner } = skull;
  const to = ([x, h, z]) => at(frame, x * K, (h - EYES) * K, z * K), H = (x, h, z) => to([x, h, z]);
  const both = (fn) => { fn(1, 'L'); fn(-1, 'R'); };
  // --- the skull, closed
  const stubble = facial === 'stubble';
  {
    const pts = rows.flatMap((r) => AZ.map((a) => to(corner(r, a)))), n = AZ.length, faces = [];
    for (let k = 0; k < rows.length - 1; k++) for (let i = 0; i < n; i++) faces.push({ v: [k * n + i, k * n + ((i + 1) % n), (k + 1) * n + ((i + 1) % n), (k + 1) * n + i], mat: stubble && k < 3 && (AZ[i] < 90 || AZ[i] >= 270) ? 'stubble' : 'skin' });
    for (const [k, turn] of [[0, 1], [rows.length - 1, 0]]) { const v = AZ.map((_, i) => k * n + i); faces.push({ v: turn ? v.reverse() : v, mat: 'skin' }); }
    P.part('head').solid(pts, faces);
  }
  /** A flat piece on the skull: four corners [height, azimuth], cut where the skull has an edge. */
  const tag = (name, [[h0, a0], [h1, a1], [h2, a2], [h3, a3]], off, mat) => { // low left, low right, high right, high left
    const lo = Math.min(a0, a3), hi = Math.max(a1, a2), cuts = [0, 1];
    for (const c of [-54, -18, 18, 54]) if (c > lo + 1 && c < hi - 1) cuts.push((c - lo) / (hi - lo));
    cuts.sort((a, b) => a - b);
    const line = (o, h, a, q, b) => cuts.map((t) => to(on(lerp(h, q, t), lerp(a, b, t), o)));
    P.part(name).sheet([line(off, h0, a0, h1, a1), line(off, h3, a3, h2, a2)], [line(-0.006, h0, a0, h1, a1), line(-0.006, h3, a3, h2, a2)], H(0, 0.1, 0), mat);
  };
  // the same piece on both sides: corners from the inside out
  const pair = (name, q, off, mat) => both((m, n) => tag(`${name}.${n}`, m > 0 ? q : [q[1], q[0], q[3], q[2]].map(([h, a]) => [h, -a]), off, mat));

  // --- nose
  const nose = (f.nose ?? 0), nt = 0.077 - 0.006 * nose + 0.010 * child - 0.005 * old, np = (lerp(0.121, 0.113, g) + 0.007 * nose + 0.004 * old) - 0.010 * child, nw = lerp(0.0165, 0.0125, g) * (1 + 0.3 * (f.noseWidth ?? 0));
  {
    const face = (h) => point(h, 0)[2], q = [[0.006, 0.146, face(0.146) - 0.002], [-0.006, 0.146, face(0.146) - 0.002], [nw * 0.45, nt + 0.011, np], [-nw * 0.45, nt + 0.011, np], [nw, nt, face(nt) - 0.002], [-nw, nt, face(nt) - 0.002], [0, 0.11, 0.05]];
    P.part('nose').solid(q.map(to), [[0, 1, 3, 2], [0, 2, 4], [1, 5, 3], [2, 3, 5, 4], [1, 0, 6], [0, 4, 6], [4, 5, 6], [5, 1, 6]].map((v) => ({ v, mat: 'skin' })));
  }
  // --- eyes and brows
  const big = 1 + 0.22 * (f.eyes ?? 0) + 0.45 * child, e0 = EYES - 0.0065 * big, e1 = EYES + 0.0075 * big, lid = lerp(e1, e0, clamp(0.08 + 0.42 * (f.lids ?? 0) + 0.18 * old - 0.05 * child, 0, 0.6)), a0 = 20 - 1.5 * child, a1 = a0 + 19 * (1 + 0.08 * (f.eyes ?? 0) + 0.1 * child);
  const turn = 2.6 * (spec.look ?? 0), am = (a0 + a1) / 2, slant = 0.002 * g;
  pair('eye', [[e0, a0], [e0 + slant, a1], [lid + slant, a1], [lid, a0]], 0.0015, 'white');
  both((m, n) => { const c = m * am + turn, w = 3.9 * Math.sqrt(big); tag(`iris.${n}`, [[e0, c - w], [e0, c + w], [lid, c + w], [lid, c - w]], 0.003, 'iris'); });
  pair('lid', [[lid - 0.0005, a0 - 2], [lid + slant - 0.0005, a1 + 3], [lid + slant + 0.0055, a1 + 2], [lid + 0.0055, a0 - 1]], 0.0045, g > 0.5 && spec.makeup ? 'lash' : 'lid');
  const bt = lerp(0.0082, 0.0056, g) * (1 + 0.5 * (f.brow ?? 0)) * (1 - 0.3 * child), tilt = 0.006 * (f.browTilt ?? 0) + lerp(0.001, -0.001, g), b0 = Math.max(0.144, e1 + 0.008);
  pair('brow', [[b0 - tilt, a0 - 3], [b0 + tilt, a1 + 5], [b0 + tilt + bt * 0.6, a1 + 5], [b0 - tilt + bt, a0 - 3]], 0.0045, 'brow');
  // --- mouth
  const mw = lerp(16, 14, g) * (1 + 0.25 * (f.mouth ?? 0)) * (1 - 0.1 * child), mh = 0.0515, up = 0.005 * (f.smile ?? 0), lipM = spec.makeup ? 'lip' : 'lipBare', lt = lerp(0.0028, 0.0042, g);
  for (const m of [1, -1]) { const q = [[mh - lt * 0.7, 0], [mh + up - lt * 0.4, mw], [mh + up + lt * 0.4, mw], [mh + lt * 0.7, 0]]; tag('mouth', m > 0 ? q : [q[1], q[0], q[3], q[2]].map(([h, a]) => [h, -a]), 0.002, lipM); }
  if (g > 0.5) tag('mouth', [[mh - lt * 2, -mw * 0.6], [mh - lt * 2, mw * 0.6], [mh - lt * 0.6, mw * 0.75], [mh - lt * 0.6, -mw * 0.75]], 0.003, lipM);

  // --- hair. A style says where it ends (`low`, a height for every azimuth) and how thick it is; the rest follows the skull.
  const covered = hat && hat !== 'none' && hat !== 'headphones' && hat !== 'headset';
  const L = (table) => (a) => along(table, a > 180 ? 360 - a : a); // left and right alike
  const LINE = lerp(0.19, 0.196, g);
  const SHORT = L([[0, LINE], [36, LINE - 0.003], [54, 0.176], [64, 0.15], [72, 0.118], [90, 0.122], [108, 0.092], [126, 0.056], [162, 0.034], [180, 0.032]]);
  const LEAST = 0.0085; // no hair is thinner than this: the light would show the skull in it
  /**
   * A shell of hair. thick(a, h): how far from the skull; low: its edge; below the jaw it hangs straight down. `lift`: more on the
   * crown; `rough`: how uneven; `push(a, h)`: a shift [x, h, z] for a style that leans.
   */
  const shell = (mat, { low = SHORT, thick = () => 0.01, lift = 0, rough = 0, push = null, az = HAIR_AZ, least = LEAST } = {}) => {
    const levels = [...rows.slice(3).map((r) => r[0])];
    const lowest = Math.min(...az.map(low)), more = [];
    for (let h = 0.055; h > lowest + 0.02; h -= 0.05) more.unshift(h);
    const all = [...more, ...levels];
    const put = (a, h, t) => { // a point of the hair; under the widest place it falls straight
      const q = on(Math.max(h, 0.1), a, t);
      return h < 0.1 ? [q[0], h, q[2]] : q;
    };
    const T = (a, h, i, k) => Math.max(least, thick(a, h) * (1 + rough * (hash(seed, 'hair', i, k) - 0.5) * 2));
    const edge = az.map(low), grid = [az.map((a, i) => put(a, edge[i], T(a, edge[i], i, -1) * 0.92))];
    all.forEach((h, k) => {
      if (h < Math.min(...edge) + 1e-6) return;
      const last = k === all.length - 1;
      grid.push(az.map((a, i) => { const hh = Math.max(h, edge[i] + 0.0015 * (k + 1)), t = T(a, hh, i, k), p = put(a, hh, t); return add(push?.(a, hh) ?? [0, 0, 0], last ? add(p, [0, lift, 0]) : p); }));
    });
    const inner = az.map((a, i) => { const h = edge[i] + 0.004; return h < 0.1 ? put(a, h, -0.006) : on(h, a, -0.004); });
    P.loft([inner, ...grid].map((r) => r.map(to)), mat, { bulge1: 0.003 * K });
  };
  const temple = L([[18, 0], [36, 0.007], [58, 0.008], [80, 0]]); // where long hair parts beside the forehead its edge is steep: more of it there
  const cap = (o = {}) => { P.part('hair'); shell('hair', covered ? { ...o, thick: (a, h) => Math.min(o.thick?.(a, h) ?? 0.01, h > 0.15 ? Math.max(0.0085, o.least ?? 0) : Math.max(0.014, temple(a) * 2.4)), lift: 0, push: null } : o); };
  const crown = (h) => clamp((h - 0.15) / 0.075), front = (a) => Math.max(0, Math.cos(rad(a))), back = (a) => Math.max(0, -Math.cos(rad(a)));
  const lump = (name, c, r, n = 7) => P.part(name).blob(frame, [c[0] * K, (c[1] - EYES) * K, c[2] * K], r.map((v) => v * K), 'hair', n);
  const tail = (name, pts, radii, tie = true) => { // a tied tail
    P.part(name).tube(pts.map(to), radii.map((r) => r * K), 'hair', { n: 6, fold: (i, j) => [0, 1, 2].map((c) => 0.0025 * K * (hash(seed, name, i, j, c) - 0.5)) });
    if (tie) P.part('hair_tie').tube([to(mix(pts[0], pts[1], 0.1)), to(mix(pts[0], pts[1], 0.42))], radii[1] * 0.72 * K, 'accent', { n: 6 });
  };
  const PULLED = (a) => SHORT(a) + (a > 100 && a < 260 ? 0.008 : 0), LONG = (to_) => L([[0, LINE], [36, LINE - 0.006], [50, 0.165], [58, 0.03], [66, to_ + 0.02], [90, to_], [180, to_ - 0.012]]);
  const STYLES = {
    bald: () => {},
    fringe: () => { // a bald crown: hair only from ear to ear round the back
      const az = [72, 90, 108, 126, 144, 162, 180, 198, 216, 234, 252, 270, 288], up_ = L([[72, 0.15], [90, 0.162], [180, 0.176]]);
      const ring = (h, t) => az.map((a) => to(on(h(a), a, t))), mid = (a) => (SHORT(a) + up_(a)) / 2;
      P.part('hair').loft([[SHORT, 0.010], [mid, 0.016], [up_, 0.007]].map(([h, t]) => [...ring(h, t), ...ring(h, -0.005).reverse()]), 'hair', { cap: 'strip' });
    },
    crop: () => cap({ thick: (a, h) => 0.009 + 0.004 * crown(h) }),
    short: () => cap({ thick: (a, h) => 0.011 + 0.011 * crown(h) + 0.004 * front(a) * crown(h), lift: 0.004, rough: 0.12 }),
    parted: () => cap({ thick: (a, h) => 0.011 + 0.010 * crown(h) + (a > 10 && a < 150 ? 0.007 * crown(h + 0.03) : 0), lift: 0.006, push: (a, h) => [0.006 * crown(h), 0, 0] }),
    quiff: () => cap({ thick: (a, h) => 0.010 + 0.010 * crown(h) + 0.016 * front(a) * crown(h + 0.02), lift: 0.010, rough: 0.1, push: (a, h) => [0, 0.018 * front(a) * crown(h), 0.010 * front(a) * crown(h)] }),
    curls: () => cap({ thick: (a, h) => 0.019 + 0.008 * crown(h), rough: 0.42, lift: 0.010, low: (a) => SHORT(a) - (a > 60 && a < 300 ? 0.004 : 0.004 * (Math.round(a / 18) % 2)) }),
    afro: () => cap({ thick: (a, h) => 0.030 + 0.018 * crown(h + 0.03) - 0.012 * front(a), rough: 0.12, lift: 0.022, low: L([[0, LINE - 0.004], [36, LINE - 0.008], [54, 0.17], [72, 0.10], [90, 0.066], [126, 0.03], [180, 0.018]]) }),
    bob: () => cap({ thick: (a, h) => 0.013 + (a > 60 && a < 300 ? 0.012 * clamp(1 - Math.abs(h - 0.06) / 0.1) : 0) + 0.005 * crown(h), lift: 0.004, rough: 0.05, low: L([[0, 0.177], [36, 0.174], [46, 0.15], [56, 0.028], [72, 0.012], [180, 0.0]]) }),
    long: () => cap({ least: 0.0125, thick: (a, h) => 0.013 + temple(a) + (a > 60 && a < 300 ? 0.008 * clamp((0.2 - h) / 0.2) : 0), lift: 0.004, rough: 0.12, low: LONG(-0.085) }),
    wavy: () => cap({ least: 0.0125, thick: (a, h) => 0.016 + temple(a) + (a > 60 && a < 300 ? 0.014 * clamp((0.18 - h) / 0.16) : 0) + 0.006 * crown(h), lift: 0.008, rough: 0.32, low: LONG(-0.045), push: (a, h) => [-0.006 * crown(h), 0, 0] }),
    ponytail: () => { cap({ low: PULLED, thick: () => 0.010 }); tail('hair_tail', covered ? [[0, 0.1, -0.104], [0, 0.086, -0.136], [0, 0.03, -0.146], [0, -0.03, -0.13]] : [[0, 0.176, -0.104], [0, 0.182, -0.142], [0, 0.13, -0.172], [0, 0.05, -0.158], [0, -0.01, -0.136]], covered ? [0.014, 0.024, 0.024, 0.005] : [0.014, 0.024, 0.029, 0.022, 0.005]); },
    braid: () => {
      cap({ low: PULLED, thick: () => 0.0105 });
      P.part('hair_braid'); const c = [[0, 0.05, -0.112], [0.004, 0.012, -0.122], [0.012, -0.03, -0.128], [0.026, -0.072, -0.128], [0.040, -0.11, -0.122]];
      c.forEach((q, i) => P.blob(frame, [(q[0] + 0.006 * (i % 2 ? 1 : -1)) * K, (q[1] - EYES) * K, q[2] * K], [0.0225, 0.034, 0.019].map((v) => v * K * (1 - 0.07 * i)), 'hair', 6));
      P.part('hair_tie').tube([H(0.043, -0.132, -0.12), H(0.046, -0.146, -0.118)], 0.0115 * K, 'accent', { n: 6 }); lump('hair_braid', [0.048, -0.16, -0.117], [0.012, 0.02, 0.011], 5);
    },
    bun: () => { cap({ low: PULLED, thick: () => 0.0105 }); lump('hair_bun', covered ? [0, 0.092, -0.115] : [0, 0.19, -0.118], covered ? [0.026, 0.026, 0.022] : [0.036, 0.034, 0.032]); },
    topknot: () => { cap({ low: PULLED, thick: () => 0.010 }); if (!covered) { lump('hair_bun', [0, 0.268, -0.018], [0.031, 0.032, 0.031]); P.part('hair_tie').tube([H(0, 0.236, -0.018), H(0, 0.25, -0.018)], 0.02 * K, 'accent', { n: 6 }); } },
    puffs: () => { cap({ low: PULLED, thick: () => 0.010 }); both((m) => lump('hair_puffs', [m * (0.082 * wide + 0.02), covered ? 0.10 : 0.212, covered ? -0.05 : -0.022], covered ? [0.032, 0.034, 0.032] : [0.041, 0.041, 0.040])); },
    pigtails: () => { cap({ low: PULLED, thick: () => 0.011 }); both((m) => { const x = 0.078 * wide; tail('hair_tails', [[m * x, 0.11, -0.05], [m * (x + 0.032), 0.108, -0.054], [m * (x + 0.044), 0.06, -0.05], [m * (x + 0.036), -0.005, -0.044], [m * (x + 0.026), -0.04, -0.04]], [0.012, 0.02, 0.026, 0.02, 0.005]); }); },
    dreads: () => {
      cap({ thick: (a, h) => 0.013 + 0.006 * crown(h), rough: 0.2, low: L([[0, LINE], [36, LINE - 0.004], [54, 0.17], [66, 0.11], [90, 0.09], [180, 0.05]]) });
      P.part('hair_dreads');
      for (let i = 0; i < 13; i++) { const a = 66 + 19 * i, r = hash(seed, 'd', i); P.tube([[0.17, 0.007], [0.12, 0.018], [0.06, 0.021], [-0.035 - 0.05 * r, 0.02 + 0.012 * r]].map(([h, o]) => { const q = on(Math.max(h, 0.1), a, o); return H(q[0], h, q[2]); }), [0.0105, 0.012, 0.0115, 0.006].map((v) => v * K), 'hair', { n: 5 }); }
    },
    mohawk: () => { if (!covered) P.part('hair').loft([[0.19, 0.088, 0.02], [0.225, 0.062, 0.055], [0.232, 0.01, 0.062], [0.226, -0.05, 0.056], [0.19, -0.098, 0.044], [0.12, -0.106, 0.03]].map(([h, z, t], i) => { const o = unit([0, i < 1 ? 0.6 : i > 3 ? 0.25 : 1, z * 6]), b = [0, h, z]; return [[-0.017, -0.012], [-0.008, t], [0.008, t], [0.017, -0.012]].map(([x, d]) => to(add(mad(b, o, d), [x, 0, 0]))); }), 'hair'); },
  };
  if (!STYLES[hair]) throw new Error(`unknown hair "${hair}"; one of ${Object.keys(STYLES).join(', ')}`);
  STYLES[hair]();
  // --- ears: under hair that falls over them there are none to see
  const hidden = ['bob', 'long', 'wavy', 'afro', 'dreads'].includes(hair) || hat === 'hood', er = 1 + 0.25 * (f.ears ?? 0) + 0.12 * old, ex = point(0.106, 90)[0];
  if (!hidden) both((m, n) => {
    const ring = (x, s) => [[0.024, -0.002], [0.020, 0.014], [-0.004, 0.012], [-0.026, 0.002], [-0.018, -0.012], [0.012, -0.016]].map(([h, z]) => H(m * (ex + x), 0.106 + h * s * er, z * s * er - 0.004));
    P.part(`ear.${n}`).loft([ring(-0.006, 0.9), ring(0.007 * er, 1), ring(0.011 * er, 0.7)], 'skin');
  });
  if (spec.earrings) both((m, n) => P.part(`earring.${n}`).box({ ...frame, o: H(m * (ex + (hidden ? 0.034 : 0.009)), hidden ? 0.03 : 0.068, 0.002) }, [0, 0, 0], [0.0035 * K, 0.0085 * K, 0.0045 * K], 'metal', 0.6));

  // --- facial hair: lies on the jaw as the hair on the skull
  const BA = [-86, -72, -54, -36, -18, 0, 18, 36, 54, 72, 86];
  const beard = (stations, az, mat = 'beard') => { // rows of [height(a), off, drop]
    const g_ = stations.map(([h, off, drop = 0]) => az.map((a) => { const hh = typeof h === 'function' ? h(a) : h, q = on(Math.max(hh, rows[0][0]), a, off); return H(q[0], q[1] - drop, q[2]); }));
    const under = stations.map(([h]) => az.map((a) => to(on(Math.max(typeof h === 'function' ? h(a) : h, rows[0][0]), a, -0.006))));
    P.part('beard').sheet(g_, under, H(0, 0.06, -0.02), mat);
  };
  const lipline = (a) => (Math.abs(a) < 20 ? 0.043 : Math.abs(a) < 40 ? 0.056 : Math.abs(a) < 60 ? 0.072 : 0.108);
  if (facial === 'full') beard([[lipline, 0.006], [(a) => lipline(a) * 0.55 + 0.004, 0.012], [0.0, 0.013, 0.004], [-0.004, -0.012, 0.010]], BA);
  if (facial === 'long-beard') beard([[lipline, 0.007], [(a) => lipline(a) * 0.55 + 0.004, 0.015], [-0.004, 0.012, 0.026], [-0.004, -0.004, 0.062], [-0.004, -0.02, 0.066]], BA);
  if (facial === 'goatee') beard([[0.043, 0.005], [0.02, 0.011], [-0.002, 0.010, 0.012], [-0.004, -0.012, 0.012]], [-22, -18, 0, 18, 22]);
  if (['moustache', 'full', 'long-beard', 'goatee'].includes(facial)) {
    const w = facial === 'goatee' ? 19 : 27, h = nt - 0.009;
    both((m) => { const q = [[h - 0.013, 0], [h - 0.021, w], [h - 0.011, w - 2], [h + 0.001, 0]]; tag('moustache', m > 0 ? q : [q[1], q[0], q[3], q[2]].map(([v, a]) => [v, -a]), 0.0105, 'beard'); });
  }

  // --- glasses: in front of the eyes, the arms to the ears
  if (glasses && glasses !== 'none') {
    const O = { round: [[0, -20], [15, -14], [21, 1], [15, 16], [0, 22], [-15, 16], [-21, 1], [-15, -14]], square: [[0, -15], [22, -15], [24, 0], [20, 17], [0, 18], [-20, 17], [-23, 0], [-22, -14]], cat: [[0, -19], [22, -27], [30, -19], [22, 10], [5, 19], [-14, 17], [-23, 2], [-18, -14]], shades: [[0, -16], [24, -17], [26, -4], [20, 15], [3, 19], [-15, 14], [-23, -2], [-21, -14]] }[glasses];
    if (!O) throw new Error(`unknown glasses "${glasses}"`);
    const gx = Math.max(0.029, Math.abs(point(EYES, am)[0]) * 1.04), z = Math.max(point(EYES, am)[2], point(0.148, am)[2]) + 0.010, bend = (x) => z - (Math.abs(x) / 0.09) ** 2 * 0.022;
    const q = (m, k) => O.map(([a, b]) => { const x = m * (gx + (a / 1000) * k); return H(x, EYES - (b / 1000) * k, bend(x)); });
    both((m, n) => {
      P.part('glasses').hoop(q(m, 1.04), 0.0024 * K, 'frame');
      P.part(`lens.${n}`).plate(q(m, 0.98), mul(frame.z, -0.0016 * K), glasses === 'shades' ? 'shade' : 'lens');
      const x = m * (gx + 0.024); P.part('glasses').tube([H(x, EYES + 0.011, bend(x)), H(m * (point(EYES, 72)[0] + 0.006), EYES + 0.008, point(EYES, 72)[2]), H(m * (ex + 0.0065), EYES + 0.002, -0.004)], 0.0021 * K, 'frame', { n: 4 });
    });
    P.part('glasses').tube([H(-gx + 0.02, EYES + 0.005, bend(gx - 0.02)), H(0, EYES + 0.008, bend(0) + 0.002), H(gx - 0.02, EYES + 0.005, bend(gx - 0.02))], 0.0022 * K, 'frame', { n: 4 });
  }
  // --- hats: rings round the widest part of the skull. grow: how much wider; size: of the ring itself
  const base = rows[5], HA = [0, 18, 36, 54, 72, 90, 108, 126, 144, 162, 180, 198, 216, 234, 252, 270, 288, 306, 324, 342];
  const ring = (h, grow, size = 1, dip = null) => HA.map((a) => { const q = corner([0, base[1] * size + grow, base[2] * size + grow, base[3] * size + grow], a); return H(q[0], (typeof h === 'function' ? h(a) : h) + (dip?.(a) ?? 0), q[2]); });
  const fit = 0.0165, hatOf = (list, mat, o = {}) => { P.part('hat').loft(list.map((q) => ring(...q)), mat, o); };
  const peak = (mat, { h = 0.172, long = 0.074, w = 0.064, drop = 0.018 } = {}) => { // the shade of a cap
    const z = base[2] + fit - 0.012, edge = (d) => [[-w, h, z - 0.012], [w, h, z - 0.012], [w * 0.98, h - drop * 0.4, z + long * 0.55], [w * 0.55, h - drop, z + long], [-w * 0.55, h - drop, z + long], [-w * 0.98, h - drop * 0.4, z + long * 0.55]].map(([x, y, q]) => H(x * wide, y + d, q));
    P.part('hat_brim').loft([edge(-0.004), edge(0.004)], mat);
  };
  const front_ = (h0, h1, a, off, mat) => { const q = (h, d) => { const p = corner([0, base[1] + off, base[2] + off, base[3] + off], d); return H(p[0], h, p[2]); }; P.part('hat_badge').plate([q(h0, -a), q(h0, a), q(h1, a), q(h1, -a)], mul(frame.z, -0.006 * K), mat); };
  const HATS_ = {
    none: () => {},
    cap: () => { hatOf([[0.168, fit - 0.01], [0.166, fit], [0.206, fit], [0.246, 0.006, 0.86], [0.262, 0, 0.48]], 'hat', { bulge1: 0.004 * K }); peak('hat2'); },
    trucker: () => { // a high front and a net behind
      hatOf([[0.166, fit - 0.01], [0.164, fit], [0.214, fit], [0.258, 0.008, 0.88], [0.272, 0, 0.5]], (r, i) => (i < 4 || i > 15 ? 'hatFront' : 'hat'), { bulge1: 0.004 * K }); peak('hat', { long: 0.082 }); front_(0.186, 0.218, 14, fit + 0.007, 'accent');
    },
    fieldcap: () => { hatOf([[0.166, fit - 0.01], [0.164, fit + 0.001], [0.192, fit + 0.001], [0.196, fit - 0.001], [0.244, fit - 0.001, 0.99], [0.262, 0.004, 0.86]], (r) => (r < 3 ? 'hat2' : 'hat')); peak('hat2', { long: 0.055, drop: 0.022 }); front_(0.204, 0.230, 12, fit + 0.006, 'badge'); },
    peaked: () => { hatOf([[0.168, fit - 0.01], [0.166, fit], [0.198, fit], [0.236, 0.034, 1.04], [0.254, 0.028, 1.04], [0.262, 0, 0.8]], (r) => (r < 2 ? 'trim' : 'hat'), { bulge1: 0.004 * K }); peak('dark', { long: 0.048, drop: 0.026 }); front_(0.204, 0.226, 9, fit + 0.012, 'metal'); },
    beanie: () => { const rim = L([[0, 0.174], [90, 0.156], [180, 0.138]]); hatOf([[rim, fit - 0.012], [(a) => rim(a) + 0.004, fit], [0.206, fit], [0.244, 0.010, 0.94], [0.276, 0.002, 0.62]], 'hat', { bulge1: 0.008 * K }); const low = L([[0, 0.164], [90, 0.146], [180, 0.126]]); P.part('hat_brim').loft([[low, 0.012], [low, 0.022], [(a) => low(a) + 0.036, 0.022], [(a) => low(a) + 0.038, 0.012]].map((q) => ring(...q)), 'hat2', { loop: true }); },
    fedora: () => { const low = L([[0, 0.166], [90, 0.176], [180, 0.164]]); hatOf([[0.166, fit - 0.01], [0.166, fit], [0.192, fit - 0.001], [0.268, 0.004, 0.9], [0.276, 0, 0.62]], (r) => (r < 2 ? 'hat2' : 'hat'), { bulge1: -0.012 * K }); P.part('hat_brim').loft([[low, 0.008], [low, 0.064], [(a) => low(a) + 0.007, 0.066], [(a) => low(a) + 0.008, 0.008]].map((q) => ring(...q)), 'hat', { loop: true }); },
    cowboy: () => { const low = (a) => 0.170 + 0.052 * Math.sin(rad(a)) ** 2, wide_ = (a) => 0.168 - 0.006 * Math.cos(rad(a)); hatOf([[0.166, fit - 0.01], [0.166, fit], [0.190, fit - 0.001], [0.276, 0.004, 0.86], [0.284, -0.004, 0.6]], (r) => (r < 2 ? 'hat2' : 'hat'), { bulge1: -0.022 * K }); P.part('hat_brim').loft([[wide_, 0.008], [low, 0.082], [(a) => low(a) + 0.007, 0.084], [(a) => wide_(a) + 0.009, 0.008]].map((q) => ring(...q)), 'hat', { loop: true }); },
    bucket: () => { hatOf([[0.172, fit - 0.01], [0.172, fit], [0.240, 0.010, 0.94], [0.252, 0, 0.8]], 'hat', { bulge1: 0.004 * K }); P.part('hat_brim').loft([[0.176, 0.008], [0.142, 0.050], [0.147, 0.053], [0.188, 0.014]].map((q) => ring(...q)), 'hat', { loop: true }); },
    headphones: () => band('hat2', 0.034, 'hat'),
    headset: () => { band('headset', 0.028, 'headset'); P.part('headphones').tube([H(ex + 0.022, 0.09, 0.012), H(ex + 0.016, 0.062, 0.06), H(0.034, 0.05, 0.108)], 0.0034 * K, 'dark', { n: 4 }); },
    hood: () => { P.part('hood'); const low = L([[0, 0.2], [36, 0.196], [44, 0.16], [50, -0.03], [180, -0.03]]); shell('outer', { low, thick: (a, h) => 0.030 + 0.006 * crown(h), lift: 0.008, least: 0.026 }); },
  };
  const band = (mat, r, cup) => { // over the crown, clear of the hair
    const t = { afro: 0.05, curls: 0.028, quiff: 0.03, topknot: 0.012 }[hair] ?? 0.018, x = ex + 0.012;
    P.part('headphones').tube([-90, -54, -18, 18, 54, 90].map((a) => H(Math.sin(rad(a)) * (x + 0.012 + (hair === 'afro' ? 0.03 : 0)), 0.11 + Math.cos(rad(a)) * (TOP - 0.11 + t), -0.004)), Array(6).fill([0.012, 0.0045].map((v) => v * K)), mat, { n: 4, side: frame.z });
    both((m) => P.part('headphones').tube([H(m * (x - 0.006), 0.108, -0.002), H(m * (x + 0.012), 0.108, -0.002), H(m * (x + 0.022), 0.108, -0.002)], [r, r, r * 0.74].map((v) => v * K), cup, { n: 8 }));
  };
  if (hat && !HATS_[hat]) throw new Error(`unknown hat "${hat}"; one of ${Object.keys(HATS_).join(', ')}`);
  HATS_[hat ?? 'none']();
};
export const HAIR = ['bald', 'fringe', 'crop', 'short', 'parted', 'quiff', 'curls', 'afro', 'bob', 'long', 'wavy', 'ponytail', 'braid', 'bun', 'topknot', 'puffs', 'pigtails', 'dreads', 'mohawk'];
export const HATS = ['none', 'cap', 'beanie', 'fedora', 'bucket', 'headphones', 'hood', 'trucker', 'cowboy', 'fieldcap', 'peaked', 'headset'];
export const FACIAL = ['none', 'stubble', 'moustache', 'goatee', 'full', 'long-beard'];
export const GLASSES = ['none', 'round', 'square', 'cat', 'shades'];
