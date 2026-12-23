'use strict';
/*
 * Timeline for playback: which drum hits happen at which second. Pure (no sound, no DOM),
 * so it can be tested; audio.js turns it into sound.
 *
 *   TC.timeline.build(doc, { from, to, metronome, countIn }) ->
 *     { hits:  [ { t, art, vel, choke, click } ],   t in seconds from the start, sorted
 *              (melody tracks: { t, pitch, dur, vel, beat }: a tone of dur seconds; beat: seconds of a quarter there -
 *              js/audio.js keeps a slow attack / release within it, so a pad is not late at a slow tempo)
 *       bars:  [ { bar, t0, t1, spt, ts } ],         bar -1 = count-in; spt = seconds per tick
 *       start, end }                                  where the music starts (after the count-in) and ends
 *
 * How notes sound:
 *   velocity   five steps (TC.STRENGTHS): ghost 0.22 · soft / strong note.vel · normal 0.72 · accent 1.15
 *   flam       one soft grace stroke 30 ms before · drag: two, 60 / 30 ms before
 *   roll       strokes fill the note: 1 stroke = eighths on a quarter, each further stroke halves
 *              (stroke count + flags of the note), 3 strokes are a closed (buzz) roll
 *   %-bar      plays the bar it repeats
 *   tempo      score tempo; a bar with its own tempo changes it from there on
 *
 *   TC.timeline.backingSegments(doc, tl, offset) -> the pieces of a backing track (a recording) a timeline plays along
 */
