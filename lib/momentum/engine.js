/* Momentum engine: spring-and-ball interpolation between poses.
   Input: a state with start pose A, wind-up B, end C, optional release overrides R, weights and springs.
   Output: samples over time (every ball, centre of mass, energy) plus phase times.
   Units are metres, kilograms, seconds, joules. World axes: y is up, x and z are the floor.
   Body axes: x forward, y up, z to the body's right. A pose carries a yaw that turns one into the other. No DOM in this file. */
(function (root) {
const G = 9.81, DT = 1 / 240;
const RIGS = {
  body: { label: 'Body', nodes: ['chest', 'head', 'hL', 'hR'], feet: ['fL', 'fR'], rest: .815, max: .94, min: .24, footY: .075, height: 1.78 },
  pair: { label: 'Two balls', nodes: [], feet: ['fL'], rest: .62, max: .86, min: .36, footY: .16, height: 1 },
  ball: { label: 'Soft ball', nodes: [], feet: ['fL'], rest: .24, max: .3, min: .09, footY: 0, height: .5 }
};
const V = (x = 0, y = 0, z = 0) => ({ x, y, z }), add = (a, b, s = 1) => V(a.x + b.x * s, a.y + b.y * s, a.z + b.z * s), sub = (a, b) => V(a.x - b.x, a.y - b.y, a.z - b.z);
const mul = (a, s) => V(a.x * s, a.y * s, a.z * s), dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z, cross = (a, b) => V(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
const mix = (a, b, u) => V(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u, a.z + (b.z - a.z) * u), len = a => Math.hypot(a.x, a.y, a.z), flat = a => V(a.x, 0, a.z);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), smooth = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u) }, num = (a, b, u) => a + (b - a) * u;
/* turn body axes into world axes by yaw, and back */
const rot = (v, w) => { const c = Math.cos(w), s = Math.sin(w); return V(v.x * c - v.z * s, v.y, v.x * s + v.z * c) }, unrot = (v, w) => rot(v, -w);

const surface = (S, p) => S.box.on && Math.abs(p.x - S.box.x) <= S.box.w / 2 && Math.abs(p.z - S.box.z) <= S.box.d / 2 ? S.box.h : 0;
const feetMid = (rig, P) => mul(rig.feet.reduce((a, k) => add(a, P[k]), V()), 1 / rig.feet.length);

/* the feet that carry the body in a pose: a lifted foot does not count */
const planted = (rig, P) => { const low = Math.min(...rig.feet.map(k => P[k].y)); return rig.feet.filter(k => P[k].y < low + .05) };
const plantMid = (rig, P) => { const f = planted(rig, P); return mul(f.reduce((a, k) => add(a, P[k]), V()), 1 / f.length) };

/* chest is not a controller: it sits 68% of the way from hips to head and bows backwards a little when they close up (body axes) */
function spine(head) {
  const d = len(head) || .001, x = d * .68, bow = Math.sqrt(Math.max(0, .522 ** 2 - x * x)) * .3, n = mul(head, 1 / d); let b = add(V(-1, 0, 0), n, n.x); const l = len(b) || 1;
  return add(mul(head, .68), b, bow / l);
}
/* hands are held as a swing (angle from straight down, forward positive, plus a sideways part) so they travel on arcs, never straight lines */
const toSwing = v => ({ a: Math.atan2(v.x, -v.y), l: Math.hypot(v.x, v.y), z: v.z });
const fromSwing = s => V(Math.sin(s.a) * s.l, -Math.cos(s.a) * s.l, s.z);
function relPose(rig, P, yaw) {
  if (!rig.nodes.length) return {};
  const head = unrot(sub(P.head, P.hips), yaw), chest = spine(head), h = k => toSwing(sub(unrot(sub(P[k], P.hips), yaw), chest));
  return { head, hL: h('hL'), hR: h('hR'), bend: P.bend || {} };
}
function relMix(a, b, u) {
  if (!a.head) return {};
  const h = k => ({ a: num(a[k].a, b[k].a, u), l: num(a[k].l, b[k].l, u), z: num(a[k].z, b[k].z, u) });
  const bend = {}; for (const k of ['hL', 'hR', 'fL', 'fR']) bend[k] = num((a.bend || {})[k] || 0, (b.bend || {})[k] || 0, u); // how far each elbow and knee is swung round its limb
  return { head: mix(a.head, b.head, u), hL: h('hL'), hR: h('hR'), bend };
}
function offsets(rel) { // body axes, from the hips
  if (!rel.head) return {};
  const chest = spine(rel.head);
  return { chest, head: rel.head, hL: add(chest, fromSwing(rel.hL)), hR: add(chest, fromSwing(rel.hR)) };
}
function masses(S) {
  const rig = RIGS[S.rig], m = { hips: S.m.hips };
  if (rig.nodes.length) Object.assign(m, { chest: S.m.chest, head: S.m.head, hL: S.m.hand + (S.hold === 'hL' ? S.carry : 0), hR: S.m.hand + (S.hold === 'hR' ? S.carry : 0) });
  rig.feet.forEach(f => m[f] = S.rig === 'ball' ? 0 : S.m.foot);
  m.total = Object.values(m).reduce((a, b) => a + b, 0);
  return m;
}
function full(S, P) { // a pose with its chest filled in
  const rig = RIGS[S.rig], o = { hips: P.hips };
  rig.feet.forEach(f => o[f] = P[f]);
  if (rig.nodes.length) { o.head = P.head; o.chest = add(P.hips, rot(spine(unrot(sub(P.head, P.hips), P.yaw || 0)), P.yaw || 0)); o.hL = P.hL; o.hR = P.hR }
  return o;
}
function com(S, P) {
  const m = masses(S), o = full(S, P); let c = V();
  for (const k in o) c = add(c, o[k], m[k] / m.total);
  return c;
}
/* spring energy held in a pose: legs pressed shorter than rest + torso folded shorter than rest */
function springEnergy(S, P) {
  const rig = RIGS[S.rig], legK = S.k.leg / rig.feet.length;
  const legs = planted(rig, P).reduce((e, f) => e + .5 * legK * Math.max(0, rig.rest - len(sub(P.hips, P[f]))) ** 2, 0);
  const torso = P.head ? .5 * S.k.torso * .12 * Math.max(0, .767 - len(sub(P.head, P.hips))) ** 2 : 0;
  return { legs, torso };
}
/* what the wind-up predicts for the top of the move, before anyone edits it */
const FLIPS = { front: ['side', -1], back: ['side', 1], side: ['forward', 1], double: ['side', -2] };
const turnAbout = (v, k, a) => { const c = Math.cos(a), s = Math.sin(a); return add(add(mul(v, c), cross(k, v), s), k, dot(k, v) * (1 - c)) };
function predictRelease(S) {
  const rig = RIGS[S.rig]; if (!rig.nodes.length) return { fL: V(0, -rig.rest) };
  const b = relPose(rig, S.B, S.B.yaw === undefined ? S.A.yaw : S.B.yaw), up = s => ({ a: clamp(s.a < 0 ? .6 - s.a * 2 : s.a + .15, -.5, 2.75), l: .8, z: s.z * 1.1 });
  if (S.flip) return Object.assign({ head: V(.3, .62), hL: { a: .95, l: .5, z: -.12 }, hR: { a: .95, l: .5, z: .12 }, fL: V(.22, -.42, -.13), fR: V(.22, -.42, .13), bend: b.bend }, S.R || {}); // tucked: a small body turns faster
  return Object.assign({ head: V(.05, .8), hL: up(b.hL), hR: up(b.hR), fL: V(-.24, -.7, -.16), fR: V(.04, -.62, .16), bend: b.bend }, S.R || {});
}

