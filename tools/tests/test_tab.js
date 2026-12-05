'use strict';
// Tablature of a guitar / bass (js/tab.js): which string and fret each note gets (a grip close together, near the place
// before, open strings first), a chosen string, tied notes on their string, tunings, saved with the score.
module.exports = function (T) {
  const TC = T.load(['state.js', 'model.js', 'drummap.js', 'rhythm.js', 'pitch.js', 'accomp.js', 'tab.js']);
  const SC = TC.score, TB = TC.tab;

  const guitar = (opts) => {
    const doc = TC.emptyScore(4), t = SC.addTrack(doc, 'Guitar', null, 'pitched');
    t.inst = 'guitar';
    Object.assign(t, opts || {});
    return { doc, t };
  };
  // a chord of these pitches at tick in bar bi -> its notes
  const chord = (doc, t, bi, tick, pitches, dur = 960) => {
    const res = SC.place(doc, t, bi, 0, tick, dur, TC.newPitchNote(pitches[0], null, {}));
    pitches.slice(1).forEach((p) => res.ev.notes.push(TC.newPitchNote(p, null, {})));
    return res.ev.notes;
  };
  const sf = (fing, notes) => notes.map((n) => { const r = fing.get(n.id); return r.str === null ? '?' : r.str + ':' + r.fret; });

  T.eq('a guitar can have a tablature, a voice not; shown only when switched on', [TB.can(guitar().t), TB.can(Object.assign(guitar().t, { inst: 'voice' })), TB.shown(guitar().t), TB.shown(guitar({ tab: 'below' }).t)], [true, false, false, true]);
  T.eq('string names, highest first', TB.names(guitar().t), ['e', 'B', 'G', 'D', 'A', 'E']);

  // ---- grips
  let g = guitar(), e = chord(g.doc, g.t, 0, 0, [40, 47, 52, 56, 59, 64]);
  T.eq('E major: 0 2 2 1 0 0 (string 6 … 1)', sf(TB.fingering(g.t), e), ['6:0', '5:2', '4:2', '3:1', '2:0', '1:0']);
  g = guitar(); e = chord(g.doc, g.t, 0, 0, [48, 52, 55, 60, 64]);
  T.eq('C major: x 3 2 0 1 0', sf(TB.fingering(g.t), e), ['5:3', '4:2', '3:0', '2:1', '1:0']);
  g = guitar(); e = chord(g.doc, g.t, 0, 0, [40]);
  const hi = chord(g.doc, g.t, 0, 960, [76]);
  T.eq('a low E: the open string; a high E: 12th fret of the highest', [sf(TB.fingering(g.t), e)[0], sf(TB.fingering(g.t), hi)[0]], ['6:0', '1:12']);
  // a power chord up the neck stays together
  g = guitar(); e = chord(g.doc, g.t, 0, 0, [45, 52, 57]);
  const up = chord(g.doc, g.t, 0, 960, [47, 54, 59]);
  T.eq('power chords A5, B5: 0 2 2 on strings 5 4 3, then 2 4 4 (not across the neck)', [sf(TB.fingering(g.t), e), sf(TB.fingering(g.t), up)], [['5:0', '4:2', '3:2'], ['5:2', '4:4', '3:4']]);
  T.eq('… a melody near the place before (B3 after the 7th fret: string 3, fret 4 - not the open B string)', (() => {
    const x = guitar(), a = chord(x.doc, x.t, 0, 0, [57]), b = chord(x.doc, x.t, 0, 960, [62]), c = chord(x.doc, x.t, 0, 1920, [59]);
    a[0].str = 4; // (A3 on the D string, 7th fret)
    return [sf(TB.fingering(x.t), a)[0], sf(TB.fingering(x.t), b)[0], sf(TB.fingering(x.t), c)[0]];
  })(), ['4:7', '3:7', '3:4']);

  // ---- a chosen string, ties, what no string can play
  g = guitar(); e = chord(g.doc, g.t, 0, 0, [64]);
  e[0].str = 2;
  T.eq('a chosen string: E4 on the B string (fret 5)', sf(TB.fingering(g.t), e), ['2:5']);
  e[0].str = 6;
  T.eq('… a string it cannot be on (E4 on the low E: 24th): any that can', sf(TB.fingering(g.t), e), ['1:0']);
  g = guitar(); e = chord(g.doc, g.t, 0, 2880, [57]);
  e[0].str = 4;
  const tied = chord(g.doc, g.t, 1, 0, [57]);
  tied[0].tie = true;
  const fg = TB.fingering(g.t);
  T.eq('a note tied on stays on its string, its fret in brackets', [sf(fg, tied)[0], fg.get(tied[0].id).tied, fg.get(e[0].id).tied], ['4:7', true, false]);
  g = guitar(); e = chord(g.doc, g.t, 0, 0, [30, 40]);
  T.eq('below the lowest string: no string (?)', sf(TB.fingering(g.t), e), ['?', '6:0']);
  g = guitar(); e = chord(g.doc, g.t, 0, 0, [40, 45, 50, 55, 59, 64, 69]);
  T.eq('seven tones on six strings: one is left without', sf(TB.fingering(g.t), e).filter((x) => x === '?').length, 1);

  // ---- tunings, a bass, 7 strings
  g = guitar({ tuning: { drop: true, down: 0 } }); e = chord(g.doc, g.t, 0, 0, [38, 45, 50]);
  T.eq('Drop D: D5 as 0 0 0 on the three low strings', sf(TB.fingering(g.t), e), ['6:0', '5:0', '4:0']);
  g = guitar({ inst: 'bass' }); e = chord(g.doc, g.t, 0, 0, [28]);
  T.eq('a bass: 4 strings, the low E open', [TB.strings(g.t).length, sf(TB.fingering(g.t), e)[0], TB.names(g.t)], [4, '4:0', ['G', 'D', 'A', 'E']]);
  g = guitar({ voice: 'gtr7' }); e = chord(g.doc, g.t, 0, 0, [35]);
  T.eq('7 strings: the low B open on string 7', sf(TB.fingering(g.t), e), ['7:0']);

  // ---- saved with the score
  g = guitar({ tab: 'below' }); e = chord(g.doc, g.t, 0, 0, [64]);
  e[0].str = 2;
  const back = TC.normalizeDoc(JSON.parse(JSON.stringify(g.doc))), bt = back.tracks[back.tracks.length - 1];
  T.eq('saved and loaded: the tablature on, the chosen string', [bt.tab, bt.bars[0].voices[0][0].notes[0].str], ['below', 2]);
  const v = guitar({ tab: 'below', inst: 'voice' });
  const vb = TC.normalizeDoc(JSON.parse(JSON.stringify(v.doc)));
  T.eq('… not for a voice; a string number out of range dropped', [vb.tracks[vb.tracks.length - 1].tab, TB.cleanStr(9), TB.cleanStr(0), TB.cleanStr(3)], [undefined, null, null, 3]);
};
