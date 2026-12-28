// Bendir & Raï — Full-screen play mode for the round drums: a realistic head, painted in code and played with the fingers.
// Part of one app split over several files: they share one scope and load in order (see index.html).
'use strict';

// rim: where the skin ends and the frame starts, as a share of the drum's radius.
// zoom: how much wider than a landscape screen is tall the drum may be drawn (its top and bottom are cropped, never its sides).
// blend: neighbouring strokes overlap between these two distances from the centre, so the sound changes gradually.
var STAGES = {
  darbuka: { rim: 0.9, zoom: 1.22, paint: paintCopper, blend: [[0.36, 0.52], [0.6, 0.76]] },
  bendir: { rim: 0.95, zoom: 1.16, paint: paintGoat, blend: [[0.5, 0.74]] },
  tar: { rim: 0.74, zoom: 1.1, paint: paintGoat, jingles: 10, blend: [] }
};
var stgBox = $('stage'), stgCv = $('stageCanvas'), stgG = stgCv.getContext('2d'), stgTmp = document.createElement('canvas'), stgArt = {};
var stg = null; // while open: { sim, def, art, w, h, k, cx, cy, R, fx, raf, wake, back }
var stgCalm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)');

// ---------- painting the drums ----------
function hash2(x, y) { var h = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; }
function noise2(x, y) {
  var xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  var a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function clouds(x, y) { return noise2(x, y) * 0.53 + noise2(x * 2.1 + 7, y * 2.1) * 0.27 + noise2(x * 4.3, y * 4.3 + 3) * 0.2; }
function ramp(a, b, x) { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); }
// Light from the upper left. Returns [diffuse, highlight] for a surface leaning by (nx, ny).
function lightOn(nx, ny, gloss) {
  var n = Math.sqrt(nx * nx + ny * ny + 1), d = (-0.42 * nx - 0.56 * ny + 0.71) / n, h = (-0.23 * nx - 0.3 * ny + 0.925) / n;
  return [Math.max(0, d), Math.pow(Math.max(0, h), gloss)];
}
// A frame seen from the front, rounded like a tube: t runs from -1 (inner edge) to 1 (outer edge).
function tube(x, y, r, t) { var s = Math.max(-0.96, Math.min(0.96, t)), k = s / Math.sqrt(1 - s * s); return [x / r * k, y / r * k]; }