(function (TC) {
  const T = (TC.timeline = {});
  const PLAIN = [3840, 1920, 960, 480, 240, 120, 60];
  T.LEAD = 0.1;
  /** The chord pad plays like a track of its own: a warm pad (General MIDI 89), on channel 15. */
  T.CHORD_TRACK = { id: 'chords', name: 'Chords', kind: 'pitched', program: 89, channel: 14, synthOnly: true };
  /**
   * The chord pad of a score as a track: Tactus' synth (default - a drum VST taking every channel would play
   * the chords as drum hits), or its own MIDI output and channel (harmony.midiOut / midiCh, e.g. a synth VST).
   */
  T.chordTrack = function (doc) {
    const h = (doc && doc.harmony) || {};
    const pan = TC.clamp(Math.round(Number(h.pan) || 0), -100, 100); // (left -100 … 100 right)
    if (!h.midiOut) return pan ? Object.assign({}, T.CHORD_TRACK, { pan }) : T.CHORD_TRACK;
    const ch = Number.isInteger(h.midiCh) ? h.midiCh : 14;
    return Object.assign({}, T.CHORD_TRACK, { synthOnly: false, ownPort: true, midiOut: h.midiOut, midiCh: ch, channel: ch, pan });
  };

  /** Tempo (quarters per minute) that applies in bar bi. */
  T.tempoAt = function (doc, bi) {
    let tempo = doc.meta.tempo || 120;
    for (let i = 0; i <= bi && i < doc.bars.length; i++) if (doc.bars[i].tempo) tempo = doc.bars[i].tempo;
    return tempo;
  };

  T.velocity = function (n, track) {
    // a track's own range (ghost … accent, TC.velRange): the step's velocity there
    if (track && TC.velRange && TC.velRange(track)) return TC.levelVel(TC.levelOf(n), track) / 127;
    if (n.ghost) return 0.22;
    if (n.accent) return 1.15; // a little louder than the loudest plain note (MIDI: 127)
    if (typeof n.vel === 'number') return n.vel / 127; // soft / strong (TC.STRENGTHS)
    return 0.72;
  };

  /** Ticks between two roll strokes of an event of `dur` ticks with `trem` strokes. */
  T.rollStep = function (dur, trem) {
    const base = PLAIN.find((v) => v <= dur) || 60;
    const flags = TC.rhythm ? TC.rhythm.flags(base) : 0;
    return Math.max(60, 3840 / Math.pow(2, 2 + flags + trem));
  };

  /** Ticks where the metronome clicks in a bar (beats; odd meters: beam groups), first = accent. */
  T.clickTicks = function (h) {
    const G = TC.rhythm && TC.rhythm.groupSpans(h.ts, h.beam);
    if (G && !TC.isCompound(h.ts)) return G.map((g) => g[0]);
    const beat = TC.rhythm ? TC.rhythm.beatTicks(h.ts) : 960;
    const out = [];
    for (let t = 0; t < TC.barTicks(h.ts); t += beat) out.push(t);
    return out;
  };

  /** A stroke (note.stroke 'd' / 'u'): how much later (seconds) this string of the chord sounds than the first one. */
  T.STRUM = 0.012;
  /** A keyswitch goes this much (seconds) before the notes it is for. */
  T.KS_LEAD = 0.02;
  /**
   * A slide's key (kind 'once') goes only this much before its note: Iron slides the tone sounding when the key comes -
   * 20 ms early it slid the note before (Rückmeldung 2026-12-23); 1 ms: after the note before has ended (its release
   * 5 ms before, js/midiout.js), still before its own note.
   */
  T.SLIDE_LEAD = 0.001;
  /** A controller value of the dynamics (profile.dyn) goes this much (seconds) before the notes at its place. */
  T.CC_LEAD = 0.01;
  T.strum = function (ev, n) {
    const order = ev.notes.slice().sort((a, b) => a.pitch - b.pitch), k = order.indexOf(n);
    return (n.stroke === 'u' ? order.length - 1 - k : k) * T.STRUM;
  };

  /** Is a track heard? Solo tracks only, if there are any; else every track that is not muted. */
  T.audible = (doc, track) => (doc.tracks.some((t) => t.solo) ? !!track.solo : !track.mute);

  T.build = function (doc, opts = {}) {
    const from = TC.clamp(opts.from || 0, 0, doc.bars.length - 1);
    const to = TC.clamp(opts.to === undefined ? doc.bars.length - 1 : opts.to, from, doc.bars.length - 1);
    const hits = [], bars = [];
    let t = T.LEAD; // a moment of silence, so grace notes before the first beat fit
    const tick = (h, tempo) => 60 / (tempo * TC.TPQ);

    if (opts.countIn) {
      const h = doc.bars[from], spt = tick(h, T.tempoAt(doc, from)), L = TC.barTicks(h.ts);
      T.clickTicks(h).forEach((k, i) => hits.push({ t: t + k * spt, click: i === 0 ? 2 : 1, vel: 1 }));
      bars.push({ bar: -1, t0: t, t1: t + L * spt, spt, ts: h.ts });
      t += L * spt;
    }
    const start = t;
    const sounding = new Map(); // melody: the last tone of each track and pitch (a tied note lengthens it)
    // the chord pad: on, heard (not while tracks play solo), and there are chords
    const pad = !!(doc.harmony && doc.harmony.pad && doc.harmony.vol > 0 && TC.pitch && !doc.tracks.some((x) => x.solo) && doc.bars.some((x) => x.chords));
    let padNow = null; // the chord sounding: { key, end, hits }
    const chordTrk = T.chordTrack(doc);
    // dynamics (ppp … fff, hairpins) of each track: how strongly it plays at a place (the notes stay as written)
    const dynOf = new Map(doc.tracks.map((tr) => [tr, TC.score.dynFactor(doc, tr)]));
    const loud = (v, f) => Math.min(1.2, v * f);
    // the ways of playing at a melody note (P.M., staccato, bend …): how Tactus' own sound plays it (js/keyswitch.js)
    const waysOf = new Map();
    const howOf = (track, bi, tick) => {
      if (!TC.ksw || track.kind !== 'pitched') return null;
      if (!waysOf.has(track)) waysOf.set(track, TC.ksw.ways(track));
      const s = TC.ksw.soundOf(waysOf.get(track)(bi, tick));
      return Object.keys(s).length ? s : null;
    };
    const sw = doc.meta.swing || 50, su = doc.meta.swingUnit || 8, st = (k) => TC.swingTick(k, sw, su); // swing / shuffle
    // repeats and endings written out (model.js playOrder): the same order as the MIDI export
    for (const o of TC.score.playBars(doc, from, to)) {
      const bi = o.bar;
      const h = doc.bars[bi], spt = tick(h, T.tempoAt(doc, bi)), L = TC.barTicks(h.ts);
      for (const track of doc.tracks) { // all tracks together, but not the muted ones (solo: only those)
        if (!T.audible(doc, track)) continue;
        const src = TC.score.sourceBar(doc, bi, track), df = dynOf.get(track);
        for (const voice of track.bars[src].voices) {
          // a roll fills the note as it is shown (rest cleanup, rhythm.js R.ends)
          const ends = track.kind === 'drums' && TC.rhythm ? TC.rhythm.ends(voice, h.ts, doc.bars[src].beam, track.fill) : null;
          for (const ev of voice) {
            if (ev.tick >= L) continue;
            const t0 = t + st(ev.tick) * spt; // swing: an offbeat comes later
            const dur = ends && ends.has(ev) ? ends.get(ev) - ev.tick : Math.min(ev.dur, L - ev.tick);
            for (const n of ev.notes) {
              if (n.pitch !== undefined) {
                // melody: a tone as long as the note (swing moves its start and end); a tied note is not struck
                // again - the tone before it goes on, if it is the same pitch and ends right here
                const t1 = t + st(ev.tick + dur) * spt, key = track.id + ':' + n.pitch, before = sounding.get(key);
                if (n.tie && before && Math.abs(before.end - t0) < 1e-6) {
                  before.end = t1;
                  before.dur = Math.max(0.05, t1 - before.t - 0.02);
                  continue;
                }
                // a stroke (strummed guitar): the strings one after the other - down from the lowest, up from the highest
                // (a VST with stroke keys - Iron: it strums the chord itself on its down / up key, sent just before)
                const own = n.stroke && TC.ksw && TC.ksw.strums(track);
                if (own && n === ev.notes[0]) {
                  const k = track.ksw.keys.find((x) => x.kind === (n.stroke === 'u' ? 'up' : 'down'));
                  const key = k && TC.ksw.noteOf(k.note, track.ksw.c3);
                  if (key !== null && key !== undefined) hits.push({ t: t0 - T.KS_LEAD, ks: key, dur: Math.max(0.05, t1 - t0 - 0.01) + T.KS_LEAD, trk: track }); // (held while the chord sounds)
                }
                const sp = n.stroke && !own ? T.strum(ev, n) : 0;
                const hit = { t: t0 + sp, pitch: n.pitch, dur: Math.max(0.05, t1 - t0 - sp - 0.02), vel: loud(T.velocity(n, track), df(bi, ev.tick)), trk: track, end: t1, beat: spt * TC.TPQ };
                const how = howOf(track, src, ev.tick);
                if (how) hit.how = how;
                hits.push(hit);
                sounding.set(key, hit);
                continue;
              }
              const art = TC.drums.byId(n.art);
              if (!art) continue;
              const f = df(bi, ev.tick), vel = loud(T.velocity(n, track), f), choke = art.tech === 'choke';
              if (n.orn === 'flam') hits.push({ t: t0 - 0.03, art: n.art, vel: loud(0.35, f), trk: track });
              if (n.orn === 'drag') {
                hits.push({ t: t0 - 0.06, art: n.art, vel: loud(0.33, f), trk: track });
                hits.push({ t: t0 - 0.03, art: n.art, vel: loud(0.38, f), trk: track });
              }
              hits.push({ t: t0, art: n.art, vel, choke, accent: n.accent || 0, trk: track });
              if (n.trem) {
                const step = T.rollStep(dur, n.trem);
                for (let k = step, j = 1; k < dur - 1; k += step, j++) {
                  hits.push({ t: t + st(ev.tick + k) * spt, art: n.art, vel: vel * (j % 2 ? 0.7 : 0.8), choke, roll: true, trk: track });
                }
              }
            }
          }
        }
      }
      if (pad) {
        // chord symbols: a soft pad from each chord to the next one (a chord going on over the bar line is held);
        // a bar without a chord at its start goes on with the chord written before it
        const list = TC.score.chordsIn(doc, bi);
        if (!list.length || list[0].t > 0) {
          const before = TC.score.chordAt(doc, bi, 0);
          if (before) list.unshift({ t: 0, ch: before.ch });
        }
        list.forEach((x, k) => {
          const a = t + st(x.t) * spt, b = t + (k + 1 < list.length ? st(list[k + 1].t) : L) * spt;
          const key = TC.pitch.chordText(x.ch);
          if (padNow && padNow.key === key && Math.abs(padNow.end - a) < 1e-6) {
            padNow.end = b;
            padNow.hits.forEach((p) => { p.dur = Math.max(0.05, b - p.t - 0.02); p.end = b; });
            return;
          }
          const v = TC.pitch.chordVoicing(x.ch), vel = (doc.harmony.vol / 100) * 0.6;
          const hs = [v.bass].concat(v.tones).map((pitch, j) => ({ t: a, pitch, dur: Math.max(0.05, b - a - 0.02), vel: j ? vel : vel * 1.2, trk: chordTrk, end: b, chord: true, beat: spt * TC.TPQ }));
          hits.push(...hs);
          padNow = { key, end: b, hits: hs };
        });
      }
      if (opts.metronome) T.clickTicks(h).forEach((k, i) => hits.push({ t: t + k * spt, click: i === 0 ? 2 : 1, vel: 0.8 }));
      bars.push({ bar: bi, pass: o.pass, n: o.n, t0: t, t1: t + L * spt, spt, ts: h.ts });
      t += L * spt;
    }
    // keyswitches (js/keyswitch.js): a way of playing held while it holds, slides / stops at their place - each a little
    // before the notes it is for (only through MIDI: js/audio.js)
    if (TC.ksw) {
      const order = bars.filter((b) => b.bar >= 0);
      for (const track of doc.tracks) {
        if (!track.ksw || !T.audible(doc, track) || !order.length) continue;
        TC.ksw.events(doc, track, order, (o, k) => o.t0 + st(k) * o.spt, t, TC.ksw.artBefore(track, from))
          .forEach((e) => hits.push({ t: e.at - (e.once ? T.SLIDE_LEAD : T.KS_LEAD), ks: e.key, dur: (e.hold || 0.05) + (e.once ? T.SLIDE_LEAD : 0), trk: track }));
      }
      // dynamics through a controller (profile.dyn - Iconica: the modulation wheel), a little before the notes
      for (const track of doc.tracks) {
        if (!track.ksw || !track.ksw.dyn || !T.audible(doc, track) || !order.length) continue;
        TC.ksw.dynCC(doc, track, order, (o, k) => o.t0 + st(k) * o.spt)
          .forEach((e) => hits.push({ t: e.at - T.CC_LEAD, cc: track.ksw.dyn.cc, val: e.val, trk: track }));
      }
    }
    hits.forEach((x) => { x.t = Math.max(0, x.t); });
    hits.sort((a, b) => a.t - b.t);
    return { hits, bars, start, end: t };
  };

  /**
   * Seconds from the start of the piece (bar 1, first time) to each played bar - index n - 1 (n: played bar number,
   * model.js playOrder: repeats and jumps as played). Where a bar is in a recording of the whole song.
   */
  T.playStarts = function (doc) {
    const out = [];
    let t = 0;
    for (const o of TC.score.playOrder(doc)) {
      out.push(t);
      t += TC.barTicks(doc.bars[o.bar].ts) * 60 / (T.tempoAt(doc, o.bar) * TC.TPQ);
    }
    return out;
  };

  /**
   * The backing track (js/backing.js) along a timeline: the pieces of the recording a run plays - [{ t, at, dur }]: from
   * t (seconds of the timeline) `dur` seconds of the recording from `at`. Played bars that follow each other in the song
   * are one piece; a jump of the run (from a later bar, a loop, a repeat back to before the first bar) starts a new one.
   * offset: where bar 1 starts in the recording (negative: the recording starts that much after bar 1 - silence before).
   * The count-in has no piece.
   */
  T.backingSegments = function (doc, tl, offset = 0) {
    const starts = T.playStarts(doc), segs = [];
    let cur = null;
    for (const b of tl.bars) {
      if (!b.n || starts[b.n - 1] === undefined) { cur = null; continue; }
      if (cur && b.n === cur.n + 1 && Math.abs(b.t0 - cur.end) < 1e-6) {
        cur.dur += b.t1 - b.t0;
        cur.end = b.t1;
        cur.n = b.n;
        continue;
      }
      cur = { t: b.t0, at: starts[b.n - 1] + offset, dur: b.t1 - b.t0, end: b.t1, n: b.n };
      segs.push(cur);
    }
    const r = (x) => Math.round(x * 1e6) / 1e6;
    return segs.map((s) => {
      let { t, at, dur } = s;
      if (at < 0) { t -= at; dur += at; at = 0; } // (the recording has not started yet)
      return dur > 1e-6 ? { t: r(t), at: r(at), dur: r(dur) } : null;
    }).filter(Boolean);
  };

  /**
   * Where the music is at time `sec` of a timeline: { bar, tick, pass, n } (null after the end);
   * pass: time through a repeat, n: played bar number (as counted in Cubase).
   */
  T.position = function (tl, sec) {
    const b = tl.bars.find((x) => sec >= x.t0 && sec < x.t1);
    if (!b) return null;
    const pos = { bar: b.bar, tick: (sec - b.t0) / b.spt };
    if (b.n) Object.assign(pos, { pass: b.pass, n: b.n });
    return pos;
  };
})(window.TC);
