// Boolean of two closed solids whose cut faces come out in quads.
// The two surfaces are cut along the curve where they really meet (not along endless planes, as a BSP does), the pieces are
// kept or dropped by where they lie, and what is left of one face is one outline again. Only then is that outline cut into
// four-cornered faces, corner to corner. A face the other solid does not touch stays exactly as it was.
//   1. weld     every corner and every crossing is one shared point, so neighbours can not come apart
//   2. cut      each face becomes regions, bounded by its own edges and by the curve
//   3. sort     inside, outside or on the other solid (asked once for each patch between curves)
//   4. outline  the kept regions of a face are joined, points nobody needs go
//   5. quads    outlines with an odd number of corners are paired by halving the edges between them, then all are cut in four corners
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const len = (a) => Math.hypot(a[0], a[1], a[2])
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
const newell = (pts) => {
  const n = [0, 0, 0], o = pts[0]
  for (let i = 1; i + 1 < pts.length; i++) { const c = cross(sub(pts[i], o), sub(pts[i + 1], o)); n[0] += c[0]; n[1] += c[1]; n[2] += c[2] }
  return n
}
const pair = (a, b) => (a < b ? `${a},${b}` : `${b},${a}`)
const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
const area2 = (ring) => { let s = 0; for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; s += a[0] * b[1] - a[1] * b[0] } return s }
const within = (ring, p) => {
  let odd = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j]
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd
  }
  return odd
}
const near = (p, a, b) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy
  const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t)
}

// ---- outlines in the plane

/** Triangles (corner numbers) of an outline with holes: ear clipping, then flipped until Delaunay. */
export const triangles = (P, loops) => {
  let ring = [...loops[0]]
  const holes = loops.slice(1).map((h) => [...h])
  const span = Math.sqrt(Math.abs(area2(ring.map((k) => P[k])))) || 1
  const eps = span * span * 1e-11
  const crosses = (a, b, c, d) => {
    if (a === c || a === d || b === c || b === d) return false
    const s = turn(P[a], P[b], P[c]), t = turn(P[a], P[b], P[d]), u = turn(P[c], P[d], P[a]), v = turn(P[c], P[d], P[b])
    return ((s >= -eps && t <= eps) || (s <= eps && t >= -eps)) && ((u >= -eps && v <= eps) || (u <= eps && v >= -eps))
  }
  // a hole joins the outline by the shortest bridge that crosses nothing
  while (holes.length) {
    const walls = [ring, ...holes].flatMap((r) => r.map((k, i) => [k, r[(i + 1) % r.length]]))
    const ways = []
    holes.forEach((h, w) => h.forEach((k, j) => ring.forEach((q, i) => ways.push([Math.hypot(P[k][0] - P[q][0], P[k][1] - P[q][1]), w, j, i]))))
    ways.sort((a, b) => a[0] - b[0])
    const way = ways.find(([, w, j, i]) => {
      const k = holes[w][j], q = ring[i]
      if (walls.some(([a, b]) => crosses(k, q, a, b))) return false
      // the bridge must leave the outline into its inside (a corner met twice has two sides)
      const a = P[ring[(i + ring.length - 1) % ring.length]], o = P[q], b = P[ring[(i + 1) % ring.length]], p = P[k]
      return turn(a, o, b) >= 0 ? turn(a, o, p) > -eps && turn(o, b, p) > -eps : turn(a, o, p) > -eps || turn(o, b, p) > -eps
    })
    if (!way) return null
    const [, w, j, i] = way, h = holes.splice(w, 1)[0]
    ring = [...ring.slice(0, i + 1), ...h.slice(j), ...h.slice(0, j + 1), ...ring.slice(i)]
  }
  const same = (a, b) => a === b || (P[a][0] === P[b][0] && P[a][1] === P[b][1])
  const tris = []
  const score = (i) => { // how good an ear the corner is, 0: not one
    const n = ring.length, a = ring[(i + n - 1) % n], b = ring[i], c = ring[(i + 1) % n], s = turn(P[a], P[b], P[c])
    if (s <= eps || same(a, c)) return 0
    for (const k of ring) {
      if (same(k, a) || same(k, b) || same(k, c)) continue
      if (turn(P[a], P[b], P[k]) >= -eps && turn(P[b], P[c], P[k]) >= -eps && turn(P[c], P[a], P[k]) >= -eps) return 0
    }
    const d = (x, y) => (P[x][0] - P[y][0]) ** 2 + (P[x][1] - P[y][1]) ** 2
    return s / (d(a, b) + d(b, c) + d(c, a))
  }
  let marks = ring.map((_, i) => score(i))
  while (ring.length > 3) {
    let best = -1
    marks.forEach((m, i) => { if (m > 0 && (best < 0 || m > marks[best])) best = i })
    if (best < 0) {
      if (Math.abs(area2(ring.map((k) => P[k]))) > eps * 1e3) return null
      best = 0 // (all that is left lies in one line: the flips below put it right)
    }
    const n = ring.length
    tris.push([ring[(best + n - 1) % n], ring[best], ring[(best + 1) % n]])
    ring.splice(best, 1)
    marks.splice(best, 1)
    // an ear can only change next to the cut, or where the lost corner was in the way
    marks = n > 200 ? marks.map((m, i) => (m > 0 && i !== best % (n - 1) && i !== (best + n - 2) % (n - 1) ? m : score(i))) : ring.map((_, i) => score(i))
  }
  tris.push(ring)
  if (tris.some(([a, b, c]) => a === b || b === c || a === c)) return null
  const walls = new Set(loops.flatMap((r) => r.map((k, i) => pair(k, r[(i + 1) % r.length]))))
  for (let round = 0; round < 60; round++) {
    let flips = 0
    const at = new Map()
    tris.forEach((t, i) => t.forEach((a, k) => at.set(`${a},${t[(k + 1) % 3]}`, i)))
    for (const [key, i] of [...at]) {
      const [a, b] = key.split(',').map(Number)
      if (a > b || walls.has(pair(a, b)) || at.get(key) !== i) continue
      const j = at.get(`${b},${a}`)
      if (j === undefined || j === i) continue
      const c = tris[i].find((k) => k !== a && k !== b), d = tris[j].find((k) => k !== a && k !== b)
      if (c === undefined || d === undefined || c === d || at.has(`${c},${d}`) || at.has(`${d},${c}`)) continue
      if (turn(P[c], P[d], P[b]) <= eps || turn(P[d], P[c], P[a]) <= eps) continue
      const angle = (o, p, q) => Math.atan2(Math.abs(turn(P[o], P[p], P[q])), (P[p][0] - P[o][0]) * (P[q][0] - P[o][0]) + (P[p][1] - P[o][1]) * (P[q][1] - P[o][1]))
      if (angle(c, a, b) + angle(d, a, b) <= Math.PI + 1e-9) continue
      for (const t of [tris[i], tris[j]]) t.forEach((p, k) => at.delete(`${p},${t[(k + 1) % 3]}`))
      tris[i] = [c, d, b]
      tris[j] = [d, c, a]
      for (const w of [i, j]) tris[w].forEach((p, k) => at.set(`${p},${tris[w][(k + 1) % 3]}`, w))
      flips++
    }
    if (!flips) break
  }
  return tris
}

