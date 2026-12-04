'use strict';
// Backing track (js/backing.js): where each played bar is in the recording, the pieces a run plays (from a bar, repeats,
// count-in, negative start), what the score keeps of it, the recording in the score file (base64) and not in a link.
module.exports = function (T) {
  const TC = T.load(['state.js', 'i18n.js', 'model.js', 'drummap.js', 'rhythm.js', 'playback.js', 'share.js', 'backing.js']);
  const TL = TC.timeline, L = TL.LEAD;
  const score = (n, tempo = 120) => {
    const doc = TC.emptyScore(n);
    doc.meta.tempo = tempo;
    TC.state.doc = doc;
    return doc;
  };

  // where the played bars are in a recording of the whole song (4/4 at 120: 2 s a bar)
  const plain = score(4);
  T.eq('bar starts: 4/4 at 120 - every 2 s', TL.playStarts(plain), [0, 2, 4, 6]);
  const tempo = score(4);
  tempo.bars[2].tempo = 60;
  T.eq('bar starts: a tempo change (bar 3 at 60: 4 s a bar)', TL.playStarts(tempo), [0, 2, 4, 8]);
  const rep = score(4);
  rep.bars[1].repeatStart = true;
  rep.bars[2].repeatEnd = 2;
  T.eq('bar starts: repeats as played (1 2 3 2 3 4)', TL.playStarts(rep), [0, 2, 4, 6, 8, 10]);
  const ts = score(2);
  ts.bars[1].ts = [3, 4];
  T.eq('bar starts: a 3/4 bar is 1.5 s', TL.playStarts(ts), [0, 2]);

  // the pieces of the recording a run plays
  const segs = (doc, opts, offset) => TL.backingSegments(doc, TL.build(doc, opts), offset);
  TC.state.doc = plain;
  T.eq('whole song: one piece from bar 1 (offset 1.5 s into the recording)', segs(plain, {}, 1.5), [{ t: L, at: 1.5, dur: 8 }]);
  T.eq('from bar 3: the recording from bar 3', segs(plain, { from: 2 }, 1.5), [{ t: L, at: 5.5, dur: 4 }]);
  T.eq('bars 2 … 3 (a loop): just those', segs(plain, { from: 1, to: 2 }, 0), [{ t: L, at: 2, dur: 4 }]);
  T.eq('count-in: the recording starts after it', segs(plain, { countIn: true }, 0), [{ t: L + 2, at: 0, dur: 8 }]);
  T.eq('negative offset: the recording starts 1 s after bar 1 (silence before)', segs(plain, {}, -1), [{ t: L + 1, at: 0, dur: 7 }]);
  TC.state.doc = rep;
  T.eq('repeats: one piece through the repeat', segs(rep, {}, 0), [{ t: L, at: 0, dur: 12 }]);
  // from bar 3 inside the repeat: 3, (2 is before the start - not played), 3 again, 4 - the recording jumps with it
  T.eq('from bar 3 inside a repeat: bar 3 (1st time), then bar 3 (2nd time) and 4 from their place in the recording',
    segs(rep, { from: 2 }, 0), [{ t: L, at: 4, dur: 2 }, { t: L + 2, at: 8, dur: 4 }]);
  TC.state.doc = tempo;
  T.eq('tempo change: the recording runs on through it', segs(tempo, { from: 1 }, 0), [{ t: L, at: 2, dur: 10 }]);

  // what the score keeps of it
  const clean = TC.cleanBacking({ name: ' song.mp3 ', size: 5242880.4, type: 'audio/mpeg', offset: 2.34567, vol: 140, mute: 1, embed: true, junk: 1 });
  T.eq('kept: name, size, type, where bar 1 starts (ms), volume 0 … 100, mute, embed', clean,
    { name: 'song.mp3', size: 5242880, type: 'audio/mpeg', offset: 2.346, vol: 100, mute: true, embed: true });
  T.eq('defaults: volume 80, bar 1 at 0, not embedded', TC.cleanBacking({ name: 'a.wav' }), { name: 'a.wav', size: 0, type: '', offset: 0, vol: 80, mute: false, embed: false });
  T.eq('no name / not an object: no backing track', [TC.cleanBacking({ size: 3 }), TC.cleanBacking('x'), TC.cleanBacking(null)], [null, null, null]);
  const saved = TC.normalizeDoc(JSON.parse(JSON.stringify(Object.assign(TC.emptyScore(2), { backing: clean }))));
  T.eq('saved and loaded with the score', saved.backing, clean);
  T.eq('a score without: none', TC.normalizeDoc(JSON.parse(JSON.stringify(TC.emptyScore(2)))).backing, undefined);
  const link = JSON.parse(TC.share.pack(Object.assign(TC.emptyScore(2), { backing: clean })));
  T.eq('not in a share link (the recording cannot go along)', link.backing, undefined);

  // the recording in the score file: base64
  const B = TC.backing;
  T.eq('base64 as everywhere ("Man", "Ma", "M")', [B.toBase64(new Uint8Array([77, 97, 110])), B.toBase64(new Uint8Array([77, 97])), B.toBase64(new Uint8Array([77]))], ['TWFu', 'TWE=', 'TQ==']);
  const bytes = new Uint8Array(70001);
  for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 7919 + (i >> 3)) & 255;
  const lens = [0, 1, 2, 3, 4, 5, 70001];
  T.eq('base64 there and back (any length, all byte values)', lens.map((n) => {
    const back = B.fromBase64(B.toBase64(bytes.subarray(0, n)));
    return back.length === n && back.every((v, k) => v === bytes[k]);
  }), lens.map(() => true));
  T.eq('base64 with line breaks read', [...B.fromBase64('TW\nFu\r\nTWE=')], [77, 97, 110, 77, 97]);

  // a file with the recording in it: into this browser, the score keeps only what describes it
  const data = B.toBase64(bytes.subarray(0, 1000));
  const raw = JSON.parse(JSON.stringify(Object.assign(TC.emptyScore(2), { backing: Object.assign({}, clean, { size: 1000, embed: false }), backingData: data })));
  B.unpack(raw);
  const doc = TC.normalizeDoc(raw);
  TC.state.doc = doc;
  T.eq('read from a file: embedded (it came in the file), the data not in the score', [doc.backing.embed, raw.backingData, JSON.stringify(doc).includes(data)], [true, undefined, false]);
  T.eq('saved again: the same recording into the file', B.fileData(doc) === data, true);
  doc.backing.embed = false;
  T.eq('"save it in the score file" off: nothing in the file', B.fileData(doc), null);
  doc.backing.embed = true;
  doc.backing.size = 999;
  T.eq('another recording than the one here: nothing in the file (not a wrong one)', B.fileData(doc), null);
  T.eq('a file without a recording: nothing unpacked', (() => { const r = { bars: [{}], backing: { name: 'x.mp3' } }; B.unpack(r); return [TC.normalizeDoc(r).backing.embed, B.fileData(TC.normalizeDoc(r))]; })(), [false, null]);
};
