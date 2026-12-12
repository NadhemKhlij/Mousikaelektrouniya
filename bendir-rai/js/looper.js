// Bendir & Raï — The Loop recorder page: record a live instrument through a microphone or an audio interface
// in a loop that repeats like a loop pedal. While overdubbing, every time round becomes a new layer, so Undo
// takes back exactly the last pass.
// Part of one app split over several files: they share one scope and load in order (see index.html).
'use strict';

// ---------- settings (saved with the rest of the app) ----------
var LP_DEF = { mode: 'bars', bpm: 90, beats: 4, bars: 2, countIn: true, click: true, rhythm: '', after: 'overdub', mon: false, boost: 0, chan: 'mix', dev: '', len: 0, n: 0 };
function LP() {
  if (!state.loop) state.loop = {};
  var L = state.loop;
  Object.keys(LP_DEF).forEach(function (k) { if (L[k] == null) L[k] = LP_DEF[k]; });
  if (!Array.isArray(L.layers)) L.layers = [];
  return L; // L.lat (ms) is only there once it has been measured or set by hand; otherwise it is estimated
}

// ---------- what is going on right now (not saved) ----------
var lp = {
  input: null, bufs: {}, srcs: {}, gains: {}, bus: null,
  running: false, phase: 'idle', t0: 0, len: 0, bd: 0.5, beatN: 0, stepN: 0, timer: null,
  takes: [], take: null, undo: [], redo: [], cal: null, loaded: false,
  peak: -90, hold: -90, holdT: 0, clipT: 0, quietSince: 0
};
function lpLenS() { return Math.max(1, Math.round(lp.len * ctx.sampleRate)); }
function lpAutoLat() {
  var out = ctx ? (ctx.outputLatency || ctx.baseLatency || 0) : 0.02;
  var inp = lp.input && lp.input.set && lp.input.set.latency ? lp.input.set.latency : 0.01;
  return out + inp;
}
function lpLat() { var L = LP(); return L.lat != null ? L.lat / 1000 : lpAutoLat(); }
function lpPos() { return lp.running && lp.len ? ((((ctx.currentTime - lp.t0) % lp.len) + lp.len) % lp.len) : 0; }

// ---------- the input: microphone or audio interface ----------
function lpConnect() {
  if (lp.input) return Promise.resolve(lp.input);
  if (lp.connecting) return lp.connecting;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.reject(Object.assign(new Error('nomic'), { name: 'NoMic' }));
  ensureAudio();
  var L = LP(), a = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 2 } };
  if (L.dev) a.deviceId = { exact: L.dev };
  $('lpInHint').textContent = 'Allow the microphone when your browser asks.';
  lp.connecting = navigator.mediaDevices.getUserMedia({ audio: a }).catch(function (e) {
    if (!L.dev) throw e; // the saved input is gone (unplugged): fall back to the default one
    L.dev = ''; delete a.deviceId; return navigator.mediaDevices.getUserMedia({ audio: a });
  }).then(function (stream) {
    if (state.page !== 'looper') { stream.getTracks().forEach(function (t) { t.stop(); }); throw Object.assign(new Error('left'), { name: 'Left' }); }
    var track = stream.getAudioTracks()[0], set = track.getSettings ? track.getSettings() : {};
    var inp = { stream: stream, set: set, src: ctx.createMediaStreamSource(stream) };
    inp.chans = set.channelCount || inp.src.channelCount || 1;
    inp.split = ctx.createChannelSplitter(2);
    inp.pick = ctx.createGain(); inp.pick.channelCount = 1; inp.pick.channelCountMode = 'explicit'; inp.pick.channelInterpretation = 'speakers';
    inp.boost = ctx.createGain();
    inp.an = ctx.createAnalyser(); inp.an.fftSize = 2048; inp.buf = new Float32Array(inp.an.fftSize);
    inp.mon = ctx.createGain(); inp.mon.gain.value = 0;
    inp.sink = ctx.createGain(); inp.sink.gain.value = 0; inp.sink.connect(ctx.destination);
    inp.pick.connect(inp.boost); inp.boost.connect(inp.an); inp.an.connect(inp.sink); inp.boost.connect(inp.mon); inp.mon.connect(master);
    track.addEventListener('ended', function () { if (lp.input === inp) { lpDisconnect(); $('lpInHint').textContent = 'The input was disconnected. Plug it back in and press Connect.'; } });
    return recNode(lpChunk).then(function (node) {
      inp.node = node; inp.boost.connect(node); node.connect(inp.sink);
      lp.input = inp; lpWire(); lpApplyInput(); lp.quietSince = ctx.currentTime;
      $('lpInHint').textContent = 'Connected: ' + (track.label || 'microphone') + '. Play a few notes and watch the level.';
      lpDevices(); lpRender();
      return inp;
    });
  });
  lp.connecting.then(function () { lp.connecting = null; }, function (e) { lp.connecting = null; lpMicError(e); });
  return lp.connecting;
}
function lpMicError(e) {
  var n = e && e.name;
  $('lpInHint').textContent = n === 'NotAllowedError' ? 'The microphone is blocked. Allow it for this site (usually the icon at the left of the address bar), then press Connect again.'
    : n === 'NotFoundError' ? 'No microphone or audio interface was found. Plug one in, then press Connect.'
    : n === 'NotReadableError' ? 'Another app is using the microphone. Close it, then press Connect again.'
    : n === 'Left' ? '' : 'The microphone cannot be used here. Open the app on its own site (nadhemkhlij.github.io) in Chrome, Edge, Firefox or Safari.';
}
function lpDisconnect() {
  var inp = lp.input; if (!inp) return;
  lp.input = null;
  lp.takes.forEach(lpFinish); lp.takes = []; lp.take = null;
  try { inp.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
  [inp.src, inp.split, inp.pick, inp.boost, inp.an, inp.mon, inp.node, inp.sink].forEach(function (n) { try { n.disconnect(); } catch (e) {} });
  lpRender();
}
function lpWire() { // which channel of the interface goes into the recording
  var inp = lp.input; if (!inp) return;
  try { inp.src.disconnect(); inp.split.disconnect(); } catch (e) {}
  var ch = LP().chan;
  if (inp.chans < 2 || ch === 'mix') inp.src.connect(inp.pick);
  else { inp.src.connect(inp.split); inp.split.connect(inp.pick, ch === '2' ? 1 : 0); }
}
function lpApplyInput() {
  var inp = lp.input, L = LP(); if (!inp) return;
  var t = ctx.currentTime;
  inp.boost.gain.setTargetAtTime(Math.pow(10, L.boost / 20), t, 0.02);
  inp.mon.gain.setTargetAtTime(L.mon ? 1 : 0, t, 0.02);
}
function lpDevices() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
  navigator.mediaDevices.enumerateDevices().then(function (list) {
    var sel = $('lpDev'), L = LP(), cur = lp.input && lp.input.set.deviceId;
    sel.textContent = '';
    var o = el('option', '', "The browser's default microphone"); o.value = ''; sel.appendChild(o);
    list.filter(function (d) { return d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications'; }).forEach(function (d, i) {
      var x = el('option', '', d.label || 'Input ' + (i + 1)); x.value = d.deviceId; sel.appendChild(x);
    });
    sel.value = L.dev && Array.prototype.some.call(sel.options, function (x) { return x.value === L.dev; }) ? L.dev : '';
    if (!L.dev && cur) sel.title = 'Using ' + ((lp.input.stream.getAudioTracks()[0] || {}).label || 'the default input');
  }).catch(function () {});
}
if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', function () { if (state.page === 'looper') lpDevices(); });