function solve(S, boost = 0) {
  const T = S.grounded ? S.touch : null, pushing = T && T.kind === 'push' && S.box.on, catching = T && T.kind === 'catch' && S.carry > 0;
  const rig = RIGS[S.rig], m = masses(S), M = m.total, feet = rig.feet;
  const A = S.A, B = Object.assign({}, S.B, { yaw: S.B.turned ? S.B.yaw : S.A.yaw }), C = S.C, X0 = S.grounded ? S.X || C : null, X = X0 && Object.assign({}, X0), rA = relPose(rig, A, A.yaw), rB = relPose(rig, B, B.yaw), rX0 = X && relPose(rig, X, X.yaw), rC = relPose(rig, C, C.yaw), rR = predictRelease(S); let rX = rX0;
  // Frontyr: a hand wound up above the shoulder comes over the top, never the short way round under it
  if (X && rig.nodes.length) for (const h of ['hL', 'hR']) if (rB[h] && rB[h].a < -1.9 && rX0[h].a > .2) { rX0[h] = { ...rX0[h], a: rX0[h].a - 2 * Math.PI }; rC[h] = { ...rC[h], a: rC[h].a - 2 * Math.PI } }
  const turn = C.yaw - B.yaw, coil = S.B.turned ? 0 : -clamp(turn * .22, -.5, .5), yaw3 = B.yaw + turn * .12, yaw4 = B.yaw + turn * .93;
  const at = (hips, rel, ft, yaw) => { const o = offsets(rel); let c = mul(hips, m.hips / M);
    for (const k of rig.nodes) c = add(c, add(hips, rot(o[k], yaw)), m[k] / M); feet.forEach(f => c = add(c, ft[f], m[f] / M)); return c };
  const cA = com(S, A), cB = com(S, B); let cX = X && com(S, X); let cC = com(S, C);
  const midA = plantMid(rig, B), midC = feetMid(rig, C), fA = {}, fB = {}, fC = {}; feet.forEach(f => { fA[f] = A[f]; fB[f] = B[f]; fC[f] = C[f] });

  // 1. energy in the wind-up
  const stored = springEnergy(S, B); let arms = 0;
  if (rig.nodes.length) for (const h of ['hL', 'hR']) arms += .5 * S.k.arm * .024 * ((X ? Math.abs(rX[h].a - rB[h].a) : Math.max(0, rR[h].a - rB[h].a)) * .6) ** 2;
  // with the feet down, falling into the action and pushing off the back leg also feed it
  const push = X ? .25 * S.k.leg * .17 ** 2 : 0, fall = X ? Math.max(0, M * G * (cB.y - cX.y)) : 0, E = stored.legs + stored.torso + arms + push + fall + boost;
  // pushing a box: friction eats energy, and a box that is too heavy only moves part of the way
  let shove = null; if (pushing) { const hs = T.limb === 'both' ? ['hL', 'hR'] : [T.limb], way = mul(hs.reduce((a, h) => add(a, flat(sub(X[h], B[h]))), V()), 1 / hs.length), D = len(way), need = .5 * S.box.m * G * D, part = clamp(.85 * E / Math.max(1, need), 0, 1);
    if (part < 1) { const u = Math.max(.12, part); for (const k of ['hips', 'head', 'hL', 'hR', ...feet]) X[k] = mix(B[k], X[k], u); X.yaw = num(B.yaw, X.yaw, u); rX = relPose(rig, X, X.yaw); cX = com(S, X) } shove = { hs, way: mul(way, part), D: D * part, part, need, at: Object.fromEntries(hs.map(h => [h, B[h]])) } }

  // turning costs energy too: wide arms make the body harder to spin
  let inertia = 0; const flip = S.flip && !S.grounded && rig.nodes.length ? FLIPS[S.flip] : null; if (rig.nodes.length) { const o = offsets(rR); for (const k of rig.nodes) inertia += m[k] * (o[k].x ** 2 + o[k].z ** 2 + .012); inertia += m.hips * .02 + feet.reduce((e, f) => e + m[f] * .02, 0) }

  // 2. can it leave the ground, and does it reach the end pose?
  const rL = rC.head ? { head: rC.head, bend: rC.bend, hL: { a: num(rC.hL.a, 1.5, .55), l: rC.hL.l, z: rC.hL.z * 1.5 }, hR: { a: num(rC.hR.a, 1.2, .5), l: rC.hR.l, z: rC.hR.z * 1.5 } } : {};
  let v = V(), cT = cB, cL = cC, K = 0, dir = V(), short = 0, air = 0, fly = false, spare = 0, spin = 0, off = V();
  const legsAt = sub(C.hips, midC), landAt = u => { const mid = feetMid(rig, fC), f = flat(legsAt), fl = len(f); return at(add(add(add(mid, f, fl > .1 ? .1 / fl : 1), u, -.05), V(0, Math.min(rig.max * .96, Math.max(rig.rest, legsAt.y)))), rL, fC, yaw4) };
  if (!S.grounded) for (let it = 0; it < 6; it++) {
    feet.forEach(f => fC[f] = C[f]); off = V(); short = 0; spare = 0;
    const dl = len(dir), lean = add(V(0, 1), dir, dl > .45 ? .45 / dl : 1), hT = add(midA, lean, rig.max / len(lean));
    cT = at(hT, rR.head ? rR : {}, fB, yaw3); if (air) spin = Math.min(E * .5, .5 * inertia * (turn * .81 / air) ** 2 + (flip ? .5 * 4 * M / 69 * (flip[1] * 2 * Math.PI / air) ** 2 : 0)); K = S.rise > 0 ? M * G * S.rise : E - spin - M * G * (cT.y - cB.y);
    if (K <= .5 * M * .5) { K = Math.max(0, K); fly = false; break }
    fly = true; const v2 = 2 * K / M; cL = landAt(len(dir) ? mul(dir, 1 / Math.max(1, len(dir))) : V());
    const gap = flat(sub(cL, cT)), ad = len(gap), u = ad > .001 ? mul(gap, 1 / ad) : V(), dy = cL.y - cT.y, disc = v2 * v2 - G * (G * ad * ad + 2 * dy * v2);
    const aim = (sp, th) => add(mul(u, sp * Math.cos(th)), V(0, sp * Math.sin(th)));
    if (ad < .01) { if (v2 < 2 * G * Math.max(0, dy)) short = -1; else v = V(0, Math.sqrt(v2)) }
    else if (disc >= 0) {
      const hi = Math.atan((v2 + Math.sqrt(disc)) / (G * ad)), easy = Math.min(hi, (Math.PI / 2 + Math.atan(dy / ad)) / 2), th = num(easy, hi, S.loft);
      const need = G * ad * ad / (2 * Math.cos(th) ** 2 * (ad * Math.tan(th) - dy)); v = aim(Math.sqrt(Math.min(v2, need)), th); spare = Math.max(0, .5 * M * (v2 - need));
    } else short = -1;
    if (short) { // fire at the longest-range angle and land wherever that is, on the floor
      const useDy = dy - (midC.y - rig.footY), sp = Math.sqrt(v2), th = Math.atan(sp / Math.sqrt(Math.max(.01, v2 - 2 * G * useDy))); v = aim(sp, th);
      const T = (v.y + Math.sqrt(Math.max(0, v.y * v.y - 2 * G * useDy))) / G; let reach = len(flat(v)) * T;
      if (reach > ad) reach = ad * .92;
      if (S.box.on && !surface(S, midA)) for (let q = 0; q < reach + .22; q += .02) if (surface(S, add(midA, u, q))) { reach = Math.max(0, q - .22); break }
      v = add(mul(u, reach / T), V(0, v.y)); short = ad - reach;
      off = add(mul(u, -short), V(0, useDy - dy)); feet.forEach(f => fC[f] = add(C[f], off)); cL = add(cL, off);
    }
    dir = mul(flat(v), 1 / v.y); const q = v.y * v.y - 2 * G * (cL.y - cT.y); air = (v.y + Math.sqrt(Math.max(0, q))) / G;
  }
  if (fly) { const h = flat(sub(cL, cT)); v = add(mul(h, 1 / air), V(0, v.y)); cC = add(cC, off) } else { off = V(); short = 0; air = 0; feet.forEach(f => fC[f] = C[f]); cL = cC }
  const act = !fly && !!X;
  const endOff = off;

  // 3. phase times: heavier body and deeper pull take longer to load
  const depth = len(sub(cB, cA)), t0 = .25, tLoad = S.slow * clamp((.16 + .55 * depth / (rig.rest / .775)) * Math.sqrt(M / S.refMass), .12, 1.4), t1 = t0 + tLoad, t2 = t1 + .07 * S.slow;
  // the action is quick when there is a lot of energy and little weight to move. The hand travels about six times
  // faster than the body, so a weight held in it costs about forty times as much energy as the same weight in the hips
  const speed = act ? Math.sqrt(2 * Math.max(E - (shove ? shove.need * shove.part : 0), E * .12, 5) / (M + (S.hold ? 40 * S.carry : 0) + (shove ? S.box.m : 0))) : len(v), go = act ? sub(cX, cB) : V(), tPush = fly ? clamp(2 * len(sub(cT, cB)) / speed, .07, .5) : act ? clamp(1.5 * Math.max(len(go), .12) / speed, .12, 1.3) : 0, t3 = t2 + tPush, t4 = act ? t3 + .14 : t3 + air, back = .5 * Math.sqrt(M / S.refMass);
  if (act) v = mul(go, .8 / tPush);
  const w = Math.sqrt(S.k.leg / M) * (fly ? (S.rig === 'body' ? .58 : 1) : .75), z = S.damp, tSet = clamp(4.2 / (z * w), .55, 2), t5 = t4 + (act ? back + tSet * .55 : tSet), end = t5 + .25;
  const phases = fly ? [['Start', 0], ['Wind-up', t0], ['Release', t2], ['Air', t3], ['Settle', t4], ['End', t5]] : act ? [['Start', 0], ['Wind-up', t0], ['Action', t2], ['Settle', t4], ['End', t5]] : [['Start', 0], ['Wind-up', t0], ['Release', t2], ['End', t5]];
  const keys = [{ t: t0, r: rA }, { t: t1, r: rB }, { t: t2, r: rB }].concat(fly ? [{ t: t3 + .04, r: rR, e: 'in' }, { t: t3 + air * .5, r: rR }, { t: t4, r: rL }, { t: t4 + .4, r: rC }] : act ? [{ t: t2 + tPush * .35, r: rB }, { t: t3, r: rX, e: 'whip' }, { t: t4 + .04, r: rX }, { t: t4 + back, r: rC }] : [{ t: t2 + 2.2 / w, r: rC, e: 'out' }]);
  const yk = act ? [[t0, A.yaw], [t1, B.yaw], [t2 + tPush * .2, B.yaw], [t3 - tPush * .08, X.yaw, 2], [t4, X.yaw], [t4 + back, C.yaw]] : fly ? [[t0, A.yaw], [t1, B.yaw + coil], [t2, B.yaw + coil], [t3, yaw3, 2], [t4, yaw4, 1], [t4 + .35, C.yaw, -1]] : [[t0, A.yaw], [t1, B.yaw + coil], [t2, B.yaw + coil], [t2 + 2.4 / w, C.yaw]];
  const yawAt = t => { if (t <= t0) return A.yaw; for (let i = 1; i < yk.length; i++) if (t < yk[i][0]) { const u = (t - yk[i - 1][0]) / (yk[i][0] - yk[i - 1][0]), e = yk[i][2]; return num(yk[i - 1][1], yk[i][1], e === 2 ? u * u : e === 1 ? u : e === -1 ? 1 - (1 - u) ** 2 : smooth(u)) } return C.yaw };
  const target = t => { if (t <= keys[0].t) return keys[0].r; for (let i = 1; i < keys.length; i++) if (t < keys[i].t) { const k = keys[i], p = keys[i - 1]; let u = (t - p.t) / Math.max(1e-6, k.t - p.t);
    u = k.e === 'in' ? u ** 1.6 : k.e === 'whip' ? u ** 2.2 : k.e === 'out' ? 1 - (1 - u) ** 2 : smooth(u); return relMix(p.r, k.r, u) } return keys[keys.length - 1].r };

  // 4. march through time. The centre of mass follows the energy; every other ball is a weight on a spring behind it
  const slideV = fly && S.box.on && S.box.h > 0 && surface(S, feetMid(rig, fC)) && !short ? mul(flat(v), M / (M + S.box.m)) : V(), sl = len(slideV), slideT = sl / (.5 * G);
  const slide = t => { const u = clamp(t - t4, 0, slideT); return sl ? mul(slideV, u - .25 * G * u * u / sl) : V() };
  const lagOf = act ? { chest: .03, head: .045, hL: .04, hR: .075 } : { chest: .02, head: .045, hL: .06, hR: .075 }, stiff = { chest: S.k.torso, head: S.k.neck, hL: S.k.arm, hR: S.k.arm };
  const kick = {}; if (act) feet.forEach(f => { if (X[f].y > rig.footY + surface(S, X[f]) + .08) kick[f] = [toSwing(unrot(sub(B[f], B.hips), B.yaw)), toSwing(unrot(sub(X[f], X.hips), X.yaw))] }); // a foot that is in the air in the action swings from the hip
  const q = offsets(rA), qv = {}, gp = {}, out = []; rig.nodes.forEach(k => { q[k] = rot(q[k], A.yaw); qv[k] = V() });
  solve.hit = false; let s = null, sv = null, c = cA, cp = cA, cvp = V(), relT = null, hips = A.hips;
  const steps = Math.ceil(end / DT); let i = 0;
  const legFloor = (act ? X : C).hips.y - midC.y - rig.min;
  for (; i <= steps; i++) {
    const t = i * DT;
    if (t < t0) c = cA; else if (t < t1) c = mix(cA, cB, smooth((t - t0) / tLoad)); else if (t < t2) c = cB;
    else if ((fly || act) && t < t3) { const cE = act ? cX : cT, u = (t - t2) / tPush, u2 = u * u, u3 = u2 * u, a = 2 * u3 - 3 * u2 + 1, b = -2 * u3 + 3 * u2, d = (u3 - u2) * tPush; c = add(add(mul(cB, a), cE, b), v, d) }
    else if (fly && t < t4) { const u = t - t3; c = add(add(cT, v, u), V(0, -.5 * G * u * u)) }
    else {
      const goal = act ? mix(cX, cC, smooth((t - t4) / back)) : add(cC, slide(t));
      if (!s && act) { s = V(); sv = v }
      if (!s) { s = sub(fly ? cL : cB, goal); sv = fly ? add(mul(sub(flat(v), slideV), .8), V(0, v.y - G * air)) : V(); if (fly) s = add(s, sv, t - t4 - DT) }
      const hard = s.y < -legFloor * .85 ? 7 : 1, ww = w * w;
      sv = V(sv.x - (ww * s.x + 2 * z * w * sv.x) * DT, sv.y - (ww * s.y + ww * (hard - 1) * (s.y + legFloor * .85) + 2 * z * w * Math.sqrt(hard) * sv.y) * DT, sv.z - (ww * s.z + 2 * z * w * sv.z) * DT);
      s = add(s, sv, DT); const fade = 1 - smooth((t - t5 + .2) / .3); c = add(goal, s, fade);
    }
    const cv = i ? mul(sub(c, cp), 1 / DT) : V(); let ac = mul(sub(cv, cvp), 1 / DT); const al = len(ac); if (al > 60) ac = mul(ac, 60 / al);
    cp = c; cvp = cv;
    const sag = s && fly ? clamp(-s.y / rig.rest, 0, .5) : 0, tg = {};
    for (const k of rig.nodes) {
      const late = t - lagOf[k] * S.lag, r = target(late), o = rot(offsets(sag ? { head: V(r.head.x + sag * .75, r.head.y * (1 - sag * .4), r.head.z), hL: r.hL, hR: r.hR } : r)[k], yawAt(late));
      tg[k] = o; const g = k === 'chest' ? o : add(o, sub(q.chest, tg.chest)), w2 = Math.min(8000, stiff[k] / m[k]), damp = Math.sqrt(w2), gv = gp[k] ? mul(sub(g, gp[k]), 1 / DT) : V(); gp[k] = g;
      const f = add(add(mul(sub(g, q[k]), w2), sub(gv, qv[k]), damp), ac, -1); qv[k] = add(qv[k], f, DT);
      q[k] = add(q[k], qv[k], DT);
      if (catching && k === T.limb && !solve.hit && t >= t3 + .02) { const vin = add(rot(V(-(T.speed || 8)), X.yaw), V(0, -3.4)), j = S.carry / (m[k] + S.carry); qv[k] = add(qv[k], vin, j); if (sv) sv = add(sv, vin, S.carry / M * 1.5); solve.hit = true }
      const e = sub(q[k], g), el = len(e); if (el > .28) q[k] = add(g, e, .28 / el); // a spring can only give so far
      if (t > t5 - .1) q[k] = mix(q[k], g, smooth((t - t5 + .1) / .3) * .2);
    }
    // feet: planted, stepping, or carried by the hips. w=1 means fixed to the world
    const ft = {}; const yaw = yawAt(t); let base = V(), free = m.hips; for (const k of rig.nodes) { base = add(base, q[k], m[k]); free += m[k] }
    const pin = {};
    feet.forEach((f, n) => {
      if (t < t2 || t < t3 && fly) { const u = smooth((t - t0) / tLoad), far = len(flat(sub(fB[f], fA[f]))); pin[f] = { w: 1, p: add(mix(fA[f], fB[f], u), V(0, fB[f].y > fA[f].y + .05 ? 0 : Math.sin(Math.PI * u) * Math.min(.14, far * .4))) } }
      else if (act && kick[f]) { const u = clamp((t - t2 - tPush * .12) / (tPush * 1.02), 0, 1) ** 1.8, [a, b] = kick[f], r = rot(fromSwing({ a: num(a.a, b.a, u), l: num(a.l, b.l, u), z: num(a.z, b.z, u) }), yaw), h = smooth((t - t4) / .4); pin[f] = t < t4 ? { w: 1 - smooth((t - t2) / (tPush * .25)), p: fB[f], r } : { w: h, p: fC[f], r } }
      else if (act) { // the stepping foot lands before the arm comes through; both walk to the end pose afterwards
        const u = smooth((t - t2) / (tPush * .8)), h = smooth((t - t4 - n * .16) / .3), hop = (a, b, u) => Math.sin(Math.PI * u) * Math.min(.12, len(flat(sub(b, a))) * .3); pin[f] = { w: 1, p: t < t4 ? add(mix(fB[f], X[f], u), V(0, fB[f].y > X[f].y + .05 ? 0 : hop(fB[f], X[f], u))) : add(mix(X[f], fC[f], h), V(0, hop(X[f], fC[f], h))) } }
      else if (t >= t4 && fly) pin[f] = { w: 1, p: add(fC[f], slide(t)) };
      else if (fly) { const u = (t - t3) / air; if (!relT) relT = {}; if (!relT[f]) relT[f] = sub(fB[f], hips);
        const mid = rot(rR[f] || V(0, -rig.rest), yaw), a = smooth(u / .5), r = mix(relT[f], mid, a), wt = smooth((u - .5) / .5); pin[f] = { w: wt, p: fC[f], r } }
      else { const u = smooth((t - t2 - n * .16) / .3), p = mix(fB[f], fC[f], u); pin[f] = { w: 1, p: add(p, V(0, Math.sin(Math.PI * u) * Math.min(.14, len(flat(sub(fC[f], fB[f]))) * .4))) } }
      const p = pin[f]; free += m[f] * (1 - p.w); base = add(base, p.p, m[f] * p.w); if (p.r) base = add(base, p.r, m[f] * (1 - p.w));
    });
    hips = mul(sub(mul(c, M), base), 1 / free);
    const o = { t, c, hips, yaw, bend: rig.nodes.length ? target(t).bend : {} };
    feet.forEach(f => { const p = pin[f]; let w = p.w === 1 ? V(p.p.x, p.p.y, p.p.z) : mix(add(hips, p.r), p.p, p.w); const top = surface(S, w) + rig.footY; if (w.y < top && (top - w.y < .4 || top === rig.footY)) w.y = top; else w.y = Math.max(w.y, rig.footY); o[f] = w });
    rig.nodes.forEach(k => o[k] = add(hips, q[k]));
    if (shove) { const u = clamp((t - t2) / tPush, 0, 1), e = u * u * (3 - 2 * u) + (u * u * u - u * u) * .8, go = mul(shove.way, e), w = smooth((t - t1 + .28) / .28) * (1 - smooth((t - t3) / .16)); o.push = go; if (w) for (const h of shove.hs) o[h] = mix(o[h], add(shove.at[h], go), w) }
    o.slide = fly ? slide(t) : V(); o.ground = t < t3 || t >= t4 || !fly;
    out.push(o);
  }

  // flips turn the whole body round its centre of mass, slowest at take-off and landing
  let topRaw = null; if (flip && fly) { const ax = rot(flip[0] === 'side' ? V(0, 0, 1) : V(1), yaw3); out.forEach(o => { if (o.t < t3 || o.t > t4) return; const u = clamp((o.t - t3) / (air * .97), 0, 1), a = flip[1] * 2 * Math.PI * (u - .6 * Math.sin(2 * Math.PI * u) / (2 * Math.PI)); if (!topRaw || o.c.y > topRaw.c.y) topRaw = Object.assign({}, o);
    for (const k of ['hips', ...rig.nodes, ...feet]) { o[k] = add(o.c, turnAbout(sub(o[k], o.c), ax, a)); o[k].y = Math.max(o[k].y, .07) } o.flip = { ax, a } }) }
  if (S.fall && rig.nodes.length) collapse(S, out, act ? t3 + .1 : fly ? t4 + .04 : t2 + .5, m);

  // 5. read the energy back off the finished motion, part by part
  const low = Math.min(...out.map(o => o.c.y)), names = ['hips', ...rig.nodes, ...feet];
  out.forEach((o, i) => {
    const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)], dt = (b.t - a.t) || 1, vel = k => mul(sub(b[k], a[k]), 1 / dt);
    const cv = vel('c'), se = springEnergy(S, o), load = o.t < t1 ? smooth((o.t - t0) / tLoad) : o.t < t2 ? 1 : (fly || act) && o.t < t3 ? (1 - (o.t - t2) / tPush) ** 2 : 0, held = (o.ground ? (se.legs + se.torso) * (fly && o.t >= t4 ? smooth((o.t - t4) / .08) : 1) : 0) + arms * load; o.v = {}; names.forEach(k => o.v[k] = vel(k)); o.v.c = cv;
    const a0 = out[Math.max(0, i - 5)], b0 = out[Math.min(out.length - 1, i + 5)];
    o.ay = clamp((b0.c.y - 2 * o.c.y + a0.c.y) / (5 * DT) ** 2, -60, 60);
    const inner = k => .5 * m[k] * len(sub(o.v[k], cv)) ** 2;
    o.E = { spring: held, motion: .5 * M * len(cv) ** 2, height: M * G * (o.c.y - low) };
    o.part = { Legs: o.ground ? se.legs : feet.reduce((e, f) => e + inner(f), 0), Hips: inner('hips') };
    if (rig.nodes.length) Object.assign(o.part, { Chest: inner('chest'), Head: inner('head'), Hands: inner('hL') + inner('hR') });
  });
  const pick = (a, b, f) => out.reduce((best, o) => o.t >= a && o.t <= b && (!best || f(o) > f(best)) ? o : best, null);
  const top = fly ? pick(t3, t4, o => o.c.y) : act ? sampleAt({ samples: out }, t3 + .05) : pick(t2, t5, o => len(o.v.c)), dip = pick(t4, t5, o => -o.c.y);
  const last = out[out.length - 1].t, t5b = S.fall && rig.nodes.length ? last - .2 : t5;
  return { samples: out, end: last, phases, act, shove, topRaw, aim: act ? T && T.kind === 'hit' ? null : X : C, marks: { t0, t1, t2, P: fly ? top.t : act ? t3 + .05 : Math.min(t2 + 2 / w, t5), t4: fly ? t4 : act ? t4 : Math.min(t2 + 2 / w, t5) + .01, t5: t5b, end: last }, times: { load: t1, push: t2, off: t3, top: top.t, land: t4, dip: dip.t, settle: t5 }, fly, short: Math.abs(short), M,
    info: { E, boost, impact: fly ? .5 * M * (v.x * v.x + v.z * v.z + (v.y - G * air) ** 2) : act ? .5 * M * dot(v, v) : 0, legs: stored.legs, torso: stored.torso, arms, spin, need: M * G * (cT.y - cB.y), spare, air, rise: fly ? top.c.y - cT.y : 0, v }, top, endOff, release: rR };
}
/* a fall: from this moment the body is only weights, bone lengths, gravity and the floor. Limpness sets how much muscle is left */
function collapse(S, out, from, m) {
  const i0 = clamp(Math.round(from / DT), 2, out.length - 1), a = out[i0], b = out[i0 - 2], ks = ['hips', 'chest', 'head', 'hL', 'hR', 'fL', 'fR'], R = { hips: .12, chest: .11, head: .16, hL: .08, hR: .08, fL: .08, fR: .08 }, p = {}, v = {}, tone = 1 - (S.limp === undefined ? .6 : S.limp), len0 = {};
  for (const k of ks) { p[k] = a[k]; v[k] = mul(sub(a[k], b[k]), 1 / (2 * DT)); const l = len(v[k]); if (l > 9) v[k] = mul(v[k], 9 / l) }
  const links = [['hips', 'chest', .522, .522], ['chest', 'head', .245, .245], ['hips', 'head', .6, .767], ['chest', 'hL', .28, .96], ['chest', 'hR', .28, .96], ['hips', 'fL', .34, .92], ['hips', 'fR', .34, .92], ['fL', 'fR', .18, 1.5], ['hL', 'hR', .16, 1.8], ['hips', 'hL', .24, 1.5], ['hips', 'hR', .24, 1.5], ['chest', 'fL', .5, 1.45], ['chest', 'fR', .5, 1.45]];
  for (const [x, y] of links) len0[x + y] = len(sub(p[x], p[y])); out.length = i0 + 1; const n = Math.round(1.9 / DT);
  for (let i = 1; i <= n; i++) {
    const t = i * DT, old = {}, calm = 1 - .03 * smooth((t - .9) / .7); for (const k of ks) { old[k] = p[k]; v[k] = mul(add(v[k], V(0, -G * DT)), calm); p[k] = add(p[k], v[k], DT) }
    for (let it = 0; it < 10; it++) {
      for (const [x, y, lo, hi] of links) { const d = sub(p[y], p[x]), l = len(d) || .001; let want = clamp(l, lo, hi), soft = 1; if (want === l) { if (x === 'chest' && y === 'head') continue; want = len0[x + y]; soft = .012 * tone * (1 - smooth(t / 1.1)) } const wx = 1 / m[x], wy = 1 / m[y], c = (l - want) / l / (wx + wy) * soft; p[x] = add(p[x], d, c * wx); p[y] = add(p[y], d, -c * wy) }
      for (const k of ks) { const f = surface(S, p[k]) , low = (f && p[k].y > f - .15 ? f : 0) + R[k]; if (p[k].y < low) p[k] = V(p[k].x, low, p[k].z) }
    }
    const o = Object.assign({}, a, { t: a.t + t, ground: true, loose: smooth(t / .25), flip: null });
    for (const k of ks) { v[k] = mul(sub(p[k], old[k]), 1 / DT); if (p[k].y < R[k] + .004 + surface(S, p[k])) v[k] = V(v[k].x * .965, Math.max(v[k].y, -.5) * .6, v[k].z * .965); o[k] = p[k] }
    o.c = mul(ks.reduce((c, k) => add(c, p[k], m[k]), V()), 1 / m.total); out.push(o);
  }
}

