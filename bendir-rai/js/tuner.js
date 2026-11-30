// Bendir & Raï — The tuner and metronome page: tune to the maqam (quarter tones included) and keep time.
// Part of one app split over several files: they share one scope and load in order (see index.html).
'use strict';

// ---------- settings ----------
var TU_DEF = { a4: 440, all: false, bpm: 100, beats: 4, sub: 1, vol: 70, acc: true };
function TU() { if (!state.tu) state.tu = {}; Object.keys(TU_DEF).forEach(function (k) { if (state.tu[k] == null) state.tu[k] = TU_DEF[k]; }); return state.tu; }
var OUD_STRINGS = [['C', 36], ['F', 41], ['A', 45], ['D', 50], ['G', 55], ['C', 60]]; // standard Arabic tuning, low to high
function midiHz(m) { return TU().a4 * Math.pow(2, (m - 69) / 12); }
function noteName(m) { // MIDI number (quarter tones allowed) to a name like "E ½♭ 4"
  var up = Math.ceil(m - 1e-9);
  return pcName(((m % 12) + 12) % 12) + ' ' + (Math.floor(up / 12) - 1);
}

// ---------- tuner ----------
var tu = { mic: null, an: null, buf: null, timer: null, last: 0, mid: null, shown: null };
function tuTarget(m) { // nearest note to aim for: from the maqam, or from all 12
  if (TU().all) return Math.round(m);
  var best = null;
  for (var o = 0; o < 10; o++) SCALES[state.scale].forEach(function (d) {
    var t = 12 * o + state.root + d;
    if (best == null || Math.abs(t - m) < Math.abs(best - m)) best = t;
  });
  return best;
}
function tuStart() {
  var st = $('tuStatus');
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { st.textContent = 'This browser cannot use a microphone. Try the latest Chrome, Firefox or Safari.'; return; }
  ensureAudio(); st.textContent = 'Allow the microphone when your browser asks.';
  navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }).then(function (stream) {
    if (state.page !== 'tuner') { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
    var src = ctx.createMediaStreamSource(stream), an = ctx.createAnalyser(), sink = ctx.createGain();
    an.fftSize = 8192; sink.gain.value = 0; src.connect(an); an.connect(sink); sink.connect(ctx.destination);
    tu.mic = { stream: stream, src: src, sink: sink }; tu.an = an; tu.buf = new Float32Array(an.fftSize); tu.mid = null;
    tu.timer = setInterval(tuListen, 70);
    $('tuMic').textContent = '■ Stop listening'; $('tuMic').classList.add('playing');
    st.textContent = 'Listening. Play one note at a time and let it ring.';
  }).catch(function () { st.textContent = 'The microphone could not be used. Check that this site is allowed to use it, in the address bar or your browser settings.'; });
}
function tuStop() {
  clearInterval(tu.timer); tu.timer = null;
  if (tu.mic) { try { tu.mic.stream.getTracks().forEach(function (t) { t.stop(); }); tu.mic.src.disconnect(); tu.an.disconnect(); tu.mic.sink.disconnect(); } catch (e) {} }
  tu.mic = null; tu.an = null; tu.mid = null;
  $('tuMic').textContent = '● Start listening'; $('tuMic').classList.remove('playing');
  tuShow(null); $('tuStatus').textContent = 'Press Start listening and play one note at a time.';
}
function tuPitch(x, sr) { // the pitch of a short stretch of sound, or 0 when there is no clear note
  var rms = 0; for (var i = 0; i < x.length; i++) rms += x[i] * x[i];
  if (Math.sqrt(rms / x.length) < 0.006) return 0;
  var f = detectPitch(x, sr, 60).f0, v = [];
  for (i = 0; i < f.length; i++) if (f[i] > 0) v.push(f[i]);
  if (v.length < Math.ceil(f.length / 2)) return 0;
  v.sort(function (a, b) { return a - b; });
  return v[v.length >> 1];
}
function tuListen() {
  if (!tu.an) return;
  tu.an.getFloatTimeDomainData(tu.buf);
  var hz = tuPitch(tu.buf, ctx.sampleRate), now = performance.now();
  if (!hz) { if (now - tu.last > 1200) { tu.mid = null; tuShow(null); } return; }
  var m = 69 + 12 * Math.log2(hz / TU().a4);
  tu.mid = tu.mid != null && Math.abs(m - tu.mid) < 0.5 ? tu.mid + (m - tu.mid) * 0.35 : m; // steady the needle, but jump to a new note at once
  tu.last = now; tuShow(tu.mid, hz);
}
function tuShow(m, hz) {
  var note = $('tuNote'), needle = $('tuNeedle'), box = $('tuner');
  OUD_STRINGS.forEach(function (s, i) { $('tuOud').children[i].classList.toggle('now', m != null && Math.abs(m - s[1]) < 0.5); });
  if (m == null) {
    note.textContent = '–'; $('tuCents').textContent = ''; $('tuHz').textContent = ''; $('tuHint').textContent = '';
    needle.style.setProperty('--c', 0); box.classList.remove('ok', 'off'); $('tuMeter').setAttribute('aria-label', 'No note heard'); return;
  }
  var t = tuTarget(m), c = Math.round((m - t) * 100), ok = Math.abs(c) <= 5;
  note.textContent = noteName(t);
  $('tuCents').textContent = (c > 0 ? '+' : c < 0 ? '−' : '') + Math.abs(c) + ' cents';
  $('tuHz').textContent = hz ? hz.toFixed(1) + ' Hz' : '';
  $('tuHint').textContent = ok ? 'In tune' : c < 0 ? 'Too low: tune up' : 'Too high: tune down';
  needle.style.setProperty('--c', Math.max(-50, Math.min(50, c)));
  box.classList.toggle('ok', ok); box.classList.toggle('off', !ok);
  $('tuMeter').setAttribute('aria-label', noteName(t) + ', ' + $('tuCents').textContent + ', ' + $('tuHint').textContent.toLowerCase());
}
var tuRefOsc = null;
function tuRef(m, btn) { // a steady tone to tune by ear; press again to stop
  ensureAudio();
  if (tuRefOsc) { var same = tuRefOsc.btn === btn; tuRefStop(); if (same) return; }
  var t = ctx.currentTime, o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), g2 = ctx.createGain();
  o.type = 'triangle'; o.frequency.value = midiHz(m); o2.type = 'sine'; o2.frequency.value = midiHz(m) * 2; g2.gain.value = 0.25;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.28, t + 0.04); g.gain.setTargetAtTime(0, t + 3.5, 0.3);
  o.connect(g); o2.connect(g2); g2.connect(g); g.connect(master); o.start(t); o2.start(t); o.stop(t + 5); o2.stop(t + 5);
  tuRefOsc = { o: o, o2: o2, g: g, btn: btn }; btn.classList.add('sel');
  o.onended = function () { if (tuRefOsc && tuRefOsc.o === o) { btn.classList.remove('sel'); tuRefOsc = null; } };
}
function tuRefStop() {
  if (!tuRefOsc) return; var r = tuRefOsc; tuRefOsc = null; r.btn.classList.remove('sel');
  try { r.g.gain.setTargetAtTime(0, ctx.currentTime, 0.03); r.o.stop(ctx.currentTime + 0.2); r.o2.stop(ctx.currentTime + 0.2); } catch (e) {}
}
function tuRenderRefs() {
  var box = $('tuRef'); box.textContent = '';
  SCALES[state.scale].concat([12]).forEach(function (d) {
    var m = 60 + state.root + d - (state.root > 6 ? 12 : 0), b = el('button', 'chip', noteName(m)); b.type = 'button';
    b.addEventListener('click', function () { tuRef(m, b); }); box.appendChild(b);
  });
}