// ---------- recording: every piece of sound lands at its exact place in the loop ----------
// A piece heard at time t was played lat seconds earlier (the player hears the loop late, and the
// microphone hears the player late), so it belongs at loop time t - lat - t0.
function lpChunk(data, t) {
  if (lp.cal) lp.cal.chunks.push({ t: t, d: data });
  if (!lp.takes.length) return;
  var p0 = Math.round((t - lpLat() - lp.t0) * ctx.sampleRate);
  lp.takes.slice().forEach(function (tk) { if (tk.raw) tk.raw.push({ p0: p0, d: data }); else lpWrite(tk, p0, data); });
}
function lpWrite(tk, p0, data) {
  var sr = ctx.sampleRate, n = lpLenS(), from = Math.round(tk.from * sr), to = tk.to == null ? Infinity : Math.round(tk.to * sr);
  for (var i = 0; i < data.length; i++) {
    var p = p0 + i; if (p < from) continue;
    if (p >= to) { lpDone(tk); return; }
    var k = Math.floor(p / n);
    if (tk.pass !== k) { lpFinish(tk); tk.pass = k; tk.buf = new Float32Array(n); tk.lo = n; tk.hi = -1; }
    var j = p - k * n; tk.buf[j] = data[i]; if (j < tk.lo) tk.lo = j; if (j > tk.hi) tk.hi = j;
  }
}
function lpDone(tk) { lpFinish(tk); lp.takes = lp.takes.filter(function (x) { return x !== tk; }); if (lp.take === tk) lp.take = null; }
function lpFinish(tk) { // one pass of a take becomes a layer
  var b = tk.buf; if (!b) return; tk.buf = null;
  var sr = ctx.sampleRate, n = b.length, lo = tk.lo, hi = tk.hi;
  if (hi - lo < sr * 0.15) return; // a stray moment, not a take
  var f = Math.min(Math.round(sr * 0.006), Math.floor((hi - lo) / 4)), i;
  if (lo > 0) for (i = 0; i < f; i++) b[lo + i] *= i / f; // no click where you punched in or out
  if (hi < n - 1) for (i = 0; i < f; i++) b[hi - i] *= i / f;
  var peak = 0; for (i = lo; i <= hi; i++) peak = Math.max(peak, Math.abs(b[i]));
  if (peak < 0.001) { lpSay('That pass was silent, so it was not kept. Check the input level.'); return; }
  lpAddLayer(b, sr);
}
function lpAddLayer(data, sr) {
  var L = LP(), key = 'loop-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  var buf = new AudioBuffer({ length: data.length, sampleRate: sr, numberOfChannels: 1 }); buf.getChannelData(0).set(data);
  lp.bufs[key] = buf;
  L.n += 1;
  var layer = { key: key, name: 'Layer ' + L.n, vol: 100, mute: false };
  L.layers.push(layer); L.len = lp.len;
  lp.undo.push({ type: 'add', layer: layer }); lp.redo = [];
  var i16 = new Int16Array(data.length);
  for (var i = 0; i < data.length; i++) i16[i] = Math.max(-32768, Math.min(32767, Math.round(data[i] * 32767)));
  audioPut(key, { sr: sr, pcm: i16.buffer }).then(function (kept) { if (!kept) lpSay('This browser cannot keep recordings (a private window?), so the loop is lost when the page closes. Download it to keep it.'); save(); });
  lpSource(layer);
  lpRenderLayers(); lpRender(); save();
}

