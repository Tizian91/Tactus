'use strict';
/*
 * Sound: drum sounds made with the Web Audio API (no sample files needed), and the player.
 *
 *   TC.audio.hit(art, time, vel, choke)   one drum stroke (art = drum map id) at AudioContext time
 *   TC.audio.preview(note)                 play a note right now (when it is written)
 *   TC.player.play(fromBar) / stop() / toggle()
 *
 * The player plays a timeline (playback.js) with a look-ahead scheduler: every 25 ms it hands
 * the strokes of the next 150 ms to the audio clock, which plays them sample-exact.
 * Changes to the score while it plays are heard from the next stroke on (the timeline is
 * rebuilt); the cursor runs along and the view follows it.
 *
 * The sounds are synthesized: kick = falling sine, snare = noise + tone, toms = falling sines,
 * hi-hats / cymbals = filtered noise + six "metallic" square waves (like the TR-808).
 * Real samples could replace them later (phase 3+).
 */
(function (TC) {
  const S = TC.state;
  const AU = (TC.audio = {});
  let ctx = null, master = null, noise = null, clickOut = null;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.ratio.value = 4;
    master = ctx.createGain();
    master.gain.value = S.settings.volume === undefined ? 0.8 : S.settings.volume;
    master.connect(comp);
    comp.connect(ctx.destination);
    // the click: its own way out - not under the volume slider, not pressed down by the compressor of the drums
    clickOut = ctx.createGain();
    const ccomp = ctx.createDynamicsCompressor();
    ccomp.threshold.value = -3;
    ccomp.ratio.value = 12;
    clickOut.connect(ccomp);
    ccomp.connect(ctx.destination);
    // two seconds of white noise, shared by all noisy sounds
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  }
  AU.context = () => ensure();
  /**
   * Seconds between a sound handed to the audio clock and the moment it is heard: what the browser
   * reports for the output device, plus the extra delay set in the panel (Bluetooth often reports too little).
   */
  AU.reportedDelay = () => (ctx ? ctx.outputLatency || ctx.baseLatency || 0 : 0);
  AU.outputDelay = () => AU.reportedDelay() + TC.clamp(Number(S.settings.audioDelay) || 0, 0, 500) / 1000;
  AU.now = () => (ctx ? ctx.currentTime : 0);
  AU.sampleRate = () => (ctx ? ctx.sampleRate : 0);
  AU.setVolume = (v) => { if (master) master.gain.setTargetAtTime(v, ctx.currentTime, 0.02); };

  // ---- Building blocks -------------------------------------------------------------------

  /** Gain with a quick attack and an exponential decay to silence. */
  function env(out, t, peak, decay, attack = 0.001) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(out);
    return g;
  }
  function noiseSrc(t, len) {
    const s = ctx.createBufferSource();
    s.buffer = noise;
    s.start(t, Math.random() * 1.5);
    s.stop(t + len);
    return s;
  };
  function filter(type, freq, q = 0.7) {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }
  /** Sine / triangle falling from f1 to f2. */
  function tone(out, t, type, f1, f2, glide, peak, decay) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f1, t);
    o.frequency.exponentialRampToValueAtTime(f2, t + glide);
    o.connect(env(out, t, peak, decay));
    o.start(t);
    o.stop(t + decay + 0.05);
  }
  /** Filtered noise burst. */
  function hiss(out, t, type, freq, q, peak, decay, attack) {
    const f = filter(type, freq, q);
    f.connect(env(out, t, peak, decay, attack));
    noiseSrc(t, decay + 0.1).connect(f);
    return f;
  }
  /** Six detuned square waves (cymbal / hi-hat colour) through a band and a high pass. */
  function metal(out, t, base, band, peak, decay, attack = 0.001) {
    const hp = filter('highpass', band * 0.7);
    const bp = filter('bandpass', band, 0.8);
    bp.connect(hp);
    hp.connect(env(out, t, peak, decay, attack));
    [2, 3, 4.16, 5.43, 6.79, 8.21].forEach((r) => {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = base * r;
      o.connect(bp);
      o.start(t);
      o.stop(t + attack + decay + 0.05);
    });
  }

  const TOM_HZ = { 50: 190, 48: 160, 47: 135, 45: 115, 41: 92, 43: 82 };

  /** One drum stroke. art: drum map id; vel 0 … 1; choke: stopped cymbal (short); track: whose kit profile / MIDI output (playing through MIDI). */
  AU.hit = function (art, t, vel = 0.72, choke = false, dest = null, track = null) {
    if (!ensure()) return;
    const a = TC.drums.byId(art);
    if (!a) return;
    // playback through a MIDI output (Cubase …): the stroke goes there; Tactus' sounds only if wanted
    if (TC.midiOut && TC.midiOut.trackActive(track)) {
      TC.midiOut.hit(art, t, vel, ctx, track);
      if (!S.settings.midiOutSynth) return;
    }
    const out = AU.panOut(dest || master, track), v = Math.max(0.05, Math.min(1.2, vel)) * AU.trackGain(track);
    // recorded sounds (js/samples.js) when switched on and loaded; else the synth below
    if (S.settings.samples && TC.samples) {
      if (TC.samples.play(ctx, a.id, t, v, choke, out)) return;
      if (TC.samples.state() === 'off') TC.samples.load(ctx);
    }
    const cut = (d) => (choke ? Math.min(d, 0.12) : d);
    switch (a.id) {
      case 36: case 35: // kick
        tone(out, t, 'sine', a.id === 35 ? 130 : 150, 42, 0.11, 1.0 * v, 0.42);
        hiss(out, t, 'lowpass', 2500, 0.7, 0.25 * v, 0.012);
        break;
      case 38: case 40: // snare
        tone(out, t, 'triangle', 220, 165, 0.05, 0.55 * v, 0.1);
        hiss(out, t, 'highpass', 1400, 0.6, 0.6 * v, a.id === 40 ? 0.14 : 0.2);
        hiss(out, t, 'bandpass', 4200, 0.9, 0.25 * v, 0.12);
        break;
      case 91: // rimshot
        tone(out, t, 'triangle', 420, 330, 0.03, 0.55 * v, 0.06);
        hiss(out, t, 'highpass', 1600, 0.6, 0.8 * v, 0.22);
        hiss(out, t, 'bandpass', 2800, 4, 0.6 * v, 0.03);
        break;
      case 37: // side stick
        tone(out, t, 'square', 1250, 900, 0.01, 0.25 * v, 0.03);
        hiss(out, t, 'bandpass', 2100, 3, 0.7 * v, 0.045);
        break;
      case 31: // sticks
        hiss(out, t, 'bandpass', 3200, 4, 0.9 * v, 0.035);
        break;
      case 39: // clap: three quick bursts and a tail
        [0, 0.011, 0.023].forEach((dt) => hiss(out, t + dt, 'bandpass', 1300, 1.2, 0.6 * v, 0.02));
        hiss(out, t + 0.03, 'bandpass', 1200, 1, 0.45 * v, 0.16);
        break;
      case 42: // hi-hat closed
        metal(out, t, 40, 10000, 0.35 * v, 0.045);
        hiss(out, t, 'highpass', 7500, 0.7, 0.35 * v, 0.04);
        break;
      case 44: // pedal hi-hat
        metal(out, t, 40, 9000, 0.25 * v, 0.03, 0.004);
        hiss(out, t, 'highpass', 6000, 0.7, 0.22 * v, 0.03, 0.004);
        break;
      case 92: case 46: { // half open / open hi-hat
        const d = cut(a.id === 92 ? 0.16 : 0.42);
        metal(out, t, 40, 10000, 0.33 * v, d);
        hiss(out, t, 'highpass', 7000, 0.7, 0.35 * v, d);
        break;
      }
      case 51: case 93: case 94: case 126: case 59: { // ride
        const d = cut(a.id === 93 || a.id === 59 ? 1.1 : 0.9);
        metal(out, t, TC.drums.base(a).line === 2 ? 52 : 60, 6000, 0.22 * v, d);
        hiss(out, t, 'bandpass', 8500, 1.5, 0.12 * v, d * 0.7);
        tone(out, t, 'sine', 3100, 3000, 0.1, 0.05 * v, 0.6);
        break;
      }
      case 53: case 127: // ride bell
        metal(out, t, 80, 4000, 0.22 * v, cut(1.0));
        tone(out, t, 'sine', 1580, 1560, 0.1, 0.18 * v, 0.9);
        tone(out, t, 'sine', 2370, 2350, 0.1, 0.1 * v, 0.6);
        break;
      case 49: case 97: case 57: case 98: { // crash
        const d = cut(a.id === 57 || a.id === 98 ? 1.2 : 1.5);
        hiss(out, t, 'highpass', 4500, 0.5, 0.55 * v, d, 0.004);
        metal(out, t, a.id === 57 || a.id === 98 ? 48 : 55, 7500, 0.3 * v, d * 0.8, 0.004);
        break;
      }
      case 55: case 95: // splash
        hiss(out, t, 'highpass', 6000, 0.5, 0.5 * v, cut(0.55), 0.002);
        metal(out, t, 70, 9000, 0.25 * v, cut(0.45));
        break;
      case 52: case 96: // china
        hiss(out, t, 'bandpass', 3800, 0.8, 0.6 * v, cut(1.1), 0.003);
        metal(out, t, 37, 5000, 0.35 * v, cut(0.9), 0.003);
        break;
      case 30: // reverse cymbal: swells up
        hiss(out, t, 'highpass', 4000, 0.5, 0.5 * v, 0.05, 0.9);
        break;
      case 54: // tambourine
        [0, 0.012, 0.03].forEach((dt, k) => metal(out, t + dt, 110, 9500, (0.3 - k * 0.07) * v, 0.12));
        hiss(out, t, 'highpass', 8000, 0.7, 0.3 * v, 0.18);
        break;
      case 244: // pedal hi-hat open (foot splash)
        metal(out, t, 40, 9500, 0.3 * v, 0.28, 0.004);
        hiss(out, t, 'highpass', 6500, 0.7, 0.3 * v, 0.26, 0.004);
        break;
      case 82: // shaker
        hiss(out, t, 'highpass', 5500, 0.8, 0.35 * v, 0.07, 0.015);
        break;
      case 75: // claves / click
        tone(out, t, 'sine', 2500, 2450, 0.005, 0.5 * v, 0.06);
        break;
      default:
        if (a.el === 'tom' && a.tech === 'rim') { // rim only: a click with a little of the tom
          const f = TOM_HZ[a.tom] || 120;
          tone(out, t, 'square', 1100, 850, 0.01, 0.2 * v, 0.03);
          hiss(out, t, 'bandpass', 2000, 3, 0.6 * v, 0.04);
          tone(out, t, 'sine', f * 1.6, f, 0.04, 0.2 * v, 0.15);
        } else if (a.el === 'tom') {
          const f = TOM_HZ[a.tom || a.id] || 120;
          tone(out, t, 'sine', f * 1.6, f, 0.06, 0.9 * v, 0.45);
          tone(out, t, 'triangle', f * 2.2, f * 1.5, 0.05, 0.12 * v, 0.12);
          hiss(out, t, 'lowpass', 3000, 0.7, 0.18 * v, 0.05);
          if (a.tech === 'rimshot') hiss(out, t, 'bandpass', 2800, 4, 0.55 * v, 0.03); // the crack of the rim
        } else if (a.el === 'cowbell') {
          const gl = TC.drums.base(a).line, f = gl === 1 ? 480 : gl === -1 ? 640 : 560;
          const bp = filter('bandpass', f * 1.5, 2);
          bp.connect(env(out, t, 0.35 * v, TC.drums.base(a).head === 'x' ? 0.08 : 0.28));
          [f, f * 1.48].forEach((hz) => {
            const o = ctx.createOscillator();
            o.type = 'square';
            o.frequency.value = hz;
            o.connect(bp);
            o.start(t);
            o.stop(t + 0.35);
          });
        } else {
          hiss(out, t, 'bandpass', 2000, 1, 0.5 * v, 0.1);
        }
    }
  };

  /** Where the clicks of a run go: a gain on the click's own output (stop() fades it). */
  AU.clickBus = function () {
    if (!ensure()) return null;
    const g = ctx.createGain();
    g.connect(clickOut);
    return g;
  };
  /**
   * Metronome click (2 = first beat of the bar): a sine with a little bite (a short triangle an octave up), on its
   * own output - its loudness is the click slider alone (0 … 2), not the volume slider.
   */
  AU.click = function (t, strong, vel = 0.8, dest = null) {
    if (!ensure()) return;
    const k = S.settings.clickVol, loud = Number.isFinite(k) ? TC.clamp(k, 0, 2) : 1;
    if (loud <= 0) return;
    const f = strong === 2 ? 1760 : 1320, out = dest || clickOut;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = f;
    o.connect(env(out, t, 0.9 * vel * loud, 0.045));
    const b = ctx.createOscillator();
    b.type = 'triangle';
    b.frequency.value = f * 2;
    b.connect(env(out, t, 0.35 * vel * loud, 0.012));
    o.start(t);
    b.start(t);
    o.stop(t + 0.08);
    b.stop(t + 0.03);
  };

  /**
   * A melody tone: a soft synth voice (two slightly detuned oscillators through a low-pass, "ooh"-like)
   * from t for dur seconds. pitch: MIDI note. Through a MIDI output: the note goes there (channel and
   * program of the track).
   */
  /**
   * Sound families of the melody synth (TC.soundFamily: the General MIDI program decides):
   * osc [type, detune (cents), level] · attack s · sus: level it settles to (0 = dies away, a struck string) ·
   * tau: how fast it settles / dies (s) · rel: release (s) · cut: low-pass at this many times the pitch · gain.
   */
  const FAMILY = {
    voice: { osc: [['triangle', -4, 0.8], ['sawtooth', 5, 0.18]], attack: 0.04, sus: 0.75, tau: 0.15, rel: 0.12, cut: 4, gain: 0.22 },
    piano: { osc: [['triangle', 0, 0.75], ['sine', 1200, 0.18], ['sawtooth', 0, 0.2]], attack: 0.004, sus: 0, tau: 0.55, rel: 0.12, cut: 7, fenv: { from: 14, to: 4, tau: 0.3 }, gain: 0.3 },
    epiano: { osc: [['sine', 0, 0.9], ['sine', 1200, 0.14], ['triangle', 2400, 0.04]], attack: 0.005, sus: 0.1, tau: 0.7, rel: 0.2, cut: 6, gain: 0.3 },
    organ: { osc: [['sine', 0, 0.5], ['sine', 1200, 0.35], ['square', 1902, 0.08]], attack: 0.01, sus: 1, tau: 0.05, rel: 0.05, cut: 8, gain: 0.18 },
    guitar: { osc: [['sawtooth', 0, 0.45], ['triangle', 3, 0.55]], attack: 0.003, sus: 0, tau: 0.45, rel: 0.1, cut: 3.5, gain: 0.28 },
    dist: { osc: [['sawtooth', -7, 0.5], ['square', 7, 0.4]], attack: 0.006, sus: 0.8, tau: 0.3, rel: 0.1, cut: 9, gain: 0.13 },
    bass: { osc: [['triangle', 0, 0.9], ['sawtooth', 0, 0.22]], attack: 0.008, sus: 0.35, tau: 0.6, rel: 0.08, cut: 3, gain: 0.34 },
    strings: { osc: [['sawtooth', -6, 0.5], ['sawtooth', 6, 0.5]], attack: 0.15, sus: 0.9, tau: 0.2, rel: 0.3, cut: 3, gain: 0.16 },
    brass: { osc: [['sawtooth', 0, 0.8], ['sawtooth', 4, 0.2]], attack: 0.05, sus: 0.8, tau: 0.2, rel: 0.1, cut: 5, gain: 0.16 },
    reed: { osc: [['square', 0, 0.5], ['sawtooth', 4, 0.3]], attack: 0.04, sus: 0.8, tau: 0.2, rel: 0.1, cut: 3, gain: 0.16 },
    flute: { osc: [['sine', 0, 0.9], ['triangle', 0, 0.2]], attack: 0.08, sus: 0.85, tau: 0.2, rel: 0.12, cut: 3, gain: 0.26 },
    lead: { osc: [['square', -5, 0.5], ['sawtooth', 5, 0.4]], attack: 0.01, sus: 0.85, tau: 0.1, rel: 0.08, cut: 6, gain: 0.13 },
    pad: { osc: [['sawtooth', -8, 0.4], ['sawtooth', 8, 0.4], ['triangle', 0, 0.3]], attack: 0.4, sus: 0.9, tau: 0.3, rel: 0.6, cut: 2, gain: 0.15 },
  };

  /**
   * Each offered sound (TC.MELODY_SOUNDS, by General MIDI program) its own settings on top of its family,
   * so the sounds of one group differ: fenv = filter sweep { from, to, tau } (times the pitch: a plucked string
   * gets darker), vib = vibrato [rate Hz, depth cents, delay s].
   */
  const SOUND = {
    53: { vib: [5, 12, 0.25] },                                                                       // voice (oohs)
    52: { osc: [['sawtooth', -10, 0.35], ['sawtooth', 10, 0.35], ['triangle', 0, 0.4]], attack: 0.12, sus: 0.85, cut: 2.5, gain: 0.14, vib: [4.5, 8, 0.2] }, // choir
    // guitars: nylon soft, dark and short · steel bright and shimmering, rings long · clean electric round and held
    24: { osc: [['triangle', 0, 0.9], ['sine', 0, 0.3]], attack: 0.01, sus: 0, tau: 0.3, fenv: { from: 3, to: 1.2, tau: 0.08 }, gain: 0.36 },  // nylon
    25: { osc: [['sawtooth', -6, 0.45], ['sawtooth', 6, 0.45], ['sawtooth', 1200, 0.12]], attack: 0.002, sus: 0, tau: 1.1, fenv: { from: 18, to: 5, tau: 0.35 }, gain: 0.3 }, // steel
    27: { osc: [['square', 0, 0.45], ['sine', 0, 0.5]], attack: 0.004, sus: 0.55, tau: 0.25, fenv: { from: 5, to: 2.5, tau: 0.15 }, vib: [6, 6, 0.4], gain: 0.2 }, // clean electric
    29: { vib: [5.5, 10, 0.3] },                                                                      // overdrive
    33: { fenv: { from: 9, to: 2.5, tau: 0.12 } },                                                    // electric bass
    32: { osc: [['sine', 0, 0.9], ['triangle', 0, 0.3]], attack: 0.03, sus: 0.25, tau: 0.8, cut: 2, gain: 0.42 }, // double bass
    38: { osc: [['sawtooth', 0, 0.7], ['square', -1200, 0.4]], attack: 0.005, sus: 0.6, tau: 0.3, cut: 2, fenv: { from: 10, to: 2, tau: 0.12 }, gain: 0.18 }, // synth bass
    48: { vib: [5, 6, 0.3] },                                                                         // strings
    40: { osc: [['sawtooth', 0, 0.8], ['sawtooth', 3, 0.2]], attack: 0.08, sus: 0.9, cut: 5, vib: [6, 18, 0.25], gain: 0.15 }, // violin
    42: { osc: [['sawtooth', 0, 0.8], ['triangle', 0, 0.3]], attack: 0.1, sus: 0.9, cut: 2.5, vib: [5, 15, 0.3], gain: 0.2 }, // cello
    56: { fenv: { from: 1.5, to: 5, tau: 0.08 } },                                                    // trumpet: opens up
    65: { vib: [5, 10, 0.3] },                                                                        // alto sax
    73: { vib: [5, 8, 0.3] },                                                                         // flute
    80: { osc: [['square', -5, 0.5], ['square', 5, 0.4]], cut: 6 },                                   // lead square
    81: { osc: [['sawtooth', -7, 0.5], ['sawtooth', 7, 0.5]], cut: 8, gain: 0.12 },                   // lead saw
  };

  /** A track's fader (track.volume 0 … 127, 100 = as before) as a gain for Tactus' sounds. */
  AU.trackGain = (track) => (track && Number.isInteger(track.volume) ? Math.max(0, track.volume) / 100 : 1);
  /**
   * Where a sound of `track` goes: through a panner of its own when the track is placed left / right (track.pan
   * -100 … 100), else straight to `out`. (A panner per stroke: it goes with the sound.)
   */
  AU.panOut = function (out, track) {
    const p = track && Number(track.pan);
    if (!p || !ctx.createStereoPanner) return out;
    const n = ctx.createStereoPanner();
    n.pan.value = Math.max(-1, Math.min(1, p / 100));
    n.connect(out);
    return n;
  };

  /**
   * A tone of a melody track (or the chord pad). beat: seconds of a quarter at that place (playing) - a slow attack
   * stays within 1/8 of it and the release within 1/3 of it, so a pad or strings come in on time at a slow tempo and
   * the chord before makes room (75 BPM: a pad swells in 0.1 s, not 0.4 s); without it (a tone tapped): as the sound is.
   */
  /**
   * how: a way of playing at the note (js/keyswitch.js KS.soundOf) - only Tactus' own sound follows it (a VST gets its
   * keyswitch and plays it itself): palm muted / half (shorter, darker), dead (a short click), staccato … (shorter),
   * accent (louder), pizz. (plucked), vibrato, bend, slide in, hammer-on (no new attack), legato (into the next note).
   */
  AU.tone = function (pitch, t, dur, vel = 0.72, dest = null, track = null, beat = 0, how = null) {
    if (!ensure()) return;
    // the chord pad: its own MIDI output only (if connected; else here), never the drums' output
    const toMidi = TC.midiOut && (track && track.ownPort ? !S.settings.midiOff && TC.midiOut.connected(track.midiOut) : TC.midiOut.trackActive(track) && !(track && track.synthOnly));
    if (toMidi) {
      TC.midiOut.note(pitch, t, dur, vel, ctx, track);
      if (!S.settings.midiOutSynth) return;
    }
    const prog = track ? track.program : TC.MELODY_PROGRAM;
    const F = Object.assign({}, FAMILY[TC.soundFamily(prog)] || FAMILY.voice, SOUND[prog] || {});
    const out = AU.panOut(dest || master, track), hz = 440 * Math.pow(2, (pitch - 69) / 12);
    let v = Math.max(0.05, Math.min(1.2, vel)) * F.gain * AU.trackGain(track);
    const w = how || {};
    if (w.dur) dur *= w.dur;
    if (w.vel) v = Math.min(1.4 * F.gain, v * w.vel);
    if (w.legato) dur *= 1.06;
    if (w.mute) {
      // palm muted: short, the string damped at once, the bright part gone (half muted: half as much)
      dur = Math.min(dur, w.mute >= 1 ? 0.2 : 0.4);
      F.sus *= 1 - 0.7 * w.mute;
      F.tau = Math.max(0.03, F.tau * (1 - 0.6 * w.mute));
      F.cut = (F.cut || 4) * (1 - 0.55 * w.mute);
      if (F.fenv) F.fenv = { from: F.fenv.from * (1 - 0.5 * w.mute), to: F.fenv.to * (1 - 0.55 * w.mute), tau: F.fenv.tau };
    }
    if (w.dead) { dur = 0.05; v *= 0.55; F.sus = 0; F.tau = 0.02; F.cut = 1.2; F.fenv = null; } // (a click, hardly a tone)
    if (w.pluck) { dur = Math.min(dur, 0.3); F.sus = 0; F.tau = 0.09; F.attack = 0.005; }
    if (w.soft) { v *= 0.85; F.attack = Math.max(F.attack, 0.03); }
    if (w.vib && !F.vib) F.vib = [5.5, 22, 0.12];
    dur = Math.max(w.dead ? 0.04 : 0.08, dur);
    const end = t + dur, rel = beat > 0 ? Math.min(F.rel, Math.max(0.08, beat / 3)) : F.rel;
    // a short note does not wait for a slow attack (a pad's eighth would else swell after its end and break off);
    // playing: within 1/8 of a beat
    const att = Math.min(F.attack, dur * 0.6, beat > 0 ? Math.max(0.015, beat / 8) : Infinity), top = t + att;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, top);                                      // attack
    if (end > top + 0.005) g.gain.setTargetAtTime(Math.max(0.0001, v * F.sus), top, F.tau); // settles (or dies away: a struck string)
    g.gain.setTargetAtTime(0.0001, Math.max(end, top), rel / 3);                 // release (never before the attack is done)
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    const cut = (k) => Math.min(12000, hz * k + 400);
    if (F.fenv) {
      lp.frequency.setValueAtTime(cut(F.fenv.from), t);
      lp.frequency.setTargetAtTime(cut(F.fenv.to), t + 0.005, F.fenv.tau);
    } else lp.frequency.value = cut(F.cut);
    lp.Q.value = 0.8;
    lp.connect(g);
    g.connect(out);
    const stop = Math.max(end, top) + rel * 2 + 0.05;
    let lfo = null;
    if (F.vib && dur > F.vib[2]) {
      // vibrato: a slow wave on the detune of every oscillator, fading in after its delay
      lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = F.vib[0];
      depth.gain.setValueAtTime(0, t);
      depth.gain.setValueAtTime(0, t + F.vib[2]);
      depth.gain.linearRampToValueAtTime(F.vib[1], t + F.vib[2] + 0.25);
      lfo.connect(depth);
      lfo.start(t);
      lfo.stop(stop);
      lfo.depth = depth;
    }
    for (const [type, det, amp] of F.osc) {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = type;
      o.frequency.value = hz;
      o.detune.value = det;
      // a slide into the note (from so many semitones away), a bend (up after the start, held)
      if (w.glide) { o.detune.setValueAtTime(det + w.glide * 100, t); o.detune.linearRampToValueAtTime(det, t + Math.min(0.12, dur * 0.4)); }
      if (w.bend) { o.detune.setValueAtTime(det, t + dur * 0.15); o.detune.linearRampToValueAtTime(det + w.bend * 100, t + dur * 0.5); }
      if (lfo) lfo.depth.connect(o.detune);
      og.gain.value = amp;
      o.connect(og);
      og.connect(lp);
      o.start(t);
      o.stop(stop);
    }
  };

  /** Play a melody tone now (when it is written, aimed at or changed). */
  AU.previewTone = function (pitch, track = TC.curTrack ? TC.curTrack() : null, delay = 0) {
    if (!ensure() || TC.player.playing) return;
    AU.tone(pitch, ctx.currentTime + 0.01 + delay, 0.45, 0.72, null, track);
  };

  /** Play a note now (when it is written or chosen). */
  AU.preview = function (note, track = TC.curTrack ? TC.curTrack() : null) {
    if (!ensure() || TC.player.playing) return;
    const t = ctx.currentTime + 0.01;
    const vel = TC.timeline.velocity(note);
    const a = TC.drums.byId(note.art);
    if (note.orn === 'flam') AU.hit(note.art, t, 0.35, false, null, track);
    if (note.orn === 'drag') {
      AU.hit(note.art, t, 0.33, false, null, track);
      AU.hit(note.art, t + 0.03, 0.38, false, null, track);
    }
    AU.hit(note.art, t + (note.orn === 'flam' ? 0.03 : note.orn === 'drag' ? 0.06 : 0), vel, a && a.tech === 'choke', null, track);
  };

  // ---- Player ------------------------------------------------------------------------------

  const P = (TC.player = { playing: false });
  const AHEAD = 0.15;
  let lateRun = { late: 0, dropped: 0 }; // this run: strokes handed over late (MIDI) / left out (js/audio.js schedule)
  let shownN = 0, tl = null, idx = 0, t0 = 0, timer = 0, raf = 0, rev = -1, tempo = 0, range = null, loopLen = 0, lap = 0, until = -1, bus = null, cbus = null;
  // the backing track (js/backing.js): the pieces of the recording this run plays (timeline.backingSegments), its output
  // (straight out - not under the master volume, not pressed by the drums' compressor) and the sources handed over
  let segs = [], segSig = '', bkOut = null, bkSrc = [];
  // ran to the end without loop: the next start (without a new bar chosen) is from bar 1, the whole piece
  let endedSel = null;
  const selKey = () => [S.selBar, S.selBarEnd].join();

  function build() {
    tl = TC.timeline.build(S.doc, { from: range[0], to: range[1], metronome: true, countIn: S.settings.countIn && lap === 0 });
    rev = S.rev;
    tempo = S.doc.meta.tempo;
    loopLen = tl.end - tl.start;
    const buf = TC.backing && TC.backing.buffer();
    segs = buf ? TC.timeline.backingSegments(S.doc, tl, S.doc.backing.offset).filter((s) => s.at < buf.duration) : [];
    segSig = JSON.stringify(segs);
  }

  /** Loudness of the backing track (0 muted) - also while it plays. */
  const backingGain = () => { const m = S.doc.backing; return m && !m.mute ? m.vol / 100 : 0; };
  AU.backingLevel = function () {
    if (bkOut) bkOut.gain.setTargetAtTime(backingGain(), ctx.currentTime, 0.02);
  };
  /** The pieces of the backing track of round `l` of the run to the audio clock (sample-exact, with the strokes). */
  function startBacking(l) {
    const buf = TC.backing && TC.backing.buffer();
    if (!segs.length || !buf) return;
    if (!bkOut) {
      bkOut = ctx.createGain();
      bkOut.gain.value = backingGain();
      bkOut.connect(ctx.destination);
    }
    for (const s of segs) {
      const when = t0 + s.t + l * loopLen, late = Math.max(0, ctx.currentTime - when);
      if (late >= s.dur) continue;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(bkOut);
      src.start(when + late, s.at + late, s.dur - late);
      bkSrc.push(src);
    }
  }
  function stopBacking() {
    if (!bkOut) return;
    const g = bkOut, list = bkSrc, now = ctx.currentTime;
    g.gain.cancelScheduledValues(now);
    g.gain.setValueAtTime(g.gain.value, now);
    g.gain.linearRampToValueAtTime(0, now + 0.04);
    list.forEach((s) => { try { s.stop(now + 0.05); } catch (e) { /* not started */ } });
    setTimeout(() => g.disconnect(), 400);
    bkOut = null;
    bkSrc = [];
  }

  /** Time in the timeline now (with loops folded back). */
  function songTime() {
    // what is heard now: the sound card / Bluetooth plays a scheduled stroke this much later
    const el = ctx.currentTime - t0 - AU.outputDelay();
    if (!S.settings.loop || el < tl.start) return el;
    return tl.start + ((el - tl.start) % loopLen);
  };

  function schedule() {
    if (S.rev !== rev) {
      if (S.doc.meta.tempo !== tempo || range[1] >= S.doc.bars.length) return P.restartHere();
      // the score was changed: rebuild, keep the place (strokes already handed over stay)
      const keepLap = lap, sig = segSig;
      build();
      // the backing track would be somewhere else now (where bar 1 starts, another recording, it came in): again from here
      if (segSig !== sig) return P.restartHere();
      lap = keepLap;
      idx = tl.hits.findIndex((h) => h.t > until);
      if (idx < 0) idx = tl.hits.length;
    }
    // MIDI output with a lead (settings.midiLead): its strokes are handed over that much earlier
    const chordOut = S.doc.harmony && S.doc.harmony.pad && S.doc.harmony.midiOut && TC.midiOut && TC.midiOut.connected(S.doc.harmony.midiOut);
    const lead = TC.midiOut && (TC.midiOut.anyActive(S.doc) || chordOut) ? TC.midiOut.lead() : 0;
    const horizon = ctx.currentTime - t0 + AHEAD + lead;
    for (;;) {
      if (idx >= tl.hits.length) {
        if (!S.settings.loop) break;
        const lapEnd = tl.end + lap * loopLen;
        if (horizon < lapEnd) break;
        // next round of the loop (without the count-in)
        lap++;
        if (tl.start > TC.timeline.LEAD) {
          const s = tl.start;
          build();
          t0 += s - tl.start;
        }
        startBacking(lap);
        idx = tl.hits.findIndex((h) => h.t >= tl.start);
        if (idx < 0) break;
        continue;
      }
      const h = tl.hits[idx];
      const at = h.t + lap * loopLen;
      if (at > horizon) break;
      const when = t0 + at;
      // the browser hung (redrawing, another program busy): a stroke whose time is past - Tactus' own sound: left out
      // after 10 ms (it would only clatter); through MIDI it still goes, up to 0.3 s late (Rückmeldung 2026-12-23: notes
      // swallowed live) - counted, and said when the run stops
      const viaMidi = !!(h.trk && TC.midiOut && TC.midiOut.trackActive(h.trk)) || (h.chord && !!chordOut);
      const late = ctx.currentTime - when;
      if (late > 0.01) {
        if (viaMidi && late <= 0.3) lateRun.late++;
        else lateRun.dropped++;
      }
      if (late <= (viaMidi ? 0.3 : 0.01)) {
        if (h.click) { if (h.t < tl.start || S.settings.metronome) AU.click(when, h.click, h.vel, cbus); } // (the click switched on / off while playing: heard at once; the count-in always)
        else if (h.ks !== undefined) { if (TC.midiOut && TC.midiOut.trackActive(h.trk)) TC.midiOut.note(h.ks, when, h.dur, 0.8, ctx, h.trk, true); } // (a keyswitch: MIDI only)
        else if (h.cc !== undefined) { if (TC.midiOut && TC.midiOut.trackActive(h.trk)) TC.midiOut.cc(h.cc, h.val, when, ctx, h.trk); } // (dynamics as a controller: MIDI only)
        else if (h.pitch !== undefined) AU.tone(h.pitch, when, h.dur, h.vel, bus, h.trk, h.beat, h.how);
        else AU.hit(h.art, when, h.vel, h.choke, bus, h.trk);
      }
      until = h.t;
      idx++;
    }
    if (!S.settings.loop && ctx.currentTime - t0 > tl.end + 0.3) P.finish();
  }

  function follow() {
    raf = requestAnimationFrame(follow);
    const pos = TC.timeline.position(tl, songTime());
    if (!pos || pos.bar < 0) {
      TC.render.drawCursor(pos && pos.bar < 0 ? range[0] : null, 0, S.settings.loop ? range : null);
      return;
    }
    const c = TC.render.drawCursor(pos.bar, pos.tick, S.settings.loop ? range : null);
    // status bar: the written bar, its pass through a repeat, and the played bar number (as in Cubase)
    if (pos.n && pos.n !== shownN) {
      shownN = pos.n;
      TC.ui.status(`${TC.tr('Bar')} ${pos.bar + 1}${pos.pass > 1 ? ` (${pos.pass}.)` : ''}` +
        (TC.score.hasRepeats(S.doc) ? ` · ${TC.tr('played bar {n}', { n: pos.n })}` : ''));
    }
    // "Follow" off: the view stays where it is (to change notes while listening)
    if (!c || S.settings.followPlay === false) return;
    // at a part (a text above the bar: Verse, Chorus …): its bar to the top left, so a part is seldom broken up on
    // the screen; up to the next part the view then only moves when the cursor would leave it (keeping the cursor at
    // a third would move the part away) - "jumping": it jumps; "smooth": endless view - the part stays at the left
    // until the cursor reaches a third, then the view glides along; page view - it glides when the line would leave
    const smooth = S.settings.followMode === 'smooth';
    const parts = S.settings.followSections && !document.body.classList.contains('perform'); // (the stage view shows whole pages)
    if (parts) {
      const key = pos.n || pos.bar;
      if (key !== secKey) {
        secKey = key;
        const t = S.doc.bars[pos.bar] && S.doc.bars[pos.bar].marker ? TC.actions.alignTarget(pos.bar) : null;
        if (t) {
          secHeld = true;
          if (!smooth) return void P.moveTo(t.x, t.y, false);
          aim = t;
        }
      }
    }
    P.keepInView(c, smooth, parts && secHeld);
  }
  let secKey = null, secHeld = false; // (following the parts: the played bar seen last; a part aligned since the start)
  let aim = null; // (gliding only at the edge: where the view glides to, until it is there)

  let glideAt = 0; // time of the last smooth step (the glide does not depend on the frame rate)

  /**
   * Scroll so that the playback cursor c ({ x, y } in the view, from drawCursor) is in view.
   *   jumping (default)  the view jumps when the cursor reaches the edge (endless view) or a line
   *                      that is not fully shown (page view)
   *   smooth             the view glides along: the cursor stays at a third of the width (endless
   *                      view), the line being played in the upper quarter (page view), so the next
   *                      one is already in view; a jump back (repeat) glides as well
   *   smooth + edge      (following the parts) page view: moves only when "jumping" would, but glides there;
   *                      endless view: the part stays at the left until the cursor reaches a third, then glides along
   */
  P.keepInView = function (c, smooth, edge) {
    // gliding only at the edge: once started, it glides on to where it was aimed
    if (smooth && edge && aim) {
      if (P.moveTo(aim.x, aim.y, true)) aim = null;
      return;
    }
    const vp = document.getElementById('viewport');
    const v = S.doc.view, z = v.zoom, SP = TC.render.SP, h = vp.clientHeight, w = vp.clientWidth;
    const L = TC.render.layout, stack = (L && L.stackH) || 4 * SP; // all staves of a line (several tracks)
    const along = smooth && !edge; // (the cursor kept at a third, the line in the upper quarter)
    const sx = v.x + c.x * z;
    let tx = v.x, ty = v.y;
    if (TC.render.isPage()) {
      // page view: the whole line in view (down / up), and the cursor too when zoomed in (sideways)
      const top = v.y + (c.y - 6 * SP) * z, bottom = v.y + (c.y + stack + 6 * SP) * z;
      const want = Math.max(Math.min(h * 0.25, h - (stack + 12 * SP) * z), 0) - (c.y - 6 * SP) * z;
      if (along || top < 0 || bottom > h) ty = want;
      const wide = TC.render.PAGE_W * z > w;
      if (along && wide) {
        if (sx > w * 0.4 || sx < w * 0.05) tx = w * 0.4 - c.x * z;
      } else if (sx < 0 || sx > w || (wide && (sx > w * 0.85 || sx < w * 0.05))) tx = w * 0.15 - c.x * z;
    } else if (along) {
      if (sx > w / 3 || sx < w * 0.05) tx = w / 3 - c.x * z;
    } else if (smooth && edge) {
      // endless view after a part: the part's start stays at the left until the cursor reaches a third of the
      // width, then the view glides along with it (as "smooth") - no glide at the edge, which looked like a jump
      if (sx > w / 3 || sx < 0) tx = w / 3 - c.x * z;
      P.moveTo(tx, ty, true);
      return;
    } else if (sx > w * 0.85 || sx < 0) tx = w * 0.15 - c.x * z;
    if (smooth && edge) {
      if (tx === v.x && ty === v.y) return;
      aim = { x: tx, y: ty };
      if (P.moveTo(tx, ty, true)) aim = null;
      return;
    }
    P.moveTo(tx, ty, smooth);
  };

  /**
   * The view to (tx, ty): at once, or gliding - a part of the way each frame (about 90 % in a quarter of a second).
   * True when it is there.
   */
  P.moveTo = function (tx, ty, smooth) {
    const v = S.doc.view;
    if (smooth) {
      const now = performance.now(), dt = glideAt ? Math.min(0.1, (now - glideAt) / 1000) : 1 / 60;
      glideAt = now;
      const k = 1 - Math.exp(-dt / 0.1);
      tx = Math.abs(tx - v.x) < 0.5 ? tx : v.x + (tx - v.x) * k;
      ty = Math.abs(ty - v.y) < 0.5 ? ty : v.y + (ty - v.y) * k;
    }
    if (tx === v.x && ty === v.y) return true;
    v.x = tx;
    v.y = ty;
    if (smooth) TC.render.moveView(); // (gliding: the picture moves, drawn anew now and then)
    else TC.render.applyView();
    return false;
  };
  /** A glide under way is dropped (the view was put somewhere else). */
  P.dropGlide = () => { aim = null; glideAt = 0; };

  /**
   * Play from bar `from` (default: the selected bar, else the start). Several bars selected:
   * just those (loop: over and over); one bar selected and loop: that bar.
   */
  P.play = function (from) {
    if (!ensure()) return TC.ui.hint(TC.tr('This browser cannot play sound'));
    P.stop(true);
    const n = S.doc.bars.length;
    // after running to the end without loop: from the start, unless another bar was chosen since
    const fresh = (from === undefined || from === null) && !S.settings.loop && endedSel !== null && endedSel === selKey();
    if (fresh) from = 0;
    endedSel = null;
    const has = from !== undefined && from !== null;
    const R = fresh ? null : TC.barRange();
    let start = has ? from : S.selBar !== null ? S.selBar : 0;
    start = TC.clamp(start, 0, n - 1);
    if (R && R[1] > R[0] && (!has || (from >= R[0] && from <= R[1]))) {
      range = S.settings.loop || !has ? [R[0], R[1]] : [start, R[1]];
    } else {
      range = S.settings.loop && S.selBar !== null && (!has || from === S.selBar) ? [S.selBar, S.selBar] : [start, n - 1];
    }
    lap = 0;
    build();
    idx = 0;
    until = -1;
    secKey = null;
    secHeld = false;
    aim = null;
    t0 = ctx.currentTime + 0.05 + (TC.midiOut && TC.midiOut.anyActive(S.doc) ? TC.midiOut.lead() : 0); // room for the MIDI lead
    lateRun = { late: 0, dropped: 0 };
    if (TC.midiOut && TC.midiOut.resetClock) TC.midiOut.resetClock(); // (one clock for the run: js/midiout.js)
    bus = ctx.createGain(); // this run's own output: stop() fades it without touching the next run
    bus.connect(master);
    cbus = AU.clickBus(); // (the clicks: their own output, not under the volume slider)
    P.playing = true;
    startBacking(0);
    schedule();
    tick(true);
    follow();
    TC.refresh();
  };

  /**
   * The beat of the scheduler (every 25 ms the next strokes go to the audio clock / the MIDI output): from a worker -
   * the browser slows the timers of a page it thinks hidden (a window covered by another, e.g. a full-screen editor)
   * to about once a second, and the playback stumbled along in slow motion. A worker's timer keeps going. Without
   * workers (or blocked): setInterval, as before.
   */
  let worker = null;
  function tick(on) {
    clearInterval(timer);
    if (worker) worker.postMessage(0);
    if (!on) return;
    try {
      if (!worker) {
        const src = 'let t = null; onmessage = (e) => { clearInterval(t); if (e.data > 0) t = setInterval(() => postMessage(0), e.data); };';
        worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
        worker.onmessage = () => { if (P.playing) schedule(); };
      }
      worker.postMessage(25);
    } catch (e) {
      worker = null;
      timer = setInterval(schedule, 25);
    }
  }

  P.stop = function (quiet) {
    if (!P.playing) return;
    P.playing = false;
    tick(false);
    if (TC.midiOut) TC.midiOut.stop();
    // the browser hung while playing through MIDI: say so (a hint for "notes swallowed")
    if (!quiet && (lateRun.late || lateRun.dropped) && TC.midiOut && TC.midiOut.anyActive(S.doc)) {
      TC.ui.hint(TC.tr('MIDI: the browser hung while playing - {late} notes went out late, {dropped} were left out. Fewer other programs, "Follow" off or the window in front help.', lateRun));
    }
    stopBacking();
    cancelAnimationFrame(raf);
    TC.render.drawCursor(null);
    if (bus) {
      // fade out what was already handed to the audio clock
      const b = bus, now = ctx.currentTime;
      b.gain.setValueAtTime(1, now);
      b.gain.linearRampToValueAtTime(0, now + 0.04);
      setTimeout(() => b.disconnect(), 400);
      bus = null;
    }
    if (cbus) {
      const c = cbus, now = ctx.currentTime;
      c.gain.setValueAtTime(1, now);
      c.gain.linearRampToValueAtTime(0, now + 0.04);
      setTimeout(() => c.disconnect(), 400);
      cbus = null;
    }
    if (!quiet) TC.refresh();
  };

  /** The end of the piece reached (no loop): stop; the next start is from bar 1 unless another bar is chosen. */
  P.finish = function () {
    P.stop();
    endedSel = selKey();
  };

  P.toggle = () => (P.playing ? P.stop() : P.play());
  /** A bar was chosen to start from (a part jumped to): the next start is there, even after running to the end. */
  P.cue = () => { endedSel = null; };
  /** The pieces of the backing track of this run and the sources handed to the audio clock (for the tests). */
  P.backingPieces = () => ({ segs, sources: bkSrc.length });
  /** The bars being played [first, last] (for the tests). */
  P.range = () => range;
  /** This run: strokes handed over late through MIDI / left out (for the tests). */
  P.lateRun = () => lateRun;

  /** Start again at the bar that is playing now (after a tempo or loop change). */
  P.restartHere = function () {
    if (!P.playing) return;
    const pos = TC.timeline.position(tl, songTime());
    P.play(pos && pos.bar >= 0 ? pos.bar : range[0]);
  };
})(window.TC);