/* a ball in a hand sits past the end of the forearm */
const ballR = S => .11 * Math.cbrt(S.carry);
function ballAt(S, o, hand = S.hold || 'hR') { const d = sub(o[hand], o.chest), l = len(d) || 1; return add(o[hand], d, (.07 + ballR(S)) / l) }

const VEC = ['c', 'hips', 'chest', 'head', 'hL', 'hR', 'fL', 'fR', 'slide', 'push'];
function mixSample(a, b, u) {
  if (u <= 0) return Object.assign({}, a); const o = Object.assign({}, u < .5 ? a : b); for (const k of VEC) if (a[k] && b[k]) o[k] = mix(a[k], b[k], u);
  o.yaw = num(a.yaw, b.yaw, u); if (a.bend && b.bend) { o.bend = {}; for (const k of ['hL', 'hR', 'fL', 'fR']) o.bend[k] = num(a.bend[k] || 0, b.bend[k] || 0, u) }
  if (a.flip && b.flip) o.flip = { ax: a.flip.ax, a: num(a.flip.a, b.flip.a, u) }; o.loose = num(a.loose || 0, b.loose || 0, u); return o;
}
/* timing. Physics gives each phase a length; this stretches phases, adds holds, and favours one pose over the other.
   favour below 0 lingers on the pose being left, then snaps; above 0 snaps away, then eases into the pose being reached */