// ---------- playing the loop ----------
function lpBus() { if (!lp.bus || lp.bus.context !== ctx) { lp.bus = ctx.createGain(); lp.bus.connect(master); lp.gains = {}; } return lp.bus; }
function lpGain(l) {
  var g = lp.gains[l.key]; if (!g) { g = lp.gains[l.key] = ctx.createGain(); g.connect(lpBus()); }
  g.gain.setTargetAtTime(l.mute ? 0 : Math.pow(l.vol / 100, 2), ctx.currentTime, 0.015);
  return g;
}
function lpSource(l) {
  lpStopSource(l.key);
  var b = lp.bufs[l.key]; if (!b || !lp.running || !lp.len) return;
  var now = ctx.currentTime, when = Math.max(now + 0.01, lp.t0), off = (((when - lp.t0) % lp.len) + lp.len) % lp.len;
  var s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.connect(lpGain(l));
  s.start(when, Math.min(off, b.duration - 0.001)); lp.srcs[l.key] = s;
}
function lpStopSource(key) { var s = lp.srcs[key]; if (s) { try { s.stop(); } catch (e) {} delete lp.srcs[key]; } }
function lpLoadLayers() { // recordings kept in this browser from an earlier visit
  if (lp.loaded) return Promise.resolve(); lp.loaded = true;
  var L = LP();
  return Promise.all(L.layers.map(function (l) {
    if (lp.bufs[l.key]) return null;
    return audioGet(l.key).then(function (v) { if (v && v.pcm) lp.bufs[l.key] = pcmToBuffer(v); });
  })).then(function () {
    var lost = L.layers.filter(function (l) { return !lp.bufs[l.key]; }).length;
    L.layers = L.layers.filter(function (l) { return lp.bufs[l.key]; });
    if (!L.layers.length) L.len = 0;
    lp.len = L.len;
    if (lost) lpSay(lost + (lost === 1 ? ' layer was' : ' layers were') + ' not kept by this browser.');
    lpRenderLayers(); lpRender();
  });
}

