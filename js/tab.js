'use strict';
/*
 * Tablature of a guitar / bass track (Phase 6): under its staff, a line per string (the highest on top, as in Guitar
 * Pro), each note as the number of its fret on its string.
 *
 *   track.tab = 'below'   (only when set) the tablature shown under the staff; else none
 *   note.str  = 1 … n     (only when chosen) the string of the note, 1 = the highest (as Guitar Pro / MusicXML count);
 *                          none: Tactus finds one (TB.fingering)
 *
 * The strings are those of the track's instrument as tuned (TC.pitch.strings: 6 / 7 / 8 strings, 4 / 5 / 6 for a bass,
 * Drop D, D standard …). The notes keep their pitch - the tablature only says where they are played.
 *
 * Finding the frets: the notes starting together (every voice) are one grip - each on a string of its own, the frets
 * close together (a hand spans about four frets), near the place the hand was before (the first grip: open position).
 * A note tied on from the one before stays on its string (its fret in brackets).
 */
(function (TC) {
  const TB = (TC.tab = {});
  const P = TC.pitch;

  /** The strings of the track as tuned (sounding pitches, lowest first), or null - no guitar / bass. */
  TB.strings = (track) => (track && track.kind === 'pitched' && !track.lh && P && P.strings ? P.strings(track) : null);
  /** The last fret of the track's instrument. */
  TB.frets = (track) => (P && P.FRETS[P.rangeKey(track)]) || 24;
  /** Can the track have a tablature (a guitar / bass)? */
  TB.can = (track) => !!TB.strings(track);
  /** Is the tablature shown under its staff? */
  TB.shown = (track) => track && track.tab === 'below' && TB.can(track);

  /** The string (1 = highest) as cleaned: a whole number 1 … 8, else null. */
  TB.cleanStr = (s) => (Number.isInteger(s) && s >= 1 && s <= 8 ? s : null);

  /** The fret of a pitch on string s (1 = highest) of these strings (lowest first), or null - not on it. */
  TB.fretOn = function (open, s, pitch, maxFret) {
    const i = open.length - s;
    if (i < 0 || i >= open.length) return null;
    const f = pitch - open[i];
    return f >= 0 && f <= maxFret ? f : null;
  };

  /**
   * One grip: each note (pitch, fixed: its string or null) on a string of its own, the frets close together and
   * near pos (the fret the hand was at). Returns [{ str, fret } | null] in the order of the notes (null: no string left).
   */
  TB.grip = function (open, notes, pos, maxFret) {
    const n = open.length;
    const cand = notes.map((x) => {
      const all = [];
      for (let s = 1; s <= n; s++) {
        const f = TB.fretOn(open, s, x.pitch, maxFret);
        if (f !== null && (!x.fixed || x.fixed === s)) all.push({ str: s, fret: f });
      }
      // (a fixed string the note cannot be on: any string)
      if (!all.length && x.fixed) for (let s = 1; s <= n; s++) { const f = TB.fretOn(open, s, x.pitch, maxFret); if (f !== null) all.push({ str: s, fret: f }); }
      return all;
    });
    const cost = (pick) => {
      const fr = pick.filter((p) => p && p.fret > 0).map((p) => p.fret);
      let c = pick.filter((p) => !p).length * 1000; // (a note without a string: worst)
      if (fr.length) {
        const lo = Math.min(...fr), hi = Math.max(...fr), span = hi - lo;
        c += span * 3 + (span > 4 ? (span - 4) * 25 : 0);
        c += fr.reduce((a, f) => a + Math.abs(f - pos) * 0.6 + f * 0.15, 0);
      }
      // an open string is free near the nut; up the neck the hand would have to jump back (a melody at the 7th fret
      // plays B3 on the G string, not the open B)
      c += pick.filter((p) => p && p.fret === 0).length * Math.max(0, pos - 3) * 0.8;
      // a chord on strings next to each other: a string skipped in between has to be muted
      const strs = pick.filter(Boolean).map((p) => p.str);
      if (strs.length > 1) c += (Math.max(...strs) - Math.min(...strs) + 1 - strs.length) * 3;
      return c;
    };
    // (the notes with the fewest strings first: a small search)
    const order = notes.map((_, k) => k).sort((a, b) => cand[a].length - cand[b].length);
    let best = null, bestC = Infinity;
    const pick = new Array(notes.length).fill(null), used = new Set();
    (function go(k) {
      if (k === order.length) { const c = cost(pick); if (c < bestC) { bestC = c; best = pick.slice(); } return; }
      const i = order[k];
      let any = false;
      for (const c of cand[i]) {
        if (used.has(c.str)) continue;
        any = true;
        used.add(c.str); pick[i] = c;
        go(k + 1);
        used.delete(c.str); pick[i] = null;
      }
      if (!any) go(k + 1); // (no string left for it)
    })(0);
    return best || notes.map(() => null);
  };

  /**
   * The strings and frets of every note of the track: Map note id -> { str, fret, tied } (tied: held on from the note
   * before - its fret in brackets); a note no string can play: { str: null }.
   */
  TB.fingering = function (track) {
    const open = TB.strings(track), out = new Map();
    if (!open) return out;
    const maxFret = TB.frets(track);
    let pos = 0;
    const last = new Map(); // pitch -> the string it was last played on (a note tied on from it: the same)
    for (const bar of track.bars) {
      // the notes starting together, every voice: one grip
      const at = new Map();
      (bar.voices || []).forEach((v) => (v || []).forEach((e) => {
        if (!e.notes || !e.notes.length || e.notes[0].pitch === undefined) return;
        if (!at.has(e.tick)) at.set(e.tick, []);
        at.get(e.tick).push(...e.notes);
      }));
      for (const tick of [...at.keys()].sort((a, b) => a - b)) {
        const notes = at.get(tick);
        const held = (n) => !!n.tie && last.has(n.pitch); // (note.tie: tied on from the note before, same pitch)
        const asked = notes.map((n) => ({ pitch: n.pitch, fixed: held(n) ? last.get(n.pitch) : TB.cleanStr(n.str) }));
        const g = TB.grip(open, asked, pos, maxFret);
        notes.forEach((n, k) => {
          const r = g[k];
          out.set(n.id, r ? { str: r.str, fret: r.fret, tied: held(n) } : { str: null, fret: null, tied: false });
        });
        notes.forEach((n, k) => { if (g[k]) last.set(n.pitch, g[k].str); });
        const fr = g.filter((r) => r && r.fret > 0).map((r) => r.fret);
        if (fr.length) pos = fr.reduce((a, f) => a + f, 0) / fr.length;
      }
    }
    return out;
  };

  /** The string names of the track, highest first ("e B G D A E"), for the tablature's left edge. */
  TB.names = function (track) {
    const s = TB.strings(track);
    if (!s) return [];
    const de = TC.getLang && TC.getLang() === 'de';
    return s.slice().reverse().map((p, k) => { const nm = P.stringName(p, de); return k === 0 && s.length >= 6 && nm === P.stringName(s[0], de) ? nm.toLowerCase() : nm; });
  };
})(window.TC);