// The hammered copper head of the darbuka, in a polished steel ring.
function paintCopper(x, y, r, rim, out) {
  if (r > rim) {
    var t = (r - (1 + rim) / 2) / ((1 - rim) / 2), n = tube(x, y, r, t), l = lightOn(n[0], n[1], 26);
    var up = (-n[1] * 0.8 - n[0] * 0.5) / Math.sqrt(n[0] * n[0] + n[1] * n[1] + 1); // what the steel mirrors: a bright room above, a dark floor below
    var c = 70 + 110 * ramp(-0.35, 0.5, up) - 60 * ramp(0.08, 0, Math.abs(up + 0.12)) + noise2(r * 420, Math.abs(Math.atan2(y, x)) * 9) * 14 + l[1] * 130;
    c *= 0.55 + 0.45 * ramp(1, 0.82, Math.abs(t));
    out[0] = c * 0.97; out[1] = c; out[2] = c * 1.05; out[3] = 0; return;
  }
  var d = r / rim, S = 15, px = x * S, py = y * S, cx = Math.floor(px), cy = Math.floor(py), sx = 0, sy = 0, sw = 0, tone = 0;
  for (var j = -1; j <= 1; j++) for (var i = -1; i <= 1; i++) { // each hammer mark is a shallow bowl around its own centre
    var gx = cx + i, gy = cy + j, dx = px - gx - 0.15 - 0.7 * hash2(gx, gy), dy = py - gy - 0.15 - 0.7 * hash2(gx + 91, gy - 37), w = Math.exp(-9 * (dx * dx + dy * dy));
    sx += dx * w; sy += dy * w; tone += hash2(gx - 13, gy + 57) * w; sw += w;
  }
  sx /= sw; sy /= sw; tone /= sw;
  var worn = clouds(x * 3 + 5, y * 3), grain = noise2(x * 190, y * 190) - 0.5, deep = 0.52 * (0.55 + 0.45 * ramp(0, 0.45, d));
  var nx = -sx * deep + x * 0.16, ny = -sy * deep + y * 0.16, li = lightOn(nx, ny, 30);
  var a = Math.atan2(y, x), sheen = Math.pow(Math.abs(Math.cos(a - 0.92)), 5) * ramp(0.05, 0.6, d); // the turned metal catches light in two fans
  var k = 0.2 + li[0] * 0.78 + sheen * 0.2 + (tone - 0.5) * 0.13 + (worn - 0.5) * 0.36 + grain * 0.05;
  k *= 1 - 0.55 * ramp(0.88, 1, d); // the ring's shadow
  var s = li[1] * (60 + 70 * sheen) * (1 - ramp(0.9, 1, d));
  out[0] = 205 * k + s; out[1] = (122 + 16 * worn) * k + s * 0.82; out[2] = (70 + 20 * worn) * k + s * 0.6;
  out[3] = 0.75 + li[1] * 1.3; // how strongly this spot answers the light of a hit
}
// The goat skin of the bendir and the tar, on a wooden frame.
function paintGoat(x, y, r, rim, out, kind) {
  if (r > rim) {
    var t = (r - (1 + rim) / 2) / ((1 - rim) / 2), n = tube(x, y, r, kind === 'tar' ? Math.pow(Math.abs(t), 5) * (t < 0 ? -1 : 1) : t), l = lightOn(n[0], n[1], 18), a = Math.abs(Math.atan2(y, x));
    var g = noise2(r * 95 + noise2(a * 3, r * 6) * 5, a * 5), f = noise2(r * 300, a * 14), k = (0.42 + l[0] * 0.75) * (0.74 + g * 0.34 + f * 0.12);
    k *= 0.6 + 0.4 * ramp(1, 0.9, Math.abs(t));
    out[0] = 150 * k + l[1] * 34; out[1] = 92 * k + l[1] * 28; out[2] = 50 * k + l[1] * 20; out[3] = 0; return;
  }
  var d = r / rim, c = clouds(x * 1.7 + 11, y * 1.7 + 4), c2 = clouds(x * 5 + c * 2, y * 5 + 9), pores = noise2(x * 210, y * 210), hair = noise2(x * 150 + y * 40, y * 34 - x * 9);
  var v = Math.abs(noise2(x * 2.3 + c * 2.4, y * 2.3 - 8 + c2) - 0.5) * 2, v2 = Math.abs(noise2(x * 4.6 - 3 + c2, y * 4.6 + c * 3) - 0.5) * 2;
  var glow = ramp(1.5, 0, Math.sqrt((x + 0.35) * (x + 0.35) + (y + 0.45) * (y + 0.45))); // stretched flat, it takes the light as one soft pool
  var k2 = 0.74 + glow * 0.24 + (c - 0.5) * 0.26 + (c2 - 0.5) * 0.13 + (hair - 0.5) * 0.035 - Math.pow(pores, 9) * 0.12;
  k2 -= (1 - ramp(0, 0.05, v)) * 0.045 * c2 + (1 - ramp(0, 0.045, v2)) * 0.03; // veins show as faint darker lines
  if (kind === 'bendir') [-0.05, 0, 0.055].forEach(function (o, i) { // the gut snares, seen through the skin
    var q = Math.abs(y - o - x * 0.012 * (i - 1)); k2 -= 0.1 * Math.exp(-q * q * 26000) + 0.06 * Math.exp(-q * q * 2500);
  });
  k2 *= 1 - 0.13 * ramp(0.5, 0, d + (c2 - 0.5) * 0.25) - 0.4 * ramp(0.87, 1, d); // darkened by hands in the middle, by the frame at the edge
  var warm = Math.max(0, 0.35 + (0.5 - c) * 1.1 + ramp(0.72, 1, d) * 0.4 + ramp(0.45, 0, d) * 0.2);
  out[0] = 240 * k2; out[1] = (214 - 26 * warm) * k2; out[2] = (176 - 56 * warm) * k2;
  out[3] = 0.42 + (c2 - 0.5) * 0.3;
}
// Paints a drum `px` pixels wide: `base` is the drum at rest, `lit` its skin under the light of a hit.
function paintDrum(kind, px) {
  var def = STAGES[kind], base = document.createElement('canvas'), lit = document.createElement('canvas');
  base.width = base.height = lit.width = lit.height = px;
  var g = base.getContext('2d'), gl = lit.getContext('2d'), A = g.createImageData(px, px), B = gl.createImageData(px, px), a = A.data, b = B.data, out = [0, 0, 0, 0], R = px / 2;
  for (var j = 0, o = 0; j < px; j++) for (var i = 0; i < px; i++, o += 4) {
    var x = (i + 0.5) / R - 1, y = (j + 0.5) / R - 1, r = Math.sqrt(x * x + y * y);
    if (r >= 1) continue;
    def.paint(x, y, r, def.rim, out, kind);
    var edge = Math.min(1, (1 - r) * R / 1.5) * 255;
    a[o] = out[0]; a[o + 1] = out[1]; a[o + 2] = out[2]; a[o + 3] = edge;
    if (r < def.rim) { var m = 1 + out[3] * 0.55; b[o] = out[0] * m + 26 * out[3]; b[o + 1] = out[1] * m + 18 * out[3]; b[o + 2] = out[2] * m + 9 * out[3]; b[o + 3] = 255 * Math.min(1, (def.rim - r) * R / 1.5); }
  }
  g.putImageData(A, 0, 0); gl.putImageData(B, 0, 0);
  g.translate(R, R); g.scale(R, R);
  g.lineWidth = 0.008; g.strokeStyle = 'rgba(0,0,0,.55)'; g.beginPath(); g.arc(0, 0, def.rim, 0, 7); g.stroke();
  if (kind === 'darbuka') for (var n = 0; n < 8; n++) bolt(g, (n + 0.5) / 8 * Math.PI * 2, (1 + def.rim) / 2);
  if (kind === 'bendir') for (n = 0; n < 36; n++) tack(g, (n + 0.5) / 36 * Math.PI * 2, (1 + def.rim) / 2);
  if (def.jingles) for (n = 0; n < def.jingles; n++) { // the openings the jingles sit in
    var s = n / def.jingles * Math.PI * 2;
    g.lineCap = 'round'; g.lineWidth = 0.085; g.strokeStyle = 'rgba(255,214,160,.28)'; g.beginPath(); g.arc(0, 0.006, 0.87, s - 0.17, s + 0.17); g.stroke();
    g.lineWidth = 0.078; g.strokeStyle = '#170d06'; g.beginPath(); g.arc(0, 0, 0.87, s - 0.17, s + 0.17); g.stroke();
  }
  return { base: base, lit: lit, disc: def.jingles ? paintJingle(Math.round(px * 0.1)) : null, px: px };
}
function shine(g, r, inner, outer) { var s = g.createRadialGradient(-r * 0.4, -r * 0.5, r * 0.05, 0, 0, r); s.addColorStop(0, inner); s.addColorStop(1, outer); return s; }
function dot(g, r, fill) { g.beginPath(); g.arc(0, 0, r, 0, 7); g.fillStyle = fill; g.fill(); }
function bolt(g, a, at) {
  g.save(); g.translate(Math.cos(a) * at, Math.sin(a) * at);
  g.save(); g.translate(0.006, 0.009); dot(g, 0.037, 'rgba(0,0,0,.45)'); g.restore();
  dot(g, 0.034, shine(g, 0.034, '#f7f9fb', '#6a727c')); dot(g, 0.027, shine(g, 0.027, '#aab2bb', '#878f99'));
  g.rotate(a * 3); g.beginPath(); for (var i = 0; i < 6; i++) g.lineTo(Math.cos(i * Math.PI / 3) * 0.017, Math.sin(i * Math.PI / 3) * 0.017); g.closePath(); g.fillStyle = '#14171b'; g.fill();
  g.restore();
}
function tack(g, a, at) { g.save(); g.translate(Math.cos(a) * at, Math.sin(a) * at); g.save(); g.translate(0.003, 0.004); dot(g, 0.012, 'rgba(0,0,0,.5)'); g.restore(); dot(g, 0.011, shine(g, 0.011, '#ffe9b0', '#7c5a22')); g.restore(); }
function paintJingle(d) {
  var c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = d; g.translate(d / 2, d / 2); g.scale(d / 2, d / 2);
  dot(g, 0.98, shine(g, 0.98, '#fff0bd', '#8a6420'));
  if (g.createConicGradient) { var k = g.createConicGradient(0.6, 0, 0); [0, 0.25, 0.5, 0.75, 1].forEach(function (s, i) { k.addColorStop(s, i % 2 ? 'rgba(80,48,8,.45)' : 'rgba(255,246,206,.55)'); }); dot(g, 0.94, k); }
  g.lineWidth = 0.02; g.strokeStyle = 'rgba(70,42,8,.35)'; [0.86, 0.74, 0.62, 0.5].forEach(function (r) { g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); });
  dot(g, 0.34, shine(g, 0.34, '#ffeeb4', '#94692a')); dot(g, 0.1, '#2a1a08');
  return c;
}