// ---------- the transport ----------
function lpBegin(rec) { // start the loop from its beginning, recording or not
  var L = LP();
  lp.takes.forEach(lpFinish); lp.takes = []; lp.take = null;
  lpHalt();
  var now = ctx.currentTime;
  lp.bd = 60 / L.bpm; lp.running = true; lp.beatN = 0; lp.stepN = 0;
  if (!L.layers.length) L.n = 0; // a new loop numbers its layers from 1 again
  if (!L.layers.length && L.mode === 'free') { // the loop is as long as you play before pressing again
    lp.t0 = now; lp.len = 0; lp.phase = 'rec';
    lp.take = { raw: [] }; lp.takes = [lp.take];
  } else {
    lp.len = L.layers.length ? L.len : L.bars * L.beats * lp.bd;
    var count = rec && L.countIn && L.mode === 'bars' ? L.beats : 0;
    lp.t0 = now + 0.12 + count * lp.bd; lp.beatN = -count;
    lp.phase = !rec ? 'play' : count ? 'count' : L.layers.length ? 'dub' : 'rec';
    if (rec) { lp.take = { from: 0, to: !L.layers.length && L.after === 'play' ? lp.len : null }; lp.takes = [lp.take]; }
    L.layers.forEach(lpSource);
  }
  lp.timer = setInterval(lpTick, 25); lpTick();
  lpRender();
}
function lpHalt() {
  clearInterval(lp.timer); lp.timer = null;
  Object.keys(lp.srcs).forEach(lpStopSource);
  lp.running = false; lp.phase = 'idle';
}
function lpStop() {
  if (lp.take && lp.take.raw) lpCloseFree(); // stopping the first free take still keeps it
  if (lp.take) { lp.take.to = ctx.currentTime - lp.t0 + 0.04; lp.take = null; } // the rest arrives in a moment
  lpHalt(); lpRender();
}
function lpCloseFree() { // the second press sets the length of a free loop
  var L = LP(), tk = lp.take, now = ctx.currentTime;
  lp.len = Math.max(0.5, now - lp.t0); L.len = lp.len;
  var nt = { from: 0, to: L.after === 'overdub' ? null : lp.len };
  lp.takes = [nt]; lp.take = nt.to == null ? nt : null;
  tk.raw.forEach(function (c) { if (lp.takes.indexOf(nt) >= 0) lpWrite(nt, c.p0, c.d); });
  lp.phase = L.after === 'overdub' ? 'dub' : 'play';
}
function lpMain() { // the big button (or Space, or a foot pedal)
  ensureAudio();
  lpConnect().then(function () {
    var now = ctx.currentTime;
    if (!lp.running) { lpBegin(true); return; }
    if (lp.phase === 'count') { lpStop(); return; } // cancel the count-in
    if (lp.take && lp.take.raw) { lpCloseFree(); lpTick(); lpRender(); return; }
    if (lp.phase === 'rec' || lp.phase === 'dub') { // punch out: keep playing
      if (lp.take) { lp.take.to = now - lp.t0 + 0.04; lp.take = null; }
      lp.phase = 'play'; lpRender(); return;
    }
    // punch in: a new layer starts here
    lp.take = { from: now - lp.t0 - 0.05, to: null }; lp.takes.push(lp.take);
    lp.phase = 'dub'; lpRender();
  }).catch(function () {});
}
function lpPlayStop() {
  ensureAudio();
  if (lp.running) { lpStop(); return; }
  if (!LP().layers.length) { lpSay('Record something first: press ● Record.'); return; }
  lpBegin(false);
}
function lpTick() {
  if (!lp.running) return;
  var L = LP(), now = ctx.currentTime, ahead = now + 0.12, was = lp.phase;
  if (lp.phase === 'count' && now >= lp.t0) lp.phase = L.layers.length ? 'dub' : 'rec';
  if (lp.phase === 'rec' && lp.len && now >= lp.t0 + lp.len) { lp.phase = L.after === 'overdub' ? 'dub' : 'play'; }
  if (lp.phase !== was) lpRender();
  if (L.mode === 'free' || !lp.len) return;
  while (lp.t0 + lp.beatN * lp.bd < ahead) {
    var t = lp.t0 + lp.beatN * lp.bd, b = ((lp.beatN % L.beats) + L.beats) % L.beats;
    if (t > now - 0.03 && (lp.beatN < 0 || L.click)) cClickAt(t, b === 0);
    lp.beatN++;
  }
  var R = L.beats === 4 && BEATS[L.rhythm];
  if (R) {
    var sd = 4 * lp.bd / R.steps;
    while (lp.t0 + lp.stepN * sd < ahead) {
      var s = lp.stepN % R.steps, t2 = lp.t0 + lp.stepN * sd;
      if (t2 > now - 0.03) Object.keys(R.d).forEach(function (id) { if (R.d[id][s] === 'x') hit(id, t2, 1); });
      lp.stepN++;
    }
  }
}

// ---------- undo, redo, clear, delete ----------
function lpDo(a, back) {
  var L = LP();
  if (a.type === 'add' || a.type === 'del') {
    var remove = (a.type === 'add') === back; // undoing an add, or redoing a delete, takes the layer away
    if (remove) { L.layers = L.layers.filter(function (l) { return l !== a.layer; }); lpStopSource(a.layer.key); }
    else { L.layers.splice(Math.min(a.index == null ? L.layers.length : a.index, L.layers.length), 0, a.layer); if (!lp.len) lp.len = a.len || L.len; L.len = lp.len; lpSource(a.layer); }
  } else if (a.type === 'clear') {
    if (back) { L.layers = a.layers.slice(); L.len = lp.len = a.len; L.layers.forEach(lpSource); }
    else { L.layers.forEach(function (l) { lpStopSource(l.key); }); L.layers = []; }
  }
  if (!L.layers.length) { if (lp.running) lpStop(); L.len = 0; lp.len = 0; }
  lpRenderLayers(); lpRender(); save();
}
function lpUndo() { if (lp.take && lp.take.raw) return; var a = lp.undo.pop(); if (!a) return; lp.redo.push(a); lpDo(a, true); }
function lpRedo() { var a = lp.redo.pop(); if (!a) return; lp.undo.push(a); lpDo(a, false); }
function lpClear() {
  var L = LP(); if (!L.layers.length) return;
  if (lp.running) lpStop();
  lp.takes = []; lp.take = null;
  var a = { type: 'clear', layers: L.layers.slice(), len: L.len };
  lp.undo.push(a); lp.redo = []; lpDo(a, false);
  lpSay('Loop cleared. Press Undo to bring it back.');
}
function lpDelete(l) {
  var L = LP(), a = { type: 'del', layer: l, index: L.layers.indexOf(l), len: L.len };
  lp.undo.push(a); lp.redo = []; lpDo(a, false);
}