/** As many pairs as there can be in a graph (Edmonds' blossoms), starting from the pairs in `mate`. */
const matching = (links, mate) => {
  const n = links.length
  for (let root = 0; root < n; root++) {
    if (mate[root] >= 0) continue
    const used = Array(n).fill(false), from = Array(n).fill(-1), base = links.map((_, i) => i), queue = [root]
    used[root] = true
    const common = (a, b) => {
      const seen = new Set()
      for (;;) { a = base[a]; seen.add(a); if (mate[a] < 0) break; a = from[mate[a]] }
      for (;;) { b = base[b]; if (seen.has(b)) return b; b = from[mate[b]] }
    }
    let end = -1
    for (let q = 0; q < queue.length && end < 0; q++) {
      const v = queue[q]
      for (const to of links[v]) {
        if (base[v] === base[to] || mate[v] === to) continue
        if (to === root || (mate[to] >= 0 && from[mate[to]] >= 0)) {
          const top = common(v, to), petal = Array(n).fill(false)
          const mark = (x, child) => { while (base[x] !== top) { petal[base[x]] = petal[base[mate[x]]] = true; from[x] = child; child = mate[x]; x = from[mate[x]] } }
          mark(v, to)
          mark(to, v)
          for (let i = 0; i < n; i++) if (petal[base[i]]) { base[i] = top; if (!used[i]) { used[i] = true; queue.push(i) } }
        } else if (from[to] < 0) {
          from[to] = v
          if (mate[to] < 0) { end = to; break }
          used[mate[to]] = true
          queue.push(mate[to])
        }
      }
    }
    while (end >= 0) { const v = from[end], next = mate[v]; mate[v] = end; mate[end] = v; end = next }
  }
  return mate
}

const corners = (P, q) => q.map((b, i) => {
  const o = P[b], a = P[q[(i + q.length - 1) % q.length]], c = P[q[(i + 1) % q.length]]
  const t = Math.atan2((c[0] - o[0]) * (a[1] - o[1]) - (c[1] - o[1]) * (a[0] - o[0]), (c[0] - o[0]) * (a[0] - o[0]) + (c[1] - o[1]) * (a[1] - o[1]))
  return ((t < -1e-9 ? t + 2 * Math.PI : t) * 180) / Math.PI
})
const ugly = (P, q) => Math.max(...corners(P, q).map((a) => Math.abs(a - 90) + (a > 180.01 ? 200 : 0)))

