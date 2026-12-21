/* Story Time - the sound stage: background music by mood, effects on the voice, and sound effects,
 * all made live in the browser (no files needed) and kept in time with the recording.
 *
 *   const stage = new Stage(audioElement, { trackUrl: (id) => Promise<url> });
 *   stage.setCues([{ t, type: 'music', mood }, { t, end, type: 'voice', fx }, { t, type: 'sfx', sfx }]);
 *
 * Moods:   sleepy romantic cosy magical mystery adventure lullaby weekend battle stealth off, or 'track:<id>'
 *          (a real music file, looped), or 'track:<id>@<from>|<loopA>|<loopB>|<loud>' (a section of it: play
 *          from <from> seconds, then loop A-B with a short crossfade; no loop = play on to the end once)
 * Voice:   giant fairy hall dream phone whisper echo underwater robot ghost velvet pillow glow haze
 *          (a voice cue may carry amt 0-1: how strongly the effect is mixed in; default 1)
 * Mix:     { type: 'mix', t: 0, music } - the story's music level, 0-2 (1 = normal), times her own music slider
 * Tone:    { type: 'tone', t: 0, v } - his whole voice, v from -1 (softer, warmer) to +1 (crisper, sharper)
 * Sounds:  thunder rain wind waves heartbeat knock chimes footsteps birds
 */
