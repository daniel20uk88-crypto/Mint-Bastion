// MINT combined-arms controller for battle.training Season 3.
const FP = 65536, FULL = 4096, HALF = 2048;

let rules, map, side, W, H, mySpawn, pass, dfields, objs, centreObj;
let tickNo = 0;
const mem = new Map();       // enemy id -> {kind,x,y,heading,speed,hpFrac,last}
const stuck = new Map();     // unit id -> ticks blocked

function idOf(tx, ty) { return ty * W + tx; }
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function dist(ax, ay, bx, by) { return Math.hypot(bx - ax, by - ay); }
function angleTo(ax, ay, bx, by) { return Math.round((Math.atan2(by - ay, bx - ax) / (2 * Math.PI)) * FULL) & (FULL - 1); }
function angDiff(a, b) { let d = (b - a) & (FULL - 1); return d > HALF ? d - FULL : d; }
function tilePassable(tx, ty) {
  if (tx < 0 || ty < 0 || tx >= W || ty >= H) return false;
  return (rules.terrainSpeed[map.terrain[idOf(tx, ty)]] ?? 0) > 0;
}
function ptPassable(x, y) { return tilePassable(Math.floor(x / FP), Math.floor(y / FP)); }

function bfs(sx, sy) {
  const d = new Int32Array(W * H).fill(-1);
  let cx = sx, cy = sy;
  if (!tilePassable(cx, cy)) {
    let found = false;
    for (let r = 1; r <= 6 && !found; r++) {
      for (let oy = -r; oy <= r && !found; oy++) for (let ox = -r; ox <= r; ox++) {
        if (Math.abs(ox) !== r && Math.abs(oy) !== r) continue;
        if (tilePassable(cx + ox, cy + oy)) { cx += ox; cy += oy; found = true; break; }
      }
    }
    if (!found) return d;
  }
  const q = new Int32Array(W * H);
  let h = 0, t = 0;
  const s = idOf(cx, cy); d[s] = 0; q[t++] = s;
  while (h < t) {
    const cur = q[h++], x = cur % W, y = (cur / W) | 0, nd = d[cur] + 1;
    if (x > 0) { const n = cur - 1; if (d[n] < 0 && tilePassable(x - 1, y)) { d[n] = nd; q[t++] = n; } }
    if (x < W - 1) { const n = cur + 1; if (d[n] < 0 && tilePassable(x + 1, y)) { d[n] = nd; q[t++] = n; } }
    if (y > 0) { const n = cur - W; if (d[n] < 0 && tilePassable(x, y - 1)) { d[n] = nd; q[t++] = n; } }
    if (y < H - 1) { const n = cur + W; if (d[n] < 0 && tilePassable(x, y + 1)) { d[n] = nd; q[t++] = n; } }
  }
  return d;
}

function fieldAt(f, tx, ty) {
  if (tx < 0 || ty < 0 || tx >= W || ty >= H) return -1;
  return f[idOf(tx, ty)];
}

// next waypoint centre following a distance field; returns [x,y] or null
function fieldStep(f, x, y) {
  let tx = Math.floor(x / FP), ty = Math.floor(y / FP);
  let cur = fieldAt(f, tx, ty);
  if (cur < 0) {
    for (let r = 1; r <= 4; r++) {
      let ok = false;
      for (let oy = -r; oy <= r && !ok; oy++) for (let ox = -r; ox <= r; ox++) {
        if (Math.abs(ox) !== r && Math.abs(oy) !== r) continue;
        if (fieldAt(f, tx + ox, ty + oy) >= 0) { tx += ox; ty += oy; ok = true; break; }
      }
      if (ok) break;
    }
    cur = fieldAt(f, tx, ty);
    if (cur < 0) return null;
  }
  if (cur === 0) return [tx * FP + FP / 2, ty * FP + FP / 2];
  let best = cur, bx = tx, by = ty;
  const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const [ox, oy] of nb) {
    const v = fieldAt(f, tx + ox, ty + oy);
    if (v >= 0 && v < best) { best = v; bx = tx + ox; by = ty + oy; }
  }
  if (bx === tx && by === ty) return null;
  return [bx * FP + FP / 2, by * FP + FP / 2];
}

