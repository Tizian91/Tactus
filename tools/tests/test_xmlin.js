'use strict';
// MusicXML import (js/xmlin.js): drums by their General MIDI keys (refined by name), ghost / accent, voices; melody with
// chords, ties (inside the bar: one note; over the bar line: tied), triplets, key / clef / sound, <transpose>; a piano on
// two staves (left hand), a tablature staff left out; upbeat, tempo, bar texts, page breaks; the round trip Tactus ->
// MusicXML -> Tactus; the files of a .mxl (zip).
module.exports = function (T) {
  const TC = T.load(['state.js', 'model.js', 'drummap.js', 'rhythm.js', 'pitch.js', 'cubase.js', 'kits.js', 'musicxml.js', 'midiin.js', 'xmlin.js', 'accomp.js', 'keyswitch.js']);
  const XI = TC.xmlIn, SC = TC.score;
  TC.drums.setNotation('tactus');
  const evs = (t, bi, vi) => (t.bars[bi].voices[vi] || []).map((e) => e.tick + ':' + e.dur + ':' + e.notes.map((n) => (n.art !== undefined ? n.art : n.pitch) + (n.tie ? '~' : '') + (n.ghost ? 'g' : '') + (n.accent ? '>' + n.accent : '')).sort().join('+'));
  const score = (parts, extra = '') => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="3.1"><work><work-title>Test &amp; Co</work-title></work>${extra}
<part-list>${parts.map((p) => p.head).join('')}</part-list>${parts.map((p) => `<part id="${p.id}">${p.body}</part>`).join('')}</score-partwise>`;
  const note = (inner) => `<note>${inner}</note>`;

  // ---- drums (as Guitar Pro writes them: an instrument per sound, its General MIDI key + 1) ----
  const drumHead = `<score-part id="P1"><part-name>Drumkit</part-name>
    <score-instrument id="P1-I36"><instrument-name>Kick (hit)</instrument-name></score-instrument>
    <score-instrument id="P1-I38"><instrument-name>Snare (hit)</instrument-name></score-instrument>
    <score-instrument id="P1-I42"><instrument-name>Hi-Hat (closed)</instrument-name></score-instrument>
    <score-instrument id="P1-I92"><instrument-name>Hi-Hat (half)</instrument-name></score-instrument>
    <score-instrument id="P1-I99"><instrument-name>Bell Tree (hit)</instrument-name></score-instrument>
    <midi-instrument id="P1-I36"><midi-channel>10</midi-channel><midi-unpitched>37</midi-unpitched></midi-instrument>
    <midi-instrument id="P1-I38"><midi-channel>10</midi-channel><midi-unpitched>39</midi-unpitched></midi-instrument>
    <midi-instrument id="P1-I42"><midi-channel>10</midi-channel><midi-unpitched>43</midi-unpitched></midi-instrument>
    <midi-instrument id="P1-I92"><midi-channel>10</midi-channel><midi-unpitched>47</midi-unpitched></midi-instrument>
    <midi-instrument id="P1-I99"><midi-channel>10</midi-channel><midi-unpitched>85</midi-unpitched></midi-instrument></score-part>`;
  const un = (step, oct, inst, dur, voice, more = '') => note(`${more.includes('<chord/>') ? '<chord/>' : ''}<unpitched><display-step>${step}</display-step><display-octave>${oct}</display-octave></unpitched><duration>${dur}</duration><instrument id="${inst}"/><voice>${voice}</voice><type>eighth</type>${more.replace('<chord/>', '')}`);
  const hh = (more = '') => un('G', 5, 'P1-I42', 1, 1, more);
  const drumBody = `<measure number="1"><attributes><divisions>2</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>percussion</sign><line>2</line></clef></attributes>
    <direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>96</per-minute></metronome></direction-type><sound tempo="96"/></direction>
    ${hh()}${hh()}${hh()}${un('C', 5, 'P1-I38', 1, 1, '<chord/><notehead parentheses="yes">normal</notehead>')}${hh()}${hh()}${un('C', 5, 'P1-I38', 1, 1, '<chord/><notations><articulations><accent/></articulations></notations>')}
    ${un('G', 5, 'P1-I92', 1, 1, '<notehead>circle-x</notehead>')}${un('G', 5, 'P1-I99', 1, 1)}${hh()}
    <backup><duration>8</duration></backup>
    ${un('F', 4, 'P1-I36', 2, 2)}${un('F', 4, 'P1-I36', 2, 2)}${un('F', 4, 'P1-I36', 4, 2)}</measure>
  <measure number="2"><print new-page="yes"/><direction><direction-type><rehearsal>Chorus</rehearsal></direction-type></direction>
    <direction><sound tempo="120"/></direction>${un('C', 5, 'P1-I38', 8, 1)}</measure>`;
  const ds = XI.parse(score([{ id: 'P1', head: drumHead, body: drumBody }]));
  T.eq('drums: title, tempo of bar 1, a drum part with its notes', [ds.title, ds.tempo, ds.parts[0].kind, ds.parts[0].name, ds.parts[0].notes], ['Test & Co', 96, 'drums', 'Drumkit', 14]);
  const dr = XI.toScore(ds), dt = dr.doc.tracks[0];
  T.eq('drums: a drum track named after the part, tempo, 2 bars; bar 2: tempo change, text, new page', [dt.kind, dt.name, dr.doc.meta.tempo, dr.doc.bars.length, dr.doc.bars[1].tempo, dr.doc.bars[1].marker, dr.doc.bars[1].pageBreak], ['drums', 'Drumkit', 96, 2, 120, 'Chorus', true]);
  T.eq('drums: hi-hat eighths, snare ghost on 2 and accent on 3, half-open hi-hat by its name (key of the open one), feet in voice 2',
    [evs(dt, 0, 0), evs(dt, 0, 1)],
    [['0:480:42', '480:480:42', '960:480:38g+42', '1440:480:42', '1920:480:38>1+42', '2400:480:92', '3360:480:42'], ['0:960:36', '960:960:36', '1920:1920:36']]);
  T.eq('drums: an instrument Tactus has no drum for is left out and named', dr.unknown, [{ name: 'Bell Tree (hit)', count: 1 }]);

  // ---- melody: guitar (treble 8 below), D minor, triplets, a tie inside the bar, chord, tie over the bar line, voice 2 ----
  const pn = (step, oct, dur, voice, more = '', alter = 0) => note(`${more.includes('<chord/>') ? '<chord/>' : ''}<pitch><step>${step}</step>${alter ? `<alter>${alter}</alter>` : ''}<octave>${oct}</octave></pitch><duration>${dur}</duration>${more.replace('<chord/>', '')}<voice>${voice}</voice>`);
  const gHead = `<score-part id="P2"><part-name>Guitar</part-name><score-instrument id="P2-I1"><instrument-name>Guitar</instrument-name></score-instrument>
    <midi-instrument id="P2-I1"><midi-channel>1</midi-channel><midi-program>26</midi-program></midi-instrument></score-part>`;
  const gBody = `<measure number="1"><attributes><divisions>3</divisions><key><fifths>-1</fifths><mode>minor</mode></key><time><beats>4</beats><beat-type>4</beat-type></time>
      <clef><sign>G</sign><line>2</line><clef-octave-change>-1</clef-octave-change></clef></attributes>
    ${pn('D', 4, 3, 1, '<tie type="start"/>')}${pn('D', 4, 1, 1, '<tie type="stop"/>')}${pn('F', 4, 1, 1)}${pn('A', 4, 1, 1)}${pn('B', 4, 3, 1, '', -1)}${pn('D', 4, 3, 1, '<tie type="start"/>')}${pn('F', 4, 3, 1, '<chord/>')}
    <backup><duration>12</duration></backup><forward><duration>6</duration></forward>${pn('D', 3, 6, 2)}</measure>
  <measure number="2">${pn('D', 4, 12, 1, '<tie type="stop"/>')}</measure>`;
  const gs = XI.parse(score([{ id: 'P2', head: gHead, body: gBody }]));
  const gt = XI.toScore(gs).doc.tracks[0];
  T.eq('melody: a melody part; guitar (program 26 = 25), treble 8 below, D minor', [gs.parts[0].kind, gt.kind, gt.program, gt.inst, gt.clef, gt.scale], ['melody', 'pitched', 25, 'guitar', 'treble8', { l: 1, a: 0, id: 'minor' }]);
  T.eq('melody: a quarter tied to a triplet eighth inside the bar = one note, two triplet eighths, B♭, a chord tied over the bar line; voice 2 from beat 3',
    [evs(gt, 0, 0), evs(gt, 0, 1), evs(gt, 1, 0)], [['0:1280:62', '1280:320:65', '1600:320:69', '1920:960:70', '2880:960:62+65'], ['1920:1920:50'], ['0:3840:62~']]);
  T.eq('melody: spelled as written (B♭ on the B line)', gt.bars[0].voices[0][3].notes[0].dia, 4 * 7 + 6);

  // ---- a transposing part (trumpet in B♭: written D5 sounds C5); key signatures of church modes ----
  const tHead = `<score-part id="P3"><part-name>Trumpet</part-name><midi-instrument id="P3-I1"><midi-program>57</midi-program></midi-instrument></score-part>`;
  const tBody = `<measure number="1"><attributes><divisions>1</divisions><key><fifths>2</fifths><mode>dorian</mode></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef>
    <transpose><diatonic>-1</diatonic><chromatic>-2</chromatic></transpose></attributes>${pn('D', 5, 4, 1)}</measure>`;
  const tt = XI.toScore(XI.parse(score([{ id: 'P3', head: tHead, body: tBody }]))).doc.tracks[0];
  T.eq('transposing part: as it sounds (C5), spelled C; E dorian from 2 sharps', [tt.bars[0].voices[0][0].notes[0].pitch, tt.bars[0].voices[0][0].notes[0].dia % 7, tt.scale], [72, 0, { l: 2, a: 0, id: 'dorian' }]);
  T.eq('scales of key signatures: G major, F♯ minor, B♭ major, E♭ minor, C♯ major', [XI.scaleOf(1, 'major'), XI.scaleOf(3, 'minor'), XI.scaleOf(-2, 'major'), XI.scaleOf(-6, 'minor'), XI.scaleOf(7, 'major')],
    [{ l: 4, a: 0, id: 'major' }, { l: 3, a: 1, id: 'minor' }, { l: 6, a: -1, id: 'major' }, { l: 2, a: -1, id: 'minor' }, { l: 0, a: 1, id: 'major' }]);

  // ---- piano on two staves; a guitar with notes + tablature (Guitar Pro) ----
  const pHead = `<score-part id="P4"><part-name>Piano</part-name><midi-instrument id="P4-I1"><midi-program>1</midi-program></midi-instrument></score-part>`;
  const pBody = `<measure number="1"><attributes><divisions>1</divisions><key><fifths>1</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves>
      <clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>
    ${pn('G', 4, 4, 1, '<staff>1</staff>')}<backup><duration>4</duration></backup>${pn('G', 2, 4, 5, '<staff>2</staff>')}${pn('D', 3, 4, 5, '<chord/><staff>2</staff>')}</measure>`;
  const tabHead = `<score-part id="P5"><part-name>Lead</part-name><midi-instrument id="P5-I1"><midi-program>30</midi-program></midi-instrument></score-part>`;
  const tabBody = `<measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves>
      <clef number="1"><sign>G</sign><line>2</line><clef-octave-change>-1</clef-octave-change></clef><clef number="2"><sign>TAB</sign><line>5</line></clef>
      <staff-details number="2"><staff-lines>6</staff-lines></staff-details></attributes>
    ${pn('E', 3, 4, 1, '<staff>1</staff>')}<backup><duration>4</duration></backup>${pn('E', 3, 4, 5, '<staff>2</staff>')}</measure>`;
  const ps = XI.parse(score([{ id: 'P4', head: pHead, body: pBody }, { id: 'P5', head: tabHead, body: tabBody }]));
  const pd = XI.toScore(ps).doc;
  T.eq('piano: two tracks - the lower one its left hand (bass clef, chord G2 D3), G major on both; the guitar with tablature: one track, its notes once',
    [pd.tracks.map((t) => [t.name, !!t.lh, t.clef, t.inst]), evs(pd.tracks[1], 0, 0), pd.tracks[1].scale, ps.parts[1].notes, evs(pd.tracks[2], 0, 0)],
    [[['Piano', false, 'treble', 'keys'], ['Melody', true, 'bass', 'keys'], ['Lead', false, 'treble8', 'guitar']], ['0:3840:43+50'], { l: 4, a: 0, id: 'major' }, 1, ['0:3840:52']]);
  T.ok('piano: the score knows the two staves as one instrument', SC.isPiano(pd, pd.tracks[0]) && SC.leftHand(pd, pd.tracks[0]) === pd.tracks[1]);
  T.eq('only the parts asked for', XI.toScore(ps, { parts: [1] }).doc.tracks.map((t) => t.name), ['Lead']);
  // the tuning of the tablature (Guitar Pro: <staff-tuning>, lowest string = line 1) - Drop C on six strings, a 5-string bass a semitone lower
  const tunXml = (id, prog, strings) => ({ id, head: `<score-part id="${id}"><part-name>${id}</part-name><midi-instrument id="${id}-I1"><midi-program>${prog}</midi-program></midi-instrument></score-part>`,
    body: `<measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>TAB</sign><line>5</line></clef>
      <staff-details number="2"><staff-lines>${strings.length}</staff-lines>${strings.map(([st, oct, al], k) => `<staff-tuning line="${k + 1}"><tuning-step>${st}</tuning-step>${al ? `<tuning-alter>${al}</tuning-alter>` : ''}<tuning-octave>${oct}</tuning-octave></staff-tuning>`).join('')}</staff-details></attributes>
      ${pn('C', 3, 4, 1, '<staff>1</staff>')}</measure>` });
  const tun = XI.toScore(XI.parse(score([tunXml('Gtr', 30, [['C', 2], ['G', 2], ['C', 3], ['F', 3], ['A', 3], ['D', 4]]), tunXml('Bs', 34, [['B', 0, -1], ['E', 1, -1], ['A', 1, -1], ['D', 2, -1], ['G', 2, -1]]), tunXml('Open', 26, [['D', 2], ['G', 2], ['D', 3], ['G', 3], ['B', 3], ['D', 4]])]))).doc.tracks;
  T.eq('tuning from the tablature: Drop C (6 strings), 5-string bass a semitone lower, open G left as standard',
    tun.map((t) => [t.voice || '', t.tuning || null, TC.pitch.stringsText(t, true)]),
    [['gtr6', { drop: true, down: 2 }, 'C G C F A D'], ['bass5', { drop: false, down: 1 }, 'B Es As Des Ges'], ['', null, 'E A D G H E']]);

  // ---- an upbeat (a short first bar): its notes at the end of a full bar; time signature changes carry on ----
  const uBody = `<measure number="0" implicit="yes"><attributes><divisions>1</divisions><time><beats>3</beats><beat-type>4</beat-type></time></attributes>${pn('C', 5, 1, 1)}</measure>
    <measure number="1">${pn('E', 5, 3, 1)}</measure><measure number="2"><attributes><time><beats>6</beats><beat-type>8</beat-type></time></attributes>${pn('G', 5, 6, 1)}</measure><measure number="3">${pn('G', 5, 6, 1)}</measure>`;
  const ud = XI.toScore(XI.parse(score([{ id: 'P1', head: '<score-part id="P1"><part-name>Voice</part-name></score-part>', body: uBody }]))).doc;
  T.eq('upbeat: the note at the end of a full 3/4 bar; 3/4, 3/4, 6/8, 6/8; no sound given: voice', [evs(ud.tracks[0], 0, 0), ud.bars.map((b) => b.ts.join('/')), ud.tracks[0].program],
    [['1920:960:72'], ['3/4', '3/4', '6/8', '6/8'], TC.MELODY_PROGRAM]);

  // ---- round trip: Tactus -> MusicXML -> Tactus ----
  const doc = TC.emptyScore(2);
  TC.state.doc = doc;
  const d0 = doc.tracks[0];
  [[0, 42], [480, 42], [960, 42], [960, 38], [1440, 42], [1920, 46], [2880, 51], [2880, 49]].forEach(([t, a]) => SC.place(doc, d0, 0, TC.drums.byId(a).voice, t, 480, TC.newDrumNote(a, {})));
  SC.place(doc, d0, 0, 1, 0, 960, TC.newDrumNote(36, {}));
  SC.place(doc, d0, 1, 0, 0, 480, TC.newDrumNote(38, { ghost: true }));
  const mel = SC.addTrack(doc, 'Bass', undefined, 'pitched');
  mel.program = 33; mel.inst = 'bass'; mel.clef = 'bass8'; mel.scale = { l: 4, a: 0, id: 'major' };
  SC.place(doc, mel, 0, 0, 0, 960, TC.newPitchNote(43, null));
  SC.place(doc, mel, 0, 0, 960, 320, TC.newPitchNote(45, null));
  SC.place(doc, mel, 0, 0, 1280, 320, TC.newPitchNote(47, null));
  SC.place(doc, mel, 0, 0, 1600, 320, TC.newPitchNote(50, null));
  const long = SC.place(doc, mel, 0, 0, 1920, 1920, TC.newPitchNote(42, null));
  SC.setMelodyLength(doc, mel, 0, 0, long.ev, 2880);
  const back = XI.toScore(XI.parse(TC.musicxml.build(doc))).doc;
  const strip = (t, bi, vi) => evs(t, bi, vi);
  // (drums: place and instrument - a length is written as drawn, the rest cleanup makes an eighth before a rest a quarter)
  const noDur = (t, bi, vi) => strip(t, bi, vi).map((x) => x.replace(/^(\d+):\d+:/, '$1:'));
  T.eq('round trip: the drums come back as they were', [0, 1].map((vi) => [0, 1].map((bi) => noDur(back.tracks[0], bi, vi))), [0, 1].map((vi) => [0, 1].map((bi) => noDur(d0, bi, vi))));
  T.eq('round trip: the bass comes back - triplets, F♯ tied over the bar line, sound, clef, G major', [[0, 1].map((bi) => strip(back.tracks[1], bi, 0)), back.tracks[1].program, back.tracks[1].clef, back.tracks[1].scale],
    [[0, 1].map((bi) => strip(mel, bi, 0)), 33, 'bass8', { l: 4, a: 0, id: 'major' }]);

  // ---- .mxl: the files of a zip (stored, as a packer may write them) ----
  const enc = (s) => [...s].map((c) => c.charCodeAt(0));
  const files = [['META-INF/container.xml', '<container><rootfiles><rootfile full-path="song.musicxml"/></rootfiles></container>'], ['song.musicxml', '<score-partwise/>']];
  const bytes = [], central = [];
  const u16 = (n) => [n & 255, (n >> 8) & 255], u32 = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
  files.forEach(([name, text]) => {
    const off = bytes.length, nb = enc(name), db = enc(text);
    bytes.push(...u32(0x04034b50), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(db.length), ...u32(db.length), ...u16(nb.length), ...u16(0), ...nb, ...db);
    central.push(...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(db.length), ...u32(db.length), ...u16(nb.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off), ...nb);
  });
  const cdOff = bytes.length;
  bytes.push(...central, ...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(central.length), ...u32(cdOff), ...u16(0));
  const zip = XI.zipEntries(new Uint8Array(bytes));
  T.eq('.mxl: the files of the zip, their data', zip.map((f) => [f.name, f.method, String.fromCharCode(...f.data)]), files.map(([n, t]) => [n, 0, t]));
  T.ok('not MusicXML: an error', (() => { try { XI.parse('<html></html>'); return false; } catch (e) { return true; } })());

  // ---- palm mute: Guitar Pro writes it at each note (<play><mute>palm</mute></play>; its own export, 2026-12-04) -> P.M. … let ring
  const q = (step, palm) => `<note><pitch><step>${step}</step><octave>2</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type>${palm ? '<play><mute>palm</mute></play>' : ''}</note>`;
  const gp = `<?xml version="1.0"?><score-partwise version="2.0"><part-list><score-part id="P1"><part-name>Gitarre</part-name>
    <midi-instrument id="P1"><midi-channel>1</midi-channel><midi-program>30</midi-program></midi-instrument></score-part></part-list>
    <part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>
    <direction placement="above"><direction-type><words>P.M.</words></direction-type></direction>${q('A', 1)}${q('A', 1)}${q('C', 0)}${q('C', 0)}</measure>
    <measure number="2">${q('A', 1)}${q('A', 1)}${q('A', 1)}${q('A', 1)}</measure></part></score-partwise>`;
  const pmTrack = XI.toScore(XI.parse(gp)).doc.tracks[0];
  T.eq('Guitar Pro palm mute: P.M. at the first muted note, let ring at the first open one, P.M. again (a guitar)',
    [pmTrack.inst, pmTrack.bars[0].ks, pmTrack.bars[1].ks], ['guitar', [{ t: 0, k: 'muted' }, { t: 1920, k: 'open' }], [{ t: 0, k: 'muted' }]]);
  const pmWays = TC.ksw.ways(pmTrack);
  T.eq('… and they hold: muted on beat 1 and 2, open on 3, muted in bar 2', [[0, 0], [0, 960], [0, 1920], [1, 2880]].map(([b, t]) => !!TC.ksw.soundOf(pmWays(b, t)).mute), [true, true, false, true]);
  const fl = XI.toScore(XI.parse(gp.replace('<midi-program>30</midi-program>', '<midi-program>73</midi-program>'))).doc.tracks[0];
  T.eq('a flute with <mute>palm</mute>: no P.M. (it has no such way)', fl.bars[0].ks || null, null);
  // round trip: Tactus -> MusicXML -> Tactus keeps the P.M.
  const pmd = TC.emptyScore(2), pmg = SC.addTrack(pmd, 'Guitar', null, 'pitched');
  pmd.tracks = [pmg];
  pmg.inst = 'guitar';
  pmg.program = 29;
  [0, 960, 1920, 2880].forEach((t) => [0, 1].forEach((bi) => SC.place(pmd, pmg, bi, 0, t, 960, TC.newPitchNote(40, null, {}))));
  pmg.bars[0].ks = [{ t: 960, k: 'muted' }];
  pmg.bars[1].ks = [{ t: 960, k: 'open' }];
  const pmb = XI.toScore(XI.parse(TC.musicxml.build(pmd))).doc.tracks[0];
  T.eq('round trip: the P.M. comes back where it was', [pmb.bars[0].ks, pmb.bars[1].ks], [[{ t: 960, k: 'muted' }], [{ t: 960, k: 'open' }]]);
};
