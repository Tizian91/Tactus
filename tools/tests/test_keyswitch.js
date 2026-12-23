'use strict';
// Keyswitches of a VST (js/keyswitch.js, UJAM Iron 2 in Instrument Mode): key names as MIDI notes (C3 = 60 / 48), the
// template, profiles kept with the score, ways of playing held to the next one (playback, MIDI export), slides / stops
// before their note, strokes sent as the VST's own stroke keys (no spreading), notes sent shifted, MusicXML directions.
module.exports = function (T) {
  const TC = T.load(['state.js', 'model.js', 'drummap.js', 'rhythm.js', 'pitch.js', 'playback.js', 'cubase.js', 'kits.js', 'midi.js', 'musicxml.js', 'share.js', 'accomp.js', 'keyswitch.js']);
  const SC = TC.score, KS = TC.ksw;

  // ---- keys
  T.eq('key names: C3 = 60 (C1 36, F#2 54, Bb2 58)', [KS.noteOf('C3'), KS.noteOf('C1'), KS.noteOf('F#2'), KS.noteOf('Bb2'), KS.noteOf('A#2')], [60, 36, 54, 58, 58]);
  T.eq('… C3 = 48: an octave lower', [KS.noteOf('C1', 48), KS.noteOf('F#2', 48)], [24, 42]);
  T.eq('no key name: null', [KS.noteOf('H2'), KS.noteOf(''), KS.noteOf('C#')], [null, null, null]);
  T.eq('a MIDI note named back', [KS.nameOf(54), KS.nameOf(36), KS.nameOf(42, 48)], ['F#2', 'C1', 'F#2']);
  const iron = KS.fromTemplate('ujam-iron2');
  const keyOf = (id) => iron.keys.find((k) => k.id === id);
  T.eq('Iron 2: open A#2, muted F#2, half G#2, dead D#2, release C#2, downstroke B1 (the manual)', ['open', 'muted', 'half', 'dead', 'release', 'down'].map((id) => keyOf(id).note), ['A#2', 'F#2', 'G#2', 'D#2', 'C#2', 'B1']);
  T.eq('Iron 2: notes two octaves up (checked: Tactus C2 its lowest tone, C3 an octave above), four tones, trigger mode on (D#1) at the start', [iron.noteShift, iron.poly, iron.c3, iron.init], [24, 4, 60, ['trigOn']]);
  T.eq('Iron 2: C1 free - the slides start on D1, pick slide G1, upstroke A1', ['slideUp', 'slideDown', 'slideUpDown', 'pickSlide', 'up'].map((id) => keyOf(id).note), ['D1', 'E1', 'F1', 'G1', 'A1']);
  const oldP = KS.clean({ tpl: 'ujam-iron2', name: 'x', c3: 48, keys: [{ id: 'slideUp', name: 'Slide up', note: 'C1', kind: 'once' }] });
  T.eq('a profile saved before the correction: the corrected template, its C3 kept', [oldP.keys.find((k) => k.id === 'slideUp').note, oldP.init, oldP.c3], ['D1', ['trigOn'], 48]);
  T.eq('cleaned: unknown kinds and keys left out', KS.clean({ name: 'x', keys: [{ id: 'a', note: 'C1', kind: 'art' }, { id: 'b', note: 'Q9', kind: 'art' }, { id: 'c', note: 'C1', kind: 'nope' }] }).keys.map((k) => k.id), ['a']);

  // ---- a track with the profile, ways of playing written
  const doc = TC.emptyScore(3);
  doc.meta.tempo = 120;
  TC.state.doc = doc;
  const g = SC.addTrack(doc, 'Iron', null, 'pitched');
  g.inst = 'guitar';
  g.ksw = KS.fromTemplate('ujam-iron2');
  [0, 1, 2].forEach((b) => [0, 1920].forEach((t) => SC.place(doc, g, b, 0, t, 1920, TC.newPitchNote(40, null, {}))));
  g.bars[0].ks = [{ t: 0, k: 'muted' }];
  g.bars[1].ks = [{ t: 1920, k: 'open' }, { t: 1920, k: 'slideUp' }];
  const back = TC.normalizeDoc(JSON.parse(JSON.stringify(doc)));
  T.eq('saved and loaded: the profile and the marks', [back.tracks[1].ksw.tpl, back.tracks[1].bars[1].ks], ['ujam-iron2', [{ t: 1920, k: 'open' }, { t: 1920, k: 'slideUp' }]]);
  T.eq('a bar with other ways of playing is not the same bar (no %)', SC.barKey(doc, g, 0) === SC.barKey(doc, g, 2), false);

  // ---- playback: held to the next one, the slide before its note
  const hits = TC.timeline.build(doc).hits.filter((h) => h.ks !== undefined);
  const L0 = TC.timeline.LEAD;
  const muted = hits.find((h) => h.ks === 54), open = hits.find((h) => h.ks === 58), slide = hits.find((h) => h.ks === 38);
  T.eq('muted (F#2) held from bar 1 to bar 2 beat 3, just before', [Math.round((muted.t - L0) * 1000), Math.round(muted.dur * 100) / 100], [-20, 3]);
  T.eq('let ring then, to the end; the slide on its note (no lead: Iron slides the tone sounding when the key comes) - held over the next note too (to the end of bar 3, beat 2)', [Math.round((open.t - L0) * 100) / 100, Math.round(open.dur * 100) / 100, Math.round((slide.t - L0) * 1000) / 1000, Math.round(slide.dur * 100) / 100], [2.98, 3, 2.999, 2]);
  T.eq('Iron 2: open is called let ring', [keyOf('open').short, KS.clean(Object.assign(KS.fromTemplate('ujam-iron2'), { v: 1, keys: [{ id: 'open', name: 'Open', short: 'open', note: 'A#2', kind: 'art' }], init: ['trigOn'] })).keys.find((k) => k.id === 'open').short], ['let ring', 'let ring']);
  T.eq('let ring (and legato off) not written - the usual way, it only ends the line of P.M. / legato; P.M. and ord. stay', [KS.markText(KS.keyOf(g, 'open')), KS.markText(KS.keyOf(g, 'muted')), KS.markText(KS.catKey('legOff', 'C#0')), KS.markText(KS.catKey('legOn', 'F#0')), KS.markText(KS.catKey('sus', 'C0'))], ['', 'P.M.', '', 'legato', 'ord.']);
  T.eq('trigger mode on (D#1 = 39) at the start, before everything', hits.filter((h) => h.ks === 39).map((h) => Math.round((h.t - L0) * 1000)), [-20]);
  const fromBar2 = TC.timeline.build(doc, { from: 1 }).hits.filter((h) => h.ks === 54);
  T.eq('playing from bar 2: the way of playing set before it is sent at the start', fromBar2.length === 1 && Math.abs(fromBar2[0].t - (L0 - 0.02)) < 1e-6, true);

  // ---- strokes: the VST's own stroke key, the chord not spread
  g.bars[2].voices[0] = [];
  const sev = SC.place(doc, g, 2, 0, 0, 1920, Object.assign(TC.newPitchNote(48, null, {}), { stroke: 'd' }));
  SC.place(doc, g, 2, 0, 0, 1920, Object.assign(TC.newPitchNote(52, null, {}), { stroke: 'd' }));
  const h2 = TC.timeline.build(doc).hits.filter((h) => h.trk === g && h.t > L0 + 3.9);
  const dk = h2.find((h) => h.ks === 47);
  T.eq('a down stroke: Downstroke (B1 = 47) just before, held while the chord sounds, the tones together', [!!dk, dk && Math.round(dk.dur * 100) / 100, new Set(h2.filter((h) => h.pitch !== undefined && h.t < L0 + 4.1).map((h) => h.t)).size], [true, 1.01, 1]);
  // picking is its own group: held alongside the muting
  const gp = KS.events(doc, Object.assign({}, g, { bars: [{ ks: [{ t: 0, k: 'muted' }, { t: 0, k: 'pick1' }] }, { ks: [{ t: 0, k: 'dead' }] }, {}] }), [{ bar: 0, t0: 0 }, { bar: 1, t0: 10 }, { bar: 2, t0: 20 }], (o, k) => o.t0, 30, []);
  T.eq('groups: dead replaces muted (bar 2), picking holds on to the end', gp.filter((e) => !e.init).map((e) => [e.key, e.at, e.hold]), [[54, 0, 10], [48, 0, 30], [51, 10, 20]]);
  // a way of playing repeated while it holds (an unseen "let ring" mark under a ringing chord): not sent again -
  // Iron 2 would strum the chord once more on the key
  const rep = KS.events(doc, Object.assign({}, g, { bars: [{ ks: [{ t: 0, k: 'muted' }] }, { ks: [{ t: 0, k: 'open' }] }, { ks: [{ t: 5, k: 'open' }] }] }), [{ bar: 0, t0: 0 }, { bar: 1, t0: 10 }, { bar: 2, t0: 20 }], (o, k) => o.t0 + k, 30, []);
  T.eq('a repeated let ring: muted, then let ring once from bar 2 to the end (not again in bar 3)', rep.filter((e) => !e.init && (e.key === 54 || e.key === 58)).map((e) => [e.key, e.at, e.hold]), [[54, 0, 10], [58, 10, 20]]);

  // ---- MIDI export: notes an octave up, the keyswitches with their holds
  const m = TC.midi.read(TC.midi.build(doc, null, { tracks: [g] }).bytes);
  T.eq('MIDI: the notes two octaves up (C3 48 → 72, E3 52 → 76, the low E 40 → 64 - its E3), none on a keyswitch (40, 52); the keys as they are (F#2 54, A#2 58, D1 38, B1 47, D#1 39)', [[64, 72, 76].every((p) => m.notes.some((n) => n.note === p)), m.notes.some((n) => n.note === 40 || n.note === 52), [54, 58, 38, 47, 39].every((k) => m.notes.some((n) => n.note === k))], [true, false, true]);
  // the slide (D1 = 38) right on its note (bar 2, beat 3: tick 3840 + 1920), the way of playing (let ring A#2 = 58) before it
  const slideOn = m.notes.find((n) => n.note === 38), openOn = m.notes.find((n) => n.note === 58);
  T.eq('MIDI: the slide on its note (no lead), let ring 12 ticks before', [slideOn && slideOn.t, openOn && openOn.t], [5760, 5748]);
  const mutedOn = m.notes.find((n) => n.note === 54);
  T.eq('MIDI: muted just before bar 1', mutedOn.t, 0);
  void sev;


  // ---- UJAM Virtual Bassist Rowdy: the lowest octave C0 … B0
  const rowdy = KS.fromTemplate('ujam-rowdy'), rk = (id) => KS.noteOf(rowdy.keys.find((k) => k.id === id).note, rowdy.c3);
  T.eq('Rowdy: slides C0 D0 E0, legato off C#0 / on F#0, silent dead G0, dead A0 B0, full stop Bb0 (MIDI)', ['slide1', 'slide2', 'slide3', 'legOff', 'legOn', 'deadMode', 'dead1', 'dead2', 'stop'].map(rk), [24, 26, 28, 25, 30, 31, 33, 35, 34]);
  T.eq('Rowdy: notes an octave up (checked), one tone at a time, no start keys', [rowdy.noteShift, rowdy.poly, rowdy.init], [12, 1, []]);
  const bd = TC.emptyScore(1), bt = SC.addTrack(bd, 'Bass', null, 'pitched');
  bt.ksw = rowdy;
  [0, 960, 1920].forEach((t) => SC.place(bd, bt, 0, 0, t, 960, TC.newPitchNote(28, null, {})));
  bt.bars[0].ks = [{ t: 0, k: 'slide1' }, { t: 0, k: 'legOn' }];
  const be = KS.events(bd, bt, [{ bar: 0, t0: 0 }], (o, k) => k, 3840, []);
  T.eq('Rowdy: a pre-intro slide held over its note only (not the next), legato on to the end', [be.find((e) => e.key === 24).hold, be.find((e) => e.key === 30).hold], [960, 3840]);
  const bm = TC.midi.read(TC.midi.build(bd, null, { tracks: [bt] }).bytes);
  T.eq('Rowdy: the low E (E1 = 28) goes to it an octave up (40)', bm.notes.some((n) => n.note === 40) && !bm.notes.some((n) => n.note === 28), true);
  // ---- below the play range: never onto a keyswitch (Iron: keys C1 … B2, tones from C3 - a low E + 12 would be pick 3)
  T.eq('lowest key: Iron C3 (60); Rowdy none - above its highest keyswitch B0 (36); no keys: no limit', [KS.floor(iron), KS.floor(rowdy), KS.floor({ c3: 60, keys: [] })], [60, 36, 0]);
  T.eq('… keys lying high (above its C4): no limit taken from them', KS.floor({ c3: 60, keys: [{ note: 'C6' }] }), 0);
  const ironT = { ksw: iron }, iron12 = { ksw: Object.assign({}, iron, { noteShift: 12 }) }, rowT = { ksw: rowdy };
  T.eq('Iron (+24): the low E (40) to its E3 (64), E3 (52) to 76, C2 (36) to its lowest key C3 (60)', [KS.sendPitch(ironT, 40), KS.sendPitch(ironT, 52), KS.sendPitch(ironT, 36)], [64, 76, 60]);
  T.eq('Iron at +12 (a track saved before): E3 (52) to 64; the low E (40) not to 52 (pick 3) - an octave up (64); B2 (47) -> 71', [KS.sendPitch(iron12, 52), KS.sendPitch(iron12, 40), KS.sendPitch(iron12, 47), KS.sendPitch(iron12, 48)], [64, 64, 71, 60]);
  T.eq('Rowdy: the low E as tested (40); a five-string low B (23 -> 35 = dead note B0) an octave up (47)', [KS.sendPitch(rowT, 28), KS.sendPitch(rowT, 23)], [40, 47]);
  T.eq('no profile: as written', KS.sendPitch({}, 40), 40);
  // ---- UJAM Virtual Guitarist Carbon (User Guide p. 13, 44-46): an 8-string, its F#3 the tone F#1
  const carbonP = KS.fromTemplate('ujam-carbon'), ck = (id) => carbonP.keys.find((k) => k.id === id).note, carbonT = { ksw: carbonP };
  T.eq('Carbon: dead F2, full / half / long mutes G2 A2 B2, sustain (let ring) C3, legato off / on C#2 / D#2',
    ['dead', 'muted', 'half', 'longMute', 'open', 'legOff', 'legOn'].map(ck), ['F2', 'G2', 'A2', 'B2', 'C3', 'C#2', 'D#2']);
  T.eq('Carbon: shreds on F#2 G#2 A#2 C#3 D#3, repetitions D3 E3 F3 - held over their note',
    [['shred32m', 'shred32h', 'shred32f', 'shred16tH', 'shred16tF', 'rep4', 'rep8', 'rep16'].map(ck), carbonP.keys.find((k) => k.id === 'rep8').span], [['F#2', 'G#2', 'A#2', 'C#3', 'D#3', 'D3', 'E3', 'F3'], 'note']);
  T.eq('Carbon: F#1 (30) to its F#3 (66), the low E of a six-string (40) to 76; below F#1 an octave up (E1 28 -> 76); lowest key F#3, four tones',
    [KS.sendPitch(carbonT, 30), KS.sendPitch(carbonT, 40), KS.sendPitch(carbonT, 28), KS.floor(carbonP), carbonP.poly], [66, 76, 76, 66, 4]);
  T.eq('Carbon: no key twice, kept with the score (clean)', [new Set(carbonP.keys.map((k) => KS.noteOf(k.note))).size === carbonP.keys.length, KS.clean(carbonP).keys.length, KS.clean(carbonP).low], [true, 15, 'F#3']);
  T.eq('long mutes sound slightly muted (Tactus\' sound; MusicXML palm mute)', KS.SOUND.longMute, { mute: 0.25 });
  T.eq('lowest key kept with the score, an emptied one too (the template\'s does not come back); an old profile gets the template\'s',
    [KS.clean(Object.assign({}, iron, { low: 'D3' })).low, KS.clean(Object.assign({}, iron, { low: '' })).low, KS.clean(Object.assign({}, iron, { low: undefined })).low, KS.clean(Object.assign({}, iron, { low: 'X9' })).low],
    ['D3', '', 'C3', '']);
  const lowD = TC.emptyScore(1), lowG = SC.addTrack(lowD, 'Guitar', null, 'pitched');
  lowG.ksw = Object.assign(KS.fromTemplate('ujam-iron2'), { noteShift: 12 }); // (a track saved with +12)
  [[0, 40], [960, 52], [1920, 45]].forEach(([t, p]) => SC.place(lowD, lowG, 0, 0, t, 960, TC.newPitchNote(p, null, {})));
  T.eq('the notes below the range counted (the lowest as written)', KS.below(lowG), { n: 2, lowest: 40 });
  const lowM = TC.midi.read(TC.midi.build(lowD, null, { tracks: [lowG] }).bytes);
  T.eq('MIDI export: no tone on a keyswitch key (E2 52, A2 57), sent at 64 / 64 / 69', [lowM.notes.some((n) => n.note === 52 || n.note === 57), [64, 69].every((p) => lowM.notes.some((n) => n.note === p))], [false, true]);
  // ---- MusicXML: the ways of playing as directions
  const xml = TC.musicxml.build(doc);
  T.eq('MusicXML: P.M. and the slide as words above', [/<words>P\.M\.<\/words>/.test(xml), /<words>sl\. ↗<\/words>/.test(xml)], [true, true]);
  // P.M. with its length as Guitar Pro writes it (its own export, 2026-12-04): each note under it <play><mute>palm</mute></play>,
  // "P.M." as words at the start, no dashed line (Guitar Pro showed "P.M." over one note only before)
  const pmDoc = TC.emptyScore(2), pg = SC.addTrack(pmDoc, 'Guitar', null, 'pitched');
  pg.inst = 'guitar';
  pg.program = 29;
  [0, 960, 1920, 2880].forEach((t) => SC.place(pmDoc, pg, 0, 0, t, 960, TC.newPitchNote(40, null, {})));
  [0, 960].forEach((t) => SC.place(pmDoc, pg, 1, 0, t, 960, TC.newPitchNote(40, null, {})));
  pg.bars[0].ks = [{ t: 960, k: 'muted' }];
  pg.bars[1].ks = [{ t: 960, k: 'open' }];
  const px = TC.musicxml.build(pmDoc, { tracks: [pg] }), pnotes = px.split('<note>').slice(1);
  T.eq('MusicXML: P.M. at each note under it (2nd note of bar 1 … 1st of bar 2), as Guitar Pro writes it; the text, no dashed line',
    [pnotes.filter((n) => /<pitch>/.test(n)).map((n) => /<play><mute>palm<\/mute><\/play>/.test(n) ? 1 : 0).join(''), /<words>P\.M\.<\/words>/.test(px), /<dashes/.test(px)], ['011110', true, false]);

  // ---- no VST profile: Tactus' own ways of playing (Rückmeldung 2026-12-01) - written, played by Tactus' sounds, no keys sent
  const d2 = TC.emptyScore(2);
  TC.state.doc = d2;
  const gt = SC.addTrack(d2, 'Gitarre', null, 'pitched');
  gt.inst = 'guitar';
  [0, 1920].forEach((t) => SC.place(d2, gt, 0, 0, t, 1920, TC.newPitchNote(40, null, {})));
  const vn = SC.addTrack(d2, 'Violine', null, 'pitched');
  vn.inst = 'ensemble'; vn.program = 40;
  const vo = SC.addTrack(d2, 'Gesang', null, 'pitched');
  T.eq('own ways: a guitar (P.M., dead, bend, hammer-on, vibrato …), strings with pizz., a voice without; drums none',
    [KS.profile(gt).builtin, ['muted', 'dead', 'bend', 'hammer', 'gVib', 'slideUp'].every((id) => KS.scoreKeys(gt).some((k) => k.id === id)), KS.scoreKeys(vn).some((k) => k.id === 'pizz'), KS.scoreKeys(vo).some((k) => k.id === 'pizz'), KS.scoreKeys(vo).some((k) => k.id === 'stacc'), KS.profile(d2.tracks[0])],
    [true, true, true, false, true, null]);
  T.eq('own ways: no key (nothing sent)', [KS.keyOf(gt, 'muted').midi, KS.keyOf(gt, 'muted').short], [null, 'P.M.']);
  gt.bars[0].ks = [{ t: 0, k: 'muted' }, { t: 1920, k: 'bend' }];
  const tl = TC.timeline.build(d2).hits, tones = tl.filter((h) => h.pitch !== undefined && h.trk === gt);
  T.eq('own ways played by Tactus: P.M. on both notes, the second bent; no keyswitch sent', [tones.map((h) => JSON.stringify(h.how)), tl.some((h) => h.ks !== undefined)],
    [['{"mute":1}', '{"mute":1,"bend":2}'], false]);
  T.eq('their sound together: the shortest share, accents multiply', KS.soundOf([KS.cat('stacc'), KS.cat('marc')]), { dur: 0.5, vel: 1.4 });
  vn.bars[0].ks = [{ t: 0, k: 'stacc' }];
  T.eq('own ways: staccato dots at the notes (signer), P.M. in MusicXML', [KS.signer(vn)(0, 960), /<words>P\.M\.<\/words>/.test(TC.musicxml.build(d2))], [['stacc'], true]);

  // ---- a VST profile chosen later: its keys - and Tactus' own ways it has no key for still hold (noKey: written, played by Tactus, not sent)
  gt.ksw = KS.fromTemplate('ujam-iron2');
  T.eq('profile + own ways: Iron\'s keys (P.M. with its key), the bend Iron has none for kept (no key), shown after Iron\'s',
    [KS.keyOf(gt, 'muted').midi, !!KS.keyOf(gt, 'muted').noKey, KS.keyOf(gt, 'bend').midi, KS.keyOf(gt, 'bend').noKey, KS.scoreKeys(gt).filter((k) => k.noKey).map((k) => k.id)],
    [54, false, null, true, ['legOff', 'legOn', 'bend', 'hammer', 'gVib', 'stop']]);
  const tl2 = TC.timeline.build(d2).hits, t2 = tl2.filter((h) => h.pitch !== undefined && h.trk === gt);
  T.eq('profile + own ways: P.M. sent to Iron (its key), the bend not sent - Tactus plays it bent', [tl2.some((h) => h.ks === 54), tl2.filter((h) => h.ks !== undefined && h.trk === gt).every((h) => [54, 58, 39].includes(h.ks)), JSON.stringify(t2[1].how)],
    [true, true, '{"mute":1,"bend":2}']);
  delete gt.ksw;
};
