'use strict';
// A track's own chord symbols (Wunsch 2026-12-17): Bm in the score, the guitar plays a power chord - B5 over the guitar.
// P.chordFromPcs names the tones (on the score's root first), SC.trackChords lists where a track plays another chord
// than the score's symbol (once until it changes), kept with the score (track.chordSyms).
module.exports = function (T) {
  const TC = T.load(['state.js', 'model.js', 'drummap.js', 'rhythm.js', 'pitch.js']);
  const SC = TC.score, P = TC.pitch;
  const B = { l: 6, a: 0 }, Bm = { root: B, q: 'm', bass: null }, spell = (pc) => ({ 0: { l: 0, a: 0 }, 2: { l: 1, a: 0 }, 6: { l: 3, a: 1 }, 7: { l: 4, a: 0 }, 11: { l: 6, a: 0 } }[pc] || { l: 0, a: pc });
  const name = (ch) => (ch ? P.chordName(ch) : null);

  T.eq('B + F♯ under Bm: B5', name(P.chordFromPcs([47, 54, 59], 47, Bm, spell)), 'B5');
  T.eq('B D F♯ under Bm: Bm (the same)', name(P.chordFromPcs([47, 50, 54], 47, Bm, spell)), 'Bm');
  T.eq('B + D under Bm (no fifth): counts as Bm', name(P.chordFromPcs([47, 50], 47, Bm, spell)), 'Bm');
  T.eq('F♯ in the bass: B5/F♯', name(P.chordFromPcs([42, 47, 54], 42, Bm, spell)), 'B5/F♯');
  T.eq('G B D under Bm: another chord - G', name(P.chordFromPcs([43, 47, 50], 43, Bm, spell)), 'G');
  T.eq('one tone (octaves): no chord', P.chordFromPcs([47, 59], 47, Bm, spell), null);
  T.eq('no symbol in the score: named from the bass', name(P.chordFromPcs([40, 47], 40, null, (pc) => (pc === 4 ? { l: 2, a: 0 } : { l: 6, a: 0 }))), 'E5');

  const doc = TC.emptyScore(3);
  TC.state.doc = doc;
  const g = SC.addTrack(doc, 'Guitar', doc.tracks[0], 'pitched');
  g.inst = 'guitar';
  SC.setScale(g, 0, { l: 1, a: 0, id: 'major' }); // D major: vi = Bm
  SC.setChord(doc, 0, 0, { name: 'Bm' });
  SC.setChord(doc, 2, 0, { name: 'G' });
  const chord = (bi, tick, pitches) => {
    const ns = pitches.map((p) => TC.newPitchNote(p, null, {}));
    const res = SC.place(doc, g, bi, 0, tick, 960, ns[0]);
    res.ev.notes.push(...ns.slice(1));
  };
  chord(0, 0, [47, 54, 59]); // B5
  chord(0, 960, [47, 54, 59]); // B5 again: no new symbol
  chord(1, 0, [47, 50, 54]); // Bm: back to the score's chord - a symbol (it changed)
  chord(2, 0, [43, 50, 55]); // G5 under G
  T.eq('off: nothing', SC.trackChords(doc, g), []);
  g.chordSyms = true;
  const list = () => SC.trackChords(doc, g).map((x) => x.bar + ':' + x.t + ':' + P.chordName(x.ch)).join(' ');
  T.eq('on: B5 once, Bm where it plays the full chord again, G5 under G', list(), '0:0:B5 1:0:Bm 2:0:G5');
  const kept = (d) => TC.normalizeDoc(JSON.parse(JSON.stringify(d))).tracks.find((t) => t.name === 'Guitar').chordSyms;
  T.eq('kept with the score (only when on)', [kept(doc), (delete g.chordSyms, kept(doc))], [true, undefined]);
};