// ---------- drawing ----------
function stgSize() {
  if (!stg) return;
  var w = stgBox.clientWidth, h = stgBox.clientHeight, k = Math.min(2, window.devicePixelRatio || 1);
  if (!w || !h) return;
  var D = Math.min(w * 0.97, h * (w > h ? stg.def.zoom : 0.97));
  stg.w = w; stg.h = h; stg.k = k; stg.cx = w / 2; stg.cy = h / 2; stg.R = D / 2;
  [stgCv, stgTmp].forEach(function (c) { c.width = Math.round(w * k); c.height = Math.round(h * k); });
  var px = Math.min(1400, Math.ceil(D * k / 100) * 100), art = stgArt[stg.sim]; // painted once per size, then kept
  if (!art || art.px < px * 0.8) art = stgArt[stg.sim] = paintDrum(stg.sim, px);
  stg.art = art; stgLabels(); stgDraw();
}
function stgLabels() {
  Array.prototype.forEach.call($('stageNames').children, function (l, i) {
    var z = SIMS[stg.sim].zones[i], x = 0, y = 0;
    if (z.r[0] > 0) { var m = stgMiddle(z) * stg.R; if (z.side) x = z.side * m; else if (stg.w > stg.h) x = m; else y = -m; }
    l.style.left = stg.cx + x + 'px'; l.style.top = stg.cy + y + 'px';
  });
}
function stgBounds(z) { // the zone's inner and outer edge as shares of the whole drum
  var rim = stg.def.rim;
  if (stg.def.jingles) return z.r[0] > 0 ? [rim, 1] : [0, rim];
  return [z.r[0] * rim, z.r[1] * rim];
}
function stgMiddle(z) { var b = stgBounds(z); return (b[0] + b[1]) / 2; }
function stgDraw() {
  if (!stg) return;
  stg.raf = 0;
  var s = stg, g = stgG, now = performance.now(), R = s.R, calm = stgCalm && stgCalm.matches;
  s.fx = s.fx.filter(function (f) { return now - f.t < f.life; });
  var push = 0, shake = 0;
  s.fx.forEach(function (f) { var a = (now - f.t) / f.life; f.a = a; if (f.jingle) shake = Math.max(shake, f.v * (1 - a)); else push = Math.max(push, f.v * Math.pow(1 - a, 3)); });
  g.setTransform(s.k, 0, 0, s.k, 0, 0);
  var bg = g.createRadialGradient(s.cx, s.cy, R * 0.5, s.cx, s.cy, Math.max(s.w, s.h) * 0.8); bg.addColorStop(0, '#2b211b'); bg.addColorStop(1, '#090706');
  g.fillStyle = bg; g.fillRect(0, 0, s.w, s.h);
  g.save(); g.translate(s.cx, s.cy);
  if (!calm && push) g.scale(1 - push * 0.006, 1 - push * 0.006); // the drum gives a little under the hand
  g.drawImage(s.art.base, -R, -R, R * 2, R * 2);
  if (s.fx.length) stgGlow(calm);
  if (s.art.disc) for (var i = 0; i < s.def.jingles; i++) {
    var a = i / s.def.jingles * Math.PI * 2, j = calm ? 0 : shake * R * 0.014, r = R * 0.1;
    g.save(); g.translate(Math.cos(a) * R * 0.87 + (Math.random() - 0.5) * j, Math.sin(a) * R * 0.87 + (Math.random() - 0.5) * j);
    g.fillStyle = 'rgba(0,0,0,.4)'; g.beginPath(); g.arc(R * 0.008, R * 0.014, r, 0, 7); g.fill();
    if (shake) g.rotate(calm ? 0 : (Math.random() - 0.5) * shake * 0.5);
    g.drawImage(s.art.disc, -r, -r, r * 2, r * 2);
    if (shake) { g.globalCompositeOperation = 'lighter'; g.fillStyle = 'rgba(255,220,130,' + 0.28 * shake + ')'; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); }
    g.restore();
  }
  g.restore();
  if (s.fx.length) s.raf = requestAnimationFrame(stgDraw);
}
function stgGlow(calm) { // light that opens under the finger and runs out over the skin
  var s = stg, R = s.R, t = stgTmp.getContext('2d'), rim = s.def.rim * R, any = false;
  t.setTransform(1, 0, 0, 1, 0, 0); t.globalCompositeOperation = 'source-over'; t.clearRect(0, 0, stgTmp.width, stgTmp.height);
  t.setTransform(s.k, 0, 0, s.k, s.cx * s.k, s.cy * s.k);
  s.fx.forEach(function (f) {
    if (f.jingle) return;
    any = true;
    var x = f.x * R, y = f.y * R, out = calm ? 0.45 : 0.28 + f.a * 1.1, al = f.v * Math.pow(1 - f.a, 1.6), gr = t.createRadialGradient(x, y, 0, x, y, out * R);
    gr.addColorStop(0, 'rgba(255,255,255,' + al * (calm ? 1 : Math.max(0, 1 - f.a * 2.2)) + ')');
    if (!calm) { gr.addColorStop(0.62, 'rgba(255,255,255,' + al * 0.4 + ')'); gr.addColorStop(0.82, 'rgba(255,255,255,' + al * 0.75 + ')'); }
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    t.fillStyle = gr; t.beginPath(); t.arc(0, 0, rim, 0, 7); t.fill();
  });
  if (!any) return;
  t.globalCompositeOperation = 'source-in'; t.drawImage(s.art.lit, -R, -R, R * 2, R * 2);
  stgG.drawImage(stgTmp, -s.cx, -s.cy, s.w, s.h);
}
function stgFx(x, y, v, jingle) {
  stg.fx.push({ x: x, y: y, v: Math.min(1, 0.35 + v * 0.65), t: performance.now(), life: jingle ? 380 : 520, jingle: jingle });
  if (stg.fx.length > 14) stg.fx.shift();
  if (!stg.raf) stg.raf = requestAnimationFrame(stgDraw);
}
function stageFlash(id) { // a stroke played by the rhythm, the keyboard or a roll
  if (!stg || stg.mine) return;
  SIMS[stg.sim].zones.forEach(function (z) {
    if (z.id !== id) return;
    var m = z.r[0] > 0 ? stgMiddle(z) : 0;
    stgFx(z.side ? z.side * m : 0, z.side ? 0 : -m, 0.45, stg.def.jingles && z.r[0] > 0);
  });
}