function steerTo(u, gx, gy, spec, slow) {
  const want = angleTo(u.x, u.y, gx, gy);
  const d = angDiff(u.heading, want);
  const order = {};
  order.steer = clamp(Math.round((d / Math.max(1, spec.turnRate)) * FP), -FP, FP);
  let thr = slow ? Math.round(FP * 0.5) : FP;
  if (Math.abs(d) > 900) thr = Math.round(FP * 0.25);
  else if (Math.abs(d) > 400) thr = Math.round(FP * 0.6);
  order.throttle = thr;
  return order;
}

function fanDrive(u, gx, gy, spec) {
  const base = angleTo(u.x, u.y, gx, gy);
  let want = base;
  for (const off of [0, 256, -256, 512, -512, 768, -768, 1024, -1024, 1536, -1536]) {
    const a = (base + off) & (FULL - 1);
    const rad = (a / FULL) * 2 * Math.PI;
    if (ptPassable(u.x + Math.cos(rad) * FP * 1.8, u.y + Math.sin(rad) * FP * 1.8)) { want = a; break; }
  }
  const d = angDiff(u.heading, want);
  const order = {};
  order.steer = clamp(Math.round((d / Math.max(1, spec.turnRate)) * FP), -FP, FP);
  order.throttle = Math.abs(d) > 700 ? Math.round(FP * 0.2) : FP;
  return order;
}

