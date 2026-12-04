'use strict';
/*
 * MusicXML import (Guitar Pro, MuseScore, Sibelius, Dorico, Finale … and Tactus itself): a .musicxml / .xml file or a
 * compressed .mxl becomes a Tactus score. Step 1 (2026-11-30): the basics of drums and melodies.
 *
 *   TC.xmlIn.text(bytes, fileName)  -> Promise<string>  the XML of a file (.mxl: unpacked in the browser)
 *   TC.xmlIn.parse(text)            -> song: { title, tempo, bars: [{ ts, tempo, marker, lineBreak, pageBreak }],
 *                                      parts: [{ id, name, kind: 'drums' | 'melody', program, staves: [{ clef, tab, events }],
 *                                      keys: [{ bar, fifths, mode }], notes, unknown: Map name -> count }] }
 *   TC.xmlIn.toScore(song, opts)    -> { doc, notes, unknown: [{ name, count }] }   opts.parts: indexes of the parts taken
 *
 * What is read:
 *   parts        each part a track: drums (unpitched notes, a percussion clef) or a melody; a part on two staves (piano)
 *                two tracks - the lower one its left hand; a tablature staff (Guitar Pro: notes + tab) is left out
 *   drums        the instrument of a note by its General MIDI key (<midi-unpitched>) - its name refines it within the same
 *                drum (Hi-Hat (half) on the key of the open hi-hat); without a key: by its name; ghost (notehead in
 *                brackets), accent / strong accent
 *   melody       pitch as written (+ <transpose>: as it sounds), chords, ties (also over the bar line), two voices,
 *                triplets and other tuplets (by their durations), key signature (major, minor, church modes) and its
 *                changes, clef, sound (<midi-program>), accents
 *   bars         time signatures, tempo and tempo changes, rehearsal marks (bar texts), line and page breaks, an upbeat
 *                (a short first bar: its notes at the end of a full bar)
 *   ways         palm muted notes (<play><mute>palm</mute></play>, as Guitar Pro writes them): P.M. … let ring
 *   not yet      (step 2) repeats / endings / jumps, chord symbols, lyrics, dynamics, grace notes (flam / drag), rolls,
 *                sticking, %-bars - a grace note is left out
 */