// ---------- measuring the timing correction ----------
function lpCalibrate() {
  ensureAudio();
  lpConnect().then(function () {
    if (lp.running) lpStop();
    var L = LP(), mon = L.mon; L.mon = false; lpApplyInput();
    var start = ctx.currentTime + 0.6, gap = 0.4, n = 8, times = [];
    for (var i = 0; i < n; i++) {
      var t = start + i * gap, o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'square'; o.frequency.value = 1500; g.gain.setValueAtTime(0.5, t); g.gain.setValueAtTime(0, t + 0.008);
      o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.01); times.push(t);
    }
    lp.cal = { chunks: [] }; $('lpCal').disabled = true;
    $('lpCalHint').textContent = 'Measuring: keep quiet for 4 seconds…';
    setTimeout(function () {
      var cal = lp.cal; lp.cal = null; $('lpCal').disabled = false; L.mon = mon; lpApplyInput();
      var d = lpCalResult(cal.chunks, times);
      if (d == null) {
        $('lpCalHint').textContent = 'The clicks were not heard clearly, so nothing changed. Take off your headphones, turn the speakers up, hold the microphone near a speaker and try again.';
        return;
      }
      L.lat = Math.round(d * 1000); save(); lpRender();
      $('lpCalHint').textContent = 'Measured ' + L.lat + ' ms. Takes are now moved earlier by that much. Measure again if you change speakers, headphones or input.';
    }, (0.6 + n * gap + 0.7) * 1000);
  }).catch(function () {});
}
function lpCalResult(chunks, times) {
  if (!chunks.length) return null;
  var sr = ctx.sampleRate, total = 0; chunks.forEach(function (c) { total += c.d.length; });
  var all = new Float32Array(total), o = 0; chunks.forEach(function (c) { all.set(c.d, o); o += c.d.length; });
  var base = chunks[0].t, ds = [];
  times.forEach(function (T) {
    var a = Math.round((T - base) * sr), floor = 0, i;
    for (i = Math.max(0, a - Math.round(0.12 * sr)); i < a - Math.round(0.01 * sr) && i < total; i++) floor = Math.max(floor, Math.abs(all[i]));
    var thr = Math.max(0.02, floor * 4);
    for (i = Math.max(0, a); i < Math.min(total, a + Math.round(0.35 * sr)); i++) if (Math.abs(all[i]) > thr) { ds.push((i - a) / sr); break; }
  });
  if (ds.length < 4) return null;
  ds.sort(function (x, y) { return x - y; });
  var med = ds[Math.floor(ds.length / 2)], close = ds.filter(function (x) { return Math.abs(x - med) < 0.008; }).length;
  return close >= 4 ? med : null;
}

// ---------- saving: a WAV of the loop, or the layers into Compose ----------
function lpMix(times, only) {
  var L = LP(), layers = only ? [only] : L.layers.filter(function (l) { return !l.mute; });
  if (!layers.length) return null;
  var sr = lp.bufs[layers[0].key].sampleRate, n = Math.round(L.len * sr), out = new AudioBuffer({ length: n * times, sampleRate: sr, numberOfChannels: 2 });
  var d0 = out.getChannelData(0);
  layers.forEach(function (l) {
    var b = lp.bufs[l.key].getChannelData(0), g = only ? 1 : Math.pow(l.vol / 100, 2), m = Math.min(n, b.length);
    for (var r = 0; r < times; r++) for (var i = 0; i < m; i++) d0[r * n + i] += b[i] * g;
  });
  out.getChannelData(1).set(d0);
  return out;
}
function lpSave(buf, name) {
  var url = URL.createObjectURL(wavBlob(buf, 0)), a = document.createElement('a');
  a.href = url; a.download = name + '.wav'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
}
function lpDownload() {
  var L = LP(), times = +$('lpTimes').value, b = lpMix(times);
  if (!b) { lpSay(L.layers.length ? 'Every layer is muted.' : 'Record something first.'); return; }
  lpSave(b, 'loop-' + (L.mode === 'bars' ? L.bpm + 'bpm-' : '') + times + 'x');
  lpSay('Saved ' + (b.duration).toFixed(1) + ' seconds of audio as a WAV file.');
}
function lpSendCompose() {
  var L = LP(), layers = L.layers.filter(function (l) { return !l.mute; });
  if (!layers.length) { lpSay('Record something first.'); return; }
  if (L.mode !== 'bars' || L.beats !== 4) { lpSay('Compose works in bars of 4 beats, so only loops set by tempo and bars, with 4 beats in a bar, can go there. Use Download audio for this one.'); return; }
  var room = 12 - C.tracks.length;
  if (room <= 0) { lpSay('Compose already has 12 instruments. Remove one there first.'); return; }
  if (lp.running) lpStop();
  var old = C.bpm; C.bpm = L.bpm;
  layers.slice(0, room).forEach(function (l) {
    var t = { id: cNew('t'), kind: 'voice', inst: 'Voice', name: l.name, vol: Math.round(85 * l.vol / 100), mute: false, solo: false, octave: 0, clips: [], echo: 0, verb: 10, tune: 0 };
    for (var b = 0; b < C.bars; b += L.bars) t.clips.push({ id: cNew('c'), start: b, len: Math.min(L.bars, C.bars - b), audio: l.key, off: 0 });
    voiceBufs[l.key] = lp.bufs[l.key];
    C.tracks.push(t);
  });
  save();
  var note = 'Your loop is on the timeline, repeated to fill the song.' + (old !== L.bpm ? ' The tempo changed from ' + old + ' to ' + L.bpm + ' BPM to match it (Undo to go back).' : '') +
    (layers.length > room ? ' Only ' + room + ' layers fitted: Compose holds 12 instruments.' : '');
  location.hash = '#compose';
  setTimeout(function () { $('cExportNote').textContent = note; }, 50);
}