/**
 * An outline (counter-clockwise, holes clockwise; numbers into the 2D points `P`) in four-cornered faces, on its own corners
 * only. Square ones first; round a round hole they may be slightly concave. With an odd number of corners a triangle remains.
 */
export const quads = (P, loops) => {
  if (loops.length === 1 && loops[0].length <= 4) return [loops[0]]
  const tris = triangles(P, loops)
  if (!tris) return null
  const at = new Map()
  tris.forEach((t, i) => t.forEach((a, k) => at.set(`${a},${t[(k + 1) % 3]}`, i)))
  const walls = new Set(loops.flatMap((r) => r.map((k, i) => pair(k, r[(i + 1) % r.length]))))
  const joins = [], links = tris.map(() => []), faceOf = new Map()
  tris.forEach((t, i) => t.forEach((a, k) => {
    const b = t[(k + 1) % 3], j = at.get(`${b},${a}`)
    if (j === undefined || j <= i || walls.has(pair(a, b))) return
    const q = [a, tris[j].find((x) => x !== a && x !== b), b, t[(k + 2) % 3]]
    const cost = ugly(P, q)
    if (!(cost < 380) || corners(P, q).some((x) => x < 0.01)) return
    joins.push({ i, j, cost })
    links[i].push(j)
    links[j].push(i)
    faceOf.set(`${i},${j}`, q)
  }))
  joins.sort((a, b) => a.cost - b.cost)
  const mate = tris.map(() => -1)
  for (const { i, j } of joins) if (mate[i] < 0 && mate[j] < 0) { mate[i] = j; mate[j] = i }
  matching(links, mate)
  return tris.flatMap((t, i) => (mate[i] < 0 ? [t] : mate[i] > i ? [faceOf.get(`${i},${mate[i]}`)] : []))
}

/** Rings of a set of directed edges in the plane, the smallest ones: [outline, ...holes] for each region. */
const regionsOf = (P, edges) => {
  const out = new Map()
  for (const [a, b] of edges) (out.get(a) ?? out.set(a, []).get(a)).push(b)
  const dir = (a, b) => Math.atan2(P.get(b)[1] - P.get(a)[1], P.get(b)[0] - P.get(a)[0])
  const left = new Set(edges.map(([a, b]) => `${a},${b}`))
  const rings = []
  for (const [a0, b0] of edges) {
    if (!left.has(`${a0},${b0}`)) continue
    const ring = []
    let a = a0, b = b0
    while (left.delete(`${a},${b}`)) {
      ring.push(a)
      const back = dir(b, a)
      let next = null, best = Infinity
      for (const c of out.get(b) ?? []) {
        if (!left.has(`${b},${c}`) && !(b === a0 && c === b0)) continue
        let t = back - dir(b, c) // the first edge clockwise from where we came
        while (t <= 1e-12) t += 2 * Math.PI
        if (c === a) t = 2 * Math.PI
        if (t < best) { best = t; next = c }
      }
      if (next === null) return null // an open end
      a = b
      b = next
    }
    if (a !== a0 || b !== b0) return null
    rings.push({ ring, area: area2(ring.map((k) => P.get(k))) })
  }
  const outer = rings.filter((r) => r.area > 0).sort((a, b) => a.area - b.area).map((r) => ({ loops: [r.ring], shape: r.ring.map((k) => P.get(k)), set: new Set(r.ring), area: r.area }))
  for (const h of rings) {
    if (h.area > 0) continue
    const home = outer.find((o) => o.area > -h.area * (1 + 1e-12) && !h.ring.every((k) => o.set.has(k)) && within(o.shape, P.get(h.ring.find((k) => !o.set.has(k)))))
    if (home) home.loops.push(h.ring)
  }
  return outer.map((o) => o.loops)
}

// ---- the solid