// ---------- playing ----------
// Screens report how hard a finger presses in different ways, or not at all, so each reading is compared with those seen so far.
var stgSeen = {};
function stgScale(kind, x, spread) {
  var s = stgSeen[kind] = stgSeen[kind] || { lo: x, hi: x };
  s.lo = Math.min(s.lo, x); s.hi = Math.max(s.hi, x);
  return s.hi - s.lo < spread ? null : (x - s.lo) / (s.hi - s.lo);
}
function stgVel(e) {
  var base = touchVel(), n = null;
  if (e.pointerType === 'mouse') return base;
  if (e.pressure > 0 && e.pressure !== 0.5) n = stgScale('press', e.pressure, 0.12);
  if (n == null && e.width > 1) n = stgScale('size', Math.max(e.width, e.height), 8);
  return n == null ? base : Math.min(1, base * (0.55 + 0.6 * n));
}
// Which strokes a touch plays, and how much of each: [[zone, share], ...], loudest first. x and y are shares of the drum's radius.
function stgMix(x, y) {
  var d = Math.sqrt(x * x + y * y), side = x < 0 ? -1 : 1, zs = SIMS[stg.sim].zones.filter(function (z) { return !z.side || z.side === side; }).sort(function (a, b) { return a.r[0] - b.r[0]; });
  if (d > 1.12) return [];
  if (stg.def.jingles) return d >= stg.def.rim ? [[zs[1], 1]] : d > stg.def.rim * 0.55 ? [[zs[0], 1], [zs[1], 0.3 * ramp(0.55, 1, d / stg.def.rim)]] : [[zs[0], 1]]; // near the frame, the skin rattles the jingles too
  d /= stg.def.rim;
  var i = 0, b = stg.def.blend;
  while (i < b.length && d >= b[i][1]) i++;
  if (i === b.length || d <= b[i][0]) return [[zs[i], 1]];
  var w = ramp(b[i][0], b[i][1], d), m = [[zs[i], Math.cos(w * Math.PI / 2)], [zs[i + 1], Math.sin(w * Math.PI / 2)]];
  return w > 0.5 ? m.reverse() : m;
}
function stgHit(e) {
  var x = (e.clientX - stg.cx) / stg.R, y = (e.clientY - stg.cy) / stg.R, mix = stgMix(x, y);
  if (!mix.length) return;
  ensureAudio();
  var v = stgVel(e), t = ctx.currentTime, d = Math.min(1, Math.sqrt(x * x + y * y)), z = mix[0][0], lo = ctx.createBiquadFilter(), hi = ctx.createBiquadFilter();
  lo.type = 'lowshelf'; lo.frequency.value = 220; lo.gain.value = 2 - 7 * d; // thinner and brighter towards the edge
  hi.type = 'highshelf'; hi.frequency.value = 2200; hi.gain.value = -4 + 9 * d;
  lo.connect(hi); hi.connect(drumBus);
  drumDest = lo;
  mix.forEach(function (m) { if (m[1] > 0.05) playStroke(m[0].id, t, Math.pow(state.levels[m[0].id] / 100, 2) * 1.2 * v * m[1], v < 0.45); });
  drumDest = null;
  stg.mine = true; flash(z.id); stg.mine = false;
  record(z.id);
  stgFx(x, y, v, stg.def.jingles && d >= stg.def.rim);
  if (z.hold) holdTimers['s' + e.pointerId] = setTimeout(function () { holdStart('s' + e.pointerId, z.hold); }, 300);
}
stgCv.addEventListener('pointerdown', function (e) {
  if (!stg || (e.pointerType === 'mouse' && e.button)) return;
  e.preventDefault(); stgHit(e);
  try { stgCv.setPointerCapture(e.pointerId); } catch (x) {}
});
['pointerup', 'pointercancel'].forEach(function (ev) { stgCv.addEventListener(ev, function (e) { holdStop('s' + e.pointerId); }); });
stgBox.addEventListener('touchstart', function (e) { if (e.target === stgCv) e.preventDefault(); }, { passive: false }); // no zoom, no text selection
stgBox.addEventListener('contextmenu', function (e) { e.preventDefault(); });