function retime(S, sol) {
  const k = sol.marks, m = S.time || {}, f = S.fav || 0, p = 1 + 2.6 * Math.abs(f), bias = f ? f < 0 ? u => u ** p : u => 1 - (1 - u) ** p : null, hang = f && sol.fly ? u => u ** (1 + 1.2 * Math.abs(f)) : null, segs = [];
  let d = 0; const seg = (n, a, b, x, e) => { const l = Math.max(b - a, 1e-4) * x; segs.push({ n, a, b, d, l, e }); d += l };
  seg('start', 0, k.t0, 1 + (S.holdA || 0) / 24 / k.t0); seg('load', k.t0, k.t1, m.load || 1, bias); seg('antic', k.t1, k.t2, (k.t2 - k.t1 + (S.holdB || 0) / 24) / (k.t2 - k.t1)); seg('go', k.t2, k.P, m.go || 1, bias);
  const e = Math.min(.03, Math.max(.002, (k.t4 - k.P) / 2)); if (S.holdP) seg('hold', k.P, k.P + e, S.holdP / 24 / e); seg('fall', k.P + (S.holdP ? e : 0), Math.max(k.t4, k.P + e * 1.01), m.fall || 1, hang); seg('settle', Math.max(k.t4, k.P + e * 1.01), k.t5, m.settle || 1); seg('tail', k.t5, k.end, 1);
  const shown = t => { for (const s of segs) if (t <= s.b + 1e-9) { let u = clamp((t - s.a) / (s.b - s.a), 0, 1); if (s.e === bias && bias) u = f < 0 ? u ** (1 / p) : 1 - (1 - u) ** (1 / p); else if (s.e) u = u ** (1 / (1 + 1.2 * Math.abs(f))); return s.d + u * s.l } return d };
  const src = sol.samples, out = [], n = Math.round(d / DT); let j = 0;
  for (let i = 0; i <= n; i++) { const t = i * DT; while (j < segs.length - 1 && t > segs[j].d + segs[j].l) j++; const s = segs[j]; let u = clamp((t - s.d) / s.l, 0, 1); if (s.e) u = s.e(u); const x = (s.a + (s.b - s.a) * u) / DT, q = clamp(Math.floor(x), 0, src.length - 1), o = mixSample(src[q], src[Math.min(src.length - 1, q + 1)], x - q); o.t = t; out.push(o) }
  return { samples: out, shown, segs, end: d };
}
const POSES = ['A', 'B', 'X', 'C'], JOINTS = ['hips', 'head', 'hL', 'hR', 'fL', 'fR'];
const moveBy = (S, d) => { const o = Object.assign({}, S); for (const P of POSES) if (S[P]) { o[P] = Object.assign({}, S[P]); for (const k of JOINTS) if (o[P][k]) o[P][k] = add(o[P][k], d) } return o };