// ---------- metronome ----------
var me = { on: false, timer: null, next: 0, n: 0, q: [], lastTap: [] };
function meClick(t, level) { // level 2: first beat, 1: beat, 0: in between
  var o = ctx.createOscillator(), g = ctx.createGain(), v = Math.pow(TU().vol / 100, 2) * (level === 2 ? 0.9 : level === 1 ? 0.6 : 0.3);
  o.type = 'square'; o.frequency.value = level === 2 ? 1760 : level === 1 ? 1175 : 880;
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0005, t + (level ? 0.05 : 0.03));
  var f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = o.frequency.value; f.Q.value = 2;
  o.connect(f); f.connect(g); g.connect(master); o.start(t); o.stop(t + 0.07);
}
function meSched() {
  var s = TU(), per = s.beats * s.sub, dt = 60 / s.bpm / s.sub;
  while (me.next < ctx.currentTime + 0.12) {
    var i = me.n % per, beat = Math.floor(i / s.sub), lvl = i % s.sub ? 0 : beat === 0 && s.acc ? 2 : 1;
    meClick(me.next, lvl); me.q.push({ t: me.next, beat: beat, lvl: lvl });
    me.n++; me.next += dt;
  }
}
function meStart() {
  ensureAudio(); if (me.on) return;
  me.on = true; me.n = 0; me.q = []; me.next = ctx.currentTime + 0.08;
  meSched(); me.timer = setInterval(meSched, 25);
  $('meGo').textContent = '■ Stop'; $('meGo').classList.add('playing');
  requestAnimationFrame(meFrame);
}
function meStop() {
  me.on = false; clearInterval(me.timer); me.q = [];
  $('meGo').textContent = '▶ Start'; $('meGo').classList.remove('playing'); meDot(-1);
}
function meToggle() { if (me.on) meStop(); else meStart(); }
function meFrame() {
  if (!me.on) return;
  requestAnimationFrame(meFrame);
  var cur = null; while (me.q.length && me.q[0].t <= ctx.currentTime) cur = me.q.shift();
  if (cur && cur.lvl) meDot(cur.beat);
}
function meDot(b) { Array.prototype.forEach.call($('meDots').children, function (d, i) { d.classList.toggle('now', i === b); }); }
function meRenderDots() {
  var box = $('meDots'); box.textContent = '';
  for (var i = 0; i < TU().beats; i++) box.appendChild(el('span', i === 0 && TU().acc ? 'first' : '', String(i + 1)));
}
function meTap() { // tap at least twice: the tempo follows your taps
  var now = performance.now(), taps = me.lastTap;
  if (taps.length && now - taps[taps.length - 1] > 2000) taps.length = 0;
  taps.push(now); if (taps.length > 6) taps.shift();
  if (taps.length < 2) { $('meTapNote').textContent = 'Keep tapping…'; return; }
  var bpm = Math.round(60000 / ((taps[taps.length - 1] - taps[0]) / (taps.length - 1)));
  TU().bpm = Math.max(40, Math.min(220, bpm)); $('meTapNote').textContent = ''; tuRender(); save();
}