(function (TC) {
  const XI = (TC.xmlIn = {});
  const tr = (s, v) => TC.tr(s, v);
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  // ---- reading the file: bytes -> text (.mxl is a zip) --------------------------------------

  /** UTF-8 bytes -> text (TextDecoder where there is one; the tests run without it). */
  function utf8(bytes) {
    if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8').decode(bytes);
    let s = '';
    for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
    try { return decodeURIComponent(escape(s)); } catch (e) { return s; }
  }
  /** Text of a file's bytes: UTF-16 with its byte order mark, else UTF-8 (a mark dropped). */
  function bytesText(b) {
    if (b[0] === 0xff && b[1] === 0xfe && typeof TextDecoder !== 'undefined') return new TextDecoder('utf-16le').decode(b.subarray(2));
    if (b[0] === 0xfe && b[1] === 0xff && typeof TextDecoder !== 'undefined') return new TextDecoder('utf-16be').decode(b.subarray(2));
    return utf8(b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf ? b.subarray(3) : b);
  }
  /** Inflate raw deflate data (zip method 8) with the browser's DecompressionStream. */
  async function inflate(data) {
    if (typeof DecompressionStream === 'undefined') throw new Error('no DecompressionStream');
    const ds = new DecompressionStream('deflate-raw');
    const out = new Response(new Blob([data]).stream().pipeThrough(ds));
    return new Uint8Array(await out.arrayBuffer());
  }
  /**
   * The files of a zip (from its central directory): [{ name, method, data }] - data still packed. Enough for .mxl:
   * no encryption, no zip64.
   */
  XI.zipEntries = function (b) {
    const u16 = (p) => b[p] | (b[p + 1] << 8), u32 = (p) => (b[p] | (b[p + 1] << 8) | (b[p + 2] << 16) | (b[p + 3] << 24)) >>> 0;
    let eocd = -1;
    for (let p = b.length - 22; p >= Math.max(0, b.length - 65557); p--) if (u32(p) === 0x06054b50) { eocd = p; break; }
    if (eocd < 0) throw new Error('not a zip file');
    const n = u16(eocd + 10);
    let p = u32(eocd + 16);
    const out = [];
    for (let k = 0; k < n && u32(p) === 0x02014b50; k++) {
      const method = u16(p + 10), size = u32(p + 20), nl = u16(p + 28), xl = u16(p + 30), cl = u16(p + 32), off = u32(p + 42);
      const name = utf8(b.subarray(p + 46, p + 46 + nl));
      const start = off + 30 + u16(off + 26) + u16(off + 28); // (behind the local header: its own name / extra lengths)
      out.push({ name, method, data: b.subarray(start, start + size) });
      p += 46 + nl + xl + cl;
    }
    return out;
  };
  /** The MusicXML text of a file: .mxl unpacked (the score its META-INF/container.xml names, else the first .xml in it). */
  XI.text = async function (bytes, fileName) {
    const zip = bytes[0] === 0x50 && bytes[1] === 0x4b; // "PK"
    if (!zip) return bytesText(bytes);
    const files = XI.zipEntries(bytes);
    const unpack = async (f) => bytesText(f.method === 0 ? f.data : await inflate(f.data));
    const cont = files.find((f) => /^META-INF\/container\.xml$/i.test(f.name));
    let path = null;
    if (cont) path = (/<rootfile[^>]*full-path="([^"]+)"/.exec(await unpack(cont)) || [])[1] || null;
    const main = (path && files.find((f) => f.name === path)) || files.find((f) => /\.(musicxml|xml)$/i.test(f.name) && !/^META-INF\//i.test(f.name));
    if (!main) throw new Error('no score in ' + (fileName || 'the file'));
    return unpack(main);
  };

  // ---- a small XML reader (no DOM: runs in the tests too) -------------------------------------

  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  const unent = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => (e[0] === '#'
    ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e] !== undefined ? ENT[e] : m));
  /** XML text -> element tree { name, attrs, kids: [elements], text }. */
  XI.xml = function (text) {
    const root = { name: '#root', attrs: {}, kids: [], text: '' };
    const stack = [root];
    const re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<![^>]*>|<\?[\s\S]*?\?>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
    let m;
    while ((m = re.exec(text))) {
      const top = stack[stack.length - 1];
      if (m[1] !== undefined) top.text += m[1];
      else if (m[2]) { if (stack.length > 1) stack.pop(); }
      else if (m[3]) {
        const attrs = {};
        m[4].replace(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g, (a, k, v1, v2) => { attrs[k] = unent(v1 !== undefined ? v1 : v2); });
        const el = { name: m[3], attrs, kids: [], text: '' };
        top.kids.push(el);
        if (!m[5]) stack.push(el);
      } else if (m[6] !== undefined) top.text += unent(m[6]);
    }
    return root;
  };
  const kid = (el, name) => (el ? el.kids.find((k) => k.name === name) : null) || null;
  const kids = (el, name) => (el ? el.kids.filter((k) => k.name === name) : []);
  const txt = (el, name) => { const k = name ? kid(el, name) : el; return k ? k.text.trim() : ''; };
  const num = (el, name, def = null) => { const v = parseFloat(txt(el, name)); return Number.isFinite(v) ? v : def; };

  // ---- MusicXML -> song ------------------------------------------------------------------------

  const STEP = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };
  const NAT = [0, 2, 4, 5, 7, 9, 11];
  /** Clef of a <clef>: Tactus' four (C clefs: treble), a percussion clef, or 'tab'. */
  function clefOf(c) {
    const sign = txt(c, 'sign').toUpperCase(), oct = num(c, 'clef-octave-change', 0);
    if (sign === 'TAB') return 'tab';
    if (sign === 'PERCUSSION') return 'perc';
    if (sign === 'F') return oct < 0 ? 'bass8' : 'bass';
    return oct < 0 ? 'treble8' : 'treble';
  }

  XI.parse = function (text) {
    const doc = XI.xml(text);
    const sp = kid(doc, 'score-partwise');
    if (!sp) {
      if (kid(doc, 'score-timewise')) throw new Error('timewise');
      throw new Error('not MusicXML');
    }
    const work = kid(sp, 'work');
    const song = {
      title: txt(work, 'work-title') || txt(sp, 'movement-title') || (kids(sp, 'credit').map((c) => txt(c, 'credit-words')).find((x) => x) || ''),
      tempo: null, bars: [], parts: [],
    };
    // the part list: name, instruments (drums: their keys), sound
    const info = new Map();
    for (const sp2 of kids(kid(sp, 'part-list'), 'score-part')) {
      const inst = new Map();
      for (const si of kids(sp2, 'score-instrument')) inst.set(si.attrs.id, { name: txt(si, 'instrument-name'), key: null });
      let program = null, channel = null;
      for (const mi of kids(sp2, 'midi-instrument')) {
        const i = inst.get(mi.attrs.id) || (inst.set(mi.attrs.id, { name: '', key: null }), inst.get(mi.attrs.id));
        const un = num(mi, 'midi-unpitched');
        if (un !== null) i.key = un - 1; // (1 … 128 in MusicXML)
        if (program === null && num(mi, 'midi-program') !== null) program = num(mi, 'midi-program') - 1;
        if (channel === null && num(mi, 'midi-channel') !== null) channel = num(mi, 'midi-channel') - 1;
      }
      info.set(sp2.attrs.id, { name: txt(sp2, 'part-name'), inst, program, channel });
    }

    const parts = kids(sp, 'part');
    parts.forEach((pe, pi) => {
      const pinfo = info.get(pe.attrs.id) || { name: '', inst: new Map(), program: null, channel: null };
      const part = { id: pe.attrs.id, name: pinfo.name, program: pinfo.program, kind: 'melody', staves: [], keys: [], notes: 0, unknown: new Map(), inst: pinfo.inst };
      const staff = (n) => {
        while (part.staves.length < n) part.staves.push({ clef: null, tab: false, events: [] });
        return part.staves[n - 1];
      };
      staff(1);
      let div = 1, unpitched = 0, perc = pinfo.channel === 9, trans = { chromatic: 0, diatonic: 0, octave: 0 };
      kids(pe, 'measure').forEach((me, bi) => {
        if (!song.bars[bi]) song.bars[bi] = { ts: null, tempo: null, marker: '', lineBreak: false, pageBreak: false, implicit: me.attrs.implicit === 'yes', len: 0 };
        const bar = song.bars[bi];
        let pos = 0, last = 0, end = 0;
        const ticks = (d) => Math.round((d * TC.TPQ) / div);
        for (const el of me.kids) {
          if (el.name === 'attributes') {
            if (num(el, 'divisions')) div = num(el, 'divisions');
            const tm = kid(el, 'time');
            if (tm && pi === 0 && !bar.ts) {
              const beats = parseInt(txt(tm, 'beats'), 10), bt = parseInt(txt(tm, 'beat-type'), 10); // ("3+2": 3)
              if (beats > 0 && [1, 2, 4, 8, 16, 32].includes(bt)) bar.ts = [beats, bt];
            }
            if (num(el, 'staves')) staff(num(el, 'staves'));
            for (const c of kids(el, 'clef')) {
              const s = staff(parseInt(c.attrs.number || '1', 10)), cl = clefOf(c);
              if (cl === 'tab') s.tab = true;
              else if (cl === 'perc') perc = true;
              else if (!s.clef) s.clef = cl;
            }
            for (const sd of kids(el, 'staff-details')) {
              // (a staff of six / four lines with a tab clef is the tablature; tablature by its <staff-tuning> too - the
              // tuning of its strings, lowest first: Drop D, D standard … for the guitar / bass)
              const tun = kids(sd, 'staff-tuning');
              if (!tun.length) continue;
              staff(parseInt(sd.attrs.number || '1', 10)).tab = true;
              const ps = tun.map((x) => ({ line: parseInt(x.attrs.line || '0', 10), p: STEP[txt(x, 'tuning-step').toUpperCase()] }))
                .map((x, k) => (x.p === undefined ? null : { line: x.line || k + 1, p: 12 * (num(tun[k], 'tuning-octave', 2) + 1) + NAT[x.p] + Math.round(num(tun[k], 'tuning-alter', 0)) }));
              if (ps.every(Boolean) && !part.strings) part.strings = ps.sort((a, b) => a.line - b.line).map((x) => x.p);
            }
            const k = kid(el, 'key');
            if (k && num(k, 'fifths') !== null) {
              const mode = txt(k, 'mode') || 'major';
              const lastKey = part.keys[part.keys.length - 1];
              if (!lastKey || lastKey.fifths !== num(k, 'fifths') || lastKey.mode !== mode) part.keys.push({ bar: bi, fifths: num(k, 'fifths'), mode });
            }
            const t = kid(el, 'transpose');
            if (t) trans = { chromatic: num(t, 'chromatic', 0), diatonic: num(t, 'diatonic', 0), octave: num(t, 'octave-change', 0) };
          } else if (el.name === 'backup') {
            pos -= ticks(num(el, 'duration', 0));
          } else if (el.name === 'forward') {
            pos += ticks(num(el, 'duration', 0));
          } else if (el.name === 'print' && pi === 0 && bi > 0) {
            if (el.attrs['new-page'] === 'yes') bar.pageBreak = true;
            else if (el.attrs['new-system'] === 'yes') bar.lineBreak = true;
          } else if (el.name === 'direction' || el.name === 'sound') {
            const snd = el.name === 'sound' ? el : kid(el, 'sound');
            let bpm = snd && snd.attrs.tempo ? parseFloat(snd.attrs.tempo) : null;
            for (const dt of kids(el, 'direction-type')) {
              const mt = kid(dt, 'metronome');
              if (mt && bpm === null && num(mt, 'per-minute') !== null) {
                const unit = { whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25 }[txt(mt, 'beat-unit')] || 1;
                bpm = num(mt, 'per-minute') * unit * (kid(mt, 'beat-unit-dot') ? 1.5 : 1);
              }
              const rh = kid(dt, 'rehearsal');
              if (rh && pi === 0 && txt(rh)) bar.marker = bar.marker ? bar.marker + ' / ' + txt(rh) : txt(rh);
            }
            if (bpm && pi === 0 && !bar.tempo) bar.tempo = Math.round(bpm);
          } else if (el.name === 'note') {
            if (kid(el, 'grace') || kid(el, 'cue')) continue; // (step 2: flam / drag)
            const chord = !!kid(el, 'chord'), dur = ticks(num(el, 'duration', 0));
            const start = chord ? last : pos;
            if (!chord) { last = pos; pos += dur; }
            end = Math.max(end, pos);
            if (kid(el, 'rest')) continue;
            const s = staff(parseInt(txt(el, 'staff') || '1', 10));
            const voice = txt(el, 'voice') || '1';
            const ties = kids(el, 'tie').map((t) => t.attrs.type);
            const nots = kids(el, 'notations');
            const artic = nots.map((n) => kid(n, 'articulations')).filter(Boolean);
            const accent = artic.some((a) => kid(a, 'strong-accent')) ? 2 : artic.some((a) => kid(a, 'accent')) ? 1 : 0;
            const head = kid(el, 'notehead');
            const n = { bar: bi, tick: start, dur, voice, accent, tieStop: ties.includes('stop') || nots.some((x) => kids(x, 'tied').some((t) => t.attrs.type === 'stop')) };
            // palm muted: Guitar Pro (and Tactus) write it at each note - <play><mute>palm</mute></play>
            const play = kid(el, 'play');
            if (play && kids(play, 'mute').some((m) => txt(m) === 'palm')) n.palm = true;
            const un = kid(el, 'unpitched'), pt = kid(el, 'pitch');
            if (un) {
              unpitched++;
              const iid = kid(el, 'instrument') ? kid(el, 'instrument').attrs.id : null;
              n.inst = iid;
              n.ghost = !!head && head.attrs.parentheses === 'yes';
              n.display = { step: txt(un, 'display-step'), octave: num(un, 'display-octave', 4) };
              n.head = head ? txt(head) : '';
            } else if (pt) {
              const st = STEP[txt(pt, 'step').toUpperCase()];
              if (st === undefined) continue;
              const oct = num(pt, 'octave', 4), alter = Math.round(num(pt, 'alter', 0));
              n.pitch = TC.clamp(12 * (oct + 1) + NAT[st] + alter + trans.chromatic + 12 * trans.octave, 0, 127);
              n.dia = oct * 7 + st + trans.diatonic + 7 * trans.octave;
            } else continue;
            s.events.push(n);
          }
        }
        bar.len = Math.max(bar.len, end);
      });
      part.kind = unpitched > 0 || (perc && !part.staves.some((s) => s.events.some((e) => e.pitch !== undefined))) ? 'drums' : 'melody';
      part.notes = part.staves.reduce((a, s) => a + (s.tab && part.staves.some((x) => !x.tab) ? 0 : s.events.length), 0);
      song.parts.push(part);
    });
    // time signatures carry on; the first tempo is the score's
    let ts = [4, 4];
    song.bars.forEach((b) => { if (b.ts) ts = b.ts; else b.ts = ts.slice(); });
    const t0 = song.bars.length ? song.bars[0].tempo : null;
    song.tempo = t0 || 120;
    if (song.bars.length) song.bars[0].tempo = null;
    return song;
  };

  // ---- song -> Tactus score -------------------------------------------------------------------

  /** Scale of a key signature: the major / minor key or church mode on it (G major, E minor, D dorian …). */
  XI.scaleOf = function (fifths, mode) {
    const OFF = { major: 0, ionian: 0, dorian: 1, phrygian: 2, lydian: 3, mixolydian: 4, minor: 5, aeolian: 5, locrian: 6 };
    const id = { ionian: 'major', aeolian: 'minor' }[mode] || (OFF[mode] !== undefined ? mode : 'major');
    const off = OFF[mode] !== undefined ? OFF[mode] : 0;
    const f = TC.clamp(Math.round(fifths), -7, 7);
    const l = (((f * 4 + off) % 7) + 7) % 7; // (a fifth up = four letters up; the mode: its degree of the major key)
    return { l, a: TC.pitch ? TC.pitch.sigAlter(f, l) : 0, id };
  };

  /** Tactus drum instrument of a note: by its General MIDI key, refined by the instrument's name (same drum); else by name. */
  function drumArt(part, n) {
    const MI = TC.midiIn, inst = n.inst ? part.inst.get(n.inst) : null;
    const byKey = inst && inst.key !== null && MI ? MI.gmArt(inst.key) : null;
    let byName = null;
    if (inst && inst.name && TC.cubase && TC.kits) {
      const role = TC.cubase.roleOf({ name: inst.name, display: 1, inote: 1, instrument: '' });
      byName = role ? TC.kits.ROLE_ART[role] || null : null;
    }
    const D = TC.drums, a = byKey !== null ? D.byId(byKey) : null, b = byName !== null ? D.byId(byName) : null;
    if (a && b && a.el === b.el) return b.id; // (Hi-Hat (half) on the key of the open hi-hat; Snare (rim shot) …)
    if (a) return a.id;
    if (b) return b.id;
    // no instrument at all: the one on that line of the staff (a cross: the cymbal / hi-hat there) - a named instrument
    // Tactus has no drum for (bell tree …) is left out instead
    if (!inst && n.display && TC.musicxml) {
      const fits = TC.DRUM_ARTS.filter((x) => { const p = TC.musicxml.display(D.lineOf(x)); return p.step === n.display.step && p.octave === n.display.octave; });
      const cross = /x|cross/.test(n.head || '');
      const pick = fits.find((x) => (x.head === 'x' || x.head === 'heavyX') === cross) || fits[0];
      if (pick) return pick.id;
    }
    return null;
  }

  /**
   * Bars of the song as the score's: time signatures, tempo changes, bar texts, line / page breaks. An upbeat (a short
   * first bar marked implicit) becomes a full bar - its notes go to its end (XI.shift).
   */
  function headers(doc, song) {
    doc.meta.tempo = TC.clamp(Math.round(song.tempo), 20, 400);
    song.bars.forEach((b, i) => {
      const h = doc.bars[i];
      h.ts = b.ts.slice();
      if (b.tempo && i > 0) h.tempo = TC.clamp(b.tempo, 20, 400);
      if (b.marker) h.marker = b.marker.slice(0, 40);
      if (b.lineBreak) h.lineBreak = true;
      if (b.pageBreak) h.pageBreak = true;
    });
  }
  /** Ticks the notes of bar bi move to the right (an upbeat: to the end of its full bar). */
  const shiftOf = (song, bi) => {
    const b = song.bars[bi];
    if (bi !== 0 || !b || !b.implicit) return 0;
    const L = TC.barTicks(b.ts);
    return b.len > 0 && b.len < L ? L - b.len : 0;
  };

  /** One drum part -> a drum track (lengths as written, at most up to the next note of its Tactus voice and the bar end). */
  function drumTrack(doc, song, part) {
    const D = TC.drums, track = TC.newTrack('drums', doc.bars.length);
    track.name = part.name || track.name;
    const hits = [];
    part.staves.forEach((s) => s.events.forEach((n) => {
      const art = drumArt(part, n);
      if (art === null || !D.byId(art)) {
        const name = (n.inst && part.inst.get(n.inst) && part.inst.get(n.inst).name) || (n.display ? n.display.step + n.display.octave : '?');
        part.unknown.set(name, (part.unknown.get(name) || 0) + 1);
        return;
      }
      hits.push({ bar: n.bar, tick: n.tick + shiftOf(song, n.bar), dur: n.dur, art, ghost: n.ghost, accent: n.accent });
    }));
    hits.sort((a, b) => a.bar - b.bar || a.tick - b.tick);
    let count = 0;
    hits.forEach((q, i) => {
      const art = D.byId(q.art), L = TC.barTicks(doc.bars[q.bar].ts);
      if (q.tick >= L) return;
      // (the voices of the file need not be Tactus' - hands up, feet down: a note stops where the next one of its voice starts)
      let next = L;
      for (let j = i + 1; j < hits.length && hits[j].bar === q.bar; j++) if (hits[j].tick > q.tick && D.byId(hits[j].art).voice === art.voice) { next = hits[j].tick; break; }
      const dur = Math.max(1, Math.min(q.dur || L, next - q.tick, L - q.tick));
      const note = TC.newDrumNote(q.art, { ghost: q.ghost, accent: q.ghost ? 0 : q.accent });
      const res = TC.score.place(doc, track, q.bar, art.voice, q.tick, dur, note);
      if (res.status === 'added' || res.status === 'chord') count++;
    });
    return { tracks: [track], notes: count };
  }

  /**
   * A guitar / bass gets the strings and tuning of its tablature (lowest string first): its number of strings, Drop and
   * how many semitones lower (js/pitch.js) - when the strings are a standard tuning, dropped and / or tuned down; a
   * tuning Tactus has no name for (open G …) is left as standard.
   */
  function tuneFrom(track, strings) {
    const P = TC.pitch;
    if (!P || !P.STRINGS || (track.inst !== 'guitar' && track.inst !== 'bass')) return;
    const key = (track.inst === 'guitar' ? { 6: 'gtr6', 7: 'gtr7', 8: 'gtr8' } : { 4: 'bass4', 5: 'bass5', 6: 'bass6' })[strings.length];
    const base = key && P.STRINGS[key];
    if (!base) return;
    const down = base[base.length - 1] - strings[strings.length - 1];
    const drop = strings[0] === base[0] - down - 2;
    const fits = down >= 0 && down <= P.TUNE_DOWN_MAX && strings.every((p, i) => p === base[i] - down - (drop && i === 0 ? 2 : 0));
    if (!fits) return;
    track.voice = key;
    const t = P.cleanTuning({ drop, down });
    if (t) track.tuning = t;
  }

  /**
   * Palm muted notes (n.palm, <mute>palm</mute> at each note) as the ways of playing of the track: "P.M." at the first muted
   * note of a run, "let ring" at the first open one after it (it ends the P.M. line) - as if set by hand (js/keyswitch.js:
   * drawn with its dashed line, played muted, a VST profile gets its keys). Voice 1 decides; only where the track has
   * these ways (a guitar / bass, or a profile with them).
   */
  function palmMarks(track, groups) {
    const KS = TC.ksw;
    if (!KS || !KS.keyOf(track, 'muted') || !KS.keyOf(track, 'open')) return;
    const list = groups.filter((g) => g.vi === 0).sort((a, b) => a.bar - b.bar || a.tick - b.tick);
    let on = false;
    for (const g of list) {
      const palm = g.notes.some((e) => e.palm);
      if (palm === on) continue;
      on = palm;
      const bar = track.bars[g.bar];
      if (!bar) continue;
      bar.ks = (bar.ks || []).filter((m) => m.t !== g.tick || (m.k !== 'muted' && m.k !== 'open')).concat([{ t: g.tick, k: on ? 'muted' : 'open' }]).sort((a, b) => a.t - b.t);
    }
  }

  /** One melody part -> a melody track (two staves: a piano - the second its left hand). */
  function melodyTracks(doc, song, part) {
    const SC = TC.score, staves = part.staves.filter((s) => !s.tab || part.staves.every((x) => x.tab));
    const tracks = [];
    let count = 0;
    const key0 = part.keys.find((k) => k.bar === 0) || part.keys[0] || null;
    const piano = staves.length >= 2;
    staves.slice(0, 2).forEach((s, si) => {
      const track = TC.newTrack('pitched', doc.bars.length);
      if (si === 1) track.lh = true;
      track.name = si === 0 ? part.name || track.name : track.name;
      if (part.program !== null && part.program >= 0 && part.program <= 127) track.program = part.program;
      else if (piano) track.program = 0;
      track.inst = TC.instFromProgram(track.program, si === 1);
      if (piano && si === 0) track.inst = 'keys';
      const ps = s.events.map((e) => e.pitch).sort((a, b) => a - b), mid = ps.length ? ps[ps.length >> 1] : 64;
      track.clef = s.clef || (si === 1 || mid < 55 ? 'bass' : 'treble');
      if (si === 0 && part.strings) tuneFrom(track, part.strings);
      if (key0) track.scale = XI.scaleOf(key0.fifths, key0.mode);
      part.keys.forEach((k) => { if (k.bar > 0 && track.bars[k.bar]) track.bars[k.bar].scale = XI.scaleOf(k.fifths, k.mode); });
      // voices: in the order they come in this staff - the first is voice 1, every other one voice 2
      const order = [];
      s.events.forEach((e) => { if (!order.includes(e.voice)) order.push(e.voice); });
      const vOf = (v) => Math.min(1, order.indexOf(v));
      // a chord: the notes of one voice struck together
      const groups = new Map();
      s.events.forEach((e) => {
        const tick = e.tick + shiftOf(song, e.bar), k = e.bar + ':' + vOf(e.voice) + ':' + tick;
        if (!groups.has(k)) groups.set(k, { bar: e.bar, vi: vOf(e.voice), tick, dur: e.dur, notes: [] });
        const g = groups.get(k);
        if (!g.notes.some((x) => x.pitch === e.pitch)) g.notes.push(e);
      });
      [...groups.values()].sort((a, b) => a.bar - b.bar || a.tick - b.tick).forEach((g) => {
        if (g.tick >= TC.barTicks(doc.bars[g.bar].ts) || !g.dur) return;
        const notes = g.notes.sort((a, b) => a.pitch - b.pitch).map((e) => {
          const x = TC.newPitchNote(e.pitch, e.dia, { accent: e.accent });
          if (e.tieStop) x.tie = true;
          return x;
        });
        const res = SC.place(doc, track, g.bar, g.vi, g.tick, g.dur, notes[0]);
        if (!res.ev) return;
        res.ev.notes.push(...notes.slice(1));
        count += notes.length;
      });
      track.bars.forEach((b, i) => SC.fitBar(doc, track, i));
      if (si === 0) palmMarks(track, [...groups.values()]);
      // a tie inside the bar (a quarter tied to an eighth): one longer note, drawn tied again as Tactus writes it
      track.bars.forEach((b) => b.voices.forEach((v, vi) => {
        for (let i = v.length - 1; i > 0; i--) {
          const e = v[i], p = v[i - 1];
          const same = e.notes.length === p.notes.length && e.notes.every((n) => n.tie && p.notes.some((x) => x.pitch === n.pitch));
          if (same && p.tick + p.dur === e.tick) { p.dur += e.dur; v.splice(i, 1); }
        }
        b.voices[vi] = v;
      }));
      tracks.push(track);
    });
    if (tracks.length === 2) SC.syncHands(doc, tracks[0]);
    return { tracks, notes: count };
  }

  /** The song as a score: opts.parts - the indexes of the parts taken (default: all with notes). */
  XI.toScore = function (song, opts = {}) {
    const take = (opts.parts || song.parts.map((p, i) => i).filter((i) => song.parts[i].notes)).map((i) => song.parts[i]).filter(Boolean);
    const doc = TC.emptyScore(Math.max(1, song.bars.length));
    headers(doc, song);
    doc.tracks = [];
    let notes = 0;
    const unknown = new Map();
    take.forEach((part) => {
      part.unknown = new Map();
      const r = part.kind === 'drums' ? drumTrack(doc, song, part) : melodyTracks(doc, song, part);
      r.tracks.forEach((t) => {
        if (!t.lh) t.name = TC.score.freeTrackName(doc, t.name);
        doc.tracks.push(t);
      });
      notes += r.notes;
      part.unknown.forEach((c, n) => unknown.set(n, (unknown.get(n) || 0) + c));
    });
    if (!doc.tracks.length) doc.tracks.push(TC.newTrack('drums', doc.bars.length));
    // trailing empty bars (no notes, no text) are not needed
    const empty = (i) => doc.tracks.every((t) => t.bars[i].voices.every((v) => !v.length)) && !doc.bars[i].marker;
    while (doc.bars.length > 1 && empty(doc.bars.length - 1)) {
      doc.bars.pop();
      doc.tracks.forEach((t) => t.bars.pop());
    }
    if (song.title) doc.meta.title = song.title;
    return { doc, notes, unknown: [...unknown].map(([name, count]) => ({ name, count })) };
  };

  // ---- dialog -----------------------------------------------------------------------------------

  let root = null;
  XI.isOpen = () => !!root;
  XI.close = () => { if (root) root.remove(); root = null; };

  /** Choose a .musicxml / .xml / .mxl file, then which parts and where to; the result replaces the open score or goes into it. */
  XI.pick = function () {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.musicxml,.xml,.mxl';
    inp.addEventListener('change', () => {
      const f = inp.files && inp.files[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => XI.open(new Uint8Array(r.result), f.name);
      r.readAsArrayBuffer(f);
    });
    inp.click();
  };

  XI.open = async function (bytes, fileName) {
    let song;
    try {
      song = XI.parse(await XI.text(bytes, fileName));
    } catch (e) {
      alert(/timewise/.test(String(e && e.message)) ? tr('This MusicXML file is "timewise" - please export it as "partwise" (the usual kind).')
        : tr('This is not a MusicXML file Tactus can read (.musicxml, .xml, .mxl).'));
      return;
    }
    const S = TC.state;
    const withNotes = song.parts.map((p, i) => i).filter((i) => song.parts[i].notes);
    const st = {
      sel: new Set(withNotes),
      target: S.settings.importTarget === 'into' ? 'into' : 'new',
      at: (S.selBar !== null ? S.selBar : 0) + 1,
      from: 1, to: 0, takeTs: true,
    };
    XI.close();
    root = document.createElement('div');
    root.className = 'dialog-backdrop';
    root.innerHTML = '<div class="dialog midi-dialog" role="dialog" aria-modal="true"></div>';
    document.body.appendChild(root);
    root.addEventListener('pointerdown', (e) => { if (e.target === root) XI.close(); });
    const result = () => XI.toScore(song, { parts: [...st.sel].sort((a, b) => a - b) });
    const kindName = (p) => (p.kind === 'drums' ? tr('Drums') : p.staves.filter((s) => !s.tab).length >= 2 ? tr('Piano (two staves)') : tr('Melody'));
    const draw = () => {
      const res = result(), nb = res.doc.bars.length;
      const rows = withNotes.map((i) => {
        const p = song.parts[i], tab = p.staves.some((s) => s.tab) && p.staves.some((s) => !s.tab);
        return `<div class="export-row"><label class="check"><input type="checkbox" data-k="sel" data-i="${i}"${st.sel.has(i) ? ' checked' : ''}>
          <b>${esc(p.name || tr('Track {n}', { n: i + 1 }))}</b> <span class="muted">${esc(kindName(p))} · ${tr('{n} notes', { n: p.notes })}${tab ? ' · ' + tr('tablature left out') : ''}</span></label></div>`;
      }).join('');
      const unk = res.unknown.length ? `<p class="hint warn"><b>${tr('Instruments without a drum of Tactus (left out):')}</b> ${res.unknown.map((u) => esc(u.name) + ` (${u.count}×)`).join(', ')}</p>` : '';
      root.querySelector('.dialog').innerHTML = `<header><h2>${tr('Import MusicXML')} <a class="help-link" href="hilfe.html#musicxml-import" target="tactus-help" title="${tr('Help: how this works')}">ⓘ</a></h2><button type="button" class="icon" data-k="close" title="${tr('Close')}">✕</button></header>
        <div class="kit-body">
          <p><b>${esc(fileName)}</b>${song.title ? ' · ' + esc(song.title) : ''}</p>
          ${withNotes.length ? `<p class="hint tight">${tr('Which parts to take - each becomes a track of its own (a piano: both hands):')}</p><div class="export-list">${rows}</div>` : `<p class="hint warn">${tr('No notes in this file.')}</p>`}
          <p class="hint">${tr('{n} notes in {b} bars.', { n: res.notes, b: nb })} ${tr('Tempo')}: ${res.doc.meta.tempo} BPM.</p>
          ${unk}
          <p class="hint tight">${tr('Not taken over yet: repeats and jumps, chord symbols, lyrics, dynamics, grace notes (flam / drag).')}</p>
          <div class="row"><label>${tr('Target')}</label><select data-k="target">
            <option value="new"${st.target === 'new' ? ' selected' : ''}>${tr('New score (replaces the open one)')}</option>
            <option value="into"${st.target === 'into' ? ' selected' : ''}>${tr('Into the open score')}</option></select></div>
          ${st.target === 'into' ? `
          <div class="row"><label>${tr('From bar')}</label><input type="number" min="1" max="${S.doc.bars.length + 1}" data-k="at" value="${st.at}">
            <span class="muted">${tr('of the open score')}</span></div>
          <div class="row"><label>${tr('From the file')}</label>${tr('bar')} <input type="number" min="1" max="${nb}" data-k="from" value="${st.from}">
            ${tr('to')} <input type="number" min="1" max="${nb}" data-k="to" value="${st.to || nb}"> <span class="muted">${tr('of {n}', { n: nb })}</span></div>
          <label class="check"><input type="checkbox" data-k="takeTs"${st.takeTs ? ' checked' : ''}> ${tr('Take the time signatures of the file')}</label>
          <p class="hint">${tr('Each part goes into the track of its name and kind (or a new one). The notes of those bars are replaced, bars are added at the end if needed. One undo step.')}</p>`
          : `<p class="hint">${tr('The import replaces the open score.')}</p>`}
        </div>
        <footer><span class="grow"></span><button type="button" data-k="close">${tr('Cancel')}</button>
          <button type="button" class="primary" data-k="ok"${st.sel.size ? '' : ' disabled'}>${tr('Import')}</button></footer>`;
    };
    root.addEventListener('change', (e) => {
      const k = e.target.dataset.k;
      if (k === 'sel') { const i = +e.target.dataset.i; if (e.target.checked) st.sel.add(i); else st.sel.delete(i); draw(); }
      if (k === 'target') { st.target = e.target.value; draw(); }
      if (k === 'at' || k === 'from' || k === 'to') st[k] = Math.max(1, Math.round(Number(e.target.value) || 1));
      if (k === 'takeTs') st.takeTs = e.target.checked;
    });
    root.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-k]');
      if (!b) return;
      if (b.dataset.k === 'close') return XI.close();
      if (b.dataset.k !== 'ok' || !st.sel.size) return;
      const res = result();
      if (st.target === 'into') {
        // into the open score: each track of the file into the track of its name and kind there (a piano: its hands),
        // else a new one - those bars' notes replaced, one undo step
        const nb = res.doc.bars.length, at = TC.clamp(st.at - 1, 0, S.doc.bars.length);
        const from = TC.clamp(st.from - 1, 0, nb - 1), to = TC.clamp((st.to || nb) - 1, from, nb - 1);
        S.settings.importTarget = 'into';
        TC.saveSettings();
        XI.close();
        const SC = TC.score, src = res.doc;
        let n = 0;
        src.tracks.forEach((got) => {
          if (got.lh) return; // (with its right hand)
          const lh = SC.leftHand(src, got), one = src.tracks.filter((t) => !t.lh).length === 1, now = TC.curTrack();
          let into = (one && now && now.kind === got.kind && !now.lh && !!SC.leftHand(S.doc, now) === !!lh ? now : null) ||
            S.doc.tracks.find((t) => t.name === got.name && t.kind === got.kind && !t.lh && !!SC.leftHand(S.doc, t) === !!lh);
          if (!into) {
            into = SC.addTrack(S.doc, got.name, undefined, got.kind);
            if (got.kind === 'pitched') ['clef', 'scale', 'inst', 'program'].forEach((f) => { into[f] = TC.clone(got[f]); });
            if (lh) { const l = SC.setPiano(S.doc, into, true); l.clef = lh.clef; }
          }
          // (a one-track copy of the file per track: MI.insertInto takes the first track of its source)
          const one1 = (t) => Object.assign({}, src, { tracks: [t] });
          n = Math.max(n, TC.midiIn.insertInto(S.doc, one1(got), at, from, to, st.takeTs, into));
          const intoLh = SC.leftHand(S.doc, into);
          if (lh && intoLh) TC.midiIn.insertInto(S.doc, one1(lh), at, from, to, false, intoLh);
        });
        S.selection.clear();
        TC.selectBar(at);
        if (n > 1) TC.selectBar(at + n - 1, true);
        TC.commit();
        TC.ui.hint(tr('MusicXML bars {a}–{b} imported into bars {c}–{d}', { a: from + 1, b: to + 1, c: at + 1, d: at + n }));
        return;
      }
      if (S.dirty && !confirm(tr('Discard the changes of the open score?'))) return;
      S.settings.importTarget = 'new';
      TC.saveSettings();
      const title = res.doc.meta.title || fileName.replace(/\.(musicxml|xml|mxl)$/i, '');
      res.doc.meta.title = title;
      XI.close();
      TC.storage.setDoc(res.doc, title.replace(/[\\/:*?"<>|]+/g, '-') + '.tactus.json');
      S.dirty = true;
      TC.actions.home();
      TC.refresh();
      TC.ui.hint(tr('MusicXML imported: {n} notes', { n: res.notes }));
    });
    draw();
  };
})(typeof window !== 'undefined' ? (window.TC = window.TC || {}) : (globalThis.TC = globalThis.TC || {}));