// ---------- the page ----------
function lpSay(s) { $('lpOut').textContent = s; }
var PHASES = {
  idle: function (L) { return L.layers.length ? 'Stopped' : 'Ready to record'; },
  count: function () { return 'Count-in…'; },
  rec: function (L) { return L.mode === 'free' && !lp.len ? '● Recording: press again to close the loop' : '● Recording the first take'; },
  dub: function () { return '● Overdubbing: each time round adds a layer'; },
  play: function () { return '▶ Playing'; }
};
function lpRender() {
  var L = LP(), has = L.layers.length > 0, rec = lp.phase === 'rec' || lp.phase === 'dub';
  $('lpState').textContent = PHASES[lp.phase](L);
  $('lpState').className = 'lp-state ' + lp.phase;
  var m = $('lpMain');
  m.textContent = lp.phase === 'count' ? '■ Cancel the count-in'
    : lp.take && lp.take.raw ? '● Close the loop'
    : rec ? '● Stop recording' : has || lp.len ? '● Overdub' : '● Record';
  m.className = 'lp-main ' + lp.phase;
  $('lpPlay').textContent = lp.running ? '■ Stop' : '▶ Play'; $('lpPlay').classList.toggle('playing', lp.running);
  $('lpUndo').disabled = !lp.undo.length; $('lpRedo').disabled = !lp.redo.length; $('lpClear').disabled = !has;
  $('lpWav').disabled = !has; $('lpSend').disabled = !has;
  var lock = has || lp.running;
  ['lpBpm', 'lpBeats', 'lpBars', 'lpModeBars', 'lpModeFree'].forEach(function (id) { $(id).disabled = lock; });
  $('lpModeBars').classList.toggle('sel', L.mode === 'bars'); $('lpModeFree').classList.toggle('sel', L.mode === 'free');
  $('lpModeBars').setAttribute('aria-pressed', L.mode === 'bars'); $('lpModeFree').setAttribute('aria-pressed', L.mode === 'free');
  $('lpBarsRow').hidden = L.mode === 'free'; $('lpClickRow').hidden = L.mode === 'free';
  $('lpBpm').value = L.bpm; $('lpBpmOut').textContent = L.bpm; $('lpBeats').value = L.beats; $('lpBars').value = L.bars;
  [['lpCount', L.countIn], ['lpClick', L.click], ['lpMon', L.mon]].forEach(function (a) { $(a[0]).classList.toggle('sel', !!a[1]); $(a[0]).setAttribute('aria-pressed', !!a[1]); });
  $('lpAfterDub').classList.toggle('sel', L.after === 'overdub'); $('lpAfterPlay').classList.toggle('sel', L.after === 'play');
  $('lpRhythm').value = L.rhythm; $('lpRhythm').disabled = L.beats !== 4;
  $('lpBoost').value = L.boost; $('lpBoostOut').textContent = L.boost;
  var lat = Math.round(lpLat() * 1000); $('lpLat').value = lat;
  $('lpLatOut').textContent = lat + ' ms' + (L.lat == null ? ' (estimated)' : '');
  $('lpLatAuto').disabled = L.lat == null;
  $('lpConn').textContent = lp.input ? '✓ Connected' : '🎙 Connect the microphone'; $('lpConn').classList.toggle('sel', !!lp.input);
  $('lpChanRow').hidden = !(lp.input && lp.input.chans >= 2); $('lpChan').value = L.chan;
  var len = lp.len || (L.mode === 'bars' ? L.bars * L.beats * 60 / L.bpm : 0);
  $('lpLenHint').textContent = L.mode === 'free'
    ? (has ? 'The loop is ' + L.len.toFixed(2) + ' seconds long. Clear it to record a new length.' : 'Press ● Record and start playing; press it again at the end of your phrase. That sets the length, and the loop starts at once.')
    : (has ? 'The loop is ' + L.bars + (L.bars === 1 ? ' bar' : ' bars') + ' at ' + L.bpm + ' BPM (' + len.toFixed(2) + ' s). Clear it to change its length or tempo.'
      : 'One time round is ' + len.toFixed(2) + ' seconds.' + (L.beats === 4 ? ' For 6/8 rhythms such as Fazzani, use 4 beats: each beat holds 3 eighths.' : ''));
  $('lpHelp').innerHTML = rec ? 'Press <kbd>Space</kbd> or the button to stop recording; the loop keeps playing.'
    : 'Keys: <kbd>Space</kbd> record or overdub, <kbd>S</kbd> play or stop, <kbd>Ctrl</kbd>+<kbd>Z</kbd> undo. A foot pedal that types keys (page turners) works too: its Page Down records and Page Up undoes.';
  lpTicks(L);
}
function lpTicks(L) {
  var box = $('lpTicks'), n = L.mode === 'bars' ? L.bars * L.beats : 0, key = n + ':' + L.beats;
  if (box.dataset.k === key) return; box.dataset.k = key; box.textContent = '';
  for (var i = 1; i < n; i++) { var s = el('span', i % L.beats === 0 ? 'bar' : ''); s.style.left = (i / n * 100) + '%'; box.appendChild(s); }
}
function lpRenderLayers() {
  var L = LP(), box = $('lpLayers'); box.textContent = '';
  if (!L.layers.length) { box.appendChild(el('p', 'hint', 'No layers yet. Each one you record appears here, with its own volume.')); return; }
  L.layers.forEach(function (l) {
    var row = el('div', 'lp-layer' + (l.mute ? ' muted' : '')), name = el('span', 'lp-name', l.name), cv = el('canvas', 'lp-wave');
    cv.width = 240; cv.height = 36; cv.setAttribute('aria-hidden', 'true');
    var mu = el('button', 'chip', l.mute ? 'Muted' : 'Mute'); mu.type = 'button'; mu.setAttribute('aria-pressed', l.mute); mu.classList.toggle('sel', l.mute);
    mu.addEventListener('click', function () { l.mute = !l.mute; lpGain(l); lpRenderLayers(); save(); });
    var vol = el('input'); vol.type = 'range'; vol.min = 0; vol.max = 100; vol.value = l.vol; vol.setAttribute('aria-label', l.name + ' volume');
    vol.addEventListener('input', function () { l.vol = +vol.value; lpGain(l); save(); });
    var dl = el('button', 'chip', '⤓'); dl.type = 'button'; dl.title = 'Download this layer'; dl.setAttribute('aria-label', 'Download ' + l.name);
    dl.addEventListener('click', function () { var b = lpMix(1, l); if (b) lpSave(b, l.name.toLowerCase().replace(/\s+/g, '-')); });
    var del = el('button', 'chip', '✕'); del.type = 'button'; del.title = 'Delete this layer'; del.setAttribute('aria-label', 'Delete ' + l.name);
    del.addEventListener('click', function () { lpDelete(l); });
    row.appendChild(name); row.appendChild(cv); row.appendChild(mu); row.appendChild(vol); row.appendChild(dl); row.appendChild(del);
    box.appendChild(row); lpWave(cv, lp.bufs[l.key]);
  });
}
function lpWave(cv, b) {
  if (!b) return;
  var g = cv.getContext('2d'), w = cv.width, h = cv.height, d = b.getChannelData(0), per = Math.max(1, Math.floor(d.length / w));
  g.clearRect(0, 0, w, h); g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--voice').trim() || '#7a3e9d';
  for (var x = 0; x < w; x++) {
    var pk = 0; for (var i = x * per; i < (x + 1) * per && i < d.length; i += 4) pk = Math.max(pk, Math.abs(d[i]));
    var bh = Math.max(1, Math.min(1, pk * 1.4) * h); g.fillRect(x, (h - bh) / 2, 1, bh);
  }
}
// called on every animation frame while this page is open
function lpFrame() {
  var L = LP(), now = ctx.currentTime;
  if (lp.running && lp.len) {
    var pos = lpPos(); $('lpFill').style.width = (now < lp.t0 ? 0 : pos / lp.len * 100) + '%';
    $('lpPass').textContent = now < lp.t0 ? 'Count-in ' + Math.max(1, Math.ceil((lp.t0 - now) / lp.bd)) : (L.mode === 'bars' ? 'Bar ' + (Math.floor(pos / (L.beats * lp.bd)) + 1) + ' · beat ' + (Math.floor(pos / lp.bd) % L.beats + 1) : pos.toFixed(1) + ' s');
  } else if (lp.running) { // a free first take: no length yet
    $('lpFill').style.width = '100%'; $('lpPass').textContent = (now - lp.t0).toFixed(1) + ' s';
  } else { $('lpFill').style.width = '0'; $('lpPass').textContent = ''; }
  var inp = lp.input; if (!inp) { $('lpLvl').style.width = '0'; return; }
  inp.an.getFloatTimeDomainData(inp.buf);
  var pk = 0; for (var i = 0; i < inp.buf.length; i++) pk = Math.max(pk, Math.abs(inp.buf[i]));
  var db = pk > 0 ? 20 * Math.log10(pk) : -90;
  lp.peak = Math.max(db, lp.peak - 1.2);
  if (db >= lp.hold || now - lp.holdT > 1.2) { lp.hold = db; lp.holdT = now; }
  var pct = function (v) { return Math.max(0, Math.min(100, (v + 60) / 60 * 100)); };
  $('lpLvl').style.width = pct(lp.peak) + '%'; $('lpPk').style.left = pct(lp.hold) + '%';
  $('lpMeter').setAttribute('aria-valuenow', Math.round(Math.max(-60, lp.peak)));
  if (db > -1) lp.clipT = now;
  if (db > -50) lp.quietSince = now;
  var m = $('lpMeter'); m.classList.toggle('hot', now - lp.clipT < 1.5); m.classList.toggle('warm', lp.peak > -9);
  var hint = now - lp.clipT < 1.5 ? 'Too loud: it distorts. Turn the gain down on your interface, or move the microphone back.'
    : now - lp.quietSince > 4 ? 'Nothing is coming in. Check the input above, the cable, and the gain on your interface.' : null;
  if (hint && $('lpInHint').textContent !== hint) $('lpInHint').textContent = hint;
  else if (!hint && /^(Too loud|Nothing is coming)/.test($('lpInHint').textContent)) $('lpInHint').textContent = 'Level is good: the loudest notes should reach the yellow.';
}
function lpEnter() { LP(); lpLoadLayers(); lpRenderLayers(); lpRender(); if (lp.input) lpDevices(); }
function lpLeave() { if (lp.running) lpStop(); lp.takes.forEach(lpFinish); lp.takes = []; lp.take = null; lpDisconnect(); }
function lpKey(e) { // keys on this page; returns true when the key was used
  var k = e.key;
  if ((e.ctrlKey || e.metaKey) && !e.altKey && k.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) lpRedo(); else lpUndo(); return true; }
  if ((e.ctrlKey || e.metaKey) && !e.altKey && k.toLowerCase() === 'y') { e.preventDefault(); lpRedo(); return true; }
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  if (e.code === 'Space' || k === 'PageDown') { e.preventDefault(); if (!e.repeat) lpMain(); return true; }
  if (k === 'PageUp') { e.preventDefault(); if (!e.repeat) lpUndo(); return true; }
  if (k.toLowerCase() === 's' || k === 'Escape') { if (!e.repeat) { if (k === 'Escape') { if (lp.running) lpStop(); } else lpPlayStop(); } return true; }
  return false;
}

