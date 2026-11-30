// Bendir & Raï — Singing effects: pitch correction that follows the maqam (the "autotune" sound of modern raï).
// Part of one app split over several files: they share one scope and load in order (see index.html).
'use strict';

// Finds the pitch of a voice every few milliseconds (the YIN method, on a lighter copy of the sound).
// Returns one value per hop: the frequency in Hz, or 0 where nothing is sung (breaths, consonants, silence).
function detectPitch(x, sr, fmin) { // fmin: lowest pitch to look for (70 Hz unless given)
  var D = Math.max(1, Math.round(sr / 11025)), sr2 = sr / D, n2 = Math.floor(x.length / D), y = new Float32Array(n2), i, j;
  for (i = 0; i < n2; i++) { var a = 0; for (j = 0; j < D; j++) a += x[i * D + j]; y[i] = a / D; }
  var W = 512, H = 128, tmin = Math.floor(sr2 / 1000), tmax = Math.min(W - 1, Math.ceil(sr2 / (fmin || 70))), frames = Math.max(0, Math.floor((n2 - W - tmax) / H) + 1);
  var f0 = new Float32Array(frames), d = new Float32Array(tmax + 1), peak = 1e-9;
  for (i = 0; i < n2; i++) peak = Math.max(peak, Math.abs(y[i]));
  for (var f = 0; f < frames; f++) {
    var o = f * H, rms = 0;
    for (i = 0; i < W; i++) rms += y[o + i] * y[o + i];
    rms = Math.sqrt(rms / W);
    if (rms < peak * 0.02) { f0[f] = 0; continue; } // too quiet to be singing
    var sum = 0; d[0] = 1;
    for (var tau = 1; tau <= tmax; tau++) {
      var s = 0; for (i = 0; i < W; i++) { var df = y[o + i] - y[o + i + tau]; s += df * df; }
      sum += s; d[tau] = s * tau / (sum || 1);
    }
    var best = -1;
    for (tau = tmin; tau < tmax; tau++) if (d[tau] < 0.15) { while (tau + 1 < tmax && d[tau + 1] < d[tau]) tau++; best = tau; break; }
    if (best < 0) { f0[f] = 0; continue; }
    var a1 = d[best - 1], b1 = d[best], c1 = d[best + 1], den = a1 + c1 - 2 * b1, shift = den ? (a1 - c1) / (2 * den) : 0; // finer than one sample
    f0[f] = sr2 / (best + shift);
  }
  for (f = 1; f + 1 < frames; f++) { // remove single-frame jumps (octave errors)
    var p = f0[f - 1], q = f0[f + 1], v = f0[f];
    if (p && q && v && Math.abs(Math.log2(v / p)) > 0.4 && Math.abs(Math.log2(v / q)) > 0.4) f0[f] = (p + q) / 2;
  }
  return { f0: f0, hop: H * D };
}

// Moves the voice toward the nearest note of the maqam. amount 0..100: low values only pull gently
// and slowly (natural); 100 snaps instantly, the robotic raï sound. Returns a new Float32Array.
function correctPitch(x, sr, amount, root, steps) {
  var pt = detectPitch(x, sr), f0 = pt.f0, hop = pt.hop, frames = f0.length;
  var strength = Math.min(1, amount / 100), tau = (1 - strength) * 0.25, alpha = tau > 0 ? 1 - Math.exp(-hop / sr / tau) : 1;
  var ratio = new Float32Array(frames), corr = 0;
  for (var f = 0; f < frames; f++) {
    if (!f0[f]) { ratio[f] = 1; continue; }
    var m = 69 + 12 * Math.log2(f0[f] / 440), best = null;
    for (var k = 0; k < steps.length; k++) { // nearest maqam note, in any octave (quarter tones included)
      var pc = root + steps[k], c = pc + 12 * Math.round((m - pc) / 12);
      if (best === null || Math.abs(c - m) < Math.abs(best - m)) best = c;
    }
    var want = (best - m) * (strength >= 0.99 ? 1 : 0.5 + strength / 2);
    corr += (want - corr) * alpha;
    ratio[f] = Math.pow(2, corr / 12);
  }
  // Resynthesis by overlapping short slices one period apart (TD-PSOLA): the pitch changes, the timbre stays.
  var n = x.length, y = new Float32Array(n), wsum = new Float32Array(n);
  var periodAt = function (pos) { var fr = Math.min(frames - 1, Math.max(0, Math.floor(pos / hop))); return f0[fr] ? sr / f0[fr] : 0; };
  var ratioAt = function (pos) { var fr = Math.min(frames - 1, Math.max(0, Math.floor(pos / hop))); return ratio[fr] || 1; };
  // Analysis marks: one per period, always on the same point of the cycle (the highest point of a smoothed
  // copy, so buzzy harmonics cannot make it jump between the top and the bottom of the wave).
  var sm = new Float32Array(n), lp = 0, k1 = 1 - Math.exp(-2 * Math.PI * 900 / sr), i;
  for (i = 0; i < n; i++) { lp += (x[i] - lp) * k1; sm[i] = lp; }
  var marks = [], pos = 0;
  while (pos < n) {
    var P = periodAt(pos);
    if (!P) { marks.push({ at: pos, P: Math.round(sr * 0.01) }); pos += Math.round(sr * 0.01); continue; }
    var lo = Math.max(0, Math.floor(pos - P / 3)), hi = Math.min(n - 1, Math.floor(pos + P / 3)), at = pos, mx = -Infinity;
    for (i = lo; i <= hi; i++) if (sm[i] > mx) { mx = sm[i]; at = i; }
    marks.push({ at: at, P: Math.round(P) });
    pos = Math.max(at + 1, Math.round(at + P));
  }
  var mi = 0, ts = 0;
  while (ts < n) {
    while (mi + 1 < marks.length && Math.abs(marks[mi + 1].at - ts) <= Math.abs(marks[mi].at - ts)) mi++;
    var mk = marks[mi], Pa = mk.P, r = periodAt(mk.at) ? ratioAt(mk.at) : 1, Ps = Math.max(8, Pa / r);
    for (var j = -Pa; j < Pa; j++) { // a two-period slice, faded at both ends
      var src = mk.at + j, dst = Math.round(ts) + j;
      if (src < 0 || src >= n || dst < 0 || dst >= n) continue;
      var w = 0.5 + 0.5 * Math.cos(Math.PI * j / Pa);
      y[dst] += x[src] * w; wsum[dst] += w;
    }
    ts += Ps;
  }
  for (i = 0; i < n; i++) y[i] = wsum[i] > 0.05 ? y[i] / wsum[i] : y[i];
  return y;
}
if (typeof module !== 'undefined') module.exports = { detectPitch: detectPitch, correctPitch: correctPitch };