/** The boolean at one tolerance (a distance under which two points are one). Null when the pieces do not fit together. */
export const cutSolids = (a, b, op, tol, { all = true } = {}) => {
  const points = [], cells = new Map(), cell = tol * 2
  const point = (p) => {
    const c = p.map((x) => Math.floor(x / cell))
    let hit = -1, best = tol
    for (let x = c[0] - 1; x <= c[0] + 1; x++) for (let y = c[1] - 1; y <= c[1] + 1; y++) for (let z = c[2] - 1; z <= c[2] + 1; z++)
      for (const k of cells.get(`${x},${y},${z}`) ?? []) { const d = len(sub(points[k], p)); if (d <= best) { best = d; hit = k } }
    if (hit >= 0) return hit
    const key = c.join(',')
    ;(cells.get(key) ?? cells.set(key, []).get(key)).push(points.length)
    points.push(p)
    return points.length - 1
  }

  // 1. faces in one plane each; a bent one goes in as triangles and comes back whole when nothing cuts it
  const faces = [], sources = []
  for (const [side, mesh] of [a, b].entries()) {
    const ids = mesh.positions.map(point)
    for (const f of mesh.faces) {
      const v = f.v.map((k) => ids[k]).filter((k, i, l) => k !== l[(i + l.length - 1) % l.length])
      if (v.length < 3) continue
      const src = { f, v, side, parts: 0 }
      const add = (v) => {
        const pts = v.map((k) => points[k]), n = newell(pts), size = len(n)
        if (!(size > tol * tol)) return
        const nn = unit(n), w = dot(nn, pts[0])
        let far = 0
        for (let i = 1; i < pts.length; i++) if (len(sub(pts[i], pts[0])) > len(sub(pts[far], pts[0]))) far = i
        const u = unit(cross(cross(nn, sub(pts[far], pts[0])), nn)), t = cross(nn, u)
        const flat = (p) => { const d = sub(p, pts[0]); return [dot(d, u), dot(d, t)] }
        const lo = [0, 1, 2].map((i) => pts.reduce((m, p) => Math.min(m, p[i]), Infinity) - tol), hi = [0, 1, 2].map((i) => pts.reduce((m, p) => Math.max(m, p[i]), -Infinity) + tol)
        faces.push({ src, side, v, pts, n: nn, w, flat, ring: pts.map(flat), lo, hi, cuts: [], level: [], area: size })
        src.parts++
      }
      const pts = v.map((k) => points[k]), n = unit(newell(pts))
      src.bent = pts.some((p) => Math.abs(dot(n, sub(p, pts[0]))) > tol)
      if (!src.bent) add(v)
      else {
        const u = unit(cross(n, Math.abs(n[0]) < 0.7 ? [1, 0, 0] : [0, 1, 0])), t = cross(n, u)
        const T = triangles(pts.map((p) => [dot(p, u), dot(p, t)]), [v.map((_, i) => i)])
        if (!T) return null
        for (const c of T) add(c.map((i) => v[i]))
      }
      if (src.parts) sources.push(src)
    }
  }
  const born = points.length
  const holds = (f, p) => { // in the face or on its edge
    const q = f.flat(p)
    return within(f.ring, q) || f.ring.some((c, i) => near(q, c, f.ring[(i + 1) % f.ring.length]) <= tol)
  }
  const height = (f, p) => { const d = dot(f.n, p) - f.w; return Math.abs(d) <= tol ? 0 : d }

  // 2. where the faces of the two meet
  const crossing = new Map()
  const curve = []
  const meets = (f, g, on) => { // the edges of f through the face g
    const h = f.v.map((k) => height(g, points[k]))
    f.v.forEach((k, i) => {
      const j = (i + 1) % f.v.length, m = f.v[j]
      if (h[i] === 0 && holds(g, points[k])) on.add(k)
      if (h[i] * h[j] >= 0) return
      const key = `${pair(k, m)}/${g.id}`
      let hit = crossing.get(key)
      if (hit === undefined) {
        const [p, q, s, t] = k < m ? [points[k], points[m], h[i], h[j]] : [points[m], points[k], h[j], h[i]]
        const x = mix(p, q, s / (s - t))
        crossing.set(key, (hit = holds(g, x) ? point(x) : -1))
      }
      if (hit >= 0) on.add(hit)
    })
  }
  const link = (on, dir, f, g) => { // the stretches of a line that lie in both faces
    const l = [...on].map((k) => [dot(points[k], dir), k]).sort((x, y) => x[0] - y[0])
    for (let i = 0; i + 1 < l.length; i++) {
      const m = mix(points[l[i][1]], points[l[i + 1][1]], 0.5)
      if (holds(f, m) && holds(g, m)) curve.push([l[i][1], l[i + 1][1], f, g])
    }
  }
  faces.forEach((f, i) => (f.id = i))
  const A = faces.filter((f) => f.side === 0), B = faces.filter((f) => f.side === 1)
  const apart = (f, g) => f.lo[0] > g.hi[0] || g.lo[0] > f.hi[0] || f.lo[1] > g.hi[1] || g.lo[1] > f.hi[1] || f.lo[2] > g.hi[2] || g.lo[2] > f.hi[2]
  const room = (l) => ({ lo: [0, 1, 2].map((i) => l.reduce((m, f) => Math.min(m, f.lo[i]), Infinity)), hi: [0, 1, 2].map((i) => l.reduce((m, f) => Math.max(m, f.hi[i]), -Infinity)) })
  const roomA = room(A), nearA = B.filter((g) => !apart(roomA, g)), roomB = room(B)
  for (const f of A) {
    if (apart(f, roomB)) continue
    for (const g of nearA) {
      if (apart(f, g)) continue
      const hf = f.pts.map((p) => height(g, p)), hg = g.pts.map((p) => height(f, p))
      if (hf.every((x) => x > 0) || hf.every((x) => x < 0) || hg.every((x) => x > 0) || hg.every((x) => x < 0)) continue
      if (hf.every((x) => x === 0) || hg.every((x) => x === 0)) {
        // in one plane: the edges of each, as far as they run in the other
        f.level.push(g)
        g.level.push(f)
        const cut = f.v.map(() => new Set()), gut = g.v.map(() => new Set())
        f.ring.forEach((_, i) => {
          const p = points[f.v[i]], q = points[f.v[(i + 1) % f.v.length]], d = sub(q, p)
          g.ring.forEach((_, j) => {
            const r = points[g.v[j]], s = points[g.v[(j + 1) % g.v.length]], e = sub(s, r)
            const x = cross(d, e), l = dot(x, x)
            if (l < 1e-18 * dot(d, d) * dot(e, e)) return
            const t = dot(cross(sub(r, p), e), x) / l, u = dot(cross(sub(r, p), d), x) / l
            const m = tol / len(d), o = tol / len(e)
            if (t < -m || t > 1 + m || u < -o || u > 1 + o) return
            const k = point(mix(p, q, t))
            cut[i].add(k)
            gut[j].add(k)
          })
        })
        for (const [x, y, list] of [[f, g, cut], [g, f, gut]]) x.v.forEach((k, i) => {
          const m = x.v[(i + 1) % x.v.length], d = sub(points[m], points[k])
          list[i].add(k).add(m)
          for (const c of y.v) { const t = dot(sub(points[c], points[k]), d) / dot(d, d); if (t > 0 && t < 1 && len(sub(points[c], mix(points[k], points[m], t))) <= tol) list[i].add(c) }
          link(list[i], d, x, y)
        })
        continue
      }
      const on = new Set()
      meets(f, g, on)
      meets(g, f, on)
      if (on.size > 1) link(on, cross(f.n, g.n), f, g)
    }
  }
  // a point close to an edge or to the curve is part of it, for every face along it alike
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
  for (const p of points) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]) }
  const step = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / Math.max(1, Math.min(40, Math.cbrt(points.length) * 2)) || 1
  const grid = new Map()
  points.forEach((p, k) => { const key = p.map((x, i) => Math.floor((x - lo[i]) / step)).join(','); (grid.get(key) ?? grid.set(key, []).get(key)).push(k) })
  const chains = new Map()
  const chain = (i, j) => {
    const key = pair(i, j)
    let l = chains.get(key)
    if (!l) {
      const [s, e] = i < j ? [i, j] : [j, i], p = points[s], q = points[e], d = sub(q, p), dd = dot(d, d), on = []
      const c0 = p.map((x, i) => Math.floor((Math.min(x, q[i]) - tol - lo[i]) / step)), c1 = p.map((x, i) => Math.floor((Math.max(x, q[i]) + tol - lo[i]) / step))
      for (let x = c0[0]; x <= c1[0]; x++) for (let y = c0[1]; y <= c1[1]; y++) for (let z = c0[2]; z <= c1[2]; z++)
        for (const k of grid.get(`${x},${y},${z}`) ?? []) {
          if (k === s || k === e) continue
          const t = dot(sub(points[k], p), d) / dd
          if (t > 0 && t < 1 && len(sub(points[k], mix(p, q, t))) <= tol) on.push([t, k])
        }
      chains.set(key, (l = [s, ...on.sort((x, y) => x[0] - y[0]).map((x) => x[1]), e]))
    }
    return i < j ? l : [...l].reverse()
  }
  const steps = (i, j) => { const l = chain(i, j); return l.slice(1).map((k, n) => [l[n], k]) }
  const seam = new Set()
  for (const [i, j, f, g] of curve) for (const [k, m] of steps(i, j)) { seam.add(pair(k, m)); f.cuts.push([k, m]); g.cuts.push([k, m]) }

  // 3. the regions of each face, and on which side of the curve they are
  const regions = []
  for (const f of faces) {
    const rim = f.v.flatMap((k, i) => steps(k, f.v[(i + 1) % f.v.length]))
    const P = new Map()
    const flat = (k) => { if (!P.has(k)) P.set(k, f.flat(points[k])) }
    rim.forEach(([k]) => flat(k))
    if (!f.cuts.length) { regions.push({ f, loops: [rim.map(([k]) => k)], P, area: f.area }); continue }
    const edges = new Map(rim.map((e) => [pair(...e), e]))
    for (const e of f.cuts) { e.forEach(flat); edges.set(pair(...e), e) }
    const degree = new Map(), ends = new Map()
    for (const [key, e] of edges) for (const k of e) { degree.set(k, (degree.get(k) ?? 0) + 1); (ends.get(k) ?? ends.set(k, []).get(k)).push(key) }
    const loose = [...degree].filter(([, d]) => d === 1).map(([k]) => k)
    while (loose.length) {
      const k = loose.pop(), key = ends.get(k).find((x) => edges.has(x))
      if (!key) continue
      for (const m of edges.get(key)) { degree.set(m, degree.get(m) - 1); if (degree.get(m) === 1) loose.push(m) }
      edges.delete(key)
    }
    const found = regionsOf(P, [...edges.values()].flatMap(([i, j]) => [[i, j], [j, i]]))
    if (!found) return null
    for (const loops of found) regions.push({ f, loops, P, area: loops.reduce((s, r) => s + area2(r.map((k) => P.get(k))), 0) })
  }
  const root = regions.map((_, i) => i)
  const find = (i) => { while (root[i] !== i) i = root[i] = root[root[i]]; return i }
  const beside = new Map()
  regions.forEach((r, i) => r.loops.forEach((l) => l.forEach((k, n) => {
    const e = pair(k, l[(n + 1) % l.length])
    if (seam.has(e)) return
    const key = `${r.f.side}/${e}`, j = beside.get(key)
    if (j === undefined) beside.set(key, i)
    else root[find(i)] = find(j)
  })))
  const biggest = new Map()
  regions.forEach((r, i) => { const g = find(i); if (!biggest.has(g) || regions[biggest.get(g)].area < r.area) biggest.set(g, i) })
  const fans = [A, B].map((l) => l.flatMap((f) => (triangles(f.ring, [f.ring.map((_, i) => i)]) ?? []).map((t) => t.map((i) => f.pts[i]))))
  const inside = (p, tris) => { // how much of the view around the point the solid fills
    let sum = 0
    for (const [q, r, s] of tris) {
      const x = sub(q, p), y = sub(r, p), z = sub(s, p), l = len(x), m = len(y), n = len(z)
      sum += Math.atan2(dot(x, cross(y, z)), l * m * n + dot(x, y) * n + dot(y, z) * l + dot(z, x) * m)
    }
    return sum > Math.PI
  }
  const place = new Map()
  for (const [g, i] of biggest) {
    const { f, loops, P } = regions[i]
    const ids = [...new Set(loops.flat())], no = new Map(ids.map((k, n) => [k, n])), pts = ids.map((k) => P.get(k))
    const T = triangles(pts, loops.map((l) => l.map((k) => no.get(k))))
    if (!T) return null
    const t = T.reduce((m, c) => (turn(...c.map((n) => pts[n])) > turn(...m.map((n) => pts[n])) ? c : m)).map((n) => points[ids[n]])
    const p = [0, 1, 2].map((n) => (t[0][n] + t[1][n] + t[2][n]) / 3)
    const on = f.level.find((h) => within(h.ring, h.flat(p)))
    place.set(g, on ? (dot(on.n, f.n) > 0 ? 'same' : 'against') : inside(p, fans[1 - f.side]) ? 'in' : 'out')
  }
  const keep = { union: [['out', 'same'], ['out']], subtract: [['out', 'against'], ['in']], intersect: [['in', 'same'], ['in']] }[op]

  // 4. what is left of a face, as one outline again
  const left = new Map()
  regions.forEach((r, i) => { if (keep[r.f.side].includes(place.get(find(i)))) (left.get(r.f) ?? left.set(r.f, []).get(r.f)).push(r) })
  let shapes = []
  for (const [f, list] of left) {
    let loops = list.map((r) => r.loops)
    if (list.length > 1) {
      const edges = new Map()
      for (const l of loops.flat()) l.forEach((k, i) => { const m = l[(i + 1) % l.length]; if (!edges.delete(`${m},${k}`)) edges.set(`${k},${m}`, [k, m]) })
      loops = regionsOf(list[0].P, [...edges.values()])
      if (!loops) return null
    }
    for (const l of loops) shapes.push({ f, loops: l })
  }
  const around = new Map()
  for (const s of shapes) for (const l of s.loops) l.forEach((k, i) => { const m = l[(i + 1) % l.length]; for (const [x, y] of [[k, m], [m, k]]) (around.get(x) ?? around.set(x, new Set()).get(x)).add(y) })
  const idle = new Set()
  for (const [k, ns] of around) {
    if (k < born || ns.size !== 2) continue
    const [p, q] = [...ns].map((m) => sub(points[m], points[k]))
    if (dot(p, q) < 0 && len(cross(p, q)) <= tol * Math.min(len(p), len(q)) * 4) idle.add(k)
  }
  for (const s of shapes) s.loops = s.loops.map((l) => (l.some((k) => idle.has(k)) ? l.filter((k) => !idle.has(k)) : l))
  if (shapes.some((s) => s.loops.some((l) => l.length < 3))) return null
  const whole = (v, l) => { const at = l.indexOf(v[0]); return v.length === l.length && v.every((k, i) => l[(at + i) % l.length] === k) }
  const intact = new Map()
  for (const s of shapes) if (s.loops.length === 1 && whole(s.f.v, s.loops[0])) intact.set(s.f.src, (intact.get(s.f.src) ?? 0) + 1)
  const uncut = (src) => intact.get(src) === src.parts
  const done = new Set()
  shapes = shapes.flatMap((s) => {
    const src = s.f.src
    if (!uncut(src)) return [{ ...s, cut: true }]
    if (done.has(src)) return []
    done.add(src)
    return [{ f: s.f, loops: [src.v], cut: false }]
  })

  // 5. four corners each
  const odd = (s) => s.loops.reduce((n, l) => n + l.length, 0) % 2 === 1
  const split = (s) => {
    const ids = [...new Set(s.loops.flat())], no = new Map(ids.map((k, n) => [k, n])), P = ids.map((k) => s.f.flat(points[k]))
    const loops = s.loops.map((l) => l.map((k) => no.get(k)))
    let q = quads(P, loops)
    if (!q) return null
    if (loops.length === 1 && loops[0].length === 6 && q.some((x) => x.length === 3 || ugly(P, x) > 88)) {
      // six corners that do not halve well: three faces round a point in the middle
      const l = loops[0], c = [0, 1].map((i) => l.reduce((m, k) => m + P[k][i], 0) / 6), R = [...P, c]
      const three = [0, 1].map((o) => [0, 2, 4].map((i) => [l[(i + o) % 6], l[(i + o + 1) % 6], l[(i + o + 2) % 6], P.length]))
        .filter((t) => t.every((x) => x.every((_, i) => turn(R[x[(i + 3) % 4]], R[x[i]], R[x[(i + 1) % 4]]) >= 0) && ugly(R, x) < 180))
        .sort((x, y) => Math.max(...x.map((k) => ugly(R, k))) - Math.max(...y.map((k) => ugly(R, k))))[0]
      if (three && Math.max(...three.map((x) => ugly(R, x))) < Math.max(...q.map((x) => (x.length === 3 ? 999 : ugly(P, x))))) {
        const o = s.f.pts[0], [u, t] = basis(s.f)
        ids.push(points.length)
        points.push([0, 1, 2].map((i) => o[i] + u[i] * c[0] + t[i] * c[1]))
        q = three
      }
    }
    return q.map((x) => ({ f: s.f, cut: true, loops: [x.map((n) => ids[n])] }))
  }
  const halve = () => { // odd outlines find each other through their neighbours, the edges on the way get a point in the middle
    const sides = new Map()
    shapes.forEach((s, i) => s.loops.forEach((l) => l.forEach((k, n) => { const e = pair(k, l[(n + 1) % l.length]); (sides.get(e) ?? sides.set(e, []).get(e)).push(i) })))
    const wait = new Set(), marked = new Set()
    shapes.forEach((s, i) => { if (s.cut && odd(s)) wait.add(i) })
    for (const start of [...wait]) {
      if (!wait.has(start)) continue
      const cost = new Map([[start, 0]]), from = new Map(), open = [[0, start]]
      let end = -1
      while (open.length && end < 0) {
        let at = 0
        for (let i = 1; i < open.length; i++) if (open[i][0] < open[at][0]) at = i
        const [c, i] = open.splice(at, 1)[0]
        if (c > cost.get(i)) continue
        if (i !== start && wait.has(i)) { end = i; break }
        if (c > 40) break
        for (const l of shapes[i].loops) l.forEach((k, n) => {
          const m = l[(n + 1) % l.length], e = pair(k, m), two = sides.get(e)
          if (two.length !== 2 || len(sub(points[k], points[m])) < tol * 20) return
          const j = two[0] === i ? two[1] : two[0], s = shapes[j]
          if (j === i || (s.f.src.bent && !s.cut)) return
          const d = c + (s.cut ? 1 : s.loops[0].length === 4 ? 3 : 30) + (marked.has(e) ? -0.5 : 0)
          if (d < (cost.get(j) ?? Infinity)) { cost.set(j, d); from.set(j, [i, e]); open.push([d, j]) }
        })
      }
      wait.delete(start)
      if (end < 0) continue
      wait.delete(end)
      for (let i = end; i !== start; ) { const [j, e] = from.get(i); if (!marked.delete(e)) marked.add(e); i = j }
    }
    const middle = new Map()
    for (const e of marked) { const [k, m] = e.split(',').map(Number); middle.set(e, points.length); points.push(mix(points[k], points[m], 0.5)) }
    for (const s of shapes) {
      if (!s.loops.some((l) => l.some((k, i) => middle.has(pair(k, l[(i + 1) % l.length]))))) continue
      s.loops = s.loops.map((l) => l.flatMap((k, i) => { const m = middle.get(pair(k, l[(i + 1) % l.length])); return m === undefined ? [k] : [k, m] }))
      s.cut = true
    }
    return marked.size
  }
  for (let round = 0; round < 4; round++) {
    const moved = all ? halve() : 0
    if (round && !moved) break
    const next = []
    for (const s of shapes) {
      const q = s.cut ? split(s) : [s]
      if (!q) return null
      for (const x of q) next.push(x)
    }
    shapes = next
    if (!shapes.some((s) => s.cut && odd(s))) break
  }

  const out = shapes.map(({ f, loops: [l] }) => {
    const back = op === 'subtract' && f.side === 1
    return { face: f.src.f, n: back ? f.n.map((x) => -x) : f.n, v: back ? [...l].reverse() : l }
  })
  return apartAtEdges(points, out)
}