/* a performance: every move in order, each one starting inside the settle of the one before, with the ball and box living through all of it */
const memo = new Map();
function perform(moves, world) {
  const all = [], parts = [], first = moves[0], st = { hold: first.carry && first.start !== 'floor' && first.rig === 'body' ? first.start || 'hR' : null, p: null, v: V(), bo: V(), bv: V(), off: V(), n: 0 }; let boost = 0, fallen = null;
  if (first.carry && !st.hold) { const b = first.ball0 || V(1, 0, 0); st.p = V(b.x, b.y + ballR(first), b.z) }
  moves.forEach((M0, k) => {
    M0.hold = st.hold; let S = len(st.off) > .001 ? moveBy(M0, st.off) : Object.assign({}, M0); S.hold = st.hold; S.box = Object.assign({}, S.box, { x: S.box.x + st.bo.x, z: S.box.z + st.bo.z });
    if (fallen) S.A = Object.assign({}, S.A, Object.fromEntries(JOINTS.map(j => [j, fallen[j]])), { yaw: fallen.yaw });
    const key = JSON.stringify([S, Math.round(boost)]); let hit = memo.get(key); if (!hit) { const sol = solve(S, boost); hit = { sol, re: retime(S, sol) }; if (memo.size > 60) memo.clear(); memo.set(key, hit) }
    const { sol, re } = hit, skip = k ? Math.round(re.shown(sol.marks.t0) / DT) : 0, n0 = st.n, fade = k ? Math.round((S.blend === undefined ? 7 : S.blend) / 24 / DT) : 0;
    for (let i = skip; i < re.samples.length; i++) { const g = n0 + i - skip, u = fade ? smooth((g - n0) / fade) : 1, prev = all[Math.min(g, all.length - 1)]; const o = u < 1 && prev ? mixSample(prev, re.samples[i], Math.max(u, 1e-6)) : Object.assign({}, re.samples[i]); o.t = g * DT; o.k = k; all[g] = o } all.length = n0 + re.samples.length - skip;
    const G0 = t => n0 * DT + re.shown(t) - skip * DT, end = (all.length - 1) * DT, next = moves[k + 1], flow = next ? S.fall ? 0 : next.flow === undefined ? .6 : next.flow : 0, tS = G0(sol.marks.t4), cut = next ? Math.round((tS + .06 + (end - tS - .06) * (1 - flow)) / DT) : all.length;
    const part = { S, sol, start: n0 * DT, end, segs: re.segs.map(s => Object.assign({}, s, { d: s.d + n0 * DT - skip * DT })), times: { load: G0(sol.marks.t1), push: G0(sol.marks.t2), off: G0(sol.times.off), top: G0(sol.marks.P), land: tS, dip: G0(sol.fly ? sol.times.dip : sol.marks.t4), settle: G0(sol.marks.t5) }, phases: sol.phases.slice(k ? 1 : 0).map(([n, t]) => [n, G0(t)]), boxAt: add(st.bo, V()), ballAtStart: st.p, held: st.hold, boost };
    parts.push(part); things(S, part, all, n0, cut, st);
    boost = flow * .3 * sol.info.impact; st.n = cut; if (sol.endOff && len(sol.endOff) > .001) st.off = add(st.off, sol.endOff); st.off = add(st.off, sol.samples[sol.samples.length - 1].slide || V());
    if (S.fall && next) { const e = all[all.length - 1]; st.off = add(st.off, flat(sub(e.hips, S.C.hips))); fallen = e } else fallen = null;
  });
  const w = world || {}, line = course(w.surfaces || []), tracks = (w.props || []).map(p => ({ p, keys: propKeys(p, parts) })); ride(all, parts, line, tracks); for (const q of tracks) playProp(q.p, q.keys, all, line);
  // speeds as seen, for squash and stretch
  const names = ['c', ...['hips', 'chest', 'head', 'hL', 'hR', 'fL', 'fR'].filter(k => all[0][k])]; all.forEach((o, i) => { const a = all[Math.max(0, i - 2)], b = all[Math.min(all.length - 1, i + 2)], dt = b.t - a.t || 1; o.v = {}; for (const k of names) o.v[k] = mul(sub(b[k], a[k]), 1 / dt) });
  return { samples: all, end: (all.length - 1) * DT, parts, line, tracks };
}
/* the ball and the box. Whatever touches them passes on speed according to the two weights */
function things(S, part, all, n0, n1, st) {
  const rb = S.carry ? ballR(S) : 0, mb = S.carry, T = S.grounded ? S.touch : null, limbs = T ? T.limb === 'both' ? ['hL', 'hR'] : [T.limb] : [], at = t => clamp(Math.round(t / DT), n0, all.length - 1), E = part.sol.info.E, LR = { hL: .098, hR: .098, fL: .083, fR: .083 }, ev = part.events = {};
  const speedOf = (f, i) => mul(sub(f(all[Math.min(all.length - 1, i + 3)]), f(all[Math.max(n0, i - 3)])), 1 / ((Math.min(all.length - 1, i + 3) - Math.max(n0, i - 3)) * DT)), cap = (v, m) => { const c = Math.sqrt(1.8 * E / Math.max(.05, m)) * .7, l = len(v); return l > c ? mul(v, c / l) : v };
  let rel = -1; if (S.throwIt && st.hold && mb) { const f = o => ballAt(S, o, st.hold), a = at(part.times.push), b = at(part.times.land + .12), aim = part.sol.act ? flat(sub(S.X[st.hold], S.X.hips)) : rot(V(1), S.C.yaw); let best = 0; for (let i = a; i < b; i += 2) { const u = speedOf(f, i), s = dot(u, u) * Math.max(0, dot(u, aim) / (len(u) * len(aim) || 1)) ** 12; if (s > best) { best = s; rel = i } } if (rel > 0) rel = clamp(rel + Math.round((S.late || 0) / 24 / DT), a, all.length - 2) }
  const grab = T && T.kind === 'catch' && mb && !st.hold ? at(part.times.off + .02) : -1, vin = add(rot(V(-((T && T.speed) || 8)), S.X ? S.X.yaw : 0), V(0, -3.4)), pc = grab > 0 ? ballAt(S, all[grab], T.limb) : null;
  let last = V(), lastPush = V(), struck = false, near = 9, moved = 0; const from = at(part.times.push), to = at(part.times.land + .2);
  const boxBody = (p, r, v, m, i) => { // a ball meeting the box
    const c = V(S.box.x - part.boxAt.x + st.bo.x, 0, S.box.z - part.boxAt.z + st.bo.z), q = V(clamp(p.x, c.x - S.box.w / 2, c.x + S.box.w / 2), clamp(p.y, 0, S.box.h), clamp(p.z, c.z - S.box.d / 2, c.z + S.box.d / 2)), d = sub(p, q), l = len(d); if (l >= r) return { l: l - r }; const n = l > 1e-4 ? mul(d, 1 / l) : mul(v, -1 / (len(v) || 1)); return { l: l - r, n, p: add(q, n, r) } };
  for (let i = n0; i < Math.min(n1, all.length); i++) {
    const o = all[i], sl = o.slide || V(), pu = o.push || V(), dS = sub(sl, last), dP = sub(pu, lastPush); last = sl; lastPush = pu; st.bo = add(add(st.bo, dS), dP);
    if (len(dP) > 1e-7) { moved += len(dP); st.bv = mul(dP, 1 / DT); st.pushed = true } else { if (!st.pushed && 0) st.bv = V(); st.pushed = false; const s = len(st.bv); if (s) { st.bv = mul(st.bv, Math.max(0, 1 - .5 * G * DT / s)); st.bo = add(st.bo, st.bv, DT); moved += len(st.bv) * DT } }
    if (T && T.kind === 'hit' && i >= from && i <= to) for (const h of limbs) { // a hand or foot striking something
      const r = LR[h], v = speedOf(x => x[h], i), me = 2.2 * S.m[h[0] === 'h' ? 'hand' : 'foot'];
      if (T.obj === 'box' && S.box.on) { const b = boxBody(o[h], r, v, me, i); near = Math.min(near, b.l); if (b.l < 0) { if (!struck) { const into = Math.max(0, -dot(sub(v, st.bv), b.n)), j = 1.35 * into / (1 / me + 1 / S.box.m); st.bv = add(st.bv, flat(b.n), -j / S.box.m); struck = true; ev.hit = { t: o.t, what: 'box', limb: h, speed: into, J: .5 * S.box.m * dot(st.bv, st.bv) } } o[h] = b.p } }
      if (T.obj !== 'box' && mb && st.p && !st.hold) { const d = sub(st.p, o[h]), l = len(d); near = Math.min(near, l - r - rb); if (!struck && l < (r + rb) * 1.12) { const sp = len(v), way = mul(add(mul(d, .45 / (l || 1)), v, .55 / (sp || 1)), 1), n = mul(way, 1 / (len(way) || 1)), out = 1.55 * me / (me + mb) * sp; st.v = cap(mul(n, out), mb); st.v.y = Math.max(st.v.y, h[0] === 'f' ? out * .18 : 0); struck = true; ev.hit = { t: o.t, what: 'ball', limb: h, speed: len(st.v), J: .5 * mb * dot(st.v, st.v) } } } }
    if (mb) {
      if (grab > 0 && i <= grab) { const q = (i - grab) * DT; if (q > -.7) { st.p = add(add(pc, vin, q), V(0, -.5 * G * q * q)); st.v = vin } else st.p = st.p && part.ballAtStart ? st.p : null; if (i === grab) { st.hold = T.limb; ev.grab = { t: o.t, speed: len(vin), J: .5 * mb * dot(vin, vin) } } }
      else if (st.hold) { st.p = ballAt(S, o, st.hold); if (i === rel) { st.v = cap(speedOf(x => ballAt(S, x, st.hold), i), mb); const J = .5 * mb * dot(st.v, st.v); ev.toss = { t: o.t, speed: len(st.v), J, dir: Math.atan2(st.v.z, st.v.x), rise: Math.atan2(st.v.y, len(flat(st.v))) }; st.hold = null } }
      else if (st.p) { let { p, v } = st; const rest = p.y < rb + .002 && len(v) < .05; if (!rest) { v = add(v, V(0, -G * DT)); p = add(p, v, DT); if (p.y < rb) { const b = v.y < -.4; p = V(p.x, rb, p.z); v = V(v.x * (b ? .85 : 1 - .8 * DT), b ? -v.y * .55 : 0, v.z * (b ? .85 : 1 - .8 * DT)) } }
        if (S.box.on) { const b = boxBody(p, rb, v, mb, i); if (b.l < 0) { const into = dot(sub(v, st.bv), b.n); p = b.p; if (into < 0) { const j = -1.4 * into / (1 / mb + 1 / S.box.m); v = add(v, b.n, j / mb); st.bv = add(st.bv, flat(b.n), -j / S.box.m); if (!ev.knock) ev.knock = { t: o.t, J: .5 * S.box.m * dot(st.bv, st.bv) } } } } st.p = p; st.v = v }
    }
    o.ball = mb ? st.p : null; o.box = st.bo; o.held = st.hold;
  }
  if (T && T.kind === 'hit' && !struck) ev.miss = Math.max(0, near); ev.moved = moved; if (part.sol.shove) ev.push = part.sol.shove;
}
/* sample at any time */
function sampleAt(sol, t) { const i = clamp(Math.round(t / DT), 0, sol.samples.length - 1); return sol.samples[i] }