function nearestEnemy(u, contacts, maxD) {
  let best = null, bd = maxD === undefined ? Infinity : maxD;
  for (const c of contacts) {
    const d = dist(u.x, u.y, c.x, c.y);
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}

function threatScore(c) {
  const w = { artillery: 6, missile: 5, mbt: 4, apc: 3, scout: 2, engineer: 1, drone: 1 };
  return (w[c.kind] || 1) * (1 + (1 - (c.hpFrac / FP)));
}

function bestTarget(u, contacts, spec) {
  let best = null, bs = -1;
  for (const c of contacts) {
    if (!spec.gun.antiAir && (rules.units[c.kind] && rules.units[c.kind].air)) continue;
    const d = dist(u.x, u.y, c.x, c.y);
    if (d > spec.gun.maxRange) continue;
    if (d < (spec.gun.minRange || 0)) continue;
    const s = threatScore(c) / (1 + d / FP / 8);
    if (s > bs) { bs = s; best = c; }
  }
  return best;
}

function friendlyInLine(u, tx, ty, units, margin) {
  const dx = tx - u.x, dy = ty - u.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return false;
  for (const f of units) {
    if (!f.alive || f.id === u.id || f.side !== u.side) continue;
    if (rules.units[f.kind].air) continue; // air doesn't block ground shells
    const px = f.x - u.x, py = f.y - u.y;
    const t = (px * dx + py * dy) / len2;
    if (t <= 0.02 || t >= 1) continue;
    const qx = px - dx * t, qy = py - dy * t;
    if (Math.hypot(qx, qy) < (margin || FP * 0.8)) return true;
  }
  return false;
}

function predict(c, fromX, fromY, shellSpeed) {
  if (!shellSpeed || shellSpeed <= 0) return [c.x, c.y];
  const d = dist(fromX, fromY, c.x, c.y);
  const t = d / shellSpeed;
  const rad = (c.heading / FULL) * 2 * Math.PI;
  return [c.x + Math.cos(rad) * c.speed * t, c.y + Math.sin(rad) * c.speed * t];
}

function goalFor(u, uidx) {
  if (!objs.length) return { x: mySpawn[0] * FP + FP / 2, y: mySpawn[1] * FP + FP / 2, radius: FP * 3, idx: -1 };
  // centre is the heavy one; it opens at centreOpensAt
  const centreOpen = tickNo >= (rules.objectives.centreOpensAt || 0);
  let cand = [];
  for (const o of objs) {
    if (o.weight >= 3 && !centreOpen) continue;
    cand.push(o);
  }
  if (!cand.length) cand = objs;
  if (u.kind === "apc") {
    let best = cand[0];
    for (const o of cand) if (o.weight > best.weight) best = o;
    return best;
  }
  if (u.kind === "mbt") {
    // alternate: heavy objective first, then flanks
    let best = cand[0];
    for (const o of cand) if (o.weight > best.weight) best = o;
    return best;
  }
  if (u.kind === "scout") {
    const fl = cand.filter(o => o.weight < 3);
    const arr = fl.length ? fl : cand;
    let best = arr[0];
    for (const o of arr) if (dist(u.x, u.y, o.x, o.y) < dist(u.x, u.y, best.x, best.y)) best = o;
    return best;
  }
  // support units sit between spawn and the heavy point
  let best = cand[0];
  for (const o of cand) if (o.weight > best.weight) best = o;
  return best;
}

function unitOrder(u, uidx, o) {
  const spec = rules.units[u.kind];
  const order = { id: u.id };
  const contacts = o.contacts;
  const near = nearestEnemy(u, contacts);
  const nearD = near ? dist(u.x, u.y, near.x, near.y) : Infinity;

  // incoming artillery: sidestep
  let danger = null;
  for (const inc of o.incoming) {
    if (dist(u.x, u.y, inc.x, inc.y) < FP * 4.2) { danger = inc; break; }
  }

  // resupply when dry
  const dry = u.ammo === 0;
  if (dry && (u.kind === "artillery" || u.kind === "missile")) {
    const sx = mySpawn[0] * FP + FP / 2, sy = mySpawn[1] * FP + FP / 2;
    if (dist(u.x, u.y, sx, sy) > rules.resupply.radius * 0.7) {
      const wp = fieldStep(dfields.spawn, u.x, u.y) || [sx, sy];
      Object.assign(order, steerTo(u, wp[0], wp[1], spec, false));
      if (danger) Object.assign(order, fanDrive(u, u.x * 2 - danger.x, u.y * 2 - danger.y, spec));
      return order;
    }
    order.throttle = 0;
    // still shoot if something is in range
  }

  const g = goalFor(u, uidx);
  const goal = [g.x, g.y];
  const goalR = g.radius || FP * 4;
  const fld = (g.idx >= 0 && dfields.objs[g.idx]) || dfields.main;
  let moveX = goal[0], moveY = goal[1];
  let hold = false;

  // ---- movement policy by kind ----
  if (u.kind === "drone") {
    // orbit ahead of the squad, stay away from anti-air
    let spot = null, sd = Infinity;
    for (const c of contacts) { const d = dist(u.x, u.y, c.x, c.y); if (d < sd) { sd = d; spot = c; } }
    if (spot) {
      const away = angleTo(spot.x, spot.y, u.x, u.y);
      const rad = (away / FULL) * 2 * Math.PI;
      moveX = spot.x + Math.cos(rad) * FP * 20;
      moveY = spot.y + Math.sin(rad) * FP * 20;
    } else {
      moveX = goal[0]; moveY = goal[1];
    }
    const wp = fieldStep(dfields.spawn, u.x, u.y); // drones ignore terrain; just fly direct
    const ang = angleTo(u.x, u.y, moveX, moveY);
    const d = angDiff(u.heading, ang);
    order.steer = clamp(Math.round((d / spec.turnRate) * FP), -FP, FP);
    order.throttle = Math.abs(d) > 600 ? Math.round(FP * 0.4) : FP;
    if (danger) Object.assign(order, fanDrive(u, u.x * 2 - danger.x, u.y * 2 - danger.y, spec));
    return order;
  }

  if (u.kind === "missile") {
    // stand off, lock and fire; retreat if pressed
    if (near && nearD < FP * 13) {
      const away = angleTo(near.x, near.y, u.x, u.y);
      const rad = (away / FULL) * 2 * Math.PI;
      Object.assign(order, fanDrive(u, u.x + Math.cos(rad) * FP * 8, u.y + Math.sin(rad) * FP * 8, spec));
      hold = true;
    } else if (near && nearD <= spec.gun.maxRange && nearD >= spec.gun.minRange) {
      order.throttle = 0;
      hold = true;
    } else {
      const wp = fieldStep(fld, u.x, u.y) || goal;
      Object.assign(order, steerTo(u, wp[0], wp[1], spec, false));
    }
    if (near) {
      order.target = near.id;
      const d = dist(u.x, u.y, near.x, near.y);
      if (u.reload === 0 && u.lockTicks >= (spec.gun.lockTicks || 50) && d >= spec.gun.minRange && d <= spec.gun.maxRange && u.ammo !== 0) order.fire = true;
    }
    if (danger) Object.assign(order, fanDrive(u, u.x * 2 - danger.x, u.y * 2 - danger.y, spec));
    return order;
  }

  if (u.kind === "artillery") {
    if (near && nearD < FP * 10) {
      const away = angleTo(near.x, near.y, u.x, u.y);
      const rad = (away / FULL) * 2 * Math.PI;
      Object.assign(order, fanDrive(u, u.x + Math.cos(rad) * FP * 7, u.y + Math.sin(rad) * FP * 7, spec));
      // secondary MG
      if (nearD <= spec.secondary.maxRange && u.reload2 === 0) {
        order.aimAt = [near.x, near.y];
        if (Math.abs(angDiff(u.turret, angleTo(u.x, u.y, near.x, near.y))) <= spec.secondary.aimTolerance) order.fire = true;
      }
      return order;
    }
    const wp = fieldStep(fld, u.x, u.y) || goal;
    // stop when a target is in artillery range and we are not too exposed
    if (near && nearD >= spec.gun.minRange && nearD <= spec.gun.maxRange) {
      order.throttle = 0; hold = true;
    } else {
      Object.assign(order, steerTo(u, wp[0], wp[1], spec, false));
    }
    if (near && u.reload === 0 && u.ammo !== 0) {
      const d = dist(u.x, u.y, near.x, near.y);
      if (d >= spec.gun.minRange && d <= spec.gun.maxRange) {
        // lead: 2s + 0.05s per tile
        const t = 40 + d / FP;
        const rad = (near.heading / FULL) * 2 * Math.PI;
        const px = near.x + Math.cos(rad) * near.speed * t;
        const py = near.y + Math.sin(rad) * near.speed * t;
        let safe = true;
        for (const f of o.units) if (f.alive && f.side === side && dist(f.x, f.y, px, py) < FP * 4.5) { safe = false; break; }
        if (safe) order.fire = [Math.round(px), Math.round(py)];
      }
    }
    return order;
  }

  if (u.kind === "engineer") {
    // escort the APC/heavy point; smoke when pressed, mine when holding
    if (near && nearD < FP * 12 && u.charges && u.charges.smoke > 0 && tickNo % 90 === 0) order.ability = "smoke";
    if (hold && u.charges && u.charges.mine > 0 && tickNo % 70 === 0) order.ability = "mine";
    if (near && nearD <= spec.secondary.maxRange) {
      const want = angleTo(u.x, u.y, near.x, near.y);
      const d = angDiff(u.heading, want);
      order.steer = clamp(Math.round((d / spec.turnRate) * FP), -FP, FP);
      order.throttle = Math.abs(d) > 200 ? Math.round(FP * 0.3) : 0;
      if (u.reload2 === 0 && Math.abs(d) <= spec.secondary.aimTolerance) order.fire = true;
      return order;
    }
  }

  // ---- shared direct-fire movement ----
  if (u.kind === "scout") {
    if (near && nearD <= spec.gun.maxRange * 0.85) {
      // face target, hold if close, otherwise close in
      const want = angleTo(u.x, u.y, near.x, near.y);
      const d = angDiff(u.heading, want);
      order.steer = clamp(Math.round((d / spec.turnRate) * FP), -FP, FP);
      order.throttle = nearD > FP * 11 ? Math.round(FP * 0.8) : 0;
      hold = nearD <= FP * 11;
    } else {
      const wp = fieldStep(fld, u.x, u.y) || goal;
      Object.assign(order, steerTo(u, wp[0], wp[1], spec, false));
    }
  } else if (u.kind === "mbt") {
    if (near && nearD < FP * 7) {
      // back off while the turret works
      const away = angleTo(near.x, near.y, u.x, u.y);
      const rad = (away / FULL) * 2 * Math.PI;
      Object.assign(order, fanDrive(u, u.x + Math.cos(rad) * FP * 5, u.y + Math.sin(rad) * FP * 5, spec));
      hold = true;
    } else if (near && nearD <= spec.gun.maxRange * 0.92) {
      order.throttle = 0; hold = true;
      // face the threat for front armour
      const want = angleTo(u.x, u.y, near.x, near.y);
      const d = angDiff(u.heading, want);
      order.steer = clamp(Math.round((d / spec.turnRate) * FP), -FP, FP);
    } else {
      const wp = fieldStep(fld, u.x, u.y) || goal;
      Object.assign(order, steerTo(u, wp[0], wp[1], spec, false));
    }
  } else if (u.kind === "apc") {
    if (near && nearD < FP * 9) {
      const want = angleTo(u.x, u.y, near.x, near.y);
      const d = angDiff(u.heading, want);
      order.steer = clamp(Math.round((d / spec.turnRate) * FP), -FP, FP);
      order.throttle = 0; hold = true;
    } else {
      const wp = fieldStep(fld, u.x, u.y) || goal;
      Object.assign(order, steerTo(u, wp[0], wp[1], spec, false));
    }
  } else {
    const wp = fieldStep(fld, u.x, u.y) || goal;
    Object.assign(order, steerTo(u, wp[0], wp[1], spec, false));
  }

  if (u.blocked) {
    const s = (stuck.get(u.id) || 0) + 1; stuck.set(u.id, s);
    if (s > 2) { order.throttle = -Math.round(FP * 0.7); order.steer = FP; if (s > 8) stuck.set(u.id, 0); }
  } else stuck.set(u.id, 0);

  if (danger) {
    const away = angleTo(danger.x, danger.y, u.x, u.y);
    const rad = (away / FULL) * 2 * Math.PI;
    Object.assign(order, fanDrive(u, u.x + Math.cos(rad) * FP * 6, u.y + Math.sin(rad) * FP * 6, spec));
  }

  // hold the objective edge instead of piling onto its exact centre
  const gd = dist(u.x, u.y, goal[0], goal[1]);
  if (gd <= goalR * 0.8 && (!near || nearD > spec.gun.maxRange) && u.kind !== "missile" && u.kind !== "artillery") {
    order.throttle = 0;
  }

  // ---- direct fire ----
  const tgt = bestTarget(u, contacts, spec);
  if (tgt && spec.gun.mode === "direct") {
    const sh = spec.gun.shellSpeed;
    const [px, py] = predict(tgt, u.x, u.y, sh);
    const d = dist(u.x, u.y, px, py);
    if (d <= spec.gun.maxRange && d >= (spec.gun.minRange || 0)) {
      order.aimAt = [Math.round(px), Math.round(py)];
      const aimed = Math.abs(angDiff(u.turret, angleTo(u.x, u.y, px, py))) <= spec.gun.aimTolerance;
      if (u.reload === 0 && aimed && u.ammo !== 0 && !friendlyInLine(u, px, py, o.units, FP * 0.9)) {
        order.fire = true;
      }
    }
  }
  return order;
}

globalThis.controller = {
  draft(h) {
    const d = h.draft;
    if (!d) return undefined;
    const pick = ["mbt", "mbt", "mbt"];
    const cost = pick.reduce((c, k) => c + (d.costs[k] ?? 99), 0);
    return cost <= d.budget && pick.every(k => d.roster.includes(k)) ? pick : undefined;
  },

  hello(h) {
    rules = h.rules; map = h.map; side = h.side; W = map.width; H = map.height;
    mem.clear(); stuck.clear(); tickNo = 0;
    mySpawn = map.spawns[side];
    pass = null;
    objs = (h.objectives || []).map((o, i) => ({ x: o.x, y: o.y, radius: o.radius, weight: o.weight, owner: o.owner, state: o.state, idx: i }));
    dfields = {};
    // main field: heaviest objective (centre once it exists)
    let main = objs[0];
    for (const o of objs) if (o.weight > (main ? main.weight : -1)) main = o;
    dfields.main = main ? bfs(Math.floor(main.x / FP), Math.floor(main.y / FP)) : bfs(mySpawn[0], mySpawn[1]);
    dfields.spawn = bfs(mySpawn[0], mySpawn[1]);
    dfields.objs = objs.map(o => bfs(Math.floor(o.x / FP), Math.floor(o.y / FP)));
  },

  tick(o) {
    tickNo = o.tick;
    // remember contacts
    for (const c of o.contacts) {
      mem.set(c.id, { kind: c.kind, x: c.x, y: c.y, heading: c.heading, speed: c.speed, hpFrac: c.hpFrac, last: o.tick });
    }
    for (const [k, v] of mem) if (o.tick - v.last > 200) mem.delete(k);

    const units = [];
    let idx = 0;
    for (const u of o.units) {
      if (!u.alive) { idx++; continue; }
      const ord = unitOrder(u, idx, o);
      if (!o.canMove) { delete ord.throttle; delete ord.steer; delete ord.ability; }
      units.push(ord);
      idx++;
    }
    return { units, say: o.tick % 400 === 0 ? "combined arms: seize the centre" : undefined };
  },
};