// ---------- page ----------
function tuRender() {
  var s = TU();
  $('tuRoot').value = state.root; $('tuScale').value = state.scale;
  $('tuA4').value = s.a4; $('tuA4Out').textContent = s.a4;
  [['tuModeMaqam', !s.all], ['tuModeAll', s.all]].forEach(function (a) { $(a[0]).classList.toggle('sel', a[1]); $(a[0]).setAttribute('aria-pressed', a[1]); });
  $('meBpm').value = s.bpm; $('meBpmOut').textContent = s.bpm; $('meBeats').value = s.beats; $('meSub').value = s.sub; $('meVol').value = s.vol;
  $('meAcc').classList.toggle('sel', s.acc); $('meAcc').setAttribute('aria-pressed', s.acc);
  tuRenderRefs(); meRenderDots();
}
function tuLeave() { tuStop(); meStop(); tuRefStop(); }
NOTE_NAMES.forEach(function (n, i) { var o = el('option', '', n); o.value = i; $('tuRoot').appendChild(o); });
Array.prototype.forEach.call($('scale').options, function (x) { var o = el('option', '', x.textContent); o.value = x.value; $('tuScale').appendChild(o); });
OUD_STRINGS.forEach(function (s, i) {
  var b = el('button', 'chip', (i + 1) + ': ' + s[0]); b.type = 'button'; b.title = 'Play ' + noteName(s[1]);
  b.addEventListener('click', function () { tuRef(s[1], b); }); $('tuOud').appendChild(b);
});
$('tuMic').addEventListener('click', function () { if (tu.mic) tuStop(); else tuStart(); });
$('tuRoot').addEventListener('change', function () { state.root = +this.value; autoQt(); tuRender(); save(); });
$('tuScale').addEventListener('change', function () { state.scale = this.value; autoQt(); tuRender(); save(); });
$('tuA4').addEventListener('input', function () { TU().a4 = +this.value; $('tuA4Out').textContent = this.value; save(); });
$('tuModeMaqam').addEventListener('click', function () { TU().all = false; tuRender(); save(); });
$('tuModeAll').addEventListener('click', function () { TU().all = true; tuRender(); save(); });
$('meGo').addEventListener('click', meToggle);
$('meTap').addEventListener('click', meTap);
$('meBpm').addEventListener('input', function () { TU().bpm = +this.value; $('meBpmOut').textContent = this.value; save(); });
$('meBeats').addEventListener('change', function () { TU().beats = +this.value; meRenderDots(); save(); });
$('meSub').addEventListener('change', function () { TU().sub = +this.value; save(); });
$('meVol').addEventListener('input', function () { TU().vol = +this.value; save(); });
$('meAcc').addEventListener('click', function () { TU().acc = !TU().acc; tuRender(); save(); });