// ---------- opening and closing ----------
function stageOpen() {
  if (stg || !STAGES[state.perc]) return;
  ensureAudio();
  holdsClear();
  stg = { sim: state.perc, def: STAGES[state.perc], fx: [], back: document.activeElement };
  stgBox.hidden = false; stgBox.setAttribute('aria-label', SIMS[stg.sim].name + ', full screen');
  document.documentElement.classList.add('staged');
  $('stageNames').textContent = '';
  SIMS[stg.sim].zones.forEach(function (z) { var l = labelEl(z); $('stageNames').appendChild(l); addZoneEl(z, l); }); // they light up with the rhythm like the page's own
  stgNames();
  $('stageExit').focus({ preventScroll: true });
  var full = stgBox.requestFullscreen || stgBox.webkitRequestFullscreen;
  if (full) try {
    var p = full.call(stgBox, { navigationUI: 'hide' });
    if (p && p.then) p.then(function () { // turn a phone or tablet sideways, where the system allows it
      if (matchMedia('(pointer: coarse)').matches && screen.orientation && screen.orientation.lock) return screen.orientation.lock('landscape');
    }).catch(function () {});
  } catch (e) {}
  stgAwake();
  setTimeout(stgSize, 30); // show the dark stage first: painting the head takes a moment
}
function stageClose() {
  if (!stg) return;
  var back = stg.back;
  cancelAnimationFrame(stg.raf); if (stg.wake) stg.wake.release().catch(function () {});
  stg = null; holdsClear(); stgBox.hidden = true; document.documentElement.classList.remove('staged');
  if (stgFull()) { var x = document.exitFullscreen || document.webkitExitFullscreen, p = x.call(document); if (p && p.catch) p.catch(function () {}); }
  renderSim();
  setTimeout(function () { if (back && back.focus && !stg) back.focus({ preventScroll: true }); }, 80); // once the browser has left full screen
}
function stgFull() { return document.fullscreenElement || document.webkitFullscreenElement; }
function stgAwake() { // keep the screen on while playing
  if (!navigator.wakeLock) return;
  navigator.wakeLock.request('screen').then(function (w) { if (stg) stg.wake = w; else w.release(); }).catch(function () {});
}
function stgNames() { $('stageNames').hidden = !state.stageNames; $('stageLearn').setAttribute('aria-pressed', !!state.stageNames); $('stageLearn').classList.toggle('sel', !!state.stageNames); }
var stgWasFull = false;
['fullscreenchange', 'webkitfullscreenchange'].forEach(function (ev) {
  document.addEventListener(ev, function () { var f = !!stgFull(); if (stgWasFull && !f) stageClose(); stgWasFull = f; }); // Esc, or the system's own way out
});
document.addEventListener('visibilitychange', function () { if (stg && !document.hidden) stgAwake(); });
if (window.ResizeObserver) new ResizeObserver(function () { if (stg && stg.art && (stg.w !== stgBox.clientWidth || stg.h !== stgBox.clientHeight)) stgSize(); }).observe(stgBox);
else window.addEventListener('resize', stgSize);
window.addEventListener('keydown', function (e) { if (stg && e.key === 'Escape') { e.preventDefault(); stageClose(); } });
$('stageOpen').addEventListener('click', stageOpen); $('fStage').addEventListener('click', stageOpen);
$('stageExit').addEventListener('click', stageClose);
$('stageLearn').addEventListener('click', function () { state.stageNames = !state.stageNames; stgNames(); save(); });