'use strict';
(function () {
  const MOODS = {
    sleepy: { label: '🌙 Sleepy', chords: [[53, 57, 60, 64], [50, 53, 57, 60], [46, 50, 53, 57], [48, 52, 55, 60]], bar: 9, cut: 900, notes: 0.18, oct: 72, vol: 0.55 },
    romantic: { label: '💗 Romantic', chords: [[48, 52, 55, 59], [45, 48, 52, 55], [41, 45, 48, 52], [43, 47, 50, 57]], bar: 7, cut: 1500, notes: 0.45, oct: 72, vol: 0.6 },
    cosy: { label: '🏡 Cosy', chords: [[43, 47, 50, 57], [40, 43, 47, 50], [48, 52, 55, 62], [50, 54, 57, 64]], bar: 6, cut: 1300, notes: 0.35, oct: 67, vol: 0.6 },
    magical: { label: '🔮 Magical', chords: [[48, 52, 55, 59, 66], [50, 54, 57, 62], [52, 55, 59, 66], [45, 52, 57, 59]], bar: 6, cut: 2600, notes: 0.8, oct: 79, vol: 0.5 },
    mystery: { label: '🕯️ Mystery', chords: [[45, 48, 52, 59], [41, 45, 48, 55], [38, 45, 50, 53], [40, 44, 47, 53]], bar: 8, cut: 800, notes: 0.22, oct: 69, vol: 0.6, minor: true },
    // A music box in waltz time, with tiny twinkles all around and a soft hum underneath.
    lullaby: { label: '🌟 Lullaby (music box)', box: true, beat: 0.92, vol: 0.5 },
    adventure: { label: '⛵ Adventure', chords: [[50, 54, 57, 62], [45, 49, 52, 57], [47, 50, 54, 59], [43, 47, 50, 55]], bar: 4, cut: 2000, notes: 0.6, oct: 74, vol: 0.55, pulse: true },
    // Generated beats (drums, 808 bass, keys): action without rock.
    weekend: { label: '😎 Weekend beat (smooth R&B)', beat: 'weekend', bpm: 84, swing: 0.12, vol: 0.19,
      keys: [[60, 63, 65, 68], [58, 62, 63, 67], [56, 60, 63, 67], [58, 61, 65, 68]], bass: [37, 36, 41, 39] },
    // dark: C minor leaning on the flat second (Db), the sound of something bad coming
    battle: { label: '🔥 Battle beat (dark trap)', beat: 'battle', bpm: 140, swing: 0, vol: 0.18,
      keys: [[48, 51, 55, 60], [49, 53, 56, 61], [48, 51, 55, 58], [47, 50, 53, 56]], bass: [36, 37, 36, 35] },
    stealth: { label: '🕶️ Stealth (dark, creeping)', beat: 'stealth', bpm: 92, swing: 0.04, vol: 0.2,
      keys: [[45, 48, 52], [46, 49, 52], [45, 48, 51], [44, 47, 51]], bass: [33, 34, 33, 32] },
  };
  const VOICE = {
    giant: '🗣️ Giant / deep', fairy: '🧚 Tiny / fairy', hall: '🏰 Big hall / cave', dream: '💭 Dreamy echo', phone: '📞 Phone / old radio', whisper: '🤫 Close whisper',
    velvet: '🧸 Velvet (warm & soft)', pillow: '🛏️ Pillow talk (close & hushed)', glow: '✨ Dreamy glow', haze: '🌫️ Floating haze',
    echo: '⛰️ Mountain echo', underwater: '🫧 Underwater', robot: '🤖 Robot', ghost: '👻 Ghostly',
  };
  const SFX = {
    thunder: '⛈️ Thunder', rain: '🌧️ Rain begins', wind: '🌬️ Wind', waves: '🌊 Waves', heartbeat: '💓 Heartbeat', knock: '🚪 Knock knock',
    chimes: '🔔 Chimes', footsteps: '👣 Footsteps', birds: '🐦 Birdsong',
    rifle: '🔫 Rifle bursts', pistol: '🔫 Pistol shots', sniper: '🎯 Sniper shot', explosion: '💥 Explosion / grenade',
    reload: '🔄 Reload', whizz: '💨 Bullets flying past', firefight: '⚔️ Distant firefight', plane: '✈️ Plane engine', smoke: '🌫️ Smoke grenade', glass: '🪟 Glass cracking',
  };
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

  // A pitch shifter (two crossfaded taps on a moving delay line): lower = bigger, higher = smaller.
  const PITCH_WORKLET = `
  class Pitch extends AudioWorkletProcessor {
    static get parameterDescriptors() { return [{ name: 'ratio', defaultValue: 1 }]; }
    constructor() { super(); this.size = 4096; this.buf = new Float32Array(this.size * 2); this.w = 0; this.phase = 0; this.win = 0.06 * sampleRate; }
    process(inputs, outputs, params) {
      const inp = inputs[0][0], out = outputs[0][0];
      if (!out) return true;
      // Unplugged: once what's left in the line has played out, just send silence (saves the phone's CPU).
      if (!inp) { this.idle = (this.idle || 0) + out.length; if (this.idle > this.buf.length) { for (const ch of outputs[0]) ch.fill(0); return true; } } else this.idle = 0;
      const ratio = params.ratio[0], n = this.buf.length, win = this.win;
      for (let i = 0; i < out.length; i++) {
        this.buf[this.w] = inp ? inp[i] : 0;
        this.phase = (this.phase + (1 - ratio) / win + 1) % 1;
        let y = 0;
        for (const off of [0, 0.5]) {
          const ph = (this.phase + off) % 1, d = ph * win + 2;
          let r = this.w - d; while (r < 0) r += n;
          const i0 = Math.floor(r), f = r - i0, a = this.buf[i0 % n], b = this.buf[(i0 + 1) % n];
          y += (a + (b - a) * f) * Math.sin(Math.PI * ph);
        }
        out[i] = y * 0.75;
        this.w = (this.w + 1) % n;
      }
      for (let c = 1; c < outputs[0].length; c++) outputs[0][c].set(out);
      return true;
    }
  }
  registerProcessor('st-pitch', Pitch);`;

  let shared = null; // one AudioContext for the page
  function context() {
    if (!shared) shared = new (window.AudioContext || window.webkitAudioContext)();
    return shared;
  }
  function impulse(ctx, seconds, decay) {
    const len = Math.floor(ctx.sampleRate * seconds), b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay); }
    return b;
  }
  function noiseBuf(ctx, seconds) {
    const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  class Stage {
    constructor(el, opts = {}) {
      this.el = el; this.opts = opts; this.cues = []; this.ready = this.build();
      this.musicNow = null; this.voiceNow = 'none'; this.lastT = 0; this.raf = 0;
    }
    async build() {
      const ctx = this.ctx = context();
      try {
        if (!Stage.worklet) Stage.worklet = ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([PITCH_WORKLET], { type: 'text/javascript' })));
        await Stage.worklet; this.pitchOk = true;
      } catch { this.pitchOk = false; }
      this.master = ctx.createGain();
      // A safety limiter at the very end, so voice + music + effects can never clip (that crackles).
      const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -3; lim.knee.value = 2; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.15;
      this.master.connect(lim).connect(ctx.destination);
      this.src = ctx.createMediaElementSource(this.el);
      // Voice: a dry path plus one path per effect; only the active one is turned up.
      this.voiceOut = ctx.createGain();
      // His tone, after every effect: softer/warmer one way, crisper/sharper (a touch of grit) the other.
      const low = this.toneLow = ctx.createBiquadFilter(); low.type = 'lowshelf'; low.frequency.value = 220;
      const pres = this.tonePres = ctx.createBiquadFilter(); pres.type = 'peaking'; pres.frequency.value = 3200; pres.Q.value = 0.8;
      const high = this.toneHigh = ctx.createBiquadFilter(); high.type = 'highshelf'; high.frequency.value = 6500;
      const grit = ctx.createWaveShaper(), gc = new Float32Array(512);
      for (let i = 0; i < 512; i++) { const x = i / 256 - 1; gc[i] = Math.tanh(x * 4) / Math.tanh(4); }
      grit.curve = gc; grit.oversample = '2x';
      const gritHp = ctx.createBiquadFilter(); gritHp.type = 'highpass'; gritHp.frequency.value = 1500;
      this.toneGrit = ctx.createGain(); this.toneGrit.gain.value = 0;
      this.voiceOut.connect(low).connect(pres).connect(high).connect(this.master);
      gritHp.connect(grit).connect(this.toneGrit).connect(this.master);
      this.gritIn = gritHp; this.gritOn = false; // only wired in when "crisper" asks for it
      this.paths = {};
      // Each effect is only fed while it's in use: a phone can't run all of them at once without the
      // sound breaking up (reverbs and pitch shifters are heavy), so idle ones are unplugged.
      this.pathIn = {};
      const path = (name, build) => { const g = ctx.createGain(); g.gain.value = name === 'none' ? 1 : 0; const out = build(); out.out.connect(g); this.paths[name] = g; this.pathIn[name] = out.in; if (name === 'none') this.plug(name, true); };
      // His natural voice, polished warm: no rumble, close-mic fullness, harshness softened, a silky top,
      // slow-attack levelling (so consonants and breaths aren't snapped forward).
      path('none', () => {
        const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 70; hp.Q.value = 0.7;
        const mud = ctx.createBiquadFilter(); mud.type = 'peaking'; mud.frequency.value = 140; mud.Q.value = 0.6; mud.gain.value = 2;
        const pres = ctx.createBiquadFilter(); pres.type = 'peaking'; pres.frequency.value = 4000; pres.Q.value = 0.9; pres.gain.value = -2.5;
        const air = ctx.createBiquadFilter(); air.type = 'highshelf'; air.frequency.value = 10000; air.gain.value = -2.5;
        const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -22; comp.knee.value = 10; comp.ratio.value = 2.5; comp.attack.value = 0.025; comp.release.value = 0.12;
        const make = ctx.createGain(); make.gain.value = 1.25;
        hp.connect(mud).connect(pres).connect(air).connect(comp).connect(make);
        return { in: hp, out: make };
      });
      const reverb = (sec, dec, wet) => { const inp = ctx.createGain(), out = ctx.createGain(), cv = ctx.createConvolver(), w = ctx.createGain(); cv.buffer = impulse(ctx, sec, dec); w.gain.value = wet; inp.connect(out); inp.connect(cv).connect(w).connect(out); return { in: inp, out }; };
      const pitch = (ratio, after) => {
        const inp = ctx.createGain();
        let node = inp;
        if (this.pitchOk) { node = new AudioWorkletNode(ctx, 'st-pitch'); node.parameters.get('ratio').value = ratio; inp.connect(node); }
        const tail = after(); node.connect(tail.in); return { in: inp, out: tail.out };
      };
      path('giant', () => pitch(0.74, () => { const lp = ctx.createBiquadFilter(); lp.type = 'lowshelf'; lp.frequency.value = 220; lp.gain.value = 6; const r = reverb(1.6, 3, 0.25); lp.connect(r.in); return { in: lp, out: r.out }; }));
      path('fairy', () => pitch(1.38, () => { const inp = ctx.createGain(), out = ctx.createGain(), d = ctx.createDelay(1), fb = ctx.createGain(), hp = ctx.createBiquadFilter(); d.delayTime.value = 0.18; fb.gain.value = 0.3; hp.type = 'highpass'; hp.frequency.value = 400; out.gain.value = 2.6; inp.connect(hp).connect(out); hp.connect(d).connect(fb).connect(d); fb.connect(out); return { in: inp, out }; }));
      path('raw', () => { const g = ctx.createGain(); return { in: g, out: g }; }); // already enhanced: as it is
      path('hall', () => reverb(3.2, 2.2, 0.75));
      path('dream', () => { const inp = ctx.createGain(), out = ctx.createGain(), d = ctx.createDelay(2), fb = ctx.createGain(), lp = ctx.createBiquadFilter(); d.delayTime.value = 0.32; fb.gain.value = 0.48; lp.type = 'lowpass'; lp.frequency.value = 2200; inp.connect(out); inp.connect(d); d.connect(lp).connect(fb).connect(d); fb.connect(out); const r = reverb(2.5, 2.5, 0.5); out.connect(r.in); return { in: inp, out: r.out }; });
      path('phone', () => { const hp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), ws = ctx.createWaveShaper(), g = ctx.createGain(); hp.type = 'highpass'; hp.frequency.value = 380; lp.type = 'lowpass'; lp.frequency.value = 3200; const c = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 128 - 1; c[i] = Math.tanh(x * 2.5); } ws.curve = c; g.gain.value = 0.9; hp.connect(lp).connect(ws).connect(g); return { in: hp, out: g }; });
      path('whisper', () => { const ls = ctx.createBiquadFilter(), pk = ctx.createBiquadFilter(), comp = ctx.createDynamicsCompressor(), g = ctx.createGain(); ls.type = 'lowshelf'; ls.frequency.value = 250; ls.gain.value = 5; pk.type = 'peaking'; pk.frequency.value = 5000; pk.gain.value = 3; comp.threshold.value = -30; comp.ratio.value = 4; g.gain.value = 1.15; ls.connect(pk).connect(comp).connect(g); return { in: ls, out: g }; });
      const lfo = (rate, depth, target) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = rate; g.gain.value = depth; o.connect(g).connect(target); o.start(); };
      path('echo', () => { const inp = ctx.createGain(), out = ctx.createGain(), d = ctx.createDelay(2), fb = ctx.createGain(), lp = ctx.createBiquadFilter(), w = ctx.createGain(); d.delayTime.value = 0.45; fb.gain.value = 0.42; lp.type = 'lowpass'; lp.frequency.value = 2800; w.gain.value = 0.7; inp.connect(out); inp.connect(d); d.connect(lp).connect(fb).connect(d); lp.connect(w).connect(out); return { in: inp, out }; });
      path('underwater', () => { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 650; lp.Q.value = 5; lfo(0.6, 220, lp.frequency); const g = ctx.createGain(); g.gain.value = 1.6; const r = reverb(1.2, 3, 0.35); lp.connect(g).connect(r.in); return { in: lp, out: r.out }; });
      path('robot', () => { const inp = ctx.createGain(), rm = ctx.createGain(), out = ctx.createGain(), d = ctx.createDelay(0.1), fb = ctx.createGain(), bp = ctx.createBiquadFilter(); rm.gain.value = 0; lfo(60, 1, rm.gain); d.delayTime.value = 0.009; fb.gain.value = 0.55; bp.type = 'bandpass'; bp.frequency.value = 1400; bp.Q.value = 0.6; inp.connect(rm).connect(bp); bp.connect(out); bp.connect(d).connect(fb).connect(d); fb.connect(out); out.gain.value = 5; return { in: inp, out }; });
      path('ghost', () => pitch(1.12, () => { const hp = ctx.createBiquadFilter(), tr = ctx.createGain(); hp.type = 'highpass'; hp.frequency.value = 280; tr.gain.value = 0.75; lfo(4.5, 0.25, tr.gain); const r = reverb(4, 1.8, 0.85), up = ctx.createGain(); up.gain.value = 3.6; hp.connect(tr).connect(r.in); r.out.connect(up); return { in: hp, out: up }; }));
      // The soft ones: dreamy without echoes (no repeats you can hear, only warmth, closeness and shimmer).
      const room = (wet) => reverb(0.6, 4, wet); // a small soft room, too short to echo
      const soften = (inp, hs, lsGain, cut) => {
        const ls = ctx.createBiquadFilter(), hsF = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), comp = ctx.createDynamicsCompressor();
        ls.type = 'lowshelf'; ls.frequency.value = 200; ls.gain.value = lsGain;
        hsF.type = 'highshelf'; hsF.frequency.value = 4200; hsF.gain.value = hs;
        lp.type = 'lowpass'; lp.frequency.value = cut; lp.Q.value = 0.5;
        comp.threshold.value = -26; comp.knee.value = 14; comp.ratio.value = 2.2; comp.attack.value = 0.03; comp.release.value = 0.25;
        inp.connect(ls).connect(hsF).connect(lp).connect(comp); return comp;
      };
      const chorus = (inp, out, mix, base, depth, rate) => {
        for (const [r, ph] of [[rate, 0], [rate * 1.37, 1]]) {
          const d = ctx.createDelay(0.1), g = ctx.createGain(); d.delayTime.value = base + ph * 0.006;
          lfo(r, depth, d.delayTime); g.gain.value = mix / 2; inp.connect(d).connect(g).connect(out);
        }
      };
      path('velvet', () => { const inp = ctx.createGain(), out = ctx.createGain(), c = soften(inp, -6, 4, 7000), r = room(0.12); c.connect(r.in); r.out.connect(out); out.gain.value = 1.15; return { in: inp, out }; });
      path('pillow', () => { const inp = ctx.createGain(), out = ctx.createGain(), c = soften(inp, -9, 6, 4800); c.connect(out); out.gain.value = 1.3; return { in: inp, out }; });
      path('glow', () => {
        const inp = ctx.createGain(), mid = ctx.createGain(), out = ctx.createGain(), c = soften(inp, -3, 3, 9000);
        c.connect(mid); chorus(c, mid, 0.5, 0.018, 0.0025, 0.35);
        const air = ctx.createBiquadFilter(); air.type = 'highshelf'; air.frequency.value = 9000; air.gain.value = 3;
        const r = reverb(1.1, 3.5, 0.18); mid.connect(air).connect(r.in); r.out.connect(out); out.gain.value = 1.05; return { in: inp, out };
      });
      path('haze', () => {
        const inp = ctx.createGain(), mid = ctx.createGain(), out = ctx.createGain(), c = soften(inp, -8, 4, 3800);
        // a slow, gentle sway in pitch (like drifting off), plus a wide soft chorus
        const sway = ctx.createDelay(0.1); sway.delayTime.value = 0.02; lfo(0.25, 0.004, sway.delayTime);
        c.connect(sway).connect(mid); chorus(c, mid, 0.6, 0.025, 0.004, 0.2);
        const r = reverb(1.4, 3.2, 0.2); mid.connect(r.in); r.out.connect(out); out.gain.value = 1.1; return { in: inp, out };
      });
      // Music sits under the voice and dips while he speaks.
      this.musicBus = ctx.createGain(); this.musicBus.gain.value = 0;
      // While he speaks, the music also dips where a voice lives (presence ~2.5 kHz, body ~350 Hz),
      // so his words sit clearly on top without the music simply vanishing.
      this.carve = ctx.createBiquadFilter(); this.carve.type = 'peaking'; this.carve.frequency.value = 2500; this.carve.Q.value = 0.8; this.carve.gain.value = 0;
      this.carveLow = ctx.createBiquadFilter(); this.carveLow.type = 'peaking'; this.carveLow.frequency.value = 350; this.carveLow.Q.value = 0.9; this.carveLow.gain.value = 0;
      this.musicBus.connect(this.carve).connect(this.carveLow).connect(this.master);
      this.lastVoiceAt = -9;
      this.musicLevel = Number(localStorage.getItem('st_musicvol') || 30) / 100;
      this.duck = ctx.createAnalyser(); this.duck.fftSize = 1024; this.src.connect(this.duck);
      this.duckData = new Float32Array(this.duck.fftSize);
      this.reverbBus = ctx.createConvolver(); this.reverbBus.buffer = impulse(ctx, 3.5, 2.6); this.reverbBus.connect(this.musicBus);
      this.sfxBus = ctx.createGain(); this.sfxBus.gain.value = 0.8; this.sfxBus.connect(this.master);
      const on = () => this.start(), off = () => this.stop();
      this.el.addEventListener('play', on); this.el.addEventListener('pause', off); this.el.addEventListener('ended', off);
      this.el.addEventListener('seeked', () => { this.lastT = this.el.currentTime; this.apply(true); });
      this.setTone(this.tone || 0);
      if (!this.el.paused) this.start(); // it may have started playing while this was being set up
    }
    /** His overall tone: -1 softer and warmer … 0 as recorded … +1 crisper and sharper. */
    setTone(v) {
      this.tone = Math.max(-1, Math.min(1, Number(v) || 0));
      if (!this.toneHigh) return;
      const v2 = this.tone, now = this.ctx.currentTime, k = 0.05;
      this.toneHigh.gain.setTargetAtTime(v2 < 0 ? v2 * 12 : v2 * 7, now, k);
      this.tonePres.gain.setTargetAtTime(v2 < 0 ? v2 * 6 : v2 * 6, now, k);
      this.toneLow.gain.setTargetAtTime(v2 < 0 ? -v2 * 3 : -v2 * 2.5, now, k);
      const gritOn = v2 > 0.3;
      if (gritOn !== this.gritOn) { if (gritOn) this.toneHigh.connect(this.gritIn); else { try { this.toneHigh.disconnect(this.gritIn); } catch { /* */ } } this.gritOn = gritOn; }
      this.toneGrit.gain.setTargetAtTime(gritOn ? (v2 - 0.3) * 0.5 : 0, now, k);
    }
    /** polish: false for recordings already enhanced on the phone (so they aren't treated twice). */
    setCues(cues, polish = true) {
    this.polish = polish !== false;
    this.voiceNow = undefined;
    this.cues = (cues || []).slice().sort((a, b) => a.t - b.t); this.lastT = this.el.currentTime || 0;
    const tone = this.cues.find((c) => c.type === 'tone'), mix = this.cues.find((c) => c.type === 'mix');
    this.musicMix = mix ? Math.max(0, Math.min(2, Number(mix.music))) : 1;
    this.setTone(tone ? tone.v : 0);
    this.musicNow = undefined; // re-check the music for the new story
    this.apply(true);
    if (!this.el.paused && this.ctx) this.start();
  }
    /** The music level: hers (her slider) times the story's own (set by him in the editor). */
    musicGain() { return this.musicLevel * (this.musicMix == null ? 1 : this.musicMix); }
    setMusicMix(v) {
      this.musicMix = Math.max(0, Math.min(2, Number(v)));
      if (this.musicBus && this.music) this.musicBus.gain.setTargetAtTime(this.musicGain(), this.ctx.currentTime, 0.1);
    }
    setMusicVolume(v) { this.musicLevel = v; try { localStorage.setItem('st_musicvol', String(Math.round(v * 100))); } catch { /* ignore */ } }
    async start() {
      await this.ready;
      if (this.ctx.state === 'suspended') await this.ctx.resume().catch(() => {});
      this.apply(true);
      cancelAnimationFrame(this.raf);
      clearInterval(this.timer);
      // (An interval too, so it keeps time when the screen dims and animation frames stop.)
      this.timer = setInterval(() => this.tick(), 120);
    }
    stop() { clearInterval(this.timer); if (this.music) this.fadeMusic(null); }
    /** What should be happening at time t. */
    stateAt(t) {
      let music = null, musicT = 0, voice = 'none', amt = 1, fade = null;
      for (const c of this.cues) {
        if (c.t > t) break;
        // 'fade:<secs>': the music playing now dims slowly away to silence
        if (c.type === 'music' && String(c.mood).startsWith('fade:')) { if (music) fade = { t: c.t, secs: Number(c.mood.slice(5)) || 10 }; continue; }
        if (c.type === 'music') { music = c.mood === 'off' ? null : c.mood; musicT = c.t; fade = null; }
        if (c.type === 'voice' && t < (c.end || c.t + 20)) { voice = c.fx; amt = c.amt == null ? 1 : c.amt; }
      }
      return { music, musicT, voice, amt, fade };
    }
    apply(jump) {
      if (!this.paths) return;
      const t = this.el.currentTime || 0, s = this.stateAt(t);
      if (s.voice !== this.voiceNow || s.amt !== this.amtNow) this.setVoice(s.voice, jump ? 0.02 : 0.25, s.amt);
      if (!this.el.paused && s.music !== this.musicNow) this.fadeMusic(s.music, Math.max(0, t - s.musicT));
    }
    tick() {
      const t = this.el.currentTime || 0;
      // Sound effects whose moment just passed (not when jumping around).
      if (t > this.lastT && t - this.lastT < 1.5) for (const c of this.cues) if (c.type === 'sfx' && c.t > this.lastT && c.t <= t) this.sfx(c.sfx);
      this.lastT = t;
      this.apply(false);
      // Duck the music under his voice.
      if (this.music) {
        this.duck.getFloatTimeDomainData(this.duckData);
        let rms = 0; for (const v of this.duckData) rms += v * v; rms = Math.sqrt(rms / this.duckData.length);
        const now = this.ctx.currentTime;
        if (rms > 0.02) this.lastVoiceAt = now;
        // Down quickly when he starts; back up only after a real pause, not between words.
        const talking = now - this.lastVoiceAt < 0.6, song = String(this.musicNow || '').startsWith('track:');
        // A fade-out: eased, so it lingers and then slips away (no extra ducking once it's faint).
        const fd = this.stateAt(this.el.currentTime || 0).fade;
        const x = fd ? Math.min(1, Math.max(0, ((this.el.currentTime || 0) - fd.t) / fd.secs)) : 0, dim = fd ? Math.pow(1 - x, 1.6) : 1;
        const target = this.musicGain() * dim * (talking && !fd ? (song ? 0.5 : 0.55) : 1);
        this.musicBus.gain.setTargetAtTime(target, now, fd ? 0.15 : talking ? 0.12 : 0.7);
        this.carve.gain.setTargetAtTime(talking ? (song ? -6 : -3) : 0, now, talking ? 0.1 : 0.6);
        this.carveLow.gain.setTargetAtTime(talking ? (song ? -3 : -1.5) : 0, now, talking ? 0.1 : 0.6);
      }
    }
    plug(name, on) {
      this.plugged = this.plugged || {};
      if (!!this.plugged[name] === on || !this.pathIn[name]) return;
      // Both ends: a path still wired to the speakers keeps being worked on even when silent.
      if (on) { this.src.connect(this.pathIn[name]); this.paths[name].connect(this.voiceOut); }
      else { try { this.src.disconnect(this.pathIn[name]); this.paths[name].disconnect(); } catch { /* not connected */ } }
      this.plugged[name] = on;
    }
    setVoice(fx, secs, amt = 1) {
      const now = this.ctx.currentTime, plain = this.polish === false ? 'raw' : 'none', on = fx === 'none' ? plain : fx;
      // A partial effect is mixed with his plain voice.
      const a = on === plain ? 1 : Math.max(0, Math.min(1, amt));
      const want = (name) => (name === on ? a : name === plain ? 1 - a : 0);
      for (const [name, g] of Object.entries(this.paths)) { if (want(name) > 0) this.plug(name, true); g.gain.setTargetAtTime(want(name), now, secs / 3); }
      this.voiceNow = fx; this.amtNow = amt;
      // Unplug the ones now silent once they've faded (and their echoes have died away).
      clearTimeout(this.unplugTimer);
      this.unplugTimer = setTimeout(() => { for (const name of Object.keys(this.paths)) if (want(name) === 0 && this.voiceNow === fx && this.amtNow === amt) this.plug(name, false); }, secs * 1000 + 300);
    }

    // ---- Music --------------------------------------------------------------------------------
    fadeMusic(mood, elapsed = 0) {
      const ctx = this.ctx, now = ctx.currentTime;
      if (this.music) { const old = this.music; old.stop(now + 3); }
      this.music = null; this.musicNow = mood;
      if (!mood) return;
      this.musicBus.gain.setTargetAtTime(this.musicGain(), now, 0.8);
      const m = MOODS[mood] || MOODS.cosy;
      this.music = String(mood).startsWith('track:') ? this.track(mood.slice(6), elapsed) : m.box ? this.musicBox(m) : m.beat ? this.beat(m) : this.synth(m);
    }
    /**
     * A real music file (from his Drive "Music" folder), looped softly; or one section of it
     * ('<id>@from|loopA|loopB|loud'): played from `from`, then looping A-B with a short crossfade at the
     * seam, or (no loop) on to the end once. `elapsed` is how far into this cue the story already is.
     */
    track(spec, elapsed = 0) {
      const ctx = this.ctx, g = ctx.createGain(); g.gain.value = 0; g.connect(this.musicBus);
      const [id, seg] = String(spec).split('@');
      const [from, a, b, loud, blend] = seg ? seg.split('|').map(Number) : [0, NaN, NaN, 0, 0];
      // blend: a long equal-power crossfade at the seam (slow ambient music hides a seam best that way)
      const looping = seg && b > a, XF = blend > 0 ? blend : 0.06, live = new Set();
      let stopped = false, timer = null;
      const N = 64, curveIn = new Float32Array(N), curveOut = new Float32Array(N);
      for (let i = 0; i < N; i++) { const x = i / (N - 1); curveIn[i] = Math.sin(x * Math.PI / 2); curveOut[i] = Math.cos(x * Math.PI / 2); }
      const play = (buf, at, off, dur, fadeIn) => {
        const src = ctx.createBufferSource(), e = ctx.createGain(); src.buffer = buf; src.connect(e).connect(g);
        if (blend > 0) {
          if (fadeIn) e.gain.setValueCurveAtTime(curveIn, at, XF); else e.gain.setValueAtTime(1, at);
          // (two curves may not overlap: a piece shorter than the blend fades out right after it's in)
          if (dur != null) { e.gain.setValueCurveAtTime(curveOut, Math.max(at + dur, at + (fadeIn ? XF : 0) + 0.005), XF); src.start(at, off, dur + XF); } else src.start(at, off);
        } else {
          e.gain.setValueAtTime(fadeIn ? 0 : 1, at); if (fadeIn) e.gain.linearRampToValueAtTime(1, at + XF);
          if (dur != null) { e.gain.setValueAtTime(1, at + dur); e.gain.linearRampToValueAtTime(0, at + dur + XF); src.start(at, off, dur + XF); } else src.start(at, off);
        }
        live.add(src); src.onended = () => { live.delete(src); src.disconnect(); e.disconnect(); };
        return src;
      };
      (async () => {
        try {
          this.trackBufs = this.trackBufs || new Map();
          if (!this.trackBufs.has(id)) this.trackBufs.set(id, (async () => ctx.decodeAudioData(await (await fetch(await this.opts.trackUrl(id))).arrayBuffer()))());
          const buf = await this.trackBufs.get(id);
          if (stopped) return;
          // Every song brought to the same loudness (a loud master would bury his voice), then the
          // section's own lift for 'loud'.
          this.trackNorm = this.trackNorm || new Map();
          if (!this.trackNorm.has(id)) {
            let e = 0, n = 0; const step = 64;
            for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i += step) { e += d[i] * d[i]; n++; } }
            this.trackNorm.set(id, Math.max(0.15, Math.min(2.5, 0.11 / Math.sqrt(e / Math.max(1, n) + 1e-9))));
          }
          const level = this.trackNorm.get(id) * (loud ? 1.35 : 1);
          const now = ctx.currentTime + 0.03;
          if (!seg) { const src = play(buf, now, 0, null, false); src.loop = true; }
          else if (!looping) { const off = from + elapsed; if (off < buf.duration - 0.1) play(buf, now, off, null, false); }
          else {
            let pos = from + elapsed;
            if (pos >= b) pos = a + ((pos - a) % (b - a)); // already somewhere inside the loop
            play(buf, now, pos, b - pos, false);
            let next = now + (b - pos);
            const sched = () => { while (!stopped && next < ctx.currentTime + 3) { play(buf, next, a, b - a, true); next += b - a; } };
            sched(); timer = setInterval(sched, 1000);
          }
          // a section that's meant to hit (the kick) comes in fast; the rest fade in gently
          // (a blended section slides in as slowly as it blends)
          g.gain.setTargetAtTime(level, ctx.currentTime, blend > 0 ? blend / 3 : seg && !looping ? 0.08 : seg ? 0.5 : 1);
        } catch { /* no music */ }
      })();
      return {
        stop: (when) => {
          stopped = true; clearInterval(timer); g.gain.setTargetAtTime(0, ctx.currentTime, 0.8);
          setTimeout(() => { for (const src of live) { try { src.stop(); } catch { /* done */ } } g.disconnect(); }, Math.max(0, (when - ctx.currentTime) * 1000) + 3000);
        },
      };
    }
    /**
     * The lullaby: a little music box playing a slow waltz (an original tune, F major), every other time
     * round as soft rocking broken chords instead, over a quiet hum, with tiny twinkles drifting
     * left and right like stars.
     */
    musicBox(m) {
      const ctx = this.ctx, out = ctx.createGain(); out.gain.value = 0;
      out.connect(this.musicBus); out.connect(this.reverbBus);
      out.gain.setTargetAtTime(m.vol, ctx.currentTime, 1.5);
      const B = m.beat, BAR = B * 3;
      // chords (low, for the hum) and the tune: [midi, beats] per bar, 3 beats a bar
      const CH = [[41, 53, 57, 60], [38, 50, 53, 57], [34, 50, 53, 58], [36, 48, 52, 55], [41, 53, 57, 60], [33, 48, 52, 57], [34, 50, 53, 58], [36, 48, 52, 55]];
      const TUNE = [
        [[81, 1], [84, 0.5], [81, 0.5], [77, 1]],
        [[86, 1.5], [84, 0.5], [81, 1]],
        [[82, 1], [86, 0.5], [84, 0.5], [82, 1]],
        [[81, 1], [79, 1], [0, 1]],
        [[81, 1], [84, 0.5], [89, 0.5], [88, 1]],
        [[88, 1.5], [86, 0.5], [84, 1]],
        [[86, 1], [84, 0.5], [82, 0.5], [81, 1]],
        [[79, 1], [81, 0.5], [79, 0.5], [77, 1]],
      ];
      const live = new Set();
      const human = () => (Math.random() - 0.5) * 0.03;
      // A music-box tine: bright attack, a few metallic overtones, a long soft ring.
      const tine = (n, at, v, pan = 0) => {
        const f = hz(n), g = ctx.createGain(), p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(v, at + 0.004); g.gain.exponentialRampToValueAtTime(0.0006, at + 2.8);
        for (const [mul, amp] of [[1, 1], [2.756, 0.22], [5.404, 0.07], [2, 0.12]]) {
          const o = ctx.createOscillator(), a = ctx.createGain();
          o.type = 'sine'; o.frequency.value = f * mul; o.detune.value = (Math.random() - 0.5) * 6;
          a.gain.value = amp;
          if (mul > 2.1) { a.gain.setValueAtTime(amp, at); a.gain.exponentialRampToValueAtTime(0.0001, at + 0.5); } // overtones fade fast
          o.connect(a).connect(g); o.start(at); o.stop(at + 2.9); live.add(o); o.onended = () => { live.delete(o); o.disconnect(); };
        }
        if (p) { p.pan.value = pan; g.connect(p).connect(out); } else g.connect(out);
      };
      // The hum: two soft sine voices on the chord, breathing in and out with each bar.
      const hum = (chord, at) => {
        for (const n of chord.slice(0, 3)) {
          const o = ctx.createOscillator(), g = ctx.createGain();
          o.type = n < 45 ? 'triangle' : 'sine'; o.frequency.value = hz(n);
          const v = n < 45 ? 0.05 : 0.022;
          g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(v, at + BAR * 0.4); g.gain.linearRampToValueAtTime(0, at + BAR * 1.15);
          o.connect(g).connect(out); o.start(at); o.stop(at + BAR * 1.2); live.add(o); o.onended = () => { live.delete(o); o.disconnect(); };
        }
      };
      let bar = 0, next = ctx.currentTime + 0.3, alive = true, lastTw = 0;
      const schedule = () => {
        if (!alive) return;
        while (next < ctx.currentTime + 2) {
          const i = bar % 8, round = Math.floor(bar / 8), chord = CH[i];
          hum(chord, next);
          if (round % 2 === 0) {
            // the tune, with a soft low note on each bar's first beat
            let t = 0;
            for (const [n, beats] of TUNE[i]) { if (n) tine(n, next + t * B + human(), 0.11, (Math.random() - 0.5) * 0.3); t += beats; }
            tine(chord[1] + 12, next + human(), 0.05, -0.2);
          } else {
            // rocking broken chords, up and back down: 1 5 8 10 8 5
            const [, r, third, fifth] = chord;
            const seq = [r + 12, fifth + 12, r + 24, third + 24, r + 24, fifth + 12];
            seq.forEach((n, k) => tine(n, next + k * (B / 2) + human(), 0.065, k % 2 ? 0.25 : -0.25));
          }
          // twinkles: tiny high glints from the chord, here and there, drifting left and right
          for (let k = 0; k < 3; k++) {
            const at = next + Math.random() * BAR;
            if (Math.random() < 0.55 && at - lastTw > 0.5) {
              lastTw = at;
              const n = chord[1 + Math.floor(Math.random() * 3)] % 12 + 96 + (Math.random() < 0.35 ? 12 : 0);
              tine(n, at, 0.028 + Math.random() * 0.02, Math.random() * 1.6 - 0.8);
            }
          }
          next += BAR; bar++;
        }
      };
      schedule();
      const timer = setInterval(schedule, 500);
      return {
        stop: (when) => {
          alive = false; clearInterval(timer);
          out.gain.setTargetAtTime(0, ctx.currentTime, 1.4);
          setTimeout(() => { for (const o of live) { try { o.stop(); } catch { /* done */ } } out.disconnect(); }, Math.max(0, (when - ctx.currentTime) * 1000) + 4000);
        },
      };
    }

    /**
     * A beat: kick, clap, hi-hats, 808 bass and keys on a 16-step grid. 'weekend' is a smooth R&B groove
     * (electric piano chords), 'battle' a hard half-time trap beat (hat rolls, a synth arpeggio), 'stealth'
     * a sparse, creeping one (rim clicks, a low drone).
     */
    beat(m) {
      const ctx = this.ctx, out = ctx.createGain(); out.gain.value = 0; out.connect(this.musicBus);
      out.gain.setTargetAtTime(m.vol, ctx.currentTime, 0.8);
      const wet = ctx.createGain(); wet.gain.value = 0.35; wet.connect(this.reverbBus);
      const NB = noiseBuf(ctx, 1), S = 60 / m.bpm / 4, kind = m.beat;
      // A touch of saturation on the bass, so it's heard on phone speakers too.
      const sat = ctx.createWaveShaper(), c = new Float32Array(256);
      for (let i = 0; i < 256; i++) { const x = i / 128 - 1; c[i] = Math.tanh(x * 2.5) / Math.tanh(2.5); }
      sat.curve = c; const satG = ctx.createGain(); satG.gain.value = 0.55; sat.connect(satG).connect(out);
      const env = (g, at, v, a, d) => { g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(v, at + a); g.gain.exponentialRampToValueAtTime(0.0005, at + a + d); };
      const nz = (at, dur, type, freq, v, d, q = 0.7) => {
        const s = ctx.createBufferSource(); s.buffer = NB; const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
        const g = ctx.createGain(); env(g, at, v, 0.002, d); s.connect(f).connect(g).connect(out); s.start(at, Math.random() * 0.7, dur); return g;
      };
      const osc = (type, f, at, dur, dest) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(dest); o.start(at); o.stop(at + dur + 0.05); return o; };
      const kick = (at, v = 1) => {
        const g = ctx.createGain(); env(g, at, 0.9 * v, 0.002, 0.32); g.connect(out);
        const o = osc('sine', 150, at, 0.4, g); o.frequency.setValueAtTime(160, at); o.frequency.exponentialRampToValueAtTime(48, at + 0.12);
        nz(at, 0.02, 'highpass', 3000, 0.25 * v, 0.012);
      };
      const clap = (at, v = 1) => { for (const o of [0, 0.011, 0.023]) nz(at + o, 0.03, 'bandpass', 1400, 0.5 * v, 0.02, 1.2); nz(at + 0.03, 0.25, 'bandpass', 1500, 0.35 * v, 0.16, 1).connect(wet); };
      const rim = (at, v = 1) => { const g = ctx.createGain(); env(g, at, 0.25 * v, 0.001, 0.05); g.connect(out); osc('triangle', 820, at, 0.07, g); nz(at, 0.02, 'bandpass', 2500, 0.2 * v, 0.015, 2); };
      const hat = (at, v = 1, open = false) => nz(at, open ? 0.35 : 0.06, 'highpass', 7500, 0.16 * v, open ? 0.22 : 0.035);
      const bass = (at, n, dur, glide) => {
        const g = ctx.createGain(); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.55, at + 0.01); g.gain.setTargetAtTime(0.0001, at + dur * 0.6, dur * 0.25); g.connect(sat);
        const o = osc('sine', hz(n), at, dur + 0.3, g); if (glide) { o.frequency.setValueAtTime(hz(n), at + dur * 0.55); o.frequency.exponentialRampToValueAtTime(hz(glide), at + dur * 0.8); }
      };
      // Electric piano: a soft sine with a bell-ish overtone, gentle tremolo, warm filter.
      const ep = (notes, at, dur, v = 0.05) => {
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2400; f.connect(out); f.connect(wet);
        for (const n of notes) {
          const g = ctx.createGain(); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(v, at + 0.006); g.gain.setTargetAtTime(v * 0.35, at + 0.05, 0.3); g.gain.setTargetAtTime(0.0001, at + dur, 0.15); g.connect(f);
          osc('sine', hz(n), at, dur + 0.6, g).detune.value = (Math.random() - 0.5) * 8;
          const b = ctx.createGain(); b.gain.setValueAtTime(v * 0.5, at); b.gain.exponentialRampToValueAtTime(0.0001, at + 0.5); b.connect(f); osc('sine', hz(n) * 4, at, 0.5, b);
        }
      };
      const pluck = (n, at, v = 0.05, pan = 0) => {
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 3; f.frequency.setValueAtTime(3800, at); f.frequency.exponentialRampToValueAtTime(500, at + 0.18);
        const g = ctx.createGain(); env(g, at, v, 0.003, 0.22); const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        osc('sawtooth', hz(n), at, 0.3, f); f.connect(g); if (p) { p.pan.value = pan; g.connect(p).connect(out); } else g.connect(out); g.connect(wet);
      };
      const drone = (notes, at, dur, v = 0.025) => {
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700; f.connect(out); f.connect(wet);
        for (const n of notes) for (const d of [-7, 7]) { const g = ctx.createGain(); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(v, at + dur * 0.4); g.gain.linearRampToValueAtTime(0, at + dur * 1.05); g.connect(f); osc('sawtooth', hz(n - 12), at, dur * 1.1, g).detune.value = d; }
      };
      // A cinematic "braam": a low brass-like swell that opens up and closes again.
      const braam = (root, at, dur) => {
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 2; f.frequency.setValueAtTime(150, at); f.frequency.linearRampToValueAtTime(1100, at + dur * 0.3); f.frequency.exponentialRampToValueAtTime(180, at + dur);
        const g = ctx.createGain(); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.13, at + 0.25); g.gain.linearRampToValueAtTime(0, at + dur); f.connect(g); g.connect(out); g.connect(wet);
        for (const [n, d] of [[root - 12, -9], [root - 12, 9], [root - 5, 0], [root, -5]]) osc('sawtooth', hz(n), at, dur, f).detune.value = d;
      };
      const tom = (at, v = 1) => { const g = ctx.createGain(); env(g, at, 0.5 * v, 0.003, 0.4); g.connect(out); const o = osc('sine', 110, at, 0.45, g); o.frequency.exponentialRampToValueAtTime(55, at + 0.3); nz(at, 0.05, 'lowpass', 900, 0.2 * v, 0.05); };
      const P = {
        weekend: { k: [0, 7, 10], c: [4, 12], h: [0, 2, 4, 6, 8, 10, 12, 14] },
        battle: { k: [0, 10], k2: [0, 3, 10, 13], c: [8], h: [0, 2, 4, 6, 8, 10, 12, 14] },
        stealth: { k: [0, 11], c: [], r: [8], h: [0, 2, 4, 6, 8, 10, 12, 14, 3, 11] },
      }[kind];
      let bar = 0, next = ctx.currentTime + 0.1, alive = true;
      const schedule = () => {
        if (!alive) return;
        while (next < ctx.currentTime + 1.2) {
          const i = bar % 4, keys = m.keys[i], root = m.bass[i], at = (st) => next + st * S + (st % 2 ? m.swing * S * 2 : 0);
          const kicks = kind === 'battle' && bar % 2 ? P.k2 : P.k;
          const intro = bar < 2; // let it come in gently: no kick or bass for the first two bars
          if (!intro) for (const st of kicks) { kick(at(st)); const nextK = kicks.find((x) => x > st) ?? 16; bass(at(st), root, (nextK - st) * S, kind === 'battle' && st === 13 && i === 3 ? root + 12 : 0); }
          for (const st of P.c) clap(at(st), intro ? 0.5 : 1);
          for (const st of P.r || []) rim(at(st));
          for (const st of P.h) hat(at(st), (st % 4 ? 0.55 : 0.9) * (kind === 'stealth' ? 0.6 : 1));
          if (kind === 'battle') {
            // hat rolls: a beat now and then splits into quick triplets or 32nds
            const rollAt = [6, 14][Math.floor(Math.random() * 2)], n = Math.random() < 0.5 ? 3 : 4;
            if (Math.random() < 0.7) for (let r = 1; r < n * 2; r++) hat(at(rollAt) + r * (2 * S / (n * 2)), 0.4 + r * 0.05);
            if (bar % 4 === 3) hat(at(14), 0.8, true);
            // the arpeggio, up and down the chord, resting for two bars in every eight
            if (bar % 8 < 6) { const seq = [0, 1, 2, 3, 2, 1, 2, 3]; for (let st = 0; st < 16; st++) pluck(keys[seq[st % 8]] + 12 + (st >= 8 && bar % 2 ? 12 : 0), at(st), 0.032, st % 2 ? 0.3 : -0.3); }
            drone(keys.slice(0, 3), next, 16 * S, 0.018);
            if (bar % 4 === 0 && !intro) braam(m.bass[i] + 12, next, 16 * S * 1.6);
            if (bar % 4 === 3) [12, 13.5, 14, 15].forEach((st, k) => tom(at(st), 0.6 + k * 0.15));
          } else if (kind === 'weekend') {
            ep(keys, at(0), S * 6, 0.05);
            if (Math.random() < 0.7) ep(keys, at(10), S * 4, 0.035);
            // a little melody over the top, sometimes
            for (const st of [3, 6, 13]) if (Math.random() < 0.35) pluck(keys[Math.floor(Math.random() * keys.length)] + 12, at(st), 0.025, (Math.random() - 0.5) * 0.8);
            if (bar % 4 === 3) hat(at(15), 0.5, true);
          } else {
            drone(keys, next, 16 * S, 0.03);
            // a low, muted pulse underneath, like a ticking clock, and a dark swell every four bars
            for (let st = 0; st < 16; st += 2) { const g = ctx.createGain(); env(g, at(st), st % 8 ? 0.05 : 0.09, 0.005, S * 1.5); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 320; f.connect(g).connect(out); osc('sawtooth', hz(root + 12), at(st), S * 1.8, f); }
            if (bar % 4 === 0) braam(root + 12, next, 16 * S * 2);
            for (const st of [2, 9]) if (Math.random() < 0.6) pluck(keys[Math.floor(Math.random() * keys.length)] + 12, at(st), 0.03, (Math.random() - 0.5) * 0.8);
          }
          next += 16 * S; bar++;
        }
      };
      schedule();
      const timer = setInterval(schedule, 250);
      return {
        stop: (when) => {
          alive = false; clearInterval(timer);
          out.gain.setTargetAtTime(0, ctx.currentTime, 0.8);
          setTimeout(() => { out.disconnect(); wet.disconnect(); }, Math.max(0, (when - ctx.currentTime) * 1000) + 3500);
        },
      };
    }

    /** Gentle generated music: warm pads changing chord, with soft chime / piano-like notes. */
    synth(m) {
      const ctx = this.ctx, out = ctx.createGain(); out.gain.value = 0; out.connect(this.musicBus);
      out.connect(this.reverbBus);
      out.gain.setTargetAtTime(m.vol, ctx.currentTime, 1.2);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = m.cut; lp.Q.value = 0.4; lp.connect(out);
      let bar = 0, next = ctx.currentTime + 0.05, alive = true;
      const live = [];
      const pad = (notes, at, dur) => {
        for (const n of notes) for (const det of [-6, 5]) {
          const o = ctx.createOscillator(), g = ctx.createGain();
          o.type = m.minor ? 'triangle' : 'sawtooth'; o.frequency.value = hz(n); o.detune.value = det;
          g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.035, at + dur * 0.35); g.gain.linearRampToValueAtTime(0, at + dur * 1.08);
          o.connect(g).connect(lp); o.start(at); o.stop(at + dur * 1.1); live.push(o);
        }
      };
      const bell = (n, at, v = 0.12) => {
        const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine'; o2.type = 'triangle'; o.frequency.value = hz(n); o2.frequency.value = hz(n) * 2.001;
        g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(v, at + 0.01); g.gain.exponentialRampToValueAtTime(0.0008, at + 3.2);
        const g2 = ctx.createGain(); g2.gain.value = 0.25;
        o.connect(g); o2.connect(g2).connect(g); g.connect(out);
        o.start(at); o2.start(at); o.stop(at + 3.3); o2.stop(at + 3.3); live.push(o, o2);
      };
      const schedule = () => {
        if (!alive) return;
        while (next < ctx.currentTime + 1.5) {
          const chord = m.chords[bar % m.chords.length];
          pad(chord, next, m.bar);
          // Melody notes from the chord, here and there.
          const steps = m.pulse ? 8 : 4;
          for (let i = 0; i < steps; i++) {
            const at = next + (m.bar / steps) * i;
            if (m.pulse ? i % 2 === 0 || Math.random() < m.notes * 0.4 : Math.random() < m.notes) {
              const n = chord[Math.floor(Math.random() * chord.length)] % 12 + m.oct + (Math.random() < 0.3 ? 12 : 0);
              bell(n, at, m.pulse ? 0.07 : 0.11);
            }
          }
          next += m.bar; bar++;
        }
      };
      schedule();
      const timer = setInterval(schedule, 400);
      return {
        stop: (when) => {
          alive = false; clearInterval(timer);
          out.gain.setTargetAtTime(0, ctx.currentTime, 1);
          setTimeout(() => { for (const o of live) { try { o.stop(); } catch { /* done */ } } out.disconnect(); }, Math.max(0, (when - ctx.currentTime) * 1000) + 3000);
        },
      };
    }

    // ---- Sound effects --------------------------------------------------------------------------
    sfx(kind) {
      const ctx = this.ctx, now = ctx.currentTime, out = this.sfxBus;
      const noise = (dur, filter, freq, q, env) => {
        const s = ctx.createBufferSource(); s.buffer = noiseBuf(ctx, dur);
        const f = ctx.createBiquadFilter(); f.type = filter; f.frequency.value = freq; f.Q.value = q || 0.7;
        const g = ctx.createGain(); env(g.gain, f.frequency);
        s.connect(f).connect(g).connect(out); s.start(now); s.stop(now + dur);
      };
      const tone = (freq, at, dur, vol, type = 'sine', bend = 1) => {
        const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(freq, at); o.frequency.exponentialRampToValueAtTime(freq * bend, at + dur);
        g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + 0.01); g.gain.exponentialRampToValueAtTime(0.0008, at + dur);
        o.connect(g).connect(out); o.start(at); o.stop(at + dur + 0.05);
      };
      // One short filtered noise hit, at any time.
      const burst = (at, dur, type, freq, vol) => {
        const s = ctx.createBufferSource(); s.buffer = noiseBuf(ctx, dur); const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
        const g = ctx.createGain(); g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0008, at + dur);
        s.connect(f).connect(g).connect(out); s.start(at); s.stop(at + dur + 0.02);
      };
      // A gunshot: a sharp crack, the bang, a thump of weight, and a short echo behind it.
      const shotBuf = this.shotBuf || (this.shotBuf = noiseBuf(ctx, 3));
      const shot = (at, { vol = 0.6, body = 1300, thump = 1, tail = 0.35, tailLen = 0.7, far = false } = {}) => {
        vol *= 0.55;
        const hit = (type, freq, v, d, q = 0.8) => { const s = ctx.createBufferSource(); s.buffer = shotBuf; const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; const g = ctx.createGain(); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(v, at + 0.002); g.gain.exponentialRampToValueAtTime(0.0006, at + d); s.connect(f).connect(g).connect(out); s.start(at, Math.random() * 2, d + 0.05); };
        if (!far) hit('highpass', 2500, vol * 0.9, 0.025);
        hit(far ? 'lowpass' : 'bandpass', body, vol, far ? 0.18 : 0.11);
        hit('lowpass', far ? 300 : 650, vol * tail, tailLen);
        const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(140, at); o.frequency.exponentialRampToValueAtTime(45, at + 0.12);
        g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol * 0.8 * thump, at + 0.003); g.gain.exponentialRampToValueAtTime(0.0006, at + 0.18); o.connect(g).connect(out); o.start(at); o.stop(at + 0.2);
      };
      switch (kind) {
        case 'thunder':
          noise(4.5, 'lowpass', 900, 0.5, (g, f) => { g.setValueAtTime(0, now); g.linearRampToValueAtTime(1, now + 0.08); g.exponentialRampToValueAtTime(0.4, now + 0.6); g.linearRampToValueAtTime(0.6, now + 1.1); g.exponentialRampToValueAtTime(0.001, now + 4.4); f.setValueAtTime(1400, now); f.exponentialRampToValueAtTime(120, now + 3); });
          break;
        case 'rain':
          noise(8, 'bandpass', 2400, 0.4, (g) => { g.setValueAtTime(0, now); g.linearRampToValueAtTime(0.35, now + 3); g.linearRampToValueAtTime(0.3, now + 6); g.linearRampToValueAtTime(0, now + 8); });
          break;
        case 'wind':
          noise(6, 'bandpass', 500, 2, (g, f) => { g.setValueAtTime(0, now); g.linearRampToValueAtTime(0.5, now + 2); g.linearRampToValueAtTime(0, now + 6); f.setValueAtTime(300, now); f.linearRampToValueAtTime(1100, now + 2.5); f.linearRampToValueAtTime(400, now + 6); });
          break;
        case 'waves':
          for (const off of [0, 3.2]) { const at = now + off; const s = ctx.createBufferSource(); s.buffer = noiseBuf(ctx, 3.6); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(300, at); f.linearRampToValueAtTime(1600, at + 1.6); f.linearRampToValueAtTime(400, at + 3.5); const g = ctx.createGain(); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.45, at + 1.5); g.gain.linearRampToValueAtTime(0, at + 3.5); s.connect(f).connect(g).connect(out); s.start(at); s.stop(at + 3.6); }
          break;
        case 'heartbeat':
          for (let i = 0; i < 5; i++) { const at = now + i * 0.85; tone(55, at, 0.18, 0.8, 'sine', 0.6); tone(50, at + 0.22, 0.2, 0.6, 'sine', 0.6); }
          break;
        case 'knock':
          for (const off of [0, 0.22, 0.44]) { const at = now + off; tone(180, at, 0.09, 0.7, 'triangle', 0.5); }
          break;
        case 'chimes':
          [84, 88, 91, 96, 91].forEach((n, i) => tone(hz(n), now + i * 0.28, 2.5, 0.12, 'sine'));
          break;
        case 'footsteps':
          for (let i = 0; i < 6; i++) { const at = now + i * 0.55; const s = ctx.createBufferSource(); s.buffer = noiseBuf(ctx, 0.12); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600; const g = ctx.createGain(); g.gain.setValueAtTime(0.6, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.11); s.connect(f).connect(g).connect(out); s.start(at); }
          break;
        case 'birds':
          for (let i = 0; i < 7; i++) { const at = now + i * 0.35 + Math.random() * 0.2; tone(2600 + Math.random() * 900, at, 0.12, 0.08, 'sine', 1.35); }
          break;
        case 'rifle': // two bursts, then brass tinkling down
          [0, 0.07, 0.14, 0.21, 0.28, 0.35, 0.42, 0.49, 0.56, 1.1, 1.17, 1.24, 1.31, 1.38, 1.45].forEach((t) => shot(now + t, { vol: 0.5 + Math.random() * 0.15, body: 1300 }));
          for (let i = 0; i < 4; i++) tone(4200 + Math.random() * 2000, now + 0.6 + i * 0.25 + Math.random() * 0.1, 0.08, 0.03, 'sine');
          break;
        case 'pistol':
          [0, 0.33, 0.62].forEach((t) => shot(now + t, { vol: 0.55, body: 1900, tail: 0.25 }));
          break;
        case 'sniper':
          shot(now, { vol: 0.9, body: 800, thump: 1.4, tail: 0.7, tailLen: 2.6 });
          [1.1, 1.35, 1.7].forEach((t, i) => tone(i === 1 ? 900 : 1500, now + t, 0.05, 0.12, 'square', 0.7)); // the bolt
          break;
        case 'explosion': {
          tone(90, now, 1.4, 0.5, 'sine', 0.3);
          noise(3.2, 'lowpass', 1600, 0.6, (g, f) => { g.setValueAtTime(0, now); g.linearRampToValueAtTime(0.55, now + 0.02); g.exponentialRampToValueAtTime(0.001, now + 3.1); f.setValueAtTime(2600, now); f.exponentialRampToValueAtTime(90, now + 2.5); });
          for (let i = 0; i < 9; i++) { const at = now + 0.4 + Math.random() * 1.6; burst(at, 0.03, 'bandpass', 1500 + Math.random() * 2500, 0.08 + Math.random() * 0.08); } // debris
          break;
        }
        case 'reload':
          burst(now, 0.03, 'bandpass', 2600, 0.35); tone(700, now, 0.05, 0.12, 'square', 0.8); // mag out
          burst(now + 0.15, 0.25, 'bandpass', 1800, 0.06);
          burst(now + 0.55, 0.04, 'bandpass', 2200, 0.5); tone(520, now + 0.55, 0.06, 0.15, 'square', 0.8); // mag in
          burst(now + 0.9, 0.08, 'bandpass', 3200, 0.3); burst(now + 1.02, 0.04, 'bandpass', 2400, 0.5); tone(600, now + 1.02, 0.05, 0.14, 'square', 0.7); // charging handle
          break;
        case 'whizz':
          for (let i = 0; i < 4; i++) {
            const at = now + i * 0.32 + Math.random() * 0.12, o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
            o.type = 'sine'; o.frequency.setValueAtTime(3400, at); o.frequency.exponentialRampToValueAtTime(700, at + 0.18);
            g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.14, at + 0.06); g.gain.exponentialRampToValueAtTime(0.0008, at + 0.2);
            o.connect(g); if (p) { p.pan.setValueAtTime(i % 2 ? 0.9 : -0.9, at); p.pan.linearRampToValueAtTime(i % 2 ? -0.9 : 0.9, at + 0.2); g.connect(p).connect(out); } else g.connect(out);
            o.start(at); o.stop(at + 0.25); burst(at + 0.15, 0.02, 'highpass', 3000, 0.25);
          }
          break;
        case 'firefight': // far away: muffled bursts and the odd boom
          for (let b = 0; b < 6; b++) { const at = now + b * 1.1 + Math.random() * 0.6, n = 2 + Math.floor(Math.random() * 6); for (let i = 0; i < n; i++) shot(at + i * 0.09, { vol: 0.16, body: 500, thump: 0.3, tail: 0.5, far: true }); }
          tone(70, now + 3.3, 1.2, 0.3, 'sine', 0.4); tone(65, now + 6.2, 1.2, 0.25, 'sine', 0.4);
          break;
        case 'plane': {
          const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420; const g = ctx.createGain();
          g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(0.14, now + 1.5); g.gain.linearRampToValueAtTime(0.13, now + 5); g.gain.linearRampToValueAtTime(0, now + 7);
          for (const fr of [78, 79.5, 156]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr; o.connect(f); o.start(now); o.stop(now + 7.1); }
          f.connect(g).connect(out);
          noise(7, 'lowpass', 300, 0.5, (gg) => { gg.setValueAtTime(0, now); gg.linearRampToValueAtTime(0.25, now + 1.5); gg.linearRampToValueAtTime(0, now + 7); });
          break;
        }
        case 'glass': { // a sharp crack, the splinter running through it, then little shards ringing
          burst(now, 0.05, 'highpass', 3500, 0.55); burst(now + 0.012, 0.18, 'bandpass', 5200, 0.3);
          for (let i = 0; i < 7; i++) burst(now + 0.05 + i * 0.045 + Math.random() * 0.03, 0.03, 'highpass', 4000 + Math.random() * 3000, 0.22 - i * 0.02);
          for (let i = 0; i < 9; i++) { const at = now + 0.25 + i * 0.13 + Math.random() * 0.12; tone(3200 + Math.random() * 3800, at, 0.5 + Math.random() * 0.5, 0.035 + Math.random() * 0.025, 'sine'); }
          break;
        }
        case 'smoke':
          burst(now, 0.03, 'bandpass', 2500, 0.4); // the pin
          noise(3.5, 'highpass', 2500, 0.5, (g) => { g.setValueAtTime(0, now); g.setValueAtTime(0, now + 0.5); g.linearRampToValueAtTime(0.25, now + 0.8); g.linearRampToValueAtTime(0, now + 3.4); });
          break;
        default:
      }
    }
  }
  Stage.MOODS = Object.fromEntries(Object.entries(MOODS).map(([k, v]) => [k, v.label]));
  Stage.VOICE = VOICE;
  Stage.SFX = SFX;
  Stage.context = context;
  window.Stage = Stage;
})();