/** Points numbered again. Where two bodies (or two walls) only touch along an edge or in a corner, each gets its own points. */
const apartAtEdges = (points, faces) => {
  const sides = new Map()
  faces.forEach((f, i) => f.v.forEach((k, n) => { const m = f.v[(n + 1) % f.v.length], e = pair(k, m); (sides.get(e) ?? sides.set(e, []).get(e)).push({ i, k, m }) }))
  const first = [] // the first corner of each face among all corners
  let total = 0
  for (const f of faces) { first.push(total); total += f.v.length }
  const root = Array.from({ length: total }, (_, i) => i)
  const find = (i) => { while (root[i] !== i) i = root[i] = root[root[i]]; return i }
  const sew = (s, t) => { for (const k of [s.k, s.m]) root[find(first[s.i] + faces[s.i].v.indexOf(k))] = find(first[t.i] + faces[t.i].v.indexOf(k)) }
  for (const l of sides.values()) {
    if (l.length === 2) { sew(l[0], l[1]); continue }
    // the solid is below a face: turning that way round the edge, the first face the other way is its neighbour
    const { k, m } = l[0], d = unit(sub(points[m], points[k])), x = unit(cross(d, Math.abs(d[0]) < 0.7 ? [1, 0, 0] : [0, 1, 0])), y = cross(d, x)
    for (const s of l) { const n = faces[s.i].n, w = s.k === k ? cross(n, d) : cross(d, n); s.at = Math.atan2(dot(w, y), dot(w, x)) }
    for (const s of l) {
      if (s.k !== k) continue
      const gap = (t) => { const g = s.at - t.at; return g <= 1e-9 ? g + 2 * Math.PI : g }
      const t = l.filter((t) => t.k !== k).sort((p, q) => gap(p) - gap(q))[0]
      if (t) sew(s, t)
    }
  }
  const to = new Map(), positions = []
  return {
    faces: faces.map((f, i) => ({ color: f.face.color, mat: f.face.mat, v: f.v.map((k, n) => { const c = find(first[i] + n); return to.get(c) ?? (to.set(c, positions.length), positions.push(points[k]) - 1) }) })),
    positions,
  }
}
const basis = (f) => { // the two directions of the plane of a face, as `flat` measures them
  const e = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((d) => f.flat([f.pts[0][0] + d[0], f.pts[0][1] + d[1], f.pts[0][2] + d[2]]))
  return [e.map((x) => x[0]), e.map((x) => x[1])]
}

const volume = (m) => {
  let v = 0
  const o = m.positions[0] ?? [0, 0, 0]
  for (const f of m.faces) for (let i = 1; i + 1 < f.v.length; i++) v += dot(sub(m.positions[f.v[0]], o), cross(sub(m.positions[f.v[i]], o), sub(m.positions[f.v[i + 1]], o))) / 6
  return v
}
/** Union, subtract or intersect, in quads. `sound` says whether a mesh is a closed solid; null when no tolerance gives one. */
export const quadBoolean = (a, b, op, sound) => {
  let size = 0
  const o = a.positions[0]
  for (const m of [a, b]) for (const p of m.positions) size = Math.max(size, len(sub(p, o)))
  const va = volume(a), vb = volume(b), slack = (va + vb) * 1e-3
  const [lo, hi] = op === 'union' ? [Math.max(va, vb), va + vb] : op === 'subtract' ? [va - vb, va] : [0, Math.min(va, vb)]
  for (const t of [1e-7, 1e-6, 1e-8, 1e-5, 1e-9]) {
    const r = cutSolids(a, b, op, size * t)
    if (!r || !sound(r)) continue
    const v = volume(r)
    if (v >= lo - slack && v <= hi + slack) return r
  }
  return null
}