/* centre of balance: does the plumb line from the centre of mass fall inside the footprint? The footprint is a capsule around the feet */
function balance(S, P) {
  const rig = RIGS[S.rig], c = P.c || com(S, P), pad = S.rig === 'body' ? .15 : .12, on = planted(rig, P), a = flat(P[on[0]]), b = flat(P[on[on.length - 1]]), ab = sub(b, a), l = dot(ab, ab);
  const near = add(a, ab, l ? clamp(dot(sub(flat(c), a), ab) / l, 0, 1) : 0);
  return { c, a, b, pad, off: Math.max(0, len(sub(flat(c), near)) - pad) };
}
/* ---------- the course: floor levels, curved walls, stairs, ramps and rails, laid out along x ---------- */
function course(list) {
  const S = list.slice().sort((a, b) => a.x - b.x), drop = s => s.type === 'wall' || s.type === 'stairs' ? s.h : s.type === 'wallup' ? -s.h : 0; let y = S.reduce((a, s) => a + drop(s), 0); const base = Math.min(y, ...S.map((_, i) => y - S.slice(0, i + 1).reduce((a, s) => a + drop(s), 0))); y -= base;
  const P = [[-40, y]], rails = [], walls = [], view = [[-40, y]], see = (...q) => view.push(...q); for (const s of S) {
    if (s.type === 'rail') { rails.push({ x: s.x, l: s.l, y: y + s.h, base: y, s }); continue }
    const x0 = Math.max(s.x, P[P.length - 1][0] + .01), q = Math.min(s.r || 1, s.h), n0 = P.length; P.push([x0, y]); if (s.type === 'wall') walls.push({ x: x0, r: q, h: s.h });
    if (s.type === 'wall') { P.push([x0 + .001, y - (s.h - q)]); for (let i = 1; i <= 14; i++) { const a = i / 14 * Math.PI / 2; P.push([x0 + q - q * Math.cos(a), y - s.h + q - q * Math.sin(a)]) } y -= s.h }
    else if (s.type === 'wallup') { for (let i = 1; i <= 14; i++) { const a = i / 14 * Math.PI / 2; P.push([x0 + q * Math.sin(a), y + q - q * Math.cos(a)]) } P.push([x0 + q + .001, y + s.h]); y += s.h }
    else if (s.type === 'stairs') { P.push([x0 + s.l, y - s.h]); y -= s.h }
    else if (s.type === 'ramp') { P.push([x0 + s.l, y + s.h]); P.push([x0 + s.l + .02, y]) }
    if (s.type === 'stairs') { const n = Math.max(2, Math.round(s.h / .17)); see([x0, y + s.h]); for (let i = 1; i <= n; i++) see([x0 + (i - .98) / n * s.l, y + s.h - i / n * s.h], [x0 + i / n * s.l, y + s.h - i / n * s.h]) } else see(...P.slice(n0));
  } P.push([80, y]); see([80, y]);
  const A = [0]; for (let i = 1; i < P.length; i++) A.push(A[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const at = s => { s = clamp(s, 0, A[A.length - 1] - .001); let i = 1; while (A[i] < s) i++; const u = (s - A[i - 1]) / (A[i] - A[i - 1] || 1); return V(num(P[i - 1][0], P[i][0], u), num(P[i - 1][1], P[i][1], u)) };
  const lean = s => { const a = at(s - .12), b = at(s + .12); return Math.atan2(b.y - a.y, b.x - a.x) }, sOf = x => { for (let i = 1; i < P.length; i++) if (P[i][0] >= x) { const w = P[i][0] - P[i - 1][0]; return A[i - 1] + (w > 1e-6 ? (x - P[i - 1][0]) / w : 0) * (A[i] - A[i - 1]) } return A[A.length - 1] };
  return { P, view, rails, walls, at, lean, sOf, height: x => at(sOf(x)).y, flat: !S.length };
}
const rz = (v, a) => a ? V(v.x * Math.cos(a) - v.y * Math.sin(a), v.x * Math.sin(a) + v.y * Math.cos(a), v.z) : v;
const toWorld = (T, p) => add(T.o, rz(p, T.th)), toLocal = (T, p) => rz(sub(p, T.o), -T.th);
const BALLS = ['c', 'hips', 'chest', 'head', 'hL', 'hR', 'fL', 'fR'];
/* carry the whole performance over the course. A jump made while rolling keeps its speed, slopes speed you up or slow you down,
   and a landing can be on the floor, a curved wall or a rail. Standing still on a flat floor, this changes nothing */
function ride(all, parts, line, tracks) {
  const rig = RIGS[parts[0].S.rig], mids = parts.map(p => ({ A: plantMid(rig, p.S.A), X: p.S.grounded && p.S.X ? plantMid(rig, p.S.X) : null, C: plantMid(rig, p.S.C) })), under = tracks.filter(q => q.p.kind === 'board');
  const mid = (k, t) => { const m = mids[k], T = parts[k].times; if (parts[k].sol.fly) return mix(m.A, m.C, clamp((t - T.off) / Math.max(.01, T.land - T.off), 0, 1)); if (m.X) return t < T.land ? mix(m.A, m.X, smooth((t - T.push) / Math.max(.02, T.top - T.push))) : mix(m.X, m.C, smooth((t - T.land) / .5)); return m.C };
  let v = 0, s = line.sOf(mids[0].A.x), rail = null, x = 0, last = mids[0].A.x, k0 = -1, fly = null, ease = V(), th = 0, board = 0, was = null;
  for (let i = 0; i < all.length; i++) {
    const o = all[i], t = o.t, k = o.k, p = parts[k], S = p.S, a = mid(k, t), da = a.x - last; last = a.x;
    if (k !== k0) { k0 = k; o.first = true } if (S.speed >= 0 && t - p.start < .2) v += (S.speed - v) * Math.min(1, DT / .05);
    const up = p.sol.fly && t >= p.times.off && t < p.times.land; let Q, ang;
    if (up && !(fly && fly.k === k)) { const q0 = rail ? V(x, rail.y) : line.at(s), a0 = rail ? 0 : line.lean(s), T = p.times.land - p.times.off, hop = mids[k].C.x - a.x, next = S.landOn === 'rail' ? line.rails.find(r => r.x + r.l > q0.x + .3) : S.landOn === 'wall' ? line.walls.find(w => w.x > q0.x - .4) : null, aim = next ? (S.landOn === 'rail' ? clamp(q0.x + v * Math.cos(a0) * T + hop, Math.max(next.x + .3, q0.x + .3), next.x + Math.max(.4, next.l - .8)) : next.x + next.r * .05) : null, vx = aim === null ? v * Math.cos(a0) : (aim - q0.x - hop) / T, x1 = q0.x + vx * T + hop, R = S.landOn === 'rail' && next ? next : S.landOn === 'floor' || S.landOn === 'wall' ? null : line.rails.find(r => x1 >= r.x - .15 && x1 <= r.x + r.l) || null, s1 = line.sOf(x1), q1 = R ? V(x1, R.y) : line.at(s1), a1 = R ? 0 : line.lean(s1); fly = { k, q0, q1, a0, a1, R, s1, x1, t0: p.times.off, T, vx }; p.landing = R ? 'rail' : Math.abs(a1) > .6 ? 'wall' : 'floor' }
    if (up) { const u = clamp((t - fly.t0) / fly.T, 0, 1), top = p.times.top + (S.holdP || 0) / 24, w = clamp((t - top) / Math.max(.02, p.times.land - top), 0, 1) ** 2, down = fly.q1.y < fly.q0.y - .15, e = down ? w : smooth(u); Q = V(num(fly.q0.x, fly.q1.x, u), num(fly.q0.y, fly.q1.y, down ? w : clamp((t - fly.t0) / Math.max(.02, top - fly.t0), 0, 1)), 0); ang = num(fly.a0, fly.a1, e); const L = V(a.x, 0, a.z), ca = add(fly.q0, rz(sub(o.c, L), fly.a0)), cb = add(fly.q1, rz(sub(o.c, L), fly.a1)), c = add(mix(ca, cb, e), sub(Q, mix(fly.q0, fly.q1, e))); c.z += a.z; o.T = { th: ang, o: sub(c, rz(o.c, ang)) } }
    else {
      if (fly) { const vy = (fly.q1.y - fly.q0.y) / fly.T - Math.sqrt(2 * p.sol.info.impact / p.sol.M) * .8, d = fly.vx * Math.cos(fly.a1) + (Math.abs(fly.a1) > .3 ? vy * Math.sin(fly.a1) : 0); v = d; rail = fly.R; x = fly.x1; s = fly.s1; fly = null }
      if (rail) { v = Math.max(0, v - .05 * G * DT); x += v * DT + da; if (x > rail.x + rail.l) { was = V(x, rail.y); s = line.sOf(x); rail = null } }
      if (!rail) { const l = line.lean(s); if (Math.abs(v) > .01) { v -= G * Math.sin(l) * DT; v -= Math.sign(v) * Math.min(Math.abs(v), .06 * DT * G) * (S.speed >= 0 ? .2 : 1) } s += v * DT + da; Q = line.at(s); ang = line.lean(s) } else { Q = V(x, rail.y); ang = 0 }
      if (was) { ease = sub(was, Q); was = null } if (len(ease) > .002) { Q = add(Q, ease); ease = mul(ease, Math.exp(-DT * 14)) }
      const L = V(a.x, 0, a.z); o.T = { th: ang, o: add(sub(Q, rz(L, ang)), V(0, 0, a.z)) }
    }
    const want = under.some(q => boundAt(q.keys, t, 'feet')) ? .1 : 0; board = i ? board + clamp(want - board, -.8 * DT, .8 * DT) : want; if (board > .001) o.T.o = add(o.T.o, rz(V(0, board), o.T.th));
    o.speed = v; o.rail = !!rail; o.air = up; if (o.T.th || len(o.T.o) > 1e-6) { for (const q of BALLS) if (o[q]) o[q] = toWorld(o.T, o[q]); if (o.ball) o.ball = toWorld(o.T, o.ball); o.tilt = o.T.th }
  }
}

/* ---------- object layers. Every object has beats of its own with the same four keyframes. A keyframe is a pose, a contact, or a let-go ---------- */
const QK = ['A', 'B', 'X', 'C'], BODYKEY = { A: 'start', B: 'push', X: 'top', C: 'end' };
/* the moment of a body keyframe */
const bodyTime = (parts, k, key) => { const p = parts[clamp(k, 0, parts.length - 1)], n = parts[k + 1]; return key === 'A' ? p.start : key === 'B' ? p.times.push : key === 'X' ? p.times.top : key === 'L' ? p.times.land : key === 'O' ? p.times.off : n ? n.start : p.end };
function propKeys(p, parts) { const out = []; (p.beats || []).forEach((b, n) => QK.forEach(q => { const K = b[q]; if (K) out.push({ n, q, K, t: Math.max(0, K.pin ? bodyTime(parts, K.pin.k, K.pin.key) + (K.off || 0) / 24 : (K.f || 0) / 24), b }) })); return out.sort((a, b) => a.t - b.t || a.n - b.n) }
const JOINT = b => b && b !== 'pose' && b !== 'free';
function boundAt(keys, t, joint) { let i = -1; while (i + 1 < keys.length && keys[i + 1].t <= t + 1e-6) i++; const a = keys[Math.max(0, i)], b = keys[i + 1]; return !!a && a.K.on === joint && (i < 0 || !b || b.K.on === joint || b.K.on === 'free') }
const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qaxis = (k, a) => { const s = Math.sin(a / 2); return [k.x * s, k.y * s, k.z * s, Math.cos(a / 2)] }, qrot = (q, v) => { const u = V(q[0], q[1], q[2]), w = q[3], c = cross(u, v); return add(add(v, c, 2 * w), cross(u, c), 2) };
const qslerp = (a, b, u) => { let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], f = 1; if (d < 0) { d = -d; f = -1 } let x = 1 - u, y = u; if (d < .9995) { const w = Math.acos(d), s = Math.sin(w); x = Math.sin(x * w) / s; y = Math.sin(y * w) / s } const q = [0, 1, 2, 3].map(i => a[i] * x + b[i] * y * f), l = Math.hypot(...q); return q.map(c => c / l) };
const qeuler = r => qmul(qmul(qaxis(V(0, 1, 0), -(r[0] || 0)), qaxis(V(0, 0, 1), r[1] || 0)), qaxis(V(1, 0, 0), r[2] || 0)); // turn, tilt, roll
function qbasis(x, y) { x = mul(x, 1 / (len(x) || 1)); y = add(y, x, -dot(x, y)); y = mul(y, 1 / (len(y) || 1)); const z = cross(x, y), m = [x.x, y.x, z.x, x.y, y.y, z.y, x.z, y.z, z.z], tr = m[0] + m[4] + m[8]; let q; if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; q = [(m[7] - m[5]) / s, (m[2] - m[6]) / s, (m[3] - m[1]) / s, s / 4] } else if (m[0] > m[4] && m[0] > m[8]) { const s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2; q = [s / 4, (m[1] + m[3]) / s, (m[2] + m[6]) / s, (m[7] - m[5]) / s] } else if (m[4] > m[8]) { const s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2; q = [(m[1] + m[3]) / s, s / 4, (m[5] + m[7]) / s, (m[2] - m[6]) / s] } else { const s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2; q = [(m[2] + m[6]) / s, (m[5] + m[7]) / s, s / 4, (m[3] - m[1]) / s] } return q }
/* half sizes: length, height, depth */
const PROPS = { board: { name: 'Board', l: .8, h: .1, d: .21, m: 2.5 }, stick: { name: 'Stick', l: 1.2, h: .04, d: .04, m: 1 }, crate: { name: 'Crate', l: .5, h: .5, d: .5, m: 8 }, orb: { name: 'Ball', l: .24, h: .24, d: .24, m: .5 }, rock: { name: 'Rock', l: .22, h: .14, d: .18, m: 6 } };
const sizeOf = p => { const d = PROPS[p.kind], s = p.size || 1; return { l: d.l * s, h: d.h * s, d: d.d * s } };
/* where an object sits when a joint has hold of it */
function grip(p, o, joint) {
  const z = sizeOf(p), th = o.tilt || 0; let up = rz(V(0, 1), th); if (o.flip) up = rz(turnAbout(V(0, 1), o.flip.ax, o.flip.a), th);
  if (joint === 'feet') { const d = sub(o.fL, o.fR), x = len(d) > .12 ? d : rz(rot(V(0, 0, -1), o.yaw || 0), th), m = mix(o.fL, o.fR, .5); return { p: add(m, up, -.075 - z.h / 2 - .002), q: qbasis(x, up) } }
  if ((joint === 'fL' || joint === 'fR') && p.kind !== 'board') { const f = rz(rot(V(1), o.yaw || 0), th); return { p: add(add(o[joint], f, z.l / 2 + .1), up, Math.max(0, z.h / 2 - .075)), q: qbasis(f, up) } }
  if (joint === 'fL' || joint === 'fR') return { p: add(o[joint], up, -.075 - z.h / 2), q: qbasis(rz(rot(V(1), o.yaw || 0), th), up) };
  if (joint === 'both') { const f = rz(rot(V(1), o.yaw || 0), th), m = mix(o.hL, o.hR, .5); return { p: add(m, f, z.d / 2 + .03), q: qbasis(sub(o.hR, o.hL), up) } }
  const d = sub(o[joint], o.chest), u = mul(d, 1 / (len(d) || 1)); return { p: add(o[joint], u, z.l / 2 + (p.kind === 'orb' ? .06 : p.kind === 'board' || p.kind === 'stick' ? -.02 : .06)), q: qbasis(u, Math.abs(u.y) > .95 ? V(1) : V(0, 1, 0)) };
}
const poseOf = K => ({ p: V(K.x || 0, K.y || 0, K.z || 0), q: qeuler([K.turn || 0, K.tilt || 0, K.roll || 0]) });
function playProp(p, keys, all, line) {
  const z = sizeOf(p); let i = -1, st = null, from = null, v = V(), spin = null, prev = null; const at = (key, o) => JOINT(key.K.on) ? grip(p, o, key.K.on) : key.K.on === 'free' ? null : poseOf(key.K);
  for (let n = 0; n < all.length; n++) {
    const o = all[n], t = o.t; let hit = false; while (i + 1 < keys.length && keys[i + 1].t <= t + 1e-6) { i++; hit = true }
    const a = keys[i], b = keys[i + 1]; let now;
    if (!keys.length) now = { p: V(1, line.height(1) + z.h / 2, 0), q: [0, 0, 0, 1] };
    else if (!a) now = at(b, o) || st || { p: V(o.hips.x, line.height(o.hips.x) + z.h / 2, o.hips.z), q: [0, 0, 0, 1] };
    else {
      if (hit) { from = at(a, o) || prev || at(b || a, o) || { p: V(o.hips.x, 1, 0), q: [0, 0, 0, 1] }; if (a.K.on === 'free') { const w = Math.max(.001, .012), r = all[Math.max(0, n - 4)].pr; if (prev && r && r[p.id]) { v = mul(sub(prev.p, r[p.id].p), 1 / (3 * DT)); spin = qmul(prev.q, r[p.id].q.map((c, j) => j < 3 ? -c : c)); if (spin[3] < 0) spin = spin.map(c => -c) } else v = V() } }
      const live = at(a, o) || from;
      if (!b) { if (a.K.on === 'free') { now = drift(p, z, prev || from, v, spin, line); v = now.v; spin = now.spin } else now = live }
      else {
        const T = Math.max(DT, b.t - a.t), u = clamp((t - a.t) / T, 0, 1), end = at(b, o), same = JOINT(a.K.on) && a.K.on === b.K.on;
        if (same) now = live;
        else if (!end) now = a.K.on === 'free' ? null : live;
        else { const fav = a.b.fav || 0, pw = 1 + 2.6 * Math.abs(fav), e = a.K.on === 'free' ? u : b.q === 'X' ? (fav < 0 ? u ** pw : fav > 0 ? 1 - (1 - u) ** pw : u ** 1.7) : b.q === 'C' ? 1 - (1 - u) ** 2.2 * Math.cos(u * 4.5 * (b.b.wobble === undefined ? 1 : b.b.wobble)) : smooth(u), S0 = a.K.on === 'free' ? from : live;
          now = { p: mix(S0.p, end.p, e), q: qslerp(S0.q, end.q, clamp(e, 0, 1)) }; const arc = b.K.arc || 0; if (a.K.on === 'free') now.p.y += .5 * G * T * T * u * (1 - u); else if (arc) now.p.y += arc * 4 * u * (1 - u) } // thrown between two contacts, gravity bends the path so it still arrives on time
        if (!now) { now = drift(p, z, prev || from, v, spin, line); v = now.v; spin = now.spin }
        if (b.K.flips) now.q = qmul(now.q, qaxis(b.K.axis === 'spin' ? V(0, 1, 0) : b.K.axis === 'end' ? V(0, 0, 1) : V(1, 0, 0), b.K.flips * 2 * Math.PI * u));
      }
    }
    const low = JOINT(a && a.K.on) && (a.K.on[0] === 'f') && p.kind === 'board' ? -9 : line.height(now.p.x) + (p.kind === 'orb' ? z.h / 2 : Math.min(z.h, z.d, z.l) / 2 - .001); if (now.p.y < low && !(a && a.K.on === 'pose')) now.p.y = low;
    prev = { p: now.p, q: now.q }; (o.pr = o.pr || {})[p.id] = prev;
  }
}
/* let go: it keeps the speed it had, then gravity, the floor and friction take over */
function drift(p, z, s, v, spin, line) {
  v = add(v, V(0, -G * DT)); let q = s.q, pos = add(s.p, v, DT); if (spin) { const k = spin; q = qslerp(q, qmul(k, q), 1 / 3) }
  const f = line.height(pos.x), low = f + z.h / 2; if (pos.y < low) { pos = V(pos.x, low, pos.z); const hard = v.y < -.6; v = V(v.x * (hard ? .75 : 1 - 2.2 * DT), hard ? -v.y * .38 : 0, v.z * (hard ? .75 : 1 - 2.2 * DT)); spin = hard && spin ? qslerp([0, 0, 0, 1], spin, .5) : null; const x = qrot(q, V(1)); q = qslerp(q, qbasis(V(x.x, 0, x.z || .001), qrot(q, V(0, 1)).y < 0 ? V(0, -1) : V(0, 1)), 1 - Math.exp(-DT * 12)) }
  return { p: pos, q, v, spin };
}
root.Momentum = { RIGS, G, V, add, sub, mul, dot, cross, mix, len, flat, rot, unrot, clamp, smooth, surface, feetMid, planted, plantMid, ballAt, ballR, perform, turnAbout, course, rz, toWorld, toLocal, propKeys, bodyTime, PROPS, sizeOf, grip, poseOf, qeuler, qrot, qbasis, moveBy, POSES, JOINTS, spine, toSwing, fromSwing, relPose, offsets, full, com, masses, springEnergy, solve, sampleAt, balance };
})(typeof window === 'undefined' ? globalThis : window);