// ---------- controls ----------
(function () {
  var r = $('lpRhythm'), o = el('option', '', 'None'); o.value = ''; r.appendChild(o);
  Object.keys(BEATS).forEach(function (k) { var x = el('option', '', k + (BEATS[k].steps === 12 ? ' (6/8)' : '')); x.value = k; r.appendChild(x); });
})();
$('lpMain').addEventListener('click', lpMain);
$('lpPlay').addEventListener('click', lpPlayStop);
$('lpUndo').addEventListener('click', lpUndo);
$('lpRedo').addEventListener('click', lpRedo);
$('lpClear').addEventListener('click', lpClear);
$('lpWav').addEventListener('click', lpDownload);
$('lpSend').addEventListener('click', lpSendCompose);
$('lpConn').addEventListener('click', function () { ensureAudio(); lpConnect().catch(function () {}); });
$('lpDev').addEventListener('change', function () { LP().dev = this.value; save(); var was = lp.running; if (was) lpStop(); lpDisconnect(); lpConnect().catch(function () {}); });
$('lpChan').addEventListener('change', function () { LP().chan = this.value; lpWire(); save(); });
$('lpBoost').addEventListener('input', function () { LP().boost = +this.value; $('lpBoostOut').textContent = this.value; lpApplyInput(); save(); });
$('lpMon').addEventListener('click', function () { var L = LP(); L.mon = !L.mon; lpApplyInput(); lpRender(); save(); });
$('lpLat').addEventListener('input', function () { LP().lat = +this.value; lpRender(); save(); });
$('lpLatAuto').addEventListener('click', function () { delete LP().lat; lpRender(); save(); });
$('lpCal').addEventListener('click', lpCalibrate);
$('lpModeBars').addEventListener('click', function () { LP().mode = 'bars'; lpRender(); save(); });
$('lpModeFree').addEventListener('click', function () { LP().mode = 'free'; lpRender(); save(); });
$('lpBpm').addEventListener('input', function () { LP().bpm = +this.value; lpRender(); save(); });
$('lpBeats').addEventListener('change', function () { var L = LP(); L.beats = +this.value; if (L.beats !== 4) L.rhythm = ''; lpRender(); save(); });
$('lpBars').addEventListener('change', function () { LP().bars = +this.value; lpRender(); save(); });
$('lpCount').addEventListener('click', function () { var L = LP(); L.countIn = !L.countIn; lpRender(); save(); });
$('lpClick').addEventListener('click', function () { var L = LP(); L.click = !L.click; lpRender(); save(); });
$('lpRhythm').addEventListener('change', function () { var L = LP(); L.rhythm = this.value; if (L.rhythm && !lp.running && !L.layers.length) L.bpm = Math.min(220, BEATS[L.rhythm].bpm); lpRender(); save(); });
$('lpAfterDub').addEventListener('click', function () { LP().after = 'overdub'; lpRender(); save(); });
$('lpAfterPlay').addEventListener('click', function () { LP().after = 'play'; lpRender(); save(); });
