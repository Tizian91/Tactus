'use strict';
/*
 * Named commands. Toolbar buttons, panel buttons (data-action="name" data-value="…"),
 * menus and keyboard shortcuts all call into TC.actions.
 */
(function (TC) {
  const S = TC.state;
  const A = (TC.actions = {});
  const tr = (s, v) => TC.tr(s, v);
  const selectedIds = () => [...S.selection];

  // ---- Input (what the next click writes) ---------------------------------------------

  /** Note value 1 … 64. With notes selected: they get the new length. */
  // Note value, dotted, triplet: with notes selected they change the selected notes only (starting from the
  // value of the first one), otherwise they are the setting for the next notes - like accent and instrument.
  /** The click grid: '' that of the note value (as before), else one of its own - e.g. sixteenths while writing quarters. */
  A.setGrid = function (g) {
    g = String(g || '');
    if (!TC.GRIDS.includes(g)) return;
    S.input.grid = g;
    TC.saveSettings();
    TC.refresh();
    TC.interaction.refreshHover();
  };
  A.setValue = function (v) {
    v = Number(v);
    if (!TC.VALUES.includes(v)) return;
    if (S.selection.size) {
      const cur = selectedValue();
      return setSelectedValue({ value: v, dotted: cur.dotted, triplet: cur.triplet && v > 1 });
    }
    S.input.value = v;
    if (S.input.value <= 1) S.input.triplet = false;
    TC.refresh();
  };
  A.toggleDotted = function () {
    if (S.selection.size) {
      const cur = selectedValue();
      return setSelectedValue({ value: cur.value, dotted: !cur.dotted, triplet: false });
    }
    S.input.dotted = !S.input.dotted;
    if (S.input.dotted) S.input.triplet = false;
    TC.refresh();
  };
  A.toggleTriplet = function () {
    if (S.selection.size) {
      const cur = selectedValue();
      return setSelectedValue({ value: cur.value, dotted: false, triplet: !cur.triplet && cur.value > 1 });
    }
    S.input.triplet = !S.input.triplet;
    if (S.input.triplet) S.input.dotted = false;
    TC.refresh();
  };
  /**
   * The value of the first selected note ({ value, dotted, triplet }; a melody note: its tied chain as a whole),
   * or - if its length is no single note value - the setting for the next notes.
   */
  function selectedValue() {
    const id = selectedIds()[0], h = id && TC.score.findNote(S.doc, id);
    if (!h) return { value: S.input.value, dotted: !!S.input.dotted, triplet: !!S.input.triplet };
    const ticks = h.note.pitch !== undefined ? TC.score.chainTicks(TC.score.tieChain(S.doc, id)) : h.ev.dur;
    return TC.valueOfTicks(ticks) || { value: S.input.value, dotted: !!S.input.dotted, triplet: !!S.input.triplet };
  }
  TC.actions.selectedValue = selectedValue;
  /** The selected notes get this value (melody: a tied chain as a whole, tied on over the bar line if it needs to). */
  function setSelectedValue(v) {
    const ticks = TC.inputTicks(v), drums = [], seen = new Set();
    for (const id of selectedIds()) {
      const ch = TC.score.tieChain(S.doc, id), h = ch[0];
      if (!h) continue;
      if (h.note.pitch === undefined) {
        drums.push(id);
        continue;
      }
      if (seen.has(h.ev)) continue; // (a chord: once)
      seen.add(h.ev);
      TC.score.setMelodyLength(S.doc, h.track, h.bar, h.voice, h.ev, ticks);
    }
    if (drums.length) TC.score.setDuration(S.doc, drums, ticks);
    TC.commit();
  }

  /*
   * Note properties: with notes selected they change the selected notes only,
   * otherwise they are the settings for the next notes.
   */

  /**
   * Instrument: the next notes get it (also the lock writes it) - and selected notes change to it. (Only the selected
   * notes, as before, left the instrument of the next notes as it was: a tap on a crash, "crash medium" chosen, and
   * the lock went on writing the other crash.)
   */
  A.setArt = function (id) {
    id = Number(id);
    const art = TC.drums.byId(id);
    if (!art) return;
    S.input.art = id;
    TC.saveSettings();
    if (S.selection.size) {
      forSelected((n) => { if (n.art !== undefined) n.art = id; }); // (melody notes have no instrument)
      TC.commit();
    } else TC.refresh();
    TC.ui.hint(TC.drums.label(art));
  };

  /** Melody: the voice to write in (0: voice 1, 1: voice 2); notes selected: they move into it. */
  A.setMelodyVoice = function (v) {
    v = Number(v) === 1 ? 1 : 0;
    if (S.selection.size && TC.score.toVoice(S.doc, [...S.selection], v)) {
      S.input.voice = v;
      return TC.commit();
    }
    S.input.voice = v;
    TC.refresh();
  };
  A.setAccent = function (a) {
    a = Number(a);
    if (S.selection.size) {
      forSelected((n) => { n.accent = a; });
      TC.commit();
    } else {
      S.input.accent = a;
      TC.refresh();
    }
  };
  A.toggleAccent = function () {
    if (S.selection.size) {
      const first = TC.score.findNote(S.doc, selectedIds()[0]);
      A.setAccent(first && first.note.accent === 1 ? 0 : 1);
    } else A.setAccent(S.input.accent === 1 ? 0 : 1);
  };
  A.toggleGhost = function () {
    if (S.selection.size) {
      const first = TC.score.findNote(S.doc, selectedIds()[0]);
      const on = !(first && first.note.ghost);
      forSelected((n) => { n.ghost = on; });
      TC.commit();
    } else {
      S.input.ghost = !S.input.ghost;
      TC.refresh();
    }
  };
  A.setHead = function (h) {
    if (h !== 'auto' && !TC.HEADS[h]) return;
    if (S.selection.size) {
      forSelected((n) => { n.head = h; });
      TC.commit();
    } else {
      S.input.head = h;
      TC.refresh();
    }
  };

  /** Flam / drag before the note (null = none). */
  A.setOrn = (o) => noteProp('orn', o === 'flam' || o === 'drag' ? o : null);
  /** Roll: 0 … 3 strokes through the stem. */
  A.setTrem = (v) => noteProp('trem', TC.clamp(Math.round(Number(v) || 0), 0, 3));
  /** Sticking under the note: 'R', 'L' or '' (none). */
  A.setStick = (v) => noteProp('stick', v === 'R' || v === 'L' ? v : '');
  function noteProp(k, v) {
    if (S.selection.size) {
      forSelected((n) => { n[k] = v; });
      TC.commit();
    } else {
      S.input[k] = v;
      TC.refresh();
    }
  }

  function forSelected(fn) {
    for (const id of S.selection) {
      const hit = TC.score.findNote(S.doc, id);
      if (hit) fn(hit.note, hit);
    }
  }

  /** Move the selected notes one instrument up / down (to the next line of the kit). */
  A.moveLine = function (dir) {
    if (!S.selection.size) return;
    const lines = TC.drums.lines(TC.drums.kit());
    // melody: to the tone of the scale on the next line / space (up = higher), tied notes along -
    // chords locked ("Only chord tones"): to the next chord tone that way
    changeChains((h, sc) => {
      const P = TC.pitch, dia = P.noteSpell(h.note, sc).dia;
      const at = TC.score.guideAt(S.doc, h.bar, h.track) === 'lock' ? TC.score.chordAt(S.doc, h.bar, h.ev.tick) : null;
      const sg = TC.score.scaleGuideOf(S.doc, h.track); // (scale locked: to the next tone of the scale that way)
      let t = P.lineTone(dia - dir, sc);
      if (at || sg === 'lock') {
        for (let k = 1; k <= 7; k++) {
          const g = P.guideTone(dia - dir * k, sc, at && at.ch, at ? 'lock' : 'off');
          if (at ? g.chord : g.in) { t = g; break; }
        }
      }
      return { pitch: t.pitch, dia: t.dia };
    });
    forSelected((n) => {
      if (n.pitch !== undefined) return;
      const art = TC.drums.byId(n.art);
      const next = dir < 0 ? lines.filter(([l]) => l < art.line).pop() : lines.find(([l]) => l > art.line);
      if (next) n.art = (next[1].find((a) => a.def) || next[1][0]).id;
    });
    TC.commit();
  };

  /** Instrument lock: a click anywhere in the column writes the selected instrument. */
  A.toggleLock = function () {
    S.input.lock = !S.input.lock;
    TC.ui.hint(tr(S.input.lock ? 'Instrument lock on: the height no longer matters' : 'Instrument lock off'));
    TC.refresh();
    TC.interaction.refreshHover();
  };

  // ---- Drum kit and drum map ------------------------------------------------------------

  /** The drum kit of the drum track being written: 'standard' | 'large' | 'all' | 'profile' | 'own' (see A.setTrackKit). */
  A.setKit = (kit) => A.setTrackKit(kit);
  /** The copy of a kit profile the score carries becomes one of this device's profiles. */
  A.adoptKit = function (id) {
    const p = TC.kits.inDoc(S.doc, id);
    if (p && TC.kits.adopt(p)) TC.ui.hint(tr('"{name}" is now one of your kit profiles', { name: p.name }));
    TC.refresh();
  };
  /** Kit profiles: which key of a drum VST is which instrument (dialog, js/kits.js). */
  A.openKits = () => TC.kits.open();
  /** Notation layout of the score (where the instruments sit; doc.page.notation): only the display changes. */
  A.setNotation = function (key) {
    if (!TC.NOTATIONS[key] || S.doc.page.notation === key) return;
    S.doc.page.notation = key;
    applyLook();
  };
  /** Stems of the score's drums: 'up' (all up, one voice), 'feet' (feet down), 'low' (feet + chosen low toms down). */
  A.setStems = function (mode) {
    if (!TC.drums.STEM_MODES.includes(mode)) return;
    S.doc.page.stems = mode;
    applyLook();
  };
  /** A tom goes down with the feet ('low' mode) - or not. */
  A.toggleStemLow = function (id) {
    id = Number(id);
    const low = new Set(Array.isArray(S.doc.page.stemsLow) ? S.doc.page.stemsLow : TC.drums.DEFAULT_LOW);
    if (low.has(id)) low.delete(id);
    else low.add(id);
    S.doc.page.stemsLow = [...low];
    applyLook();
  };
  /** The score's drums written anew (notation, stems; the notes move into the voices of the stems) - an undo step. */
  function applyLook() {
    TC.drums.applyDoc(S.doc);
    TC.commit();
  }

  /** Rest cleanup of the drum track being written (rhythm.js R.ends; each track its own): part of the score, so undoable. */
  A.setFill = function (fill) {
    const t = TC.curTrack();
    if (!TC.rhythm.FILLS.includes(fill) || t.kind !== 'drums' || t.fill === fill) return;
    t.fill = fill;
    TC.commit();
  };

  // ---- Tracks -------------------------------------------------------------------------------
  // All tracks share the bars (time signature, tempo, repeats, jumps); each has its own notes and
  // %-bars. The track being written is TC.curTrack() (not part of the score, not undone).

  const trackOf = (id) => S.doc.tracks.find((t) => t.id === id) || TC.curTrack();
  /** A piano: the other staff gets what both share (sound, scale, mute / solo, name …) from t. */
  const sync = (t) => TC.score.syncHands(S.doc, t);
  /** Write into this track (and show it). */
  A.selectTrack = function (id) {
    const t = trackOf(id);
    if (!t || t === TC.curTrack()) return;
    S.trackId = t.id;
    S.selection.clear();
    S.hover = null;
    fitArt(t);
    TC.refresh();
  };
  /** A track with instruments of its own: the selected instrument becomes one of them. */
  function fitArt(t) {
    const kit = TC.drums.kit(t);
    if (TC.drums.ownKit(t) && !kit.has(S.input.art)) S.input.art = [...kit][0];
  }
  /** A new track only for the selected instrument (one line, named after it), e.g. a snare part. */
  A.addTrackFor = function (id) {
    const art = TC.drums.byId(id !== undefined && id !== null && id !== '' ? Number(id) : S.input.art);
    if (!art) return;
    const t = TC.score.addTrack(S.doc, TC.score.freeTrackName(S.doc, TC.drums.elName(art)), TC.curTrack());
    if (TC.curTrack().kind === 'drums') t.midiOut = TC.curTrack().midiOut; // (the same drum VST)
    t.kit = [art.id];
    t.oneLine = true;
    S.input.art = art.id; // (writing into it: its instrument)
    S.trackId = t.id;
    S.selection.clear();
    TC.commit();
    TC.ui.hint(tr('Track "{name}" added - you are writing into it now', { name: t.name }));
  };
  /** Show / hide a track (still played; the one being written goes to a shown one). */
  A.toggleTrackHidden = function (id) {
    const t = TC.score.instrumentOf(S.doc, trackOf(id));
    if (!t.hidden && TC.score.instruments(S.doc).filter((x) => !x.hidden).length < 2) return TC.ui.hint(tr('At least one track stays visible'));
    t.hidden = !t.hidden;
    sync(t);
    if (t.hidden && TC.score.handsOf(S.doc, t).includes(TC.curTrack())) {
      S.trackId = S.doc.tracks.find((x) => !x.hidden).id;
      S.selection.clear();
      fitArt(TC.curTrack());
    }
    TC.commit();
  };
  /** Instruments of the track being written: 'kit' (those of the settings) or 'own' (a list of its own). */
  /**
   * The instruments of the drum track being written: a drum kit ('standard', 'large', 'all', 'profile': those of its
   * kit profile) or 'own' - its own selection, starting from what it has now.
   */
  A.setTrackKit = function (v) {
    const t = TC.curTrack();
    if (t.kind !== 'drums') return;
    if (v === 'own') {
      if (TC.drums.ownKit(t)) return;
      t.kit = [...TC.drums.kit(t)];
    } else if (TC.drums.PRESETS.includes(v) || v === 'kit') {
      if (v !== 'kit') t.kitPreset = v;
      t.kit = null;
      t.oneLine = false;
    } else return;
    TC.commit();
  };
  /** An instrument in / out of the own instruments of the track being written (one stays). */
  A.toggleTrackArt = function (id) {
    id = Number(id);
    const t = TC.curTrack(), ids = TC.drums.kit(t);
    if (ids.has(id)) {
      if (ids.size < 2) return TC.ui.hint(tr('One instrument stays'));
      ids.delete(id);
    } else ids.add(id);
    t.kit = [...ids];
    fitArt(t);
    TC.commit();
  };
  /** One staff line for the track being written (its own instruments; without any: the selected one). */
  A.toggleTrackOneLine = function () {
    const t = TC.curTrack();
    if (!TC.drums.ownKit(t)) t.kit = [S.input.art];
    t.oneLine = !t.oneLine;
    fitArt(t);
    TC.commit();
  };
  /** Mute / solo a track (playback; heard again at once while playing). */
  A.toggleMute = function (id) {
    const t = trackOf(id);
    t.mute = !t.mute;
    sync(t);
    TC.commit();
  };
  A.toggleSolo = function (id) {
    const t = trackOf(id);
    t.solo = !t.solo;
    sync(t);
    TC.commit();
  };
  /**
   * Kit profile of the track being written: '' = the one of the score, 'gm' = General MIDI, or a
   * profile id. Its keys are used when playing through MIDI and in the MIDI export.
   */
  A.setTrackProfile = function (v) {
    v = TC.kits.resolve(v); // (a template: its profile, made now)
    const t = TC.curTrack();
    const p = v && v !== 'gm' ? TC.kits.byId(v) : null;
    t.profile = p ? p.id : v === 'gm' ? 'gm' : '';
    t.profileName = p ? p.name : '';
    TC.commit();
    // instruments of this track the profile has no key for: show them right away
    if (p && TC.kits.check(S.doc, p).length) TC.kits.openCheck(p);
  };
  /** The track's fader (0 … 127, 100 = as before): Tactus' sounds louder / softer, through MIDI the channel volume (CC 7). */
  A.setTrackVolume = function (v, id) {
    const t = trackOf(id); // (the mixer: a track of its own; else the one being written)
    t.volume = TC.clamp(Math.round(Number(v)), 0, 127);
    sync(t);
    TC.commit();
  };
  /** A track's place left / right (-100 … 0 middle … 100): Tactus' sounds panned, through MIDI the pan CC 10. */
  A.setTrackPan = function (v, id) {
    const t = trackOf(id);
    const p = TC.clamp(Math.round(Number(v) || 0), -100, 100);
    if (p === (Number(t.pan) || 0)) return;
    t.pan = p;
    sync(t);
    TC.commit();
  };
  /** MIDI output of a track (default: the one being written) while playing: '' = Tactus' sounds, '?' = look for outputs. */
  A.setTrackMidiOut = function (v, track) {
    if (v === '?') return A.findMidiOutputs();
    const t = track && track.id ? track : TC.curTrack();
    if (TC.player.playing) TC.player.stop(true);
    t.midiOut = v || '';
    sync(t);
    if (v) S.settings.midiOff = false; // (an output chosen: it is meant to be heard)
    TC.saveSettings();
    TC.commit();
  };
  /** MIDI channel of the track being written while playing ('' = the one of its kit profile; 1 … 16). */
  A.setTrackMidiCh = function (v) {
    const n = Number(v);
    TC.curTrack().midiCh = v !== '' && n >= 1 && n <= 16 ? n - 1 : null;
    sync(TC.curTrack());
    TC.commit();
  };
  /**
   * The velocity range of the track being written (panel → Track → Sound): 'lo' the ghost's, 'hi' the accent's (1 … 127) -
   * the five steps spread between them (TC.velRange); the other end follows when they would cross. '' / reset: Tactus' own.
   * 'mid' the normal stroke's (soft / strong halfway to the ends): kept between them (the ends move away if needed).
   */
  A.setTrackVel = function (which, v) {
    const t = TC.curTrack();
    if (!t) return;
    const now = TC.velRange(t) || { lo: TC.STRENGTHS[0].vel, hi: TC.STRENGTHS[4].vel };
    const n = TC.clamp(Math.round(Number(v) || 0), 1, 127);
    let mid = Number.isInteger(now.mid) ? now.mid : null;
    let r;
    if (which === 'mid') {
      mid = TC.clamp(n, 3, 125);
      r = { lo: Math.min(now.lo, mid - 2), hi: Math.max(now.hi, mid + 2) };
    } else r = which === 'hi' ? { lo: Math.min(now.lo, n - 4), hi: Math.max(n, 5) } : { lo: Math.min(n, 123), hi: Math.max(now.hi, n + 4) };
    t.velRange = { lo: TC.clamp(r.lo, 1, 123), hi: TC.clamp(r.hi, 5, 127) };
    // (a normal stroke of its own: kept inside the ends - one moved past it takes it along)
    if (mid !== null) t.velRange.mid = TC.clamp(mid, t.velRange.lo + 2, t.velRange.hi - 2);
    sync(t);
    TC.commit();
    TC.ui.status(tr('Velocity: {v}', { v: [0, 1, 2, 3, 4].map((k) => TC.levelVel(k, t)).join(' · ') }));
  };
  A.setTrackVelLo = (v) => A.setTrackVel('lo', v);
  A.setTrackVelHi = (v) => A.setTrackVel('hi', v);
  A.resetTrackVel = function () {
    const t = TC.curTrack();
    if (!t || !t.velRange) return;
    delete t.velRange;
    sync(t);
    TC.commit();
  };
  /** The next track (status bar, cycles). */
  A.nextTrack = function () {
    const ts = S.doc.tracks, i = ts.indexOf(TC.curTrack());
    if (ts.length > 1) A.selectTrack(ts[(i + 1) % ts.length].id);
  };
  A.addTrack = function () {
    const name = prompt(tr('Name of the new track (e.g. Snare, Cymbals):'), TC.score.freeTrackName(S.doc, tr('Drums')));
    if (name === null) return;
    const t = TC.score.addTrack(S.doc, name.trim() || TC.score.freeTrackName(S.doc, tr('Drums')), TC.curTrack());
    if (TC.curTrack().kind === 'drums') Object.assign(t, { midiOut: TC.curTrack().midiOut, kitPreset: TC.curTrack().kitPreset }); // (the same drum VST, the same kit)
    S.trackId = t.id;
    S.selection.clear();
    TC.commit();
    TC.ui.hint(tr('Track "{name}" added - you are writing into it now', { name: t.name }));
  };
  /** A new melody track (treble clef, C major) after the one being written - no questions, rename it later. */
  A.addMelody = function () {
    const t = TC.score.addTrack(S.doc, TC.score.freeTrackName(S.doc, tr('Melody')), TC.curTrack(), 'pitched');
    S.trackId = t.id;
    S.selection.clear();
    TC.commit();
    TC.ui.hint(tr('Melody track added - tap a line: the tone of the scale there'));
  };
  /** A new piano: two staves (treble: right hand, bass: left hand), one instrument - after the one being written. */
  A.addPiano = function () {
    const t = TC.score.addTrack(S.doc, TC.score.freeTrackName(S.doc, tr('Piano')), TC.curTrack(), 'pitched');
    t.program = 0;
    t.inst = 'keys';
    TC.score.setPiano(S.doc, t, true);
    S.trackId = t.id;
    S.selection.clear();
    TC.commit();
    TC.ui.hint(tr('Piano added - the upper staff is the right hand, the lower one the left hand'));
  };
  /**
   * Melody track being written: two staves (piano: a lower staff in the bass clef for the left hand) on / off -
   * off, the left hand goes (with notes: asked first; undo brings it back).
   */
  A.togglePiano = function () {
    const t = TC.curTrack();
    if (!t || t.kind !== 'pitched') return;
    const up = TC.score.instrumentOf(S.doc, t), old = TC.score.leftHand(S.doc, up), on = !old;
    if (old) {
      let n = 0;
      old.bars.forEach((b) => b.voices.forEach((v) => v.forEach((ev) => { n += ev.notes.length; })));
      if (n && !confirm(tr('Remove the left hand (lower staff) with its {n} notes? (Undo is possible.)', { n }))) return TC.refresh();
    }
    if (!TC.score.setPiano(S.doc, up, on)) return;
    if (on) up.voice = '';
    S.trackId = up.id;
    S.selection.clear();
    TC.commit();
    TC.ui.hint(tr(on ? 'Two staves: tap the lower one to write the left hand' : 'One staff again'));
  };
  /** An instrument entry (js/accomp.js AC.PRESETS) put on a melody track: how chords are written, sound, clef, range. */
  function applyPreset(t, def, piano) {
    const was = t.inst;
    t.inst = def.inst;
    t.program = def.program;
    if (!piano) t.clef = def.clef;
    if (def.range) t.voice = def.range;
    else if (!TC.pitch.rangeFits(t.voice, def.inst) || def.inst === 'ensemble') t.voice = ''; // (a range of the instrument before: gone)
    if (was !== def.inst) delete t.tuning; // (a tuning belongs to the guitar / bass it was set for)
  }
  /**
   * Melody track being written: its instrument (AC.PRESETS - clef, range and how chords are written; older ids of
   * AC.INSTRUMENTS work too). A sound and a clef that fit it are set once (both can be changed after).
   */
  A.setTrackInstrument = function (v) {
    const t = TC.curTrack(), AC = TC.accomp;
    const def = AC && (AC.preset(v) || (AC.inst(v) && Object.assign({ inst: v }, AC.inst(v))));
    if (!t || t.kind !== 'pitched' || !def) return;
    applyPreset(t, def, TC.score.isPiano(S.doc, t));
    sync(t);
    TC.commit();
    TC.ui.hint(tr('Instrument: {name} - a sound and a clef that fit it (both can be changed)', { name: de() ? def.de : def.en }));
  };
  /** Melody track being written: clef. */
  A.setTrackClef = function (clef) {
    const t = TC.curTrack();
    if (t.kind !== 'pitched' || !TC.pitch.CLEFS[clef]) return;
    t.clef = clef;
    TC.commit();
  };
  /** Melody track: its sound (General MIDI program; Tactus' synth plays its family). Played at once. */
  A.setTrackProgram = function (p) {
    const t = TC.curTrack();
    p = Number(p);
    if (t.kind !== 'pitched' || !Number.isInteger(p) || p < 0 || p > 127) return;
    t.program = p;
    sync(t);
    TC.commit();
    if (S.settings.sound) TC.audio.previewTone(t.clef === 'bass8' ? 36 : t.clef === 'bass' ? 48 : t.clef === 'treble8' ? 60 : 67, t);
  };
  /** Melody track: voice (range; sets the clef that fits it) - or the range of its instrument (guitar strings …). */
  A.setTrackVoice = function (v) {
    const t = TC.curTrack();
    if (t.kind !== 'pitched') return;
    t.voice = TC.pitch.rangeFits(v, t.inst || 'voice') ? v : '';
    if (TC.pitch.VOICES[t.voice]) t.clef = TC.pitch.VOICES[t.voice].clef; // (an instrument keeps its clef)
    TC.commit();
  };
  /**
   * Guitar / bass being written: its tuning - which: 'drop' ('1' the lowest string a whole tone lower, '0' not) or 'down'
   * (every string that many semitones lower). Saved with the track; "Check notes" reads its range from it.
   */
  A.setTrackTuning = function (which, v) {
    const t = TC.curTrack();
    if (!t || t.kind !== 'pitched' || (t.inst !== 'guitar' && t.inst !== 'bass')) return;
    const now = TC.pitch.cleanTuning(t.tuning) || { drop: false, down: 0 };
    if (which === 'drop') now.drop = v === true || v === '1';
    else if (which === 'down') now.down = Math.round(Number(v) || 0);
    const clean = TC.pitch.cleanTuning(now);
    if (clean) t.tuning = clean;
    else delete t.tuning;
    TC.commit();
    TC.ui.status(`${tr('Tuning')}: ${TC.pitch.tuningName(t, de())} (${TC.pitch.stringsText(t, de())})`);
  };
  /** Guitar / bass being written: its tablature under the staff ('below') or none ('off') - js/tab.js. */
  A.setTrackTab = function (v) {
    const t = TC.curTrack();
    if (!t || !TC.tab || !TC.tab.can(t)) return;
    if (v === 'below') t.tab = 'below';
    else delete t.tab;
    TC.commit();
  };
  /** The track being written: its own chord symbols over its staff, read from its notes (on), or none (off) - SC.trackChords. */
  A.setTrackChordSyms = function (v) {
    const t = TC.curTrack();
    if (!t || t.kind !== 'pitched' || t.lh) return;
    if (v === true || v === 'on' || v === 'true') t.chordSyms = true;
    else delete t.chordSyms;
    TC.commit();
  };
  /** The selected notes of a guitar / bass: on string s (1 = the highest; 0: Tactus chooses) - where it can play them. */
  A.setNoteStr = function (v) {
    const s = Number(v) || 0;
    let n = 0;
    for (const id of S.selection) {
      const hit = TC.score.findNote(S.doc, id), TB = TC.tab;
      if (!hit || hit.note.pitch === undefined || !TB || !TB.can(hit.track)) continue;
      const open = TB.strings(hit.track);
      if (!s) { delete hit.note.str; n++; } else if (TB.fretOn(open, s, hit.note.pitch, TB.frets(hit.track)) !== null) { hit.note.str = s; n++; }
    }
    if (n) TC.commit();
    else TC.ui.hint(tr('This string cannot play that tone'));
  };
  A.setTrackDrop = (v) => A.setTrackTuning('drop', v);
  A.setTrackDown = (v) => A.setTrackTuning('down', v);

  /**
   * A new melody track with an instrument (AC.PRESETS: clef, range, how chords are written) after the one being written;
   * voice: a voice range (soprano …) for singing. A piano: A.addPiano.
   */
  A.addInstrument = function (id, voice) {
    const def = TC.accomp && TC.accomp.preset(id);
    if (!def) return;
    const vdef = voice && TC.pitch.VOICES[voice];
    const name = vdef ? (de() ? vdef.de : vdef.en) : de() ? def.de : def.en;
    const t = TC.score.addTrack(S.doc, TC.score.freeTrackName(S.doc, name), TC.curTrack(), 'pitched');
    applyPreset(t, def, false);
    if (vdef) { t.voice = voice; t.clef = vdef.clef; }
    if (t.inst === 'guitar') t.chordSyms = true; // (a guitar: its own chord symbols where it plays others - B5 under Bm)
    S.trackId = t.id;
    S.selection.clear();
    TC.commit();
    TC.ui.hint(tr('Track "{name}" added - you are writing into it now', { name: t.name }));
  };
  /** A new drum track with the whole kit (named "Drums", no questions - rename it later). */
  A.addDrumKit = function () {
    const t = TC.score.addTrack(S.doc, TC.score.freeTrackName(S.doc, tr('Drums')), TC.curTrack());
    if (TC.curTrack().kind === 'drums') Object.assign(t, { midiOut: TC.curTrack().midiOut, kitPreset: TC.curTrack().kitPreset }); // (the same drum VST, the same kit)
    S.trackId = t.id;
    S.selection.clear();
    TC.commit();
    TC.ui.hint(tr('Track "{name}" added - you are writing into it now', { name: t.name }));
  };
  /**
   * The menu of "+ Track…": drums & percussion (the whole kit, or one instrument on one line), instruments with tones
   * (AC.PRESETS - voice by its range, strings and winds in submenus, a piano on two staves).
   */
  A.addTrackMenu = function () {
    const AC = TC.accomp, P = TC.pitch, D = TC.drums;
    const b = document.querySelector('[data-action="addTrackMenu"]'), r = b ? b.getBoundingClientRect() : { left: 100, bottom: 100 };
    const name = (x) => (de() ? x.de : x.en);
    // one instrument of the kit per drum (its usual sound): snare, cowbell, shaker …
    const seen = new Set(), perc = [];
    TC.DRUM_ARTS.forEach((a) => {
      if (seen.has(a.el)) return;
      seen.add(a.el);
      const main = TC.DRUM_ARTS.find((x) => x.el === a.el && x.def) || a;
      perc.push({ label: D.elName(main), action: () => A.addTrackFor(main.id) });
    });
    const inst = (id) => { const d = AC.preset(id); return { label: name(d), action: () => A.addInstrument(id) }; };
    const group = (g) => ({ label: name(AC.GROUPS[g]), submenu: AC.PRESETS.filter((x) => x.group === g).map((x) => inst(x.id)) });
    TC.menu.open([
      { label: 'Drums & percussion', disabled: true },
      { label: 'Drums (whole kit)', action: A.addDrumKit },
      { label: 'Percussion (one line)', submenu: perc },
      '-',
      { label: 'Instruments with tones', disabled: true },
      { label: name(AC.preset('voice')), submenu: Object.keys(P.VOICES).map((v) => ({ label: name(P.VOICES[v]), action: () => A.addInstrument('voice', v) })) },
      inst('choir'), inst('guitar'), inst('bass'),
      { label: 'Piano (two staves)', action: A.addPiano },
      inst('keys'), group('strings'), group('winds'),
    ], r.left, r.bottom + 2);
  };
  /**
   * Melody track: scale from the selected bar on (bar 1: the whole track) - root as a pitch class
   * (spelled the usual way for that scale) or the kind of scale. The notes keep their pitches.
   */
  A.setTrackScale = function (what, value) {
    const t = TC.curTrack();
    if (t.kind !== 'pitched') return;
    const bi = S.selBar !== null ? S.selBar : 0, cur = TC.score.scaleAt(t, bi), P = TC.pitch;
    const id = what === 'id' ? value : cur.id, pc = what === 'root' ? Number(value) : P.pc(cur.l, cur.a);
    const root = P.bestRoot(pc, id);
    TC.score.setScale(t, bi, { l: root.l, a: root.a, id });
    sync(t);
    TC.commit();
    TC.ui.hint(`${bi > 0 ? tr('From bar {n}', { n: bi + 1 }) + ': ' : ''}${P.scaleName(TC.score.scaleAt(t, bi), TC.getLang() === 'de')}`);
  };
  /**
   * Melody: the whole tied chain of every selected melody note, once each: [[hit, …]] (its first note
   * decides, the tied ones follow it).
   */
  function selectedChains() {
    const seen = new Set(), out = [];
    for (const id of S.selection) {
      const ch = TC.score.tieChain(S.doc, id);
      if (!ch.length || ch[0].note.pitch === undefined || seen.has(ch[0].note.id)) continue;
      ch.forEach((c) => seen.add(c.note.id));
      out.push(ch);
    }
    return out;
  }
  /** Change every selected melody chain: fn(first hit, its scale) -> { pitch?, dia } for all of its notes, or null. */
  function changeChains(fn) {
    let n = 0;
    selectedChains().forEach((ch) => {
      const to = fn(ch[0], TC.score.scaleAt(ch[0].track, ch[0].bar));
      if (!to || to.pitch < 0 || to.pitch > 127) return;
      ch.forEach((c) => Object.assign(c.note, to));
      n++;
    });
    return n;
  }
  TC.actions.selectedChains = selectedChains;

  /** Selected melody notes a semitone up (♯, dir 1) or down (♭, -1), on their own line (tied notes along). */
  A.alterSelection = function (dir) {
    if (changeChains((h, sc) => TC.pitch.alter(TC.pitch.noteSpell(h.note, sc), Number(dir)))) TC.commit();
  };
  // ---- Lyrics (js/lyrics.js) -------------------------------------------------------------
  /** Type lyrics: at the selected note, else at the first note without a syllable (verse: S.lyricVerse). */
  A.startLyrics = () => TC.lyrics.start();
  /** Show or hide the lyrics (they can make bars wide); saved with the score, kept in the exports. */
  A.toggleLyrics = function () {
    if (TC.lyrics.isOpen()) TC.lyrics.close();
    S.doc.page.lyrics = S.doc.page.lyrics === false;
    TC.commit();
  };
  /** The verse to type into (0 = 1st); the field is open: it moves to that verse. */
  A.setLyricVerse = function (v) {
    S.lyricVerse = TC.clamp(Number(v) || 0, 0, TC.score.LYRIC_VERSES - 1);
    TC.refresh();
  };
  /** Delete a verse of the lyrics of the track being written (the verses after it move up). */
  A.deleteLyricVerse = function (v) {
    const t = TC.curTrack();
    v = Number(v) || 0;
    if (!t || !confirm(tr('Delete verse {n} of the lyrics of "{track}"?', { n: v + 1, track: t.name }))) return;
    t.bars.forEach((b) => (b.voices[0] || []).forEach((ev) => ev.notes.forEach((n) => {
      if (!n.lyr) return;
      n.lyr.splice(v, 1);
      while (n.lyr.length && !n.lyr[n.lyr.length - 1]) n.lyr.pop();
      if (!n.lyr.length) delete n.lyr;
    })));
    S.lyricVerse = Math.max(0, Math.min(S.lyricVerse, TC.score.lyricVerses(t) - 1));
    TC.commit();
  };

  /** The first selected melody note: a tie to the next note on / off (only the same tone right after it). */
  A.toggleTie = function () {
    const id = selectedIds()[0], h = id && TC.score.findNote(S.doc, id);
    // a chord: every tone of it that the next chord has too (a rest between: the note becomes longer and fills it)
    const c = h && TC.score.chordTies(S.doc, h.track, h.bar, h.voice, h.ev);
    if (!c) return TC.ui.hint(tr('Tie: only to the same tone right after it - or drag the note longer over the bar line.'));
    TC.score.tieChord(S.doc, h.track, h.bar, h.voice, h.ev, !c.all);
    TC.commit();
  };
  /** A chord: only the selected tone tied to the same tone in the next chord (on / off) - the others are struck again. */
  A.toggleTieOne = function () {
    const id = selectedIds()[0], h = id && TC.score.findNote(S.doc, id);
    const next = h && TC.score.tieTarget(S.doc, h.track, h.bar, h.voice, h.ev, h.note);
    if (!next) return TC.ui.hint(tr('Tie: only to the same tone right after it - or drag the note longer over the bar line.'));
    if (next.gap) h.ev.dur += next.gap;
    if (next.note.tie && !next.gap) delete next.note.tie;
    else next.note.tie = true;
    TC.commit();
  };
  /** Selected melody notes an octave up (1) or down (-1), tied notes along. */
  A.octaveSelection = function (dir) {
    dir = Number(dir);
    if (changeChains((h, sc) => {
      const sp = TC.pitch.noteSpell(h.note, sc);
      return { pitch: h.note.pitch + 12 * dir, dia: sp.dia + 7 * dir };
    })) TC.commit();
  };
  /** Selected melody notes written the other way (F♯ ↔ G♭); the pitch stays. */
  A.respell = function () {
    if (changeChains((h, sc) => {
      const alt = TC.pitch.enharmonics(h.note.pitch, TC.pitch.noteSpell(h.note, sc).dia)[0];
      return alt ? { dia: alt.dia } : null;
    })) TC.commit();
  };
  /**
   * Piano: the selected notes into the other hand (the other staff) - each exactly the tone it is, the notes tied on
   * from them along; that hand is written on from there. Notes of both hands: only those of the hand being written.
   */
  A.toOtherHand = function () {
    const SC = TC.score, cur = TC.curTrack();
    let ids = [...S.selection].filter((id) => { const h = SC.findNote(S.doc, id); return h && h.track === cur && h.note.pitch !== undefined; });
    if (!ids.length) {
      // (the selection lies in the other hand: take that one)
      const first = [...S.selection].map((id) => SC.findNote(S.doc, id)).find((h) => h && h.note.pitch !== undefined);
      if (!first) return;
      ids = [...S.selection].filter((id) => { const h = SC.findNote(S.doc, id); return h && h.track === first.track; });
    }
    const to = SC.toOtherHand(S.doc, ids);
    if (!to) return TC.ui.hint(SC.isPiano(S.doc, cur) ? tr('There is already such a note in the other hand') : tr('Only a piano has two hands (panel: Track → Two staves)'));
    S.trackId = to.id;
    S.selection = new Set(ids);
    TC.commit();
    TC.ui.hint(tr(to.lh ? '{n} notes into the left hand' : '{n} notes into the right hand', { n: ids.length }));
  };
  A.setTrackScaleRoot = (pc) => A.setTrackScale('root', pc);
  A.setTrackScaleId = (id) => A.setTrackScale('id', id);
  /** Melody track: the change of the chord help at the selected bar goes (the setting before it goes on). */
  A.clearGuideChange = function () {
    const t = TC.score.instrumentOf(S.doc, TC.curTrack());
    if (t.kind !== 'pitched' || !S.selBar || !t.bars[S.selBar].guide) return;
    delete t.bars[S.selBar].guide;
    TC.commit();
  };
  /** Melody track: the scale change at the selected bar goes (the scale before it goes on). */
  A.clearScaleChange = function () {
    const t = TC.curTrack();
    if (t.kind !== 'pitched' || !S.selBar || !t.bars[S.selBar].scale) return;
    t.bars[S.selBar].scale = null;
    sync(t);
    TC.commit();
  };
  A.renameTrack = function (id) {
    const t = TC.score.instrumentOf(S.doc, trackOf(id));
    const name = prompt(tr('Name of the track:'), t.name);
    if (name === null || !name.trim() || name.trim() === t.name) return;
    t.name = name.trim();
    sync(t);
    TC.commit();
  };
  A.duplicateTrack = function (id) {
    const t = TC.score.duplicateTrack(S.doc, trackOf(id));
    S.trackId = t.id;
    S.selection.clear();
    TC.commit();
  };
  A.deleteTrack = function (id) {
    const t = trackOf(id);
    if (TC.score.instruments(S.doc).length < 2) return TC.ui.hint(tr('The last track cannot be deleted'));
    let notes = 0;
    TC.score.handsOf(S.doc, t).forEach((h) => h.bars.forEach((b) => b.voices.forEach((v) => v.forEach((ev) => { notes += ev.notes.length; }))));
    if (notes && !confirm(tr('Delete the track "{name}" with its {n} notes? (Undo is possible.)', { name: t.name, n: notes }))) return;
    const i = S.doc.tracks.indexOf(TC.score.instrumentOf(S.doc, t));
    TC.score.deleteTrack(S.doc, t);
    if (!S.doc.tracks.some((x) => x.id === S.trackId)) S.trackId = S.doc.tracks[Math.min(i, S.doc.tracks.length - 1)].id;
    TC.pruneSelection();
    TC.commit();
  };
  A.moveTrackUp = (id) => { if (TC.score.moveTrack(S.doc, trackOf(id), -1)) TC.commit(); };
  A.moveTrackDown = (id) => { if (TC.score.moveTrack(S.doc, trackOf(id), 1)) TC.commit(); };
  A.toggleMapUsed = function () {
    S.settings.mapUsedOnly = !S.settings.mapUsedOnly;
    TC.saveSettings();
    TC.refresh();
  };

  /** Tool of the score: 'write', 'select' (frame, move several), 'erase'. */
  A.setTool = function (t) {
    if (!['write', 'select', 'erase'].includes(t)) return;
    S.tool = t;
    TC.ui.hint(tr({ write: 'Write notes', select: 'Select: frame, Shift + click, drag to move', erase: 'Eraser: tap or wipe over notes' }[t]));
    TC.refresh();
    TC.interaction.refreshHover();
  };
  /** All notes - or those of the selected bars, if several are selected. */
  A.selectAll = function () {
    const R = TC.barRange(), part = R && R[1] > R[0];
    S.selection = new Set();
    const cur = TC.curTrack();
    TC.score.eachNote(S.doc, (n, ev, vi, bi, t) => { if (t === cur && (!part || (bi >= R[0] && bi <= R[1]))) S.selection.add(n.id); });
    TC.refresh();
    TC.ui.hint(tr('{n} note(s) selected', { n: S.selection.size }));
  };
  /** Selected notes one grid step earlier (-1) or later (1), across bars. */
  A.shiftSelection = function (dir) {
    if (!S.selection.size) return;
    if (TC.score.moveNotes(S.doc, [...S.selection], TC.gridTicks(S.input) * (dir < 0 ? -1 : 1))) TC.commit();
    else TC.ui.hint(tr('Cannot move there (a note of the same instrument, or the end of the score)'));
  };

  A.deleteSelection = function () {
    if (!S.selection.size) {
      // (no notes: the dynamics sign / hairpin or the way of playing selected in the score)
      if (A.dynSelected()) return A.clearDyn();
      if (A.ksSelected()) return A.removeKs();
      if (A.chordSelected()) return A.removeChordSym();
      return;
    }
    // melody: the notes tied on from a deleted one go with it (the ones before it stay)
    const ids = selectedIds();
    const n = TC.score.removeNotes(S.doc, ids.concat(TC.score.tiedOn(S.doc, ids)));
    S.selection.clear();
    TC.commit();
    TC.ui.hint(tr('{n} note(s) deleted', { n }));
  };

  A.selectNone = function () {
    S.dynSel = null;
    S.ksSel = null;
    S.chordSel = null;
    S.selection.clear();
    TC.selectBar(null);
    TC.refresh();
  };

  // ---- Bars -----------------------------------------------------------------------------

  const curBar = () => (S.selBar !== null ? S.selBar : S.doc.bars.length - 1);

  A.addBar = function () {
    TC.score.insertBars(S.doc, S.doc.bars.length, 1);
    TC.selectBar(S.doc.bars.length - 1);
    TC.commit();
  };
  A.insertBarBefore = function (i = curBar()) {
    TC.score.insertBars(S.doc, i, 1, S.doc.bars[i].ts);
    TC.selectBar(i);
    TC.commit();
  };
  A.insertBarAfter = function (i = curBar()) {
    TC.score.insertBars(S.doc, i + 1, 1, S.doc.bars[i].ts);
    TC.selectBar(i + 1);
    TC.commit();
  };
  /** Bar i, or all selected bars if i is one of them: [first, last]. */
  function rangeAt(i) {
    const R = TC.barRange();
    return R && R[1] > R[0] && i >= R[0] && i <= R[1] ? R : [i, i];
  }
  A.rangeAt = rangeAt;
  /** Delete bar i - or all selected bars, if i is one of them (at least one bar stays). */
  A.deleteBar = function (i = curBar()) {
    const [a, b] = rangeAt(i);
    if (!TC.score.deleteBars(S.doc, a, b - a + 1)) return TC.ui.hint(tr('The last bar cannot be deleted'));
    TC.selectBar(Math.min(a, S.doc.bars.length - 1));
    TC.pruneSelection();
    TC.commit();
    if (b > a) TC.ui.hint(tr('{n} bars deleted', { n: b - a + 1 }));
  };
  /** Empty bar i - or all selected bars, if i is one of them. */
  A.clearBar = function (i = curBar()) {
    const [a, b] = rangeAt(i);
    for (let k = a; k <= b; k++) TC.score.clearBar(S.doc, k, TC.curTrack()); // the track being written
    TC.pruneSelection();
    TC.commit();
  };

  /** Swing / shuffle of the score (%: 50 straight … 75 hard); part of the score, undoable. */
  A.setSwing = function (v) {
    S.doc.meta.swing = TC.clamp(Math.round(Number(v) || 50), 50, 80);
    TC.commit();
  };
  A.setSwingUnit = function (u) {
    S.doc.meta.swingUnit = Number(u) === 16 ? 16 : 8;
    TC.commit();
  };
  /** Swing also in the MIDI export (off: straight notes, to swing them in the DAW). */
  A.toggleSwingMidi = function () {
    S.doc.meta.swingMidi = S.doc.meta.swingMidi === false; // (part of the score)
    TC.commit();
  };

  /** Tempo from bar i on ('' / 0: as the bars before; bar 1: the tempo of the score). */
  A.setBarTempo = function (v, i = curBar()) {
    const n = Math.round(Number(v) || 0);
    if (i === 0) {
      if (n) S.doc.meta.tempo = TC.clamp(n, 20, 400);
    } else {
      S.doc.bars[i].tempo = n ? TC.clamp(n, 20, 400) : null;
    }
    TC.commit();
  };
  A.clearBarTempo = (i) => A.setBarTempo('', Number(i));
  /** Select bar i and scroll it into view (tempo list in the panel). */
  A.gotoBar = function (i) {
    i = Number(i);
    if (!S.doc.bars[i]) return;
    TC.selectBar(i);
    S.selection.clear();
    TC.refresh();
    const L = TC.render.layout, b = L && L.bars[i];
    if (b) TC.player.keepInView({ x: L.systems[b.sys].tx + b.x + b.w / 2, y: L.systems[b.sys].ty + 2 * TC.render.SP });
  };
  A.editBarTempo = function (i = curBar()) {
    const v = prompt(tr('Tempo from bar {n} (quarter notes per minute) – empty: as before', { n: i + 1 }), i === 0 ? S.doc.meta.tempo : S.doc.bars[i].tempo || '');
    if (v !== null) A.setBarTempo(v, i);
  };
  /**
   * Time signature "n/d" from bar i on. mode: 'from' (up to the next change), 'only' (this bar alone),
   * 'shift' (this bar alone, the notes after it move along); default: the choice in the bar panel.
   */
  A.setTimeSig = function (value, i = curBar(), mode = S.tsMode || 'from') {
    const m = /^(\d+)\s*\/\s*(\d+)$/.exec(String(value));
    const ts = m && [+m[1], +m[2]];
    const ok = m && (mode === 'shift' ? TC.score.setTimeSigShift(S.doc, i, ts) : TC.score.setTimeSig(S.doc, i, ts, mode === 'only' || mode === true));
    if (!ok) return TC.ui.hint(tr('Invalid time signature'));
    TC.pruneSelection();
    TC.commit();
  };
  A.customTimeSig = function (i = curBar(), mode) {
    const v = prompt(tr('Time signature (e.g. 7/8, 11/16)'), S.doc.bars[i].ts.join('/'));
    if (v) A.setTimeSig(v, i, mode);
  };
  /** How a time signature chosen in the bar panel applies: 'from' | 'only' | 'shift'. */
  A.setTsMode = function (mode) {
    S.tsMode = ['from', 'only', 'shift'].includes(mode) ? mode : 'from';
    TC.refresh();
  };
  /** Beam groups "2+2+3" from bar i on ('default': as usual for the time signature). */
  A.setBeam = function (value, i = curBar()) {
    const groups = !value || value === 'default' ? null : String(value).split('+').map(Number);
    if (!TC.score.setBeam(S.doc, i, groups)) return;
    TC.commit();
  };

  /**
   * Copy bar i - or all selected bars, if i is one of them: of all tracks (with the chord symbols), or (one) only of the
   * track being written (a piano: both hands) - pasted then into the track being written at that time.
   */
  A.copyBar = function (i = curBar(), one) {
    const [a, b] = rangeAt(i), tk = TC.curTrack();
    const hands = one ? TC.score.handsOf(S.doc, tk) : null;
    S.clipboard = Object.assign(TC.score.copyBars(S.doc, a, b, hands), one ? { only: { kind: tk.kind, name: tk.name } } : {});
    if (a === b) TC.selectBar(i);
    const what = a === b ? tr('Bar {n} copied', { n: a + 1 }) : tr('Bars {a}–{b} copied', { a: a + 1, b: b + 1 });
    TC.ui.hint(what + (one ? ' – ' + tr('only "{track}"', { track: tk.name }) : '') + ' – ' + tr('click a bar and paste (Ctrl+V)'));
    TC.refresh();
  };
  /** Copy bar i (or the selected bars) only of the track being written (Ctrl+Alt+C). */
  A.copyTrackBar = (i = curBar()) => A.copyBar(i, true);
  /**
   * Paste the copied bar(s) from bar i on (the first of the selected bars); new bars at the end if needed. Copied from
   * one track: into the track being written alone - tones into any melody track, drums only into a drum track.
   */
  A.pasteBar = function (i = curBar()) {
    const clip = S.clipboard;
    if (!clip) return TC.ui.hint(tr('Copy a bar first (Ctrl+C)'));
    const tk = TC.curTrack();
    if (clip.only && (clip.only.kind === 'drums') !== (tk.kind === 'drums')) {
      return TC.ui.hint(tr(clip.only.kind === 'drums' ? 'Drum notes go only into a drum track - choose one first' : 'Tones go only into a melody track - choose one first'));
    }
    const at = rangeAt(i)[0];
    const n = TC.score.pasteBars(S.doc, at, clip, clip.only ? TC.score.handsOf(S.doc, tk) : undefined);
    TC.selectBar(at);
    if (n > 1) TC.selectBar(at + n - 1, true);
    TC.pruneSelection();
    TC.commit();
    TC.ui.hint((n > 1 ? tr('Pasted into bars {a}–{b}', { a: at + 1, b: at + n }) : tr('Pasted into bar {n}', { n: at + 1 })) +
      (clip.only ? ' – ' + tr('only "{track}"', { track: tk.name }) : ''));
  };
  /** A copy of the bar (or of the selected bars) right after it. */
  A.duplicateBar = function (i = curBar()) {
    const [a, b] = rangeAt(i);
    const n = TC.score.duplicateBars(S.doc, a, b);
    TC.selectBar(b + 1);
    if (n > 1) TC.selectBar(b + n, true);
    TC.commit();
  };
  /**
   * "%": the bar repeats the bar before it. Switching it on empties the bar; switching it off
   * writes out the notes it repeated, so you can change them from there.
   */
  A.toggleSimile = function (i = curBar()) {
    if (i <= 0) return TC.ui.hint(tr('The first bar has no bar before it to repeat'));
    const track = TC.curTrack(); // the % belongs to the track being written
    TC.score.setSimile(S.doc, track, i, !track.bars[i].simile);
    TC.selectBar(i);
    TC.pruneSelection();
    TC.commit();
  };

  // ---- Finding repeats (model.js SC.findRepeats): colours in the score, a list in the panel -------------

  /** The repeats found in the score now (cached per change; shown tracks, strength counting or not). */
  let foundKey = '', found = null;
  A.found = function () {
    const key = S.rev + ':' + !!S.settings.analyzeLoose + ':' + S.doc.tracks.length;
    if (key !== foundKey) {
      foundKey = key;
      found = TC.score.findRepeats(S.doc, { loose: !!S.settings.analyzeLoose });
    }
    return found;
  };
  /** Show / hide the repeats found (colours in the score, list in the panel). */
  A.toggleAnalyze = function () {
    S.analyze = !S.analyze;
    TC.refresh();
    if (S.analyze) {
      const f = A.found();
      TC.ui.hint(f.simile.length || f.sections.length ? tr('Found: {a} sections, {b} runs of the same bar', { a: f.sections.length, b: f.simile.length }) : tr('No repeats found'));
    }
  };
  A.toggleAnalyzeLoose = function () {
    S.settings.analyzeLoose = !S.settings.analyzeLoose;
    TC.saveSettings();
    TC.refresh();
  };
  const scrollToBar = (i) => {
    const L = TC.render.layout, b = L && L.bars[i];
    if (b) TC.player.keepInView({ x: L.systems[b.sys].tx + b.x + b.w / 2, y: L.systems[b.sys].ty + 2 * TC.render.SP });
  };
  /** A run found: its bars become %-bars (k: index in A.found().simile). */
  A.applySimile = function (k) {
    const r = A.found().simile[Number(k)];
    if (!r) return;
    r.bars.forEach((i) => TC.score.setSimile(S.doc, r.track, i, true));
    TC.pruneSelection();
    TC.commit();
    TC.ui.hint(tr('{name}: bars {a}–{b} as %', { name: r.track.name, a: r.bars[0] + 1, b: r.bars[r.bars.length - 1] + 1 }));
  };
  A.applyAllSimile = function () {
    const f = A.found();
    let n = 0;
    f.simile.forEach((r) => r.bars.forEach((i) => { if (TC.score.setSimile(S.doc, r.track, i, true)) n++; }));
    if (!n) return;
    TC.pruneSelection();
    TC.commit();
    TC.ui.hint(tr('{n} bars as %', { n }));
  };
  /** A section found: written once with |: :| n× (k: index in A.found().sections). */
  A.foldSection = function (k) {
    const s = A.found().sections[Number(k)];
    if (!s || !TC.score.foldSection(S.doc, s)) return;
    TC.selectBar(s.from);
    TC.selectBar(s.from + s.len - 1, true);
    TC.pruneSelection();
    TC.commit();
    TC.ui.hint(tr('Bars {a}–{b} with a repeat ({n}×)', { a: s.from + 1, b: s.from + s.len, n: s.times }));
  };
  /** Everything found at once: sections |: :|, then %-bars. */
  A.autoRepeats = function () {
    const r = TC.score.autoRepeats(S.doc, { loose: !!S.settings.analyzeLoose });
    if (!r.sections && !r.similes) return TC.ui.hint(tr('No repeats found'));
    TC.selectBar(null);
    TC.pruneSelection();
    TC.commit();
    TC.ui.hint(tr('Repeats set: {a} sections, {b} %-bars – right-click a bar: back to the notes', { a: r.sections, b: r.similes }));
  };
  /** Select (and show) the bars of a finding. */
  A.showFound = function (v) {
    const [kind, k] = String(v).split(':'), f = A.found();
    const x = kind === 's' ? f.sections[Number(k)] : f.simile[Number(k)];
    if (!x) return;
    const a = kind === 's' ? x.from : x.from, b = kind === 's' ? x.from + x.len * x.times - 1 : x.bars[x.bars.length - 1];
    if (kind !== 's') S.trackId = x.track.id;
    TC.selectBar(a);
    TC.selectBar(b, true);
    TC.refresh();
    scrollToBar(a);
  };
  // ---- Checking notes (js/check.js): rings in the score, a list in the panel, setting right ----------------------

  /** Which checks are on: { chord, scale, range, strict } (settings of this browser). */
  const checkOpts = () => ({ chord: !!S.settings.checkChord, scale: !!S.settings.checkScale, range: !!S.settings.checkRange, strict: !!S.settings.checkStrict });
  /** Is any check on? */
  A.checking = () => !!(S.settings.checkChord || S.settings.checkScale || S.settings.checkRange);
  /** The notes found now (cached per change): { list: [Find], byNote: Map(note id -> [kind …]) }. */
  let checkKey = '', checked = null;
  A.checked = function () {
    const o = checkOpts(), key = S.rev + ':' + JSON.stringify(o) + ':' + S.doc.tracks.map((t) => t.id + t.check + t.voice + t.inst).join();
    if (key !== checkKey || !checked) {
      checkKey = key;
      const list = A.checking() && TC.check ? TC.check.find(S.doc, o) : [];
      const byNote = new Map();
      list.forEach((f) => { if (!byNote.has(f.id)) byNote.set(f.id, []); if (!byNote.get(f.id).includes(f.kind)) byNote.get(f.id).push(f.kind); });
      checked = { list, byNote };
    }
    return checked;
  };
  const CHECK_SET = { chord: 'checkChord', scale: 'checkScale', range: 'checkRange', strict: 'checkStrict' };
  /** Switch a check on / off (chord, scale, range, strict). */
  A.toggleCheck = function (k) {
    const key = CHECK_SET[k];
    if (!key) return;
    S.settings[key] = !S.settings[key];
    TC.saveSettings();
    TC.refresh();
    if (k !== 'strict' && S.settings[key]) {
      const n = A.checked().list.filter((f) => f.kind === k).length;
      TC.ui.hint(n ? tr('{n} notes found - marked in colour', { n }) : tr('Nothing found - every note fits'));
    }
  };
  /** A melody track checked or not (its own choice; the same as the default: no choice kept). */
  A.toggleCheckTrack = function (id) {
    const t = S.doc.tracks.find((x) => x.id === id);
    if (!t || t.kind !== 'pitched') return;
    const on = !TC.check.tracked(S.doc, t);
    if (on === TC.check.trackedByDefault(S.doc, t)) delete t.check;
    else t.check = on;
    TC.commit();
  };
  /** The finds to set right: of the selected notes, if any of them is found - else all (of one kind, if given). */
  function checkTargets(kind) {
    const list = A.checked().list.filter((f) => !kind || f.kind === kind);
    const sel = list.filter((f) => S.selection.has(f.id));
    return sel.length ? sel : list;
  }
  /** Set the notes found right: 'chord' (nearest chord tone), 'scale' (onto the scale), 'range' (octaves) - one undo step. */
  A.fixCheck = function (kind) {
    if (!CHECK_SET[kind] || kind === 'strict') return;
    const list = checkTargets(kind);
    if (!list.length) return;
    const r = TC.check.fix(S.doc, list, kind);
    if (r.done) TC.commit();
    else TC.refresh();
    TC.ui.hint(r.skipped ? tr('{n} notes set right, {m} left as they are (no fitting tone free)', { n: r.done, m: r.skipped }) : tr('{n} notes set right', { n: r.done }));
  };
  /**
   * Note menu "Correct notes": the notes found among these ids set right - every kind found, chord first (nearest chord
   * tone), then scale, then range (octaves keep the tone): each kind found anew after the one before, so a note set onto
   * a chord tone is not moved again for the scale. One undo step; a hint says how many.
   */
  A.fixNotes = function (ids) {
    const want = new Set(ids), opts = checkOpts();
    let done = 0, skipped = 0;
    ['chord', 'scale', 'range'].forEach((kind) => {
      if (!opts[kind]) return;
      const list = TC.check.find(S.doc, opts).filter((f) => f.kind === kind && want.has(f.id));
      if (!list.length) return;
      const r = TC.check.fix(S.doc, list, kind);
      done += r.done;
      skipped += r.skipped;
    });
    if (done) TC.commit();
    else TC.refresh();
    if (done || skipped) TC.ui.hint(skipped ? tr('{n} notes set right, {m} left as they are (no fitting tone free)', { n: done, m: skipped }) : tr('{n} notes set right', { n: done }));
  };
  /**
   * The choices of "Correct notes" for note id (its menu): [{ scope, ids, kinds }] - this note, its chord (all notes on
   * this beat), the selection, its bar, its track, all found - each only when found notes are in it and it holds more
   * than the one before it. Empty: nothing found around this note.
   */
  /** Collects the choices of "Correct notes": add(scope, finds, args) - skipped when empty or the same notes as one above. */
  const fixCollector = () => {
    const scopes = [], seen = [];
    const add = (scope, finds, args) => {
      const ids = [...new Set(finds.map((f) => f.id))];
      if (!ids.length || seen.some((s) => s.size === ids.length && ids.every((x) => s.has(x)))) return; // (the same notes as a choice above)
      seen.push(new Set(ids));
      scopes.push({ scope, ids, kinds: [...new Set(finds.map((f) => f.kind))], args: args || {} });
    };
    return { scopes, add };
  };
  A.fixScopes = function (id) {
    if (!A.checking()) return [];
    const list = A.checked().list, h = TC.score.findNote(S.doc, id);
    if (!h) return [];
    const { scopes, add } = fixCollector();
    const tied = new Set(TC.score.tieChain(S.doc, id).map((c) => c.note.id).concat(id)); // (a tied note: found on another of its chain)
    add('note', list.filter((f) => tied.has(f.id)));
    const chord = new Set(A.chordOf(id));
    if (chord.size > 1) add('chord', list.filter((f) => chord.has(f.id)));
    if (S.selection.has(id) && S.selection.size > 1) add('selection', list.filter((f) => S.selection.has(f.id) || chord.has(f.id) || tied.has(f.id)));
    add('bar', list.filter((f) => f.track === h.track && f.bar === h.bar));
    add('track', list.filter((f) => f.track === h.track));
    add('all', list);
    return scopes;
  };
  /**
   * The choices of "Correct notes" for the bar menu of bar i (the selected bars, when i is one of them): in the track
   * being written (a piano: both hands), in all tracks, the whole track, all found. Empty: nothing found in these bars.
   */
  A.fixBarScopes = function (i) {
    if (!A.checking()) return [];
    const list = A.checked().list, [a, b] = rangeAt(i), args = { a: a + 1, b: b + 1 }, one = a === b;
    const hands = TC.score.handsOf(S.doc, TC.curTrack()), inBars = (f) => f.bar >= a && f.bar <= b;
    const { scopes, add } = fixCollector();
    add(one ? 'bar' : 'bars', list.filter((f) => hands.includes(f.track) && inBars(f)), args);
    add(one ? 'barAll' : 'barsAll', list.filter(inBars), args);
    if (!scopes.length) return [];
    add('track', list.filter((f) => hands.includes(f.track)));
    add('all', list);
    return scopes;
  };
  const FIX_SCOPES = {
    note: 'This note', chord: 'The whole chord ({n})', selection: 'The selected notes ({n})', bar: 'This bar ({n})',
    bars: 'Bars {a}–{b} ({n})', barAll: 'This bar, all tracks ({n})', barsAll: 'Bars {a}–{b}, all tracks ({n})',
    track: 'This track ({n})', all: 'All notes found ({n})',
  };
  const FIX_KINDS = { chord: 'chord tone', scale: 'scale', range: 'range' };
  /**
   * The menu row "Correct notes ▸" of these choices (A.fixScopes / A.fixBarScopes): on the right of each what it does
   * (chord tone / scale / range); only one choice: a row of its own ("Correct: this bar (3)"), no submenu. None: null.
   */
  A.fixMenuItem = function (scopes) {
    if (!scopes.length) return null;
    const row = (s) => ({ label: tr(FIX_SCOPES[s.scope], Object.assign({ n: s.ids.length }, s.args)), raw: true,
      shortcut: '→ ' + s.kinds.map((k) => tr(FIX_KINDS[k])).join(' · '), action: () => A.fixNotes(s.ids) });
    if (scopes.length === 1) {
      const r = row(scopes[0]);
      return Object.assign(r, { label: '◎ ' + tr('Correct') + ': ' + r.label });
    }
    return { label: '◎ ' + tr('Correct notes'), raw: true, submenu: scopes.map(row) };
  };
  /** Panel list: select a note found and show its bar. */
  A.showCheck = function (k) {
    const f = A.checked().list[Number(k)];
    if (!f) return;
    S.trackId = f.track.id;
    S.selection = new Set([f.id]);
    TC.selectBar(f.bar);
    TC.refresh();
    scrollToBar(f.bar);
  };

  /** Bar menu: a %-bar shows its notes again (all selected bars that are % in this track). */
  A.simileToNotes = function (i = curBar()) {
    const t = TC.curTrack(), [a, b] = rangeAt(i);
    let n = 0;
    for (let k = Math.max(1, a); k <= b; k++) if (TC.score.setSimile(S.doc, t, k, false)) n++;
    if (n) TC.commit();
  };
  /** Bar menu: the repeat (|: :|) around bar i written out again (every pass its own bars). */
  A.unfoldSection = function (i = curBar()) {
    const r = TC.score.unfoldSection(S.doc, i);
    if (!r) return;
    TC.pruneSelection();
    TC.commit();
    TC.ui.hint(tr('Repeat written out: bars {a}–{b}', { a: r.from + 1, b: r.from + (r.to - r.from + 1) * r.times }));
  };

  // ---- View -------------------------------------------------------------------------------

  TC.zoomAt = function (zoom, sx, sy) {
    const v = S.doc.view;
    const z = TC.clamp(zoom, 0.25, 4);
    v.x = sx - (sx - v.x) * (z / v.zoom);
    v.y = sy - (sy - v.y) * (z / v.zoom);
    v.zoom = z;
    TC.render.applyView();
    TC.ui.updateZoom();
  };
  function zoomCenter(factor) {
    const r = document.getElementById('viewport').getBoundingClientRect();
    TC.zoomAt(S.doc.view.zoom * factor, r.width / 2, r.height / 2);
  }
  A.zoomIn = () => zoomCenter(1.25);
  A.zoomOut = () => zoomCenter(1 / 1.25);
  /** Back to the default size (160 %). */
  A.zoomReset = () => zoomCenter(TC.DEFAULT_ZOOM / S.doc.view.zoom);
  /** Back to the start of the piece. */
  A.home = function () {
    const v = S.doc.view;
    if (TC.render.isPage()) {
      // the first page, centred
      const w = document.getElementById('viewport').clientWidth;
      v.x = Math.max((S.settings.showDrumMap ? 130 : 20) * v.zoom, (w - TC.render.PAGE_W * v.zoom) / 2);
      v.y = 20;
    } else {
      v.x = (S.settings.showDrumMap ? 150 : 30) * v.zoom;
      v.y = 165 * v.zoom;
    }
    TC.render.applyView();
  };

  A.toggleDrumMap = function () {
    S.settings.showDrumMap = !S.settings.showDrumMap;
    TC.saveSettings();
    if (S.settings.showDrumMap && S.doc.view.x < 150 * S.doc.view.zoom) A.home();
    TC.refresh();
  };
  /** Show / hide a panel: side 'right' = score settings, otherwise the note panel. */
  A.togglePanel = function (side) {
    const k = side === 'right' ? 'showPanelRight' : 'showPanel';
    S.settings[k] = !S.settings[k];
    TC.saveSettings();
    TC.panel.applyLayout();
  };
  A.togglePanelRight = () => A.togglePanel('right');
  /** Settings window (drum kit, notation, page, view, keys): open / close. */
  A.openSettings = () => TC.panel.openSettings();
  /** The mixer: every track's volume, pan, mute / solo and output (add, order) and the playback. */
  A.openTracks = () => TC.panel.openSettings('tracks');
  /** Left-handed: the note panel goes to the right, the settings to the left. */
  /** Fingers write notes on the lines (off: pen / mouse only, a finger selects and scrolls). */
  A.toggleFingerWrites = function () {
    S.settings.fingerWrites = S.settings.fingerWrites === false;
    TC.saveSettings();
    TC.refresh();
  };
  A.toggleLeftHanded = function () {
    S.settings.leftHanded = !S.settings.leftHanded;
    TC.saveSettings();
    TC.panel.applyLayout();
    TC.refresh();
  };
  function toggleSetting(k) {
    S.settings[k] = !S.settings[k];
    TC.saveSettings();
    TC.refresh();
  }
  /** Fold / unfold a panel section (its heading tapped; js/panel.js). */
  A.toggleFold = (key) => TC.panel.toggleFold(key);
  /** Counting under the staff (1 e + a): part of the score (also printed). */
  A.toggleCounts = function () {
    S.doc.page.counts = !S.doc.page.counts;
    TC.commit();
  };
  /** Counting syllables chosen from the list (kind '16' | '3'); 'own': a field to type them. */
  A.setCountPreset = function (v, kind) {
    if (v === 'own') {
      TC.panel.countOwn(kind, true);
      return TC.panel.update(true);
    }
    TC.panel.countOwn(kind, false);
    A.setCountSyl(kind, v);
  };
  /** The syllables the score counts with after the beat: 16ths ("e + a", "ke ti na" …) and triplets ("tri let", "ka ba" …). */
  A.setCountSyl = function (kind, text) {
    const n = kind === '3' ? 2 : 3, k = kind === '3' ? 'count3' : 'count16';
    const v = TC.rhythm.cleanSyl(text, n);
    if ((S.doc.page[k] || '') === v) return TC.refresh();
    S.doc.page[k] = v;
    if (v && !S.doc.page.counts) S.doc.page.counts = true; // (syllables chosen: shown)
    TC.commit();
  };
  A.toggleSound = () => toggleSetting('sound');
  A.toggleMetronome = () => toggleSetting('metronome');
  A.toggleMidiSynth = () => toggleSetting('midiOutSynth');
  /** Recorded drum sounds instead of the synthesizer (loaded the first time). */
  A.toggleSamples = function () {
    toggleSetting('samples');
    const ctx = S.settings.samples && TC.audio.context();
    if (ctx && TC.samples.state() !== 'ready') {
      TC.samples.load(ctx).then((ok) => TC.ui.hint(tr(ok ? 'Recorded drum sounds ready' : 'The recordings could not be loaded (offline, or opened as a file) – the synthesizer plays.')));
    }
  };
  /** Extra output delay in ms (sound heard later than the browser reports): the cursor waits for it. */
  A.setAudioDelay = function (ms) {
    S.settings.audioDelay = TC.clamp(Math.round(Number(ms) || 0), 0, 500);
    TC.saveSettings();
    TC.refresh();
  };
  /** Lead of the MIDI output in ms (the drum VST's delay is made up for). */
  A.setMidiLead = function (ms) {
    S.settings.midiLead = TC.clamp(Math.round(Number(ms) || 0), 0, 500);
    TC.saveSettings();
    if (TC.player.playing) TC.player.restartHere();
    TC.refresh();
  };
  /** Look for MIDI outputs (the browser asks once whether Tactus may use MIDI). */
  A.findMidiOutputs = function () {
    return TC.midiOut.init().then((ok) => {
      if (!ok) TC.ui.hint(tr('MIDI is not available (Chrome / Edge, and allow it when the browser asks).'));
      else if (!TC.midiOut.outputs().length) TC.ui.hint(tr('No MIDI output found - is the virtual MIDI cable (e.g. loopMIDI) running?'));
      TC.refresh();
      return ok;
    });
  };
  /** (older menus) '?' looks for outputs; an output name: the track being written plays there. */
  A.setMidiOut = (value) => (value === '?' ? A.findMidiOutputs() : A.setTrackMidiOut(value));
  /**
   * Output of a track (playback list): value "trackId|output" - '' = Tactus' sounds, '?' = look for outputs.
   * One VST plays one instrument, so every track has its own.
   */
  A.setOutputOf = function (value) {
    const v = String(value), k = v.indexOf('|'), t = S.doc.tracks.find((x) => x.id === v.slice(0, k));
    if (!t) return;
    A.setTrackMidiOut(v.slice(k + 1), t);
  };
  /** ▶ at "Plays on": one note to the output of the track being written now - and what the browser says about the port. */
  A.testTrackOut = function () {
    const t = TC.curTrack();
    TC.midiOut.init().then(() => {
      const r = TC.midiOut.test(t);
      if (!r) return TC.ui.hint(tr('"{name}" is not connected - is loopMIDI running? A port made while the browser was open: close the browser completely and open it again.', { name: t.midiOut }));
      TC.ui.hint(tr('Test note {note} on channel {ch} sent to "{name}" (port: {state}, {connection}). Nothing heard: does the VST listen to this port? A port made while the browser was open: close the browser completely and open it again.', r));
    });
  };
  /** Toolbar / playback panel: MIDI off for a moment (every track with Tactus' sounds) and on again. */
  A.toggleSoundOut = function () {
    if (!TC.midiOut.chosen()) return TC.ui.hint(tr('No track plays through MIDI: choose it at the track - "Plays on".'));
    if (TC.player.playing) TC.player.stop(true);
    S.settings.midiOff = !S.settings.midiOff;
    TC.saveSettings();
    if (!S.settings.midiOff) {
      TC.midiOut.init().then(() => {
        if (TC.midiOut.missing()) TC.ui.hint(tr('No MIDI output found - is the virtual MIDI cable (e.g. loopMIDI) running?'));
        TC.refresh();
      });
    }
    TC.refresh();
  };
  /** The view follows the playback cursor (off: it stays, to change notes while listening). */
  A.toggleFollowPlay = function () {
    S.settings.followPlay = S.settings.followPlay === false;
    TC.saveSettings();
    TC.refresh();
    TC.ui.hint(tr(S.settings.followPlay ? 'The view follows the playback' : 'The view stays where it is while playing'));
  };
  /** How the view follows: 'jump' or 'smooth' (a setting of this browser). */
  A.setFollowMode = function (m) {
    if (!['jump', 'smooth'].includes(m)) return;
    S.settings.followMode = m;
    S.settings.followPlay = true;
    TC.saveSettings();
    TC.refresh();
  };
  A.toggleCountIn = () => toggleSetting('countIn');
  A.toggleLoop = function () {
    toggleSetting('loop');
    if (TC.player.playing) TC.player.restartHere();
  };
  // (stage view in timer mode: Space starts / stops the timer that turns the pages)
  A.togglePlay = () => (A.isPerforming && A.isPerforming() && S.settings.turnMode === 'timer' ? A.toggleTimer() : TC.player.toggle());
  A.stop = () => TC.player.stop();
  /** Keep the screen on: 'play' | 'always' | 'off' (a setting of this browser). */
  A.setWake = function (m) {
    S.settings.wake = ['play', 'always', 'off'].includes(m) ? m : 'play';
    TC.saveSettings();
    TC.refresh();
  };
  /** Loudness of the click (metronome, count-in), 0 … 2. */
  A.setClickVol = function (v) {
    S.settings.clickVol = TC.clamp(Number(v) || 0, 0, 2);
    TC.saveSettings();
    const c = !TC.player.playing && TC.audio.context();
    if (c) TC.audio.click(c.currentTime + 0.03, 2); // (hear it)
  };
  A.setVolume = function (v) {
    S.settings.volume = TC.clamp(Number(v), 0, 1);
    TC.audio.setVolume(S.settings.volume);
    TC.saveSettings();
  };

  A.toggleTheme = function () {
    const order = ['auto', 'light', 'dark'];
    S.settings.theme = order[(order.indexOf(S.settings.theme) + 1) % 3];
    TC.saveSettings();
    TC.applyTheme();
  };
  A.toggleLang = function () {
    TC.setLang(S.settings.lang === 'de' ? 'en' : 'de');
  };
  /** Endless view (all bars in one row) or page view (A4 pages, as printed). */
  A.layout = function (mode) {
    mode = mode === 'page' ? 'page' : 'endless';
    if (S.settings.layout === mode) return;
    S.settings.layout = mode;
    TC.saveSettings();
    const v = S.doc.view;
    if (mode === 'page') {
      // the whole width of a page in view
      const w = document.getElementById('viewport').clientWidth;
      v.zoom = TC.clamp((w - 40) / TC.render.PAGE_W, 0.3, TC.DEFAULT_ZOOM);
    } else {
      v.zoom = TC.DEFAULT_ZOOM;
    }
    TC.render.draw();
    A.home();
    TC.refresh();
  };
  A.toggleLayout = () => A.layout(S.settings.layout === 'page' ? 'endless' : 'page');

  // ---- Pages: turning, stage view, page turning by MIDI (js/remote.js) -----------------------------

  const performing = () => document.body.classList.contains('perform');
  /** The page shown (page view): the one at the top of the viewport. */
  A.currentPage = function () {
    const L = TC.render.layout;
    if (!L || !L.page || !L.pages.length) return 0;
    const v = S.doc.view, top = -v.y / v.zoom + TC.render.PAGE_H / 3;
    let k = 0;
    L.pages.forEach((p, i) => { if (p.y <= top) k = i; });
    return k;
  };
  /** Show page k (0 = first) from its top; the view switches to the page view. */
  A.gotoPage = function (k) {
    if (!TC.render.isPage()) A.layout('page');
    const L = TC.render.layout;
    if (!L || !L.pages.length) return;
    k = TC.clamp(Math.round(k) || 0, 0, L.pages.length - 1);
    const vp = document.getElementById('viewport'), v = S.doc.view;
    const w = vp.clientWidth, h = vp.clientHeight, pw = TC.render.PAGE_W * v.zoom, ph = TC.render.PAGE_H * v.zoom;
    v.x = pw <= w ? (w - pw) / 2 : Math.min(0, Math.max(w - pw, v.x));
    v.y = -L.pages[k].y * v.zoom + (performing() && ph <= h ? (h - ph) / 2 : 8);
    TC.render.applyView();
    TC.ui.status(tr('Page {k} / {n}', { k: k + 1, n: L.pages.length }));
    showPerformBar(k, L.pages.length);
  };
  /** The next page (d = 1) or the one before (d = -1). */
  A.turnPage = function (d) {
    A.gotoPage(A.currentPage() + (d < 0 ? -1 : 1));
    // turned by hand while the timer runs: it goes on from there (js/pacer.js); stopped: a part chosen before is forgotten
    if (TC.pacer && TC.pacer.running()) TC.pacer.jumpTo(A.currentPage());
    else if (TC.pacer) TC.pacer.cue(null);
  };
  A.nextPage = () => A.turnPage(1);
  A.prevPage = () => A.turnPage(-1);
  const timerMode = () => S.settings.turnMode === 'timer';
  /** Timer mode (stage view): start / stop the timer that turns the pages (js/pacer.js). */
  A.toggleTimer = function () {
    if (!performing()) return;
    TC.pacer.toggle();
  };
  A.refreshPerformBar = function () {
    const L = TC.render.layout;
    if (performing() && L && L.pages) showPerformBar(A.currentPage(), L.pages.length);
  };

  /** The stage view's own bar: page n / m, turning, leaving. */
  function showPerformBar(k, n) {
    let bar = document.getElementById('perform-bar');
    if (!performing()) {
      if (bar) bar.remove();
      return;
    }
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'perform-bar';
      bar.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-p]');
        if (b) A[b.dataset.p](b);
      });
      document.body.appendChild(bar);
    }
    const midi = !timerMode() && TC.remote && S.settings.remoteIn ? (TC.remote.active() ? ' · MIDI' : ' · MIDI ⚠') : '';
    const on = timerMode() && TC.pacer && TC.pacer.running();
    const timer = timerMode() ? `<button type="button" data-p="toggleTimer"${on ? ' class="on"' : ''} title="${esc(tr(on ? 'Stop the timer (Space)' : 'Start the timer on this page (Space)'))}">${on ? '■' : '▶'}</button>` : '';
    bar.innerHTML = timer + `<button type="button" data-p="prevPage" title="${esc(tr('Page before'))}">‹</button>` +
      `<span>${k + 1} / ${n}${midi}</span><button type="button" data-p="nextPage" title="${esc(tr('Next page'))}">›</button>` +
      (A.sections().length ? `<button type="button" data-p="sectionMenu" title="${esc(tr('Jump to a part (Intro, Verse, Chorus …)'))}">≡</button>` : '') +
      // the click: essential on stage - on / off, loudness, count-in at one tap (lit while it clicks)
      `<button type="button" data-p="clickMenu"${S.settings.metronome ? ' class="on"' : ''} title="${esc(tr('Click: on / off, loudness, count-in'))}">♩</button>` +
      `<button type="button" data-p="togglePerform" title="${esc(tr('Leave the stage view (Esc)'))}">✕</button>`;
  }
  /** The whole page in the viewport (stage view). */
  function fitPage() {
    const vp = document.getElementById('viewport'), v = S.doc.view;
    v.zoom = TC.clamp(Math.min((vp.clientWidth - 8) / TC.render.PAGE_W, (vp.clientHeight - 8) / TC.render.PAGE_H), 0.15, 4);
  }
  /**
   * Stage view: only the pages, full screen, a whole page at a time (on a tablet: tap the right / left
   * third, or Page Down / Up, or MIDI from a player of backing tracks). Esc leaves it.
   */
  A.togglePerform = function () {
    const on = !performing();
    const k = TC.render.isPage() ? A.currentPage() : 0;
    document.body.classList.toggle('perform', on);
    if (on) {
      if (TC.player.playing) TC.player.stop();
      S.selection.clear();
      TC.selectBar(null);
      if (!TC.render.isPage()) A.layout('page');
      fitPage();
      TC.refresh();
      A.gotoPage(k);
      const el = document.documentElement;
      if (el.requestFullscreen && !document.fullscreenElement) el.requestFullscreen().catch(() => {});
      if (!timerMode() && TC.remote && S.settings.remoteIn) TC.remote.init();
    } else {
      if (TC.pacer) {
        TC.pacer.stop(true);
        TC.pacer.cue(null);
      }
      TC.panel.closePop();
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
      showPerformBar();
      TC.refresh();
    }
  };
  A.isPerforming = performing;
  if (typeof document !== 'undefined') {
    // the browser left full screen (Esc, back gesture): the stage view ends too
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && performing()) A.togglePerform(); });
    // a turned tablet: the whole page again
    window.addEventListener('resize', () => {
      if (!performing()) return;
      const k = A.currentPage();
      fitPage();
      TC.refresh();
      A.gotoPage(k);
    });
  }

  /** Page turning by MIDI: the input ('' = off). Asks the browser for MIDI first. */
  A.setRemoteIn = function (name) {
    S.settings.remoteIn = name || '';
    TC.saveSettings();
    if (TC.remote) TC.remote.init().then(() => { TC.remote.connect(); TC.refresh(); });
    TC.refresh();
  };
  /** Shows the MIDI inputs (asks the browser for MIDI). */
  A.remoteInit = function () {
    TC.remote.init().then((ok) => {
      if (!ok) TC.ui.hint(tr('MIDI is not available (Chrome / Edge, over https, MIDI allowed?)'));
      TC.refresh();
    });
  };
  A.setRemoteMode = function (m) {
    S.settings.remoteMode = m === 'step' ? 'step' : 'page';
    TC.saveSettings();
    TC.refresh();
  };
  A.setRemoteCh = function (v) {
    S.settings.remoteCh = v === 'all' || v === '' ? 'all' : TC.clamp(Number(v) - 1, 0, 15);
    TC.saveSettings();
    TC.refresh();
  };
  /** Turning pages automatically: 'midi' (a player of backing tracks sends it) or 'timer' (to practise, js/pacer.js). */
  A.setTurnMode = function (m) {
    S.settings.turnMode = m === 'timer' ? 'timer' : 'midi';
    TC.saveSettings();
    if (TC.pacer && m !== 'timer') TC.pacer.stop(true);
    if (performing() && m !== 'timer' && TC.remote && S.settings.remoteIn) TC.remote.init();
    A.refreshPerformBar();
    TC.refresh();
  };
  /** ♩ in the stage bar: click on / off, loudness, count-in (the same as for ▶; js/panel.js). */
  A.clickMenu = (el) => TC.panel.togglePop('stage', el && el.getBoundingClientRect ? el : document.querySelector('#perform-bar [data-p="clickMenu"]'));
  /** ▾ at ▶ in the toolbar: playing & practising - click, count-in, loop, following, parts. */
  A.practiceMenu = () => TC.panel.togglePop('play', document.getElementById('practice-btn'));
  A.toggleTimerCursor = function () {
    S.settings.timerCursor = S.settings.timerCursor === false;
    if (!S.settings.timerCursor) TC.render.drawCursor(null);
    TC.saveSettings();
    TC.refresh();
  };
  A.learnNext = () => TC.remote.learn('next');
  A.learnPrev = () => TC.remote.learn('prev');
  A.setTurnLead = function (v) {
    S.settings.turnLead = TC.clamp(Number(v) || 0, 0, 4);
    TC.saveSettings();
    TC.refresh();
  };
  /**
   * The page turning MIDI file: a note when a new page comes while playing (note n = page n), `turnLead`
   * bars before, on channel 16; with tempo, time signatures and the repeats written out like the MIDI
   * export - put next to the backing tracks (Cubase → player), Tactus turns the pages when it hears it.
   */
  A.exportPageTurns = function () {
    const pageOf = TC.render.pagesOfBars();
    const n = Math.max(0, ...pageOf) + 1;
    const name = tr('Page turns');
    const res = TC.midi.build(S.doc, null, { tracks: [], name, pageTurns: { pageOf, lead: S.settings.turnLead === undefined ? 1 : S.settings.turnLead, ch: 15 } });
    const file = `${baseName()} – ${cleanName(name)}.mid`;
    download(res.bytes, file);
    TC.ui.hint(tr('Page turning MIDI exported ({n} pages): {file}', { n, file }));
  };

  /**
   * MusicXML (js/musicxml.js) for Guitar Pro, MuseScore, Sibelius, Dorico: every track a part, as drawn
   * (values, triplets, beams, noteheads, ghost notes, accents, flams, rolls, repeats, endings, jumps).
   */
  A.exportMusicXml = function () {
    const xml = TC.musicxml.build(S.doc, { date: today() });
    const file = baseName() + '.musicxml';
    download(new TextEncoder().encode(xml), file, 'application/vnd.recordare.musicxml+xml');
    TC.ui.hint(tr('MusicXML exported: {file}', { file }));
  };
  const today = () => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
  /**
   * MusicXML for Guitar Pro: its import takes no D.S. / D.C. / Fine and no "al Coda" (MusicXML cannot say
   * "al Coda", Guitar Pro does not guess it) - so the repeats and jumps are written out: every bar in the
   * order it is played (TC.score.unfold on a copy), and Guitar Pro plays it right. The score stays as it is.
   */
  A.exportMusicXmlGp = function () {
    const copy = TC.normalizeDoc(TC.clone(S.doc));
    const n = TC.score.unfold(copy);
    const xml = TC.musicxml.build(copy, { date: today() });
    const file = baseName() + ' (Guitar Pro).musicxml';
    download(new TextEncoder().encode(xml), file, 'application/vnd.recordare.musicxml+xml');
    TC.ui.hint(tr('MusicXML for Guitar Pro exported ({n} bars, repeats and jumps written out): {file}', { n, file }));
  };

  /** PDF / print: the page view on A4 (the browser's print dialog: "Save as PDF"). */
  A.print = function () {
    if (TC.player.playing) TC.player.stop();
    TC.render.print();
  };

  // ---- Chord symbols (for all tracks; js/pitch.js, model.js SC.setChord) -------------------------

  const de = () => TC.getLang() === 'de';
  /** Where the next chord goes in bar i: the place chosen in the panel (a beat of the bar), else the bar start. */
  const chordGrid = () => TC.gridTicks(S.input); // (the places follow the note value of the panel)
  /** The first selected note in bar i (its place: where a chord / way of playing / … goes), or null. */
  const selKey = () => [...S.selection].join();
  A.slotNote = function (i) {
    let best = null;
    for (const id of S.selection) {
      const h = TC.score.findNote(S.doc, id);
      if (h && h.bar === i && (!best || h.ev.tick < best.ev.tick)) best = h;
    }
    return best;
  };
  /**
   * The notes of a chord (Wunsch 2026-12-01): every note starting on the same beat as note id, in its staff (a piano: its
   * hand; every voice - hi-hat, snare and kick of a drum staff too). [ids] (empty: no such note).
   */
  A.chordOf = function (id) {
    const h = TC.score.findNote(S.doc, id);
    if (!h) return [];
    const out = [];
    ((h.track.bars[h.bar] && h.track.bars[h.bar].voices) || []).forEach((v) => v.forEach((ev) => { if (ev.tick === h.ev.tick) ev.notes.forEach((n) => out.push(n.id)); }));
    return out;
  };
  /** Select the chord of note id (Alt + click, the note's menu); add: to the selection. */
  A.selectChordOf = function (id, add) {
    const ids = A.chordOf(id), h = TC.score.findNote(S.doc, id);
    if (!ids.length) return;
    S.selection = add ? new Set([...S.selection, ...ids]) : new Set(ids);
    S.dynSel = null;
    S.ksSel = null;
    S.chordSel = null;
    TC.selectBar(h.bar);
    TC.refresh();
    TC.ui.status(tr('Chord: {n} notes selected', { n: ids.length }) + (add ? ' · ' + tr('{n} note(s) selected', { n: S.selection.size }) : ''));
  };
  /** The places of bar i to choose (panel: chords, way of playing): the beats of the note value, the chords - and the selected note's. */
  A.slots = function (i) {
    const list = TC.score.chordSlots(S.doc, i, chordGrid()), n = A.slotNote(i);
    return n && !list.includes(n.ev.tick) ? list.concat(n.ev.tick).sort((a, b) => a - b) : list;
  };
  /**
   * The place chosen in bar i: a note just selected - its place (Rückmeldung 2026-12-01: a chord / a way of playing goes
   * right there); a place tapped in the panel since - that one; else the start of the bar.
   */
  A.slotOf = function (i) {
    const n = A.slotNote(i);
    if (n && S.chordSlotFor !== selKey()) return n.ev.tick;
    return A.slots(i).includes(S.chordSlot) ? S.chordSlot : 0;
  };
  const chordTick = (i) => A.slotOf(i);
  const chordHint = (i, t) => {
    const x = TC.score.chordsIn(S.doc, i).find((c) => c.t === t);
    const where = tr('Bar {n}', { n: i + 1 }) + (t ? ', ' + TC.rhythm.countLabel(t, S.doc.bars[i].ts) : '');
    TC.ui.hint(x ? `${where}: ${TC.pitch.chordName(x.ch, de())}` : `${where}: ${tr('no chord')}`);
  };
  // ---- Dynamics (ppp … fff, hairpins) --------------------------------------------------------------------------------
  // Where they go: the selected notes of the track being written are the help to find the place - a level at the first
  // of them, a hairpin from the first up to the last (its start, or its end: the switch). They stay at that place in
  // the bar (not tied to the note). A sign or hairpin tapped in the score is selected (S.dynSel) and changed in the panel.

  /** The tracks a dynamic goes into: the one being written (a piano: both hands) - or all of them (panel switch). */
  const dynTracks = () => (S.dynAll ? S.doc.tracks.slice() : TC.score.handsOf(S.doc, TC.curTrack()));
  /** The events of a track as [{ bar, t, abs, end }] (every voice; end within its bar). */
  const dynEvs = (track) => {
    const at = TC.score.tickOf(S.doc), out = [];
    track.bars.forEach((b, bi) => {
      const L = TC.barTicks(S.doc.bars[bi].ts);
      b.voices.forEach((v) => v.forEach((ev) => { if (ev.tick < L) out.push({ bar: bi, t: ev.tick, abs: at(bi, ev.tick), end: at(bi, Math.min(L, ev.tick + ev.dur)) }); }));
    });
    return out;
  };
  /**
   * Where a dynamic goes now: { bar, t, abs, toStart, toEnd, one } from the selected notes of the track being written
   * (first one: the place; last one: its start / end, where a hairpin can go) - or, no note selected, the start of the
   * selected bar ({ bare: true }); null: nothing chosen.
   */
  A.dynPlace = function () {
    const tk = TC.curTrack(), at = TC.score.tickOf(S.doc), list = [];
    for (const id of S.selection) {
      const h = TC.score.findNote(S.doc, id);
      if (!h || !TC.score.handsOf(S.doc, tk).includes(h.track)) continue;
      const L = TC.barTicks(S.doc.bars[h.bar].ts), abs = at(h.bar, h.ev.tick);
      list.push({ bar: h.bar, t: h.ev.tick, abs, end: at(h.bar, Math.min(L, h.ev.tick + h.ev.dur)) });
    }
    if (!list.length) return S.selBar === null ? null : { bar: S.selBar, t: 0, abs: at(S.selBar, 0), bare: true };
    list.sort((a, b) => a.abs - b.abs || a.end - b.end);
    const a = list[0], z = list[list.length - 1];
    return { bar: a.bar, t: a.t, abs: a.abs, toStart: z.abs, toEnd: Math.max(z.end, a.end), one: z.abs === a.abs };
  };

  /** The sign or hairpin selected in the score: { track, bar, t, d (the entry), w (a hairpin?) } - or null (gone). */
  A.dynSelected = function () {
    const s = !S.selection.size && S.dynSel, tk = s && S.doc.tracks.find((x) => x.id === s.track); // (notes selected: they count)
    const d = tk && TC.score.dynIn(tk, s.bar).find((x) => x.t === s.t && (s.w ? x.w : x.v));
    return d ? { track: tk, bar: s.bar, t: s.t, d, w: !!s.w } : null;
  };
  /** Select a sign ('v') or hairpin ('w') of the score (tapped there); the notes are deselected. */
  A.selectDyn = function (trackId, bar, t, kind) {
    const tk = S.doc.tracks.find((x) => x.id === trackId);
    if (!tk) return;
    if (tk !== TC.curTrack() && !tk.lh) A.selectTrack(tk.id);
    S.selection.clear();
    TC.selectBar(bar);
    S.dynSel = { track: tk.id, bar, t, w: kind === 'w' };
    S.ksSel = null;
    S.chordSel = null;
    S.wedgeDraft = null;
    TC.refresh();
  };
  /** The tracks a change of the selected sign / hairpin goes into: its own (a piano: both hands), or all (panel switch). */
  const selTracks = (sel) => (S.dynAll ? S.doc.tracks.slice() : TC.score.handsOf(S.doc, TC.curTrack()).includes(sel.track) ? TC.score.handsOf(S.doc, TC.curTrack()) : [sel.track]);

  /** A level (ppp … fff): the selected sign becomes it - else at the place (first selected note); the same once more: it goes. */
  A.setDyn = function (v) {
    if (!TC.score.DYN_LEVELS.includes(v)) return;
    const sel = A.dynSelected();
    if (sel && !sel.w) {
      if (sel.d.v === v) return;
      selTracks(sel).forEach((tk) => TC.score.setDyn(S.doc, tk, sel.bar, sel.t, { v }));
      TC.commit();
      return TC.ui.hint(tr('{v} from here on - the notes stay as written', { v }));
    }
    const p = A.dynPlace();
    if (!p) return TC.ui.hint(tr('Tap a note first: the sign goes there'));
    const cur = TC.score.dynIn(TC.curTrack(), p.bar).find((d) => d.t === p.t && d.v), off = cur && cur.v === v;
    let n = 0;
    dynTracks().forEach((tk) => { if (TC.score.setDyn(S.doc, tk, p.bar, p.t, { v: off ? null : v })) n++; });
    if (!n) return;
    TC.commit();
    TC.ui.hint(off ? tr('Dynamic removed') : tr('{v} from here on - the notes stay as written', { v }));
  };

  /**
   * The hairpin being set up in the panel ("pp < ff"): { bar, t, from, to, toEnd, end } - from the first selected note
   * to the last one: at its start, or (toEnd, the switch; one note: always) at its end. from: the level sounding there
   * (unless chosen), to: two steps on (louder; from ff on: softer). null: no notes selected.
   */
  A.wedgeDraft = function () {
    const SC = TC.score, L = SC.DYN_LEVELS, p = A.dynPlace();
    if (!p || p.bare) return null;
    const d = S.wedgeDraft, mine = d && d.abs === p.abs ? d : {};
    const from = mine.from || L[SC.levelAt(S.doc, TC.curTrack(), p.bar, p.t)], fi = L.indexOf(from);
    const to = mine.to || L[fi >= L.length - 2 ? fi - 2 : fi + 2];
    const toEnd = p.one || !!mine.toEnd;
    return { bar: p.bar, t: p.t, abs: p.abs, from, to, toEnd, one: p.one, end: toEnd ? p.toEnd : p.toStart };
  };
  const draftSet = (k, v) => {
    S.wedgeDraft = Object.assign(A.wedgeDraft() || {}, { [k]: v });
    TC.refresh();
  };
  /**
   * The note a hairpin ends at (its start or its end) - for the switch: { atEnd, other } (other: the end, if it ends at
   * the start of the note, or the start, if it ends at its end), or null (no note there).
   */
  const wedgeTarget = (track, end) => {
    const evs = dynEvs(track), s = evs.find((e) => e.abs === end && e.end > end);
    if (s) return { atEnd: false, other: s.end };
    const e = evs.find((x) => x.end === end && x.abs < end);
    return e ? { atEnd: true, other: e.abs } : null;
  };
  A.wedgeTargetOf = (sel) => wedgeTarget(sel.track, TC.score.absTick(S.doc, sel.bar, sel.t) + sel.d.len);
  /** Change the selected hairpin: { from, to, len } (from: the level written at its start). */
  const editWedge = (sel, what) => {
    selTracks(sel).forEach((tk) => {
      const d = TC.score.dynIn(tk, sel.bar).find((x) => x.t === sel.t && x.w);
      if (what.from) TC.score.setDyn(S.doc, tk, sel.bar, sel.t, { v: what.from });
      if (!d) return;
      const to = what.to || d.to, len = what.len || d.len;
      const up = TC.score.DYN_LEVELS.indexOf(to) > TC.score.levelAt(S.doc, tk, sel.bar, sel.t);
      TC.score.setDyn(S.doc, tk, sel.bar, sel.t, Object.assign({ w: to ? (up ? 'cresc' : 'dim') : d.w, len }, to ? { to } : {}));
    });
    TC.commit();
  };
  A.setWedgeFrom = (v) => {
    if (!TC.score.DYN_LEVELS.includes(v)) return;
    const sel = A.dynSelected();
    if (sel && sel.w) return editWedge(sel, { from: v });
    draftSet('from', v);
  };
  A.setWedgeTo = (v) => {
    if (!TC.score.DYN_LEVELS.includes(v)) return;
    const sel = A.dynSelected();
    if (sel && sel.w) return editWedge(sel, { to: v });
    draftSet('to', v);
  };
  /** The switch: the hairpin goes up to the start (false) or the end (true) of its target note. */
  A.setWedgeToEnd = (on) => {
    on = on === true || on === 'true' || on === '1' || on === 1;
    const sel = A.dynSelected();
    if (sel && sel.w) {
      const g = A.wedgeTargetOf(sel), a = TC.score.absTick(S.doc, sel.bar, sel.t);
      if (g && g.atEnd !== on && g.other > a) editWedge(sel, { len: g.other - a });
      return;
    }
    draftSet('toEnd', on);
  };
  /** Set the hairpin of the panel: its start level at the first selected note, the hairpin up to the last, its end level. */
  A.makeWedge = function () {
    const d = A.wedgeDraft();
    if (!d) return TC.ui.hint(tr('Select the notes of the hairpin first: the first one, then (Shift) the target note'));
    const L = TC.score.DYN_LEVELS, a = L.indexOf(d.from), b = L.indexOf(d.to);
    if (a === b) return TC.ui.hint(tr('From and to are the same level - choose a louder or softer one'));
    const len = d.end - d.abs;
    if (len <= 0) return;
    dynTracks().forEach((tk) => {
      // (its start level only when it is not the one sounding there anyway - a hairpin goes on from the level before it)
      if (L[TC.score.levelAt(S.doc, tk, d.bar, d.t)] !== d.from) TC.score.setDyn(S.doc, tk, d.bar, d.t, { v: d.from });
      TC.score.setDyn(S.doc, tk, d.bar, d.t, { w: b > a ? 'cresc' : 'dim', len, to: d.to });
    });
    S.wedgeDraft = null;
    S.dynSel = { track: TC.curTrack().id, bar: d.bar, t: d.t, w: true };
    S.selection.clear();
    TC.commit();
    TC.ui.hint(d.from + ' ' + (b > a ? '<' : '>') + ' ' + d.to + ' – ' + tr('tap it in the score: change it, drag its ends'));
  };
  /**
   * The next sign written after a place of a track (not one a hairpin reaches by itself): { abs, lvl } or null - where
   * "Hairpin to the next sign" goes.
   */
  const nextSign = (track, abs) => TC.score.dynEvents(S.doc, track).marks.find((m) => !m.implied && m.abs > abs) || null;
  /** The start of a hairpin to the next sign: the selected sign, else the place (first selected note); { bar, t, abs, track } or null. */
  const wedgeStart = () => {
    const sel = A.dynSelected();
    if (sel && !sel.w) return { bar: sel.bar, t: sel.t, abs: TC.score.absTick(S.doc, sel.bar, sel.t), track: sel.track, sel };
    const p = A.dynPlace();
    return p && !p.bare ? { bar: p.bar, t: p.t, abs: p.abs, track: TC.curTrack() } : null;
  };
  /** The sign a hairpin to the next sign would reach from here (for the panel / menu: its level), or null. */
  A.nextSignFrom = () => { const s = wedgeStart(); return s ? nextSign(s.track, s.abs) : null; };
  /**
   * Hairpin to the next sign (Rückmeldung 2026-12-01): from the selected sign (or the selected note) up to the next sign
   * of the track - louder or softer, as the two levels say (p … f: <, f … p: >). One undo step; then selected (its
   * round handles drag its ends).
   */
  A.wedgeToNext = function () {
    const SC = TC.score, L = SC.DYN_LEVELS, s = wedgeStart();
    if (!s) return TC.ui.hint(tr('Tap a dynamics sign (or a note) first: the hairpin starts there'));
    const next = nextSign(s.track, s.abs);
    if (!next) return TC.ui.hint(tr('No sign after this one - set the level the hairpin goes to first (e.g. f)'));
    const from = SC.levelAt(S.doc, s.track, s.bar, s.t);
    if (from === next.lvl) return TC.ui.hint(tr('The next sign is the same level ({v}) - no hairpin', { v: L[from] }));
    const w = next.lvl > from ? 'cresc' : 'dim', len = next.abs - s.abs;
    const tracks = s.sel ? selTracks(s.sel) : dynTracks();
    tracks.forEach((tk) => TC.score.setDyn(S.doc, tk, s.bar, s.t, { w, len }));
    S.wedgeDraft = null;
    S.dynSel = { track: s.track.id, bar: s.bar, t: s.t, w: true };
    S.selection.clear();
    TC.commit();
    TC.ui.hint(L[from] + ' ' + (w === 'cresc' ? '<' : '>') + ' ' + L[next.lvl] + ' – ' + tr('tap it in the score: change it, drag its ends'));
  };
  /**
   * The menu of what is selected in the score (held and released, as a note's menu; right click): a dynamics sign - its
   * levels, a hairpin to the next sign, remove; a hairpin - the level it goes to, remove; a way of playing - the others of
   * its kind / group instead of it, remove.
   */
  A.dynMenu = function (x, y) {
    const sel = A.dynSelected(), SC = TC.score, L = SC.DYN_LEVELS;
    if (sel && !sel.w) {
      const next = A.nextSignFrom();
      return TC.menu.open([
        { label: next ? tr('Hairpin to the next sign ({a} → {b})', { a: sel.d.v, b: L[next.lvl] }) : tr('Hairpin to the next sign'), raw: true, action: A.wedgeToNext, disabled: !next || L.indexOf(sel.d.v) === next.lvl },
        '-',
      ].concat(L.map((v) => ({ label: v, raw: true, checked: sel.d.v === v, action: () => A.setDyn(v) })), ['-', { label: 'Remove', action: () => A.clearDyn('v') }]), x, y);
    }
    if (sel && sel.w) {
      // (the level it goes to)
      const w = SC.dynEvents(S.doc, sel.track).wedges.find((z) => z.bar === sel.bar && z.t === sel.t);
      const to = sel.d.to || (w ? L[w.to] : L[SC.levelAt(S.doc, sel.track, sel.bar, sel.t)]), sg = sel.d.w === 'cresc' ? '< ' : '> ';
      return TC.menu.open(L.map((v) => ({ label: sg + v, raw: true, checked: to === v, action: () => A.setWedgeTo(v) })).concat(['-', { label: 'Remove', action: () => A.clearDyn('w') }]), x, y);
    }
    const cs = A.chordSelected();
    if (cs) return TC.menu.open(chordSymItems(cs), x, y);
    const ks = A.ksSelected();
    if (!ks) return;
    const KS = TC.ksw, same = KS.scoreKeys(ks.track).filter((o) => o.kind === ks.key.kind && (o.kind !== 'art' || (o.group || '') === (ks.key.group || '')));
    TC.menu.open(same.map((o) => ({ label: tr(o.name), raw: true, checked: o.id === ks.m.k, action: () => A.replaceKs(o.id) }))
      .concat(same.length > 1 ? ['-'] : [], [{ label: 'Remove', action: A.removeKs }]), x, y);
  };

  // ---- A way of playing tapped in the score (as a note: tapped it is selected, tapped again it goes, held: its menu) -------
  /** The way of playing selected in the score: { track, bar, t, m (the mark), key } - or null (gone, or notes selected). */
  A.ksSelected = function () {
    const s = !S.selection.size && S.ksSel, tk = s && TC.ksw && S.doc.tracks.find((x) => x.id === s.track);
    const m = tk && ((tk.bars[s.bar] && tk.bars[s.bar].ks) || []).find((x) => x.t === s.t && x.k === s.k);
    const key = m && TC.ksw.keyOf(tk, m.k);
    return key ? { track: tk, bar: s.bar, t: s.t, m, key } : null;
  };
  /** Select the way of playing k at (bar, t) of track trackId - the panel's "Way of playing" shows that place. */
  A.selectKs = function (trackId, bar, t, k) {
    const tk = S.doc.tracks.find((x) => x.id === trackId);
    if (!tk) return;
    if (tk !== TC.curTrack()) A.selectTrack(tk.id);
    S.selection.clear();
    S.dynSel = null;
    TC.selectBar(bar);
    S.chordSlot = t;
    S.chordSlotFor = selKey();
    S.chordSel = null;
    S.ksSel = { track: tk.id, bar, t, k };
    TC.refresh();
  };
  /**
   * Remove the selected way of playing. A line's start taken away (P.M. - - -┘): the mark that ended it goes too when it
   * only says "as before" (the group's own way - let ring - with none of the group before it, or that one too).
   */
  A.removeKs = function () {
    const sel = A.ksSelected();
    if (!sel) return;
    const t = sel.track, k = sel.key, at = TC.score.tickOf(S.doc), abs = at(sel.bar, sel.t), bar = t.bars[sel.bar];
    bar.ks = bar.ks.filter((x) => x !== sel.m);
    if (!bar.ks.length) delete bar.ks;
    const def = k.kind === 'art' && !k.def ? ksDefault(t, k.group || '') : null;
    if (def) {
      const list = [];
      t.bars.forEach((b, bi) => ((b && b.ks) || []).forEach((m) => {
        const o = TC.ksw.keyOf(t, m.k);
        if (o && o.kind === 'art' && (o.group || '') === (k.group || '')) list.push({ abs: at(bi, m.t), m, b, id: o.id });
      }));
      list.sort((a, b) => a.abs - b.abs);
      const before = list.filter((x) => x.abs < abs).pop(), after = list.find((x) => x.abs > abs);
      if (after && after.id === def.id && (!before || before.id === def.id)) {
        after.b.ks = after.b.ks.filter((x) => x !== after.m);
        if (!after.b.ks.length) delete after.b.ks;
      }
    }
    S.ksSel = null;
    TC.commit();
    TC.ui.hint(tr('{name} removed', { name: tr(k.name) }));
  };
  /** The selected way of playing becomes way id (of its kind / group) - at the same place, still selected. */
  A.replaceKs = function (id) {
    const sel = A.ksSelected();
    if (!sel || sel.m.k === id || !ksPut(sel.track, id, TC.score.tickOf(S.doc)(sel.bar, sel.t))) return;
    S.ksSel = { track: sel.track.id, bar: sel.bar, t: sel.t, k: id };
    TC.commit();
    TC.ui.hint(tr('{name} from here on', { name: tr(TC.ksw.keyOf(sel.track, id).name) }));
  };
  /**
   * A handle of the selected sign / hairpin dragged to the place `abs` (js/interaction.js): 'v' the sign moves there,
   * 's' the hairpin starts there (its end stays; a level written at its start goes along), 'e' it ends there.
   */
  A.moveDynSel = function (which, abs) {
    const sel = A.dynSelected(), SC = TC.score;
    if (!sel) return;
    const a = SC.absTick(S.doc, sel.bar, sel.t), tracks = selTracks(sel);
    if (which === 'e') {
      if (!sel.w || abs <= a || abs === a + sel.d.len) return;
      editWedge(sel, { len: abs - a });
      return TC.ui.hint(tr('The hairpin ends {where}', { where: placeText(SC.atAbs(S.doc, abs - 1), true) }));
    }
    const q = SC.atAbs(S.doc, abs);
    if (!q || abs === a || (sel.w && abs >= a + sel.d.len)) return;
    const kind = sel.w ? 'w' : 'v';
    if (tracks.some((tk) => SC.dynIn(tk, q.bar).some((x) => x.t === q.tick && x[kind]))) {
      TC.refresh();
      return TC.ui.hint(tr(sel.w ? 'Another hairpin starts there already' : 'Another sign stands there already'));
    }
    tracks.forEach((tk) => {
      const here = SC.dynIn(tk, sel.bar), lv = here.find((x) => x.t === sel.t && x.v), w = here.find((x) => x.t === sel.t && x.w);
      if (!sel.w) {
        if (!lv) return;
        SC.setDyn(S.doc, tk, sel.bar, sel.t, { v: null });
        SC.setDyn(S.doc, tk, q.bar, q.tick, { v: lv.v });
        return;
      }
      if (!w) return;
      const end = a + w.len;
      SC.setDyn(S.doc, tk, sel.bar, sel.t, { w: null });
      // (the level it starts from, written at its start: goes along - unless one stands there already)
      if (lv && !SC.dynIn(tk, q.bar).some((x) => x.t === q.tick && x.v)) {
        SC.setDyn(S.doc, tk, sel.bar, sel.t, { v: null });
        SC.setDyn(S.doc, tk, q.bar, q.tick, { v: lv.v });
      }
      SC.setDyn(S.doc, tk, q.bar, q.tick, Object.assign({ w: w.w, len: end - abs }, w.to ? { to: w.to } : {}));
    });
    S.dynSel = { track: sel.track.id, bar: q.bar, t: q.tick, w: sel.w };
    TC.commit();
    TC.ui.hint(tr(sel.w ? 'The hairpin starts {where}' : 'The sign stands {where}', { where: placeText(q, false) }));
  };
  /** "in bar 3 on 2+" / "at the end of bar 3" (end: q is the last tick before the place). */
  const placeText = (q, end) => {
    if (!q) return '';
    const h = S.doc.bars[q.bar], L = TC.barTicks(h.ts);
    if (end && q.tick + 1 >= L) return tr('at the end of bar {n}', { n: q.bar + 1 });
    const t = end ? q.tick + 1 : q.tick;
    return tr('in bar {n} on {beat}', { n: q.bar + 1, beat: TC.rhythm.countLabel(t, h.ts) });
  };
  // ---- Chords written like notes (js/interaction.js writeChord): a tap writes the chord of the chord symbols there
  /** What a tap writes in a melody track: '' a tone, 'n' a chord, 'd' a chord struck down ↓, 'u' up ↑. */
  A.setChordMode = function (v) {
    S.input.chordMode = ['n', 'd', 'u'].includes(v) ? v : '';
    TC.saveSettings();
    TC.refresh();
    if (S.input.chordMode) TC.ui.hint(tr('Tap: the chord of the chord symbols there - hold a chord and move down / up: its stroke ↓ / ↑'));
  };
  // ---- Keyswitches of a track's VST (js/keyswitch.js) ---------------------------------------------------------------
  /**
   * The keyswitch profile of the track being written: '' none, a template, or 'lib:<id>' an own profile (js/kswlib.js) -
   * a copy goes into the track. 'cur': the one the track has (from another computer) - nothing changes.
   */
  A.setTrackKsw = function (tpl) {
    const t = TC.curTrack();
    if (!t || t.kind !== 'pitched' || tpl === 'cur') return;
    if (!tpl) delete t.ksw;
    else {
      const lib = /^lib:/.test(tpl) && TC.kswLib;
      const p = lib ? TC.kswLib.toTrack(tpl.slice(4)) : TC.ksw.fromTemplate(tpl);
      if (!p) {
        if (lib) { TC.ui.hint(tr('The profile has no keys and no dynamics yet.')); TC.refresh(); }
        return;
      }
      t.ksw = p;
    }
    TC.commit();
    if (t.ksw) TC.ui.hint(tr('{name}: its ways of playing in the note panel; check the keys with ▶ (panel → Track → Sound).', { name: t.ksw.name }));
  };
  /** The own keyswitch profiles (make, change, Dropbox) - showing the one of the track being written. */
  A.openKswLib = function () {
    const t = TC.curTrack();
    TC.kswLib.open(t && t.ksw && t.ksw.lib);
  };
  /**
   * The keyswitches of the track being written (as corrected there) kept as an own profile: the one it came from is
   * replaced when the name stays, else a new one; the track uses it from now on.
   */
  A.saveKswPreset = function () {
    const t = TC.curTrack(), L = TC.kswLib;
    if (!t || !t.ksw || !L) return;
    L.load();
    const from = t.ksw.lib && L.byId(t.ksw.lib);
    const name = prompt(tr('Name of the keyswitch profile:'), from ? from.name : t.ksw.name);
    if (!name || !name.trim()) return;
    const same = L.list.find((p) => p.name === name.trim());
    if (same && !confirm(tr('Replace the keyswitch profile "{name}"?', { name: same.name }))) return;
    const p = L.fromTrack(t.ksw, name.trim());
    if (same) { p.id = same.id; L.list[L.list.indexOf(same)] = p; } else L.list.push(p);
    L.save();
    t.ksw = L.toTrack(p.id) || t.ksw;
    TC.commit();
    TC.ui.hint(tr('Kept as keyswitch profile "{name}" - choose it at any track', { name: p.name }));
  };
  /** How many semitones the notes are sent higher than they sound (the VST's play range: Iron +12, a bass +24 …). */
  A.setKswShift = function (v) {
    const t = TC.curTrack(), n = Number(v);
    if (!t || !t.ksw || !Number.isInteger(n) || Math.abs(n) > 36) return;
    t.ksw.noteShift = n;
    TC.commit();
  };
  /** The VST's lowest playable key ('C3'; '' none: above its highest keyswitch) - tones below go an octave up. */
  A.setKswLow = function (value) {
    const t = TC.curTrack(), name = String(value || '').trim().replace(/♯/g, '#').replace(/♭/g, 'b');
    if (!t || !t.ksw) return;
    if (name && TC.ksw.noteOf(name, t.ksw.c3) === null) { TC.ui.hint(tr('"{name}" is no key - e.g. F#2, Bb2, C1', { name })); TC.refresh(); return; }
    if (name) t.ksw.low = name.charAt(0).toUpperCase() + name.slice(1);
    else t.ksw.low = '';
    TC.commit();
  };
  /** Which MIDI note the VST calls C3 (60 or 48) - all its keys and its notes move along. */
  A.setKswC3 = function (v) {
    const t = TC.curTrack();
    if (!t || !t.ksw) return;
    t.ksw.c3 = Number(v) === 48 ? 48 : 60;
    TC.commit();
  };
  /** The key of one keyswitch of the profile (as the VST names it: 'F#2', 'Bb2'). value "id|name" */
  A.setKswNote = function (value) {
    const t = TC.curTrack(), v = String(value), k = v.indexOf('|');
    const key = t && t.ksw && t.ksw.keys.find((x) => x.id === v.slice(0, k));
    const name = v.slice(k + 1).trim().replace(/♯/g, '#').replace(/♭/g, 'b');
    if (!key) return;
    if (TC.ksw.noteOf(name, t.ksw.c3) === null) { TC.ui.hint(tr('"{name}" is no key - e.g. F#2, Bb2, C1', { name })); TC.refresh(); return; }
    key.note = name.charAt(0).toUpperCase() + name.slice(1);
    TC.commit();
  };
  /** ▶ a keyswitch of the track being written: its key now (the VST shows which way of playing it is). */
  A.testKsw = function (id) {
    const t = TC.curTrack(), k = TC.ksw.keyOf(t, id);
    if (!k || k.midi === null) return;
    TC.midiOut.init().then(() => {
      if (!TC.midiOut.trackActive(t)) return TC.ui.hint(tr('The track plays with Tactus sounds - choose its MIDI output ("Plays on") to hear the VST.'));
      TC.midiOut.note(k.midi, 0, 0.3, 0.8, null, t, true);
      TC.ui.hint(tr('{name}: {key} (MIDI {n}) sent', { name: tr(k.name), key: k.note, n: k.midi }));
    });
  };
  /** A keyswitch at the chosen place of the selected bar (a way of playing, a slide, a stop) - the same once more: it goes. */
  /** The way of playing a group starts from (let ring, legato off …) - what ends a line of the group; or null. */
  const ksDefault = (t, g) => TC.ksw.scoreKeys(t).find((x) => x.kind === 'art' && x.def && (x.group || '') === g) || null;
  /** Put keyswitch id at the absolute place abs of track t (replacing one of its kind there); false: outside the score. */
  const ksPut = (t, id, abs) => {
    const q = TC.score.atAbs(S.doc, abs), k = TC.ksw.keyOf(t, id);
    if (!q || !k || !t.bars[q.bar]) return false;
    const same = (m) => { const o = TC.ksw.keyOf(t, m.k); return o && o.kind === k.kind && (k.kind !== 'art' || (o.group || '') === (k.group || '')); };
    const bar = t.bars[q.bar];
    bar.ks = (bar.ks || []).filter((m) => m.t !== q.tick || !same(m)).concat([{ t: q.tick, k: id }]).sort((a, b) => a.t - b.t);
    return true;
  };
  /** Take the ways of playing of group g (kind 'art') from track t between the places lo and hi (lo included, hi not). */
  const ksClear = (t, g, lo, hi) => {
    const at = TC.score.tickOf(S.doc);
    t.bars.forEach((bar, bi) => {
      if (!bar.ks) return;
      bar.ks = bar.ks.filter((m) => { const o = TC.ksw.keyOf(t, m.k), x = at(bi, m.t); return !(o && o.kind === 'art' && (o.group || '') === g && x >= lo && x < hi); });
      if (!bar.ks.length) delete bar.ks;
    });
  };
  /** The selected notes of the track being written (its hands) as a stretch: { lo, hi } (start of the first, end of the last), or null (fewer than two places). */
  const selStretch = () => {
    const tk = TC.curTrack(), at = TC.score.tickOf(S.doc), list = [];
    for (const id of S.selection) {
      const h = TC.score.findNote(S.doc, id);
      if (!h || !TC.score.handsOf(S.doc, tk).includes(h.track)) continue;
      const L = TC.barTicks(S.doc.bars[h.bar].ts);
      list.push({ a: at(h.bar, h.ev.tick), e: at(h.bar, Math.min(L, h.ev.tick + h.ev.dur)) });
    }
    if (new Set(list.map((x) => x.a)).size < 2) return null;
    return { lo: Math.min(...list.map((x) => x.a)), hi: Math.max(...list.map((x) => x.e)) };
  };
  /**
   * Drag the start ('s') or the end ('e') of a way of playing's line (P.M. - - -┘ …; js/interaction.js): the line of group g
   * from a0 to e0 of track tid now starts / ends at abs - its mark moves; the end: the mark that ends it (let ring …) moves,
   * or is set (a line up to the end of the score); dragged to the end of the score: the line goes on to the end.
   */
  A.moveKsSpan = function (tid, g, which, a0, e0, abs) {
    const t = S.doc.tracks.find((x) => x.id === tid), SC = TC.score;
    if (!t || !TC.ksw) return;
    const markAt = (x) => { const q = SC.atAbs(S.doc, x); return q && ((t.bars[q.bar] && t.bars[q.bar].ks) || []).find((m) => { const o = TC.ksw.keyOf(t, m.k); return m.t === q.tick && o && o.kind === 'art' && (o.group || '') === g; }); };
    const start = markAt(a0);
    if (!start) return;
    if (which === 's') {
      if (abs >= e0 || abs === a0) return;
      ksClear(t, g, Math.min(a0, abs), Math.max(a0, abs) + (abs > a0 ? 0 : 1)); // (the start mark goes, and any in between)
      ksPut(t, start.k, abs);
    } else {
      if (abs <= a0 || abs === e0) return;
      const end = markAt(e0), def = ksDefault(t, g);
      ksClear(t, g, a0 + 1, Math.max(e0, abs) + 1); // (the old end and any mark between: the line runs to the new end)
      if (SC.atAbs(S.doc, abs)) ksPut(t, end ? end.k : def ? def.id : start.k, abs);
    }
    TC.commit();
    TC.ui.hint(tr(which === 's' ? '{name} starts {where}' : '{name} ends {where}', { name: tr(TC.ksw.keyOf(t, start.k).name), where: placeText(SC.atAbs(S.doc, which === 'e' ? abs - 1 : abs), which === 'e') }));
  };
  A.setKs = function (id) {
    const t = TC.curTrack(), i = curBar(), at = chordTick(i), k = TC.ksw.keyOf(t, id);
    if (!k || !t.bars[i]) return;
    // a way of playing with a line (P.M., legato …) and several notes selected: over them - it starts at the first one and
    // ends after the last one (the group's own way of playing then: let ring, legato off …)
    const st = k.kind === 'art' && TC.ksw.hasLine(k) && selStretch(), def = st && ksDefault(t, k.group || '');
    if (st && def) {
      ksClear(t, k.group || '', st.lo, st.hi + 1);
      ksPut(t, id, st.lo);
      if (TC.score.atAbs(S.doc, st.hi)) ksPut(t, def.id, st.hi);
      TC.commit();
      return TC.ui.hint(tr('{name} over the selected notes - drag its ends in the score', { name: tr(k.name) }));
    }
    // (one of a kind - a way of playing: one of its group - at a place)
    const same = (m) => { const o = TC.ksw.keyOf(t, m.k); return o && o.kind === k.kind && (k.kind !== 'art' || (o.group || '') === (k.group || '')); };
    const bar = t.bars[i], list = (bar.ks || []).filter((m) => m.t !== at || !same(m) || m.k === id);
    const had = list.some((m) => m.t === at && m.k === id);
    const out = had ? list.filter((m) => !(m.t === at && m.k === id)) : list.concat([{ t: at, k: id }]);
    if (out.length) bar.ks = out.sort((a, b) => a.t - b.t);
    else delete bar.ks;
    TC.commit();
    TC.ui.hint(had ? tr('{name} removed', { name: tr(k.name) }) : tr('{name} from here on', { name: tr(k.name) }));
  };
  /** A guitar's tapped chords: a full grip (all strings from the bass) or a tight one (four strings in the middle). */
  A.setChordTight = function (v) {
    S.input.chordTight = v === true || v === 'true' || v === '1';
    TC.refresh();
  };
  /** Where a tapped chord lies (js/accomp.js AC.POSITIONS): a guitar '' open / 'high' up the neck; keys '' as tapped, 'bass', 'fifth', 'root'. */
  A.setChordPos = function (v) {
    S.input.chordPos = ['high', 'bass', 'fifth', 'root'].includes(String(v)) ? String(v) : '';
    TC.refresh();
  };
  /** How many tones a tapped chord has: '' as its symbol, '3' a triad, '4' a four-note chord, '5' a power chord. */
  A.setChordSize = function (v) {
    S.input.chordSize = ['3', '4', '5'].includes(String(v)) ? String(v) : '';
    TC.refresh();
  };
  /** The stroke of the selected chords (their whole events): 'd' down, 'u' up, '' none. */
  A.setStroke = function (v) {
    const evs = new Set();
    for (const id of S.selection) { const h = TC.score.findNote(S.doc, id); if (h && h.note.pitch !== undefined) evs.add(h.ev); }
    if (!evs.size) return;
    evs.forEach((ev) => ev.notes.forEach((n) => { if (v === 'd' || v === 'u') n.stroke = v; else delete n.stroke; }));
    TC.commit();
  };

  /** Remove the selected sign / hairpin - else the level ('v') or the hairpin ('w') at the place (first selected note). */
  A.clearDyn = function (kind) {
    const sel = A.dynSelected();
    let n = 0;
    if (sel) {
      selTracks(sel).forEach((tk) => { if (TC.score.setDyn(S.doc, tk, sel.bar, sel.t, sel.w ? { w: null } : { v: null })) n++; });
      S.dynSel = null;
    } else {
      const p = A.dynPlace();
      if (!p) return;
      dynTracks().forEach((tk) => { if (TC.score.setDyn(S.doc, tk, p.bar, p.t, kind === 'w' ? { w: null } : { v: null })) n++; });
    }
    if (n) TC.commit();
    else TC.refresh();
  };
  /** Dynamics for the track being written only, or for all tracks at once (not part of the score). */
  A.toggleDynAll = function () {
    S.dynAll = !S.dynAll;
    TC.refresh();
  };

  /** The scale-degree chord `deg` (1 …; seventh chord if switched on in the panel) at the chosen place of bar i. */
  A.setChordDeg = function (deg, i = curBar(), t = chordTick(i)) {
    deg = Number(deg);
    const entry = S.settings.chordSev ? { deg, sev: true } : { deg };
    const old = (S.doc.bars[i].chords || []).find((c) => c.t === t);
    if (old && old.deg === deg && !!old.sev === !!entry.sev) return chordHint(i, t);
    TC.score.setChord(S.doc, i, t, entry);
    TC.commit();
    chordHint(i, t);
    if (TC.player.playing) return;
    const ch = TC.score.chordOf(S.doc, i, entry);
    if (ch) A.previewChord(ch);
  };
  /** A chord as typed (C7, Fadd9, G/B …) at the chosen place of bar i; empty: removes it. */
  A.typeChord = function (text, i = curBar(), t = chordTick(i)) {
    if (!String(text || '').trim()) return A.clearChord(t, i);
    const ch = TC.pitch.parseChord(text, de());
    if (!ch) return TC.ui.hint(tr('No chord found in "{s}" - it starts with its root: C, F#m7, Bb/D …', { s: text }));
    TC.score.setChord(S.doc, i, t, { name: TC.pitch.chordText(ch) });
    TC.commit();
    chordHint(i, t);
    A.previewChord(ch);
  };
  A.editChord = function (i = curBar(), t = chordTick(i)) {
    const x = TC.score.chordsIn(S.doc, i).find((c) => c.t === t);
    const v = prompt(tr('Chord in bar {n} (e.g. Am, F#m7, C/G) – empty: remove', { n: i + 1 }), x ? TC.pitch.chordName(x.ch, de()).replace(/♯/g, '#').replace(/♭/g, 'b') : '');
    if (v !== null) A.typeChord(v, i, t);
  };
  /** Remove the chord at tick t of bar i (default: the chosen place). */
  A.clearChord = function (t, i = curBar()) {
    t = t === undefined ? chordTick(i) : Number(t);
    if (!(S.doc.bars[i].chords || []).some((c) => c.t === t)) return;
    TC.score.setChord(S.doc, i, t, null);
    if (S.chordSel && S.chordSel.bar === i && S.chordSel.t === t) S.chordSel = null;
    TC.commit();
    chordHint(i, t);
  };

  // ---- A chord symbol tapped in the score (as a note: tapped it is selected, tapped again it goes, dragged it moves,
  // held: its menu) -------------------------------------------------------------------------------------------------
  /** The chord symbol selected in the score: { bar, t, c (the entry), ch } - or null (gone, or notes selected). */
  A.chordSelected = function () {
    const s = !S.selection.size && S.chordSel, x = s && TC.score.chordsIn(S.doc, s.bar).find((c) => c.t === s.t);
    return x ? { bar: s.bar, t: s.t, c: x.c, ch: x.ch } : null;
  };
  /** Select the chord symbol at (bar, t): the bar and that place in the panel ("Chords"). */
  A.selectChordSym = function (bar, t) {
    if (!S.doc.bars[bar]) return;
    S.selection.clear();
    S.dynSel = null;
    S.ksSel = null;
    TC.selectBar(bar);
    S.chordSlot = t;
    S.chordSlotFor = selKey();
    S.chordSel = { bar, t };
    TC.refresh();
    chordHint(bar, t);
  };
  /** Remove the selected chord symbol. */
  A.removeChordSym = function () {
    const sel = A.chordSelected();
    if (sel) A.clearChord(sel.t, sel.bar);
  };
  /**
   * The places a chord symbol can be dragged to (js/interaction.js): the places a chord may stand in each bar (the note
   * value of the panel, js/model.js chordSlots) that have no chord yet - [{ bar, t, x, sys }]; keep: its own place.
   */
  A.chordSnaps = function (keep) {
    const L = TC.render.layout, out = [];
    if (!L) return out;
    for (const b of L.bars) {
      if (b.hidden !== undefined) continue;
      const taken = new Set((S.doc.bars[b.i].chords || []).map((c) => c.t));
      TC.score.chordSlots(S.doc, b.i, chordGrid()).forEach((t) => {
        if (!taken.has(t) || (keep && keep.bar === b.i && keep.t === t)) out.push({ bar: b.i, t, x: TC.render.tickX(b, t), sys: b.sys });
      });
    }
    return out;
  };
  /** Move the chord symbol at (bar, t) to (bar2, t2) - a free place; it stays selected there. */
  A.moveChordSym = function (bar, t, bar2, t2) {
    const h = S.doc.bars[bar], c = h && (h.chords || []).find((x) => x.t === t);
    if (!c || !S.doc.bars[bar2] || (bar === bar2 && t === t2)) return;
    if ((S.doc.bars[bar2].chords || []).some((x) => x.t === t2)) return TC.ui.hint(tr('There is already a chord there'));
    const entry = Object.assign({}, c);
    delete entry.t;
    TC.score.setChord(S.doc, bar, t, null);
    TC.score.setChord(S.doc, bar2, t2, entry);
    S.chordSel = { bar: bar2, t: t2 };
    TC.selectBar(bar2);
    S.chordSlot = t2;
    S.chordSlotFor = selKey();
    TC.commit();
    chordHint(bar2, t2);
  };
  /** The menu of the selected chord symbol: the chords of the scale (in its place), type one, seventh chords, remove. */
  function chordSymItems(sel) {
    const P = TC.pitch, i = sel.bar, t = sel.t, sc = TC.score.harmonyScale(S.doc, i), sev = !!S.settings.chordSev;
    return P.degreeChords(sc, sev).map((c) => ({
      label: `${P.chordName(c, de())}   ${c.roman}`, raw: true, checked: sel.c.deg === c.deg && !!sel.c.sev === sev,
      action: () => A.setChordDeg(c.deg, i, t),
    })).concat(['-', { label: 'Type a chord…', action: () => A.editChord(i, t) },
      { label: 'Seventh chords', checked: sev, action: A.toggleChordSev },
      '-', { label: 'Remove', action: () => A.clearChord(t, i) }]);
  }
  /** Remove every chord of the selected bars. */
  A.clearBarChords = function (i = curBar()) {
    const [a, b] = rangeAt(i);
    let any = false;
    for (let k = a; k <= b; k++) if (S.doc.bars[k].chords) { delete S.doc.bars[k].chords; any = true; }
    if (any) TC.commit();
  };
  /** Where the next chord goes in the selected bar: a beat (tick). */
  A.setChordSlot = function (t) {
    S.chordSlot = Number(t) || 0;
    S.chordSlotFor = selKey(); // (tapped with this selection: it holds over the selected note's place)
    TC.refresh();
  };
  /** Triads or seventh chords in the chord bar of the panel (a setting of this browser). */
  A.toggleChordSev = function () {
    S.settings.chordSev = !S.settings.chordSev;
    TC.saveSettings();
    TC.refresh();
  };
  /** The chords sound along when playing (a soft pad), and how loud. */
  A.toggleChordPad = function () {
    S.doc.harmony.pad = !S.doc.harmony.pad;
    TC.commit();
  };
  /** Where the chords sound: '' Tactus' synth, else a MIDI output (e.g. a synth VST); and its channel (1 … 16). */
  A.setChordOut = function (v) {
    S.doc.harmony.midiOut = v || '';
    TC.commit();
  };
  A.setChordCh = function (v) {
    const n = Number(v);
    if (n >= 1 && n <= 16) S.doc.harmony.midiCh = n - 1;
    TC.commit();
  };
  /** The chord pad's place left / right (-100 … 100). */
  A.setChordPan = function (v) {
    const p = TC.clamp(Math.round(Number(v) || 0), -100, 100);
    if (p === (Number(S.doc.harmony.pan) || 0)) return;
    S.doc.harmony.pan = p;
    TC.commit();
  };
  // the backing track of the score (js/backing.js): a recording played along
  A.chooseBacking = () => TC.backing.choose();
  A.removeBacking = () => TC.backing.remove();
  A.toggleBackingMute = () => TC.backing.toggleMute();
  A.toggleBackingEmbed = () => TC.backing.setEmbed();
  A.nudgeBacking = (ms) => TC.backing.nudge(ms);
  A.setChordVol = function (v) {
    const n = TC.clamp(Math.round(Number(v) || 0), 0, 100);
    if (n === S.doc.harmony.vol) return;
    S.doc.harmony.vol = n;
    TC.commit({ merge: true });
  };
  /** The key of the chords when there is no melody track: root (pitch class) or kind of scale. */
  A.setHarmonyKey = function (what, value) {
    const P = TC.pitch, cur = S.doc.harmony.key;
    const id = what === 'id' ? value : cur.id, pc = what === 'root' ? Number(value) : P.pc(cur.l, cur.a);
    const root = P.bestRoot(pc, id);
    S.doc.harmony.key = { l: root.l, a: root.a, id };
    TC.commit();
    TC.ui.hint(tr('Chords in {name}', { name: P.scaleName(S.doc.harmony.key, de()) }));
  };
  A.setHarmonyKeyRoot = (pc) => A.setHarmonyKey('root', pc);
  A.setHarmonyKeyId = (id) => A.setHarmonyKey('id', id);
  /**
   * How the chords help writing into the melody track being written, from bar i on (bar 1: the whole track): 'off',
   * 'mark' (the chord tones marked), 'lock' (only chord tones). A change that ends up like the setting before it goes.
   */
  A.setGuide = function (v, i = S.selBar !== null ? S.selBar : 0) {
    const t = TC.curTrack();
    if (!TC.GUIDES.includes(v) || t.kind !== 'pitched') return;
    TC.score.setGuide(S.doc, t, Number(i) || 0, v);
    TC.commit();
    TC.ui.hint((i > 0 ? tr('From bar {n}', { n: i + 1 }) + ': ' : '') + tr(GUIDE_NAMES[v]));
  };
  const GUIDE_NAMES = { off: 'Chords: no help', mark: 'Chord tones marked', lock: 'Only chord tones' };
  A.GUIDE_NAMES = GUIDE_NAMES;
  A.SCALE_GUIDE_NAMES = { off: 'Scale: not marked', mark: 'Outside the scale pale', lock: 'Only scale tones' };
  /** How the scale helps writing into the melody track being written (the whole track): 'off' | 'mark' | 'lock'. */
  A.setScaleGuide = function (v) {
    const t = TC.score.instrumentOf(S.doc, TC.curTrack());
    if (!TC.GUIDES.includes(v) || t.kind !== 'pitched' || t.scaleGuide === v) return;
    t.scaleGuide = v;
    TC.commit();
    TC.ui.hint(tr(A.SCALE_GUIDE_NAMES[v]));
  };
  /** Hear a scale: up an octave and back to the root (the melody track's at the selected bar, else the key of the chords). */
  A.previewScale = function () {
    if (!TC.audio.context() || TC.player.playing) return;
    const t = TC.curTrack(), bi = S.selBar !== null ? S.selBar : 0, P = TC.pitch;
    const sc = t.kind === 'pitched' ? TC.score.scaleAt(t, bi) : TC.score.harmonyScale(S.doc, bi);
    const pc = P.pc(sc.l, sc.a), root = 60 + (pc > 7 ? pc - 12 : pc); // (around middle C)
    const iv = P.scaleById(sc.id).iv, up = iv.map((i) => root + i).concat(root + 12);
    const seq = up.concat(up.slice(0, -1).reverse());
    const now = TC.audio.now() + 0.05, step = 0.22;
    seq.forEach((p, k) => TC.audio.tone(p, now + k * step, k === seq.length - 1 ? 0.6 : step * 0.9, 0.7, null, t.kind === 'pitched' ? t : null));
    TC.ui.hint(P.scaleName(sc, de()));
  };
  /** Play a chord now (when it is chosen). */
  A.previewChord = function (ch) {
    if (!TC.audio || !TC.audio.context() || TC.player.playing) return;
    const v = TC.pitch.chordVoicing(ch), t = TC.audio.now() + 0.01;
    [v.bass].concat(v.tones).forEach((p) => TC.audio.tone(p, t, 0.9, 0.5, null, TC.timeline.chordTrack(S.doc)));
  };

  // ---- Page: bar text, line breaks, bars per line, bar numbers --------------------------------

  /** Text above bar i (Verse, Chorus, Fill …); empty removes it. */
  A.setMarker = function (text, i = curBar()) {
    const h = S.doc.bars[i];
    const t = String(text || '').trim().slice(0, 40);
    if (!h || h.marker === t) return;
    h.marker = t;
    TC.commit();
  };
  A.editMarker = function (i = curBar()) {
    const v = prompt(tr('Part / text above bar {n} (e.g. Verse, Chorus) – empty: remove', { n: i + 1 }), S.doc.bars[i].marker || '');
    if (v !== null) A.setMarker(v, i);
  };

  // ---- Parts: the texts above the bars (Intro, Verse, Chorus …) - jump to one ------------------------

  /** The parts of the score: every bar with a text above it, in order ({ bar, name }). */
  A.sections = () => S.doc.bars.map((h, i) => (h.marker ? { bar: i, name: h.marker } : null)).filter(Boolean);
  /** The menu items "jump to": a part each (✓ the one we are in: the selected bar, else the page shown). */
  const sectionItems = function () {
    const list = A.sections();
    const here = performing() ? (TC.render.pagesOfBars().indexOf(A.currentPage())) : S.selBar;
    let cur = -1;
    if (here !== null && here >= 0) list.forEach((s, k) => { if (s.bar <= here) cur = k; });
    return list.map((s, k) => ({ label: s.name, raw: true, shortcut: tr('bar {n}', { n: s.bar + 1 }), checked: k === cur, action: () => A.jumpToBar(s.bar) }));
  };
  /** "Parts ▾" (toolbar, stage bar): the list of parts; a click jumps there. el: the button it opens under. */
  A.sectionMenu = function (el) {
    if (TC.menu.isOpen()) return TC.menu.close();
    const items = sectionItems();
    if (!items.length) return TC.ui.hint(tr('No parts yet: right-click a bar → "Part / text above the bar…" (e.g. Verse, Chorus)'));
    const b = el && el.getBoundingClientRect ? el : document.getElementById(performing() ? 'perform-bar' : 'section-btn');
    const r = b ? b.getBoundingClientRect() : { left: 20, bottom: 40 };
    TC.menu.open(items, r.left, r.bottom + 2);
  };
  /** The bars of the part starting at bar i: [i, the bar before the next part (or the last bar)]. */
  A.sectionRange = function (i) {
    const next = A.sections().find((s) => s.bar > i);
    return [i, next ? next.bar - 1 : S.doc.bars.length - 1];
  };
  /**
   * Jump to bar i (a part): it is selected and stands at the top left; while playing, the playback goes on from there
   * (with the count-in, if chosen), stopped: the next ▶ starts there. Loop on: the whole part is selected - it is
   * played over and over. Stage view: its page; the timer goes on from that bar, or (stopped) its next start is there.
   */
  A.jumpToBar = function (i) {
    i = Number(i);
    if (!S.doc.bars[i]) return;
    if (performing() && timerMode() && TC.pacer) {
      if (TC.pacer.running()) return TC.pacer.jumpToBar(i);
      A.gotoPage(TC.render.pagesOfBars()[i] || 0);
      return TC.pacer.cue(i);
    }
    TC.player.cue(); // (the next ▶ starts here, also after the piece ran to its end)
    const R = S.settings.loop ? A.sectionRange(i) : [i, i];
    TC.selectBar(R[0]);
    if (R[1] > R[0]) TC.selectBar(R[1], true);
    S.selection.clear();
    TC.refresh();
    if (performing()) A.gotoPage(TC.render.pagesOfBars()[i] || 0);
    else A.alignBar(i);
    if (TC.player.playing) TC.player.play(i);
  };
  /**
   * Where the view stands with bar i at its top left, with the text above it ({ x, y }): page view - its line at the
   * top (sideways only when the page is wider than the window); endless view - the bar at the left edge.
   */
  A.alignTarget = function (i) {
    const L = TC.render.layout, b = L && L.bars[i];
    if (!b) return null;
    const s = L.systems[b.sys], v = S.doc.view, z = v.zoom, SP = TC.render.SP, w = document.getElementById('viewport').clientWidth;
    const t = { x: v.x, y: v.y };
    if (TC.render.isPage()) {
      t.y = 8 - (s.ty - 9 * SP) * z;
      if (TC.render.PAGE_W * z > w) t.x = 8 - (s.tx + b.x - SP) * z;
    } else {
      t.x = 3 * SP * z - (s.tx + b.x) * z;
    }
    return t;
  };
  /** Bar i to the top left of the view (at once). */
  A.alignBar = function (i) {
    const t = A.alignTarget(i);
    if (!t) return;
    if (TC.player.dropGlide) TC.player.dropGlide();
    S.doc.view.x = t.x;
    S.doc.view.y = t.y;
    TC.render.applyView();
  };
  A.toggleFollowSections = () => toggleSetting('followSections');
  /** Page view: bar i starts a new line (the break is kept at the bar after it). */
  A.toggleLineBreak = function (i = curBar()) {
    if (i <= 0) return;
    S.doc.bars[i].lineBreak = !S.doc.bars[i].lineBreak;
    TC.commit();
    if (!TC.render.isPage()) TC.ui.hint(tr('Line breaks show in the page view'));
  };
  /** Page view: bar i starts a new page (a part kept together on one page). */
  A.togglePageBreak = function (i = curBar()) {
    if (i <= 0) return;
    S.doc.bars[i].pageBreak = !S.doc.bars[i].pageBreak;
    TC.commit();
    if (!TC.render.isPage()) TC.ui.hint(tr('Page breaks show in the page view'));
  };
  /** Page view: a new line after bar i (= from bar i + 1). */
  A.toggleBreakAfter = function (i = curBar()) {
    if (i < S.doc.bars.length - 1) A.toggleLineBreak(i + 1);
  };
  A.setBarsPerLine = function (n) {
    n = TC.clamp(Math.round(Number(n) || 0), 0, 12);
    if (S.doc.page.barsPerLine === n) return;
    S.doc.page.barsPerLine = n;
    TC.commit();
  };
  /** Space between the staves of several tracks (% of the standard): part of the score, like the margins. */
  A.setStaffGap = function (p) {
    p = Number(p);
    if (!TC.STAFF_GAPS.includes(p) || (S.doc.page.staffGap || 80) === p) return;
    S.doc.page.staffGap = p;
    TC.commit();
  };
  /** Space between the lines of the page view (% of the basic space). */
  A.setLineGap = function (p) {
    p = Number(p);
    if (!TC.LINE_GAPS.includes(p) || (S.doc.page.lineGap || 100) === p) return;
    S.doc.page.lineGap = p;
    TC.commit();
  };
  /** Page margins in mm (page view / PDF). */
  A.setMargin = function (mm) {
    mm = Number(mm);
    if (!TC.MARGINS.includes(mm) || S.doc.page.margin === mm) return;
    S.doc.page.margin = mm;
    TC.commit();
  };
  /** Title and "Page 2 / 3" at the top of the pages after the first (else only the number at the bottom). */
  /** The scale written above the music (bar 1, changes). */
  A.toggleScaleNames = function () {
    S.doc.page.scaleNames = S.doc.page.scaleNames === false;
    TC.commit();
  };
  A.togglePageHeader = function () {
    S.doc.page.header = !S.doc.page.header;
    TC.commit();
  };
  /** Page view / PDF: empty bars in a row as one multi-bar rest. */
  A.toggleMultiRest = function () {
    S.doc.page.multiRest = !S.doc.page.multiRest;
    TC.commit();
  };
  /** Page view / PDF: %-bars in a row as they are ('single'), narrow and counted ('count') or as one % with the number ('combine'). */
  A.setSimileMode = function (v) {
    if (!TC.SIMILE_MODES.includes(v) || S.doc.page.simile === v) return;
    S.doc.page.simile = v;
    TC.commit();
  };
  A.setBarNumbers = function (mode) {
    if (!TC.BAR_NUMBERS.includes(mode) || S.doc.page.barNumbers === mode) return;
    S.doc.page.barNumbers = mode;
    TC.commit();
  };

  // ---- History, files -----------------------------------------------------------------------

  A.undo = function () {
    if (TC.history.undo()) {
      S.dirty = true;
      TC.storage.scheduleAutosave();
      TC.refresh();
    }
  };
  A.redo = function () {
    if (TC.history.redo()) {
      S.dirty = true;
      TC.storage.scheduleAutosave();
      TC.refresh();
    }
  };
  A.newScore = () => TC.storage.newScore();
  A.open = () => TC.storage.open();
  A.save = () => TC.storage.save(false);
  A.saveAs = () => TC.storage.save(true);
  A.demo = () => TC.storage.loadDemo();

  // ---- Dropbox (js/dropbox.js) ----------------------------------------------------------------
  A.dropboxConnect = () => TC.dropbox.login(null);
  A.dropboxOpen = () => TC.dropbox.openSongs(); // asks about unsaved changes when a song is chosen
  A.dropboxSave = () => TC.dropbox.saveSong(false);
  A.dropboxSaveAs = () => TC.dropbox.saveSong(true);
  A.dropboxDisconnect = async function () {
    if (!confirm(tr('Disconnect Dropbox in this browser? Your files stay in Dropbox.'))) return;
    await TC.dropbox.disconnect();
    if (S.file.dropbox) S.file.dropbox = null;
    TC.storage.autosave();
    TC.refresh();
    TC.ui.hint(tr('Dropbox disconnected'));
  };
  function dropboxItems() {
    const DB = TC.dropbox;
    if (!DB || !DB.allowed) return [{ label: 'Dropbox (online version only)', disabled: true }];
    if (!DB.signedIn()) return [{ label: 'Connect Dropbox…', action: A.dropboxConnect }];
    const acc = DB.account();
    return [
      { label: 'Open from Dropbox…', action: A.dropboxOpen },
      { label: 'Save to Dropbox', action: A.dropboxSave, shortcut: S.file.dropbox ? 'Ctrl+S' : '' },
      { label: 'Save to Dropbox as…', action: A.dropboxSaveAs },
      { label: TC.tr('Disconnect Dropbox') + (acc ? ' (' + acc + ')' : ''), action: A.dropboxDisconnect },
    ];
  }

  A.fileMenu = function () {
    const r = document.getElementById('file-btn').getBoundingClientRect();
    TC.menu.open([
      { label: 'New score', action: A.newScore },
      { label: 'Open…', action: A.open, shortcut: 'Ctrl+O' },
      '-',
      { label: 'Save', action: A.save, shortcut: 'Ctrl+S' },
      { label: 'Save as…', action: A.saveAs, shortcut: 'Ctrl+Shift+S' },
      '-',
      ...dropboxItems(),
      { label: 'Copy a link to share', action: () => TC.share.copyLink() },
      '-',
      { label: 'Examples', submenu: TC.storage.EXAMPLES.map((e) => ({ label: e.label, action: () => TC.storage.loadExample(e.id) })) },
      { label: 'PDF / print…', action: A.print, shortcut: 'Ctrl+P' },
      '-',
      { label: 'Import MIDI…', action: A.importMidi },
      { label: 'Import MusicXML…', action: A.importMusicXml },
      { label: S.doc.tracks.length > 1 ? TC.tr('Export MIDI…') : TC.tr('Export MIDI ({name})', { name: kitName() }), action: () => A.exportMidiCurrent(), shortcut: 'Ctrl+E' },
      { label: 'Export MIDI for', submenu: A.midiTargets() },
      { label: 'Export page turning MIDI…', action: A.exportPageTurns },
      { label: 'Export MusicXML (Guitar Pro, MuseScore …)', action: A.exportMusicXml },
      { label: 'Export MusicXML for Guitar Pro (repeats written out)', action: A.exportMusicXmlGp },
    ], r.left, r.bottom + 2);
  };

  const curKit = () => { const p = TC.kits.current(S.doc); return p ? p.id : null; };
  const kitName = () => { const p = TC.kits.ofTrack(S.doc, S.doc.tracks[0]); return p ? p.name : 'General MIDI'; };
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  /** Targets of the MIDI export: General MIDI (also Guitar Pro) and every kit profile. */
  A.midiTargets = function () {
    TC.kits.load();
    const items = [{ label: 'General MIDI (Guitar Pro …)', action: () => A.exportMidi(null) }];
    if (TC.kits.list.length) items.push('-');
    for (const p of TC.kits.list) items.push({ label: TC.tr('Kit profile: {name}', { name: p.name }), action: () => A.exportMidi(p.id) });
    TC.kits.templateChoices().forEach(([v, l]) => items.push({ label: l, raw: true, action: () => A.exportMidi(TC.kits.resolve(v)) }));
    items.push('-', { label: 'Kit profiles (Cubase)…', action: A.openKits });
    return items;
  };

  /** MIDI import (js/midiin.js): choose a file, where it comes from and the grid. */
  A.importMidi = () => TC.midiIn.pick();
  A.importMusicXml = () => TC.xmlIn.pick();

  /** MIDI export with the kit profile of the track (Ctrl+E); several tracks: the export dialog. */
  A.exportMidiCurrent = () => A.exportMidi();

  /** Kit profile of the score (status bar): which keys the MIDI export uses. Part of the score. */
  A.setKitProfile = function (id) {
    id = TC.kits.resolve(id); // (a template: its profile, made now)
    const p = id ? TC.kits.byId(id) : null;
    S.doc.meta.kit = p ? p.id : '';
    S.doc.meta.kitName = p ? p.name : '';
    TC.commit();
    // instruments of the score the profile has no key for: show them right away
    if (p && TC.kits.check(S.doc, p).length) TC.kits.openCheck(p);
  };
  A.kitMenu = function () {
    TC.kits.load();
    const r = document.getElementById('status-kit').getBoundingClientRect();
    const cur = curKit();
    const items = [];
    const p = TC.kits.byId(cur);
    if (p) {
      const n = TC.kits.check(S.doc, p).length;
      items.push({ label: n ? tr('Missing in this profile ({n})…', { n }) : tr('Check the kit profile…'), action: () => TC.kits.openCheck(p) }, '-');
    }
    items.push({ label: 'General MIDI (Guitar Pro …)', checked: !cur, action: () => A.setKitProfile(null) });
    if (TC.kits.list.length) items.push('-');
    for (const p of TC.kits.list) items.push({ label: p.name, checked: p.id === cur, action: () => A.setKitProfile(p.id) });
    TC.kits.templateChoices().forEach(([v, l]) => items.push({ label: l, raw: true, action: () => A.setKitProfile(v) }));
    items.push('-', { label: 'Kit profiles (Cubase)…', action: A.openKits });
    TC.menu.open(items, r.left, r.top - 4 - items.length * 30);
  };

  const cleanName = (s) => s.replace(/[\\/:*?"<>|]+/g, '-');
  const baseName = () => cleanName(S.doc.meta.title || S.file.name.replace(/\.tactus\.json$|\.json$/i, '') || 'Tactus');
  /** Hands a file to the browser as a download. */
  function download(bytes, name, type = 'audio/midi') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  /** What a kit profile lacked in an export, as lines of text. */
  const lackLines = (res) => {
    const lab = (x) => TC.drums.label(x);
    return res.replaced.map((r) => TC.tr('{a} played as {b}', { a: lab(r.art), b: lab(r.by) }))
      .concat(res.missing.map((x) => TC.tr('{a}: no key in the profile, left out', { a: lab(x) })));
  };

  /**
   * MIDI export. One track: at once, with the kit profile `profileId` (undefined: the track's own /
   * the score's). Several tracks: the export dialog (which tracks, which drum map each, one file per
   * track or all in one); profileId given: preset for every track.
   */
  A.exportMidi = function (profileId) {
    // several tracks, or chord symbols (a MIDI track / file of their own): the dialog
    if (TC.score.instruments(S.doc).length > 1 || S.doc.bars.some((h) => h.chords)) return A.exportMidiDialog(profileId);
    const t = S.doc.tracks[0];
    // (a melody track: no kit profile - its tones go out with their pitch; nor in the file name)
    const p = t.kind !== 'drums' ? null : profileId !== undefined ? (profileId ? TC.kits.byId(profileId) : null) : TC.kits.ofTrack(S.doc, t);
    const res = TC.midi.build(S.doc, p, { straight: S.doc.meta.swingMidi === false });
    const name = baseName() + (p ? ' (' + cleanName(p.name) + ')' : '') + '.mid';
    download(res.bytes, name);
    const lines = lackLines(res);
    if (lines.length) alert(TC.tr('MIDI exported. The kit profile "{name}" has no key for:', { name: p.name }) + '\n\n' + lines.join('\n'));
    else TC.ui.status(TC.tr('MIDI exported: {file}', { file: name }));
  };

  /**
   * What a melody track takes into the MIDI export (shown in the export dialog instead of a drum map): its keyswitch
   * profile, the shift of its notes, its dynamics through a controller - or that it has none.
   */
  const melodyExportInfo = function (t) {
    const k = t.ksw;
    if (!k) return tr('no keyswitch profile - notes and dynamics (strength) only');
    const parts = [tr('Keyswitches: {name}', { name: k.name })];
    if (k.noteShift) parts.push(tr('notes {n}', { n: (k.noteShift > 0 ? '+' : '') + k.noteShift }));
    const cc = k.dyn && TC.ksw && TC.ksw.DYN_CCS.find(([n]) => n === k.dyn.cc);
    if (cc) parts.push(tr('dynamics through {cc} ({lo} … {hi})', { cc: tr(cc[1]), lo: k.dyn.lo, hi: k.dyn.hi }));
    return parts.join(' · ');
  };
  /**
   * Export dialog for several tracks: a tick for each track to export, the drum map it is written for
   * (preset: its kit profile), and one MIDI file per track (each fits its own drum VST in Cubase) or
   * one file with a MIDI track per Tactus track. Every file has tempo, time signatures, markers and the
   * repeats written out, so the files lie on top of each other bar by bar.
   */
  A.exportMidiDialog = function (preset) {
    TC.kits.load();
    const old = document.querySelector('.midi-export-backdrop');
    if (old) old.remove();
    const rows = TC.score.instruments(S.doc).map((t) => { // (a piano: one row, its left hand goes along)
      const own = TC.kits.ofTrack(S.doc, t);
      return { t, on: true, target: preset !== undefined ? preset || 'gm' : own ? own.id : 'gm' };
    });
    let mode = S.settings.midiExportMode === 'one' ? 'one' : 'files';
    // chord symbols: a pad of their own (own file, or own MIDI track)
    const hasChords = S.doc.bars.some((h) => h.chords);
    let chords = hasChords && S.settings.midiChords !== false;
    const root = document.createElement('div');
    root.className = 'dialog-backdrop midi-export-backdrop';
    root.innerHTML = '<div class="dialog midi-dialog" role="dialog" aria-modal="true"></div>';
    document.body.appendChild(root);
    const close = () => root.remove();
    root.addEventListener('pointerdown', (e) => { if (e.target === root) close(); });
    // (templates no profile was made from yet - Superior Drummer 3 …: made into one when exported with)
    const targets = [['gm', 'General MIDI (Guitar Pro …)']].concat(TC.kits.list.map((p) => [p.id, p.name]), TC.kits.templateChoices());
    const draw = () => {
      const list = rows.map((r, k) => `<div class="export-row">
          <label class="check"><input type="checkbox" data-k="on" data-i="${k}"${r.on ? ' checked' : ''}> <b>${esc(r.t.name)}</b>${r.t.mute ? ` <span class="muted">(${tr('muted')})</span>` : ''}</label>
          ${r.t.kind === 'pitched' ? `<span class="export-info muted">${esc(melodyExportInfo(r.t))}</span>` // (a melody track: no drum map - what goes along)
            : `<select data-k="target" data-i="${k}"${r.on ? '' : ' disabled'}>${targets.map(([v, l]) => `<option value="${esc(v)}"${v === r.target ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`}
        </div>`).join('') + (hasChords ? `<div class="export-row">
          <label class="check"><input type="checkbox" data-k="chords"${chords ? ' checked' : ''}> <b>${tr('Chords')}</b> <span class="muted">(${tr('a pad on channel 15, the names as text')})</span></label></div>` : '');
      const n = rows.filter((r) => r.on).length + (chords ? 1 : 0);
      root.querySelector('.dialog').innerHTML = `<header><h2>${tr('Export MIDI')}</h2><button type="button" class="icon" data-k="close" title="${tr('Close')}">✕</button></header>
        <div class="kit-body">
          <p class="hint tight">${tr('Which tracks, and for which drum map (kit profile) each one is written:')} ${tr('Melody tracks take their keyswitch profile (Track → Sound) along.')}</p>
          <div class="export-list">${list}</div>
          <div class="row"><label>${tr('Files')}</label><select data-k="mode">
            <option value="files"${mode === 'files' ? ' selected' : ''}>${tr('One MIDI file per track')}</option>
            <option value="one"${mode === 'one' ? ' selected' : ''}>${tr('All in one file (one MIDI track each)')}</option></select></div>
          <p class="hint">${tr(mode === 'files'
            ? 'Each track its own file ("Title – Track.mid") for its own drum VST. All files have the tempo, the time signatures and the repeats written out, so they line up in Cubase when imported at the same place.'
            : 'One file; Cubase makes a track of each MIDI track.')}</p>
        </div>
        <footer><span class="grow"></span><button type="button" data-k="close">${tr('Cancel')}</button>
          <button type="button" class="primary" data-k="ok"${n ? '' : ' disabled'}>${tr(n === 1 || mode === 'one' ? 'Export' : 'Export {n} files', { n })}</button></footer>`;
    };
    root.addEventListener('change', (e) => {
      const el = e.target, k = el.dataset.k, i = Number(el.dataset.i);
      if (k === 'on') rows[i].on = el.checked;
      if (k === 'target') rows[i].target = el.value;
      if (k === 'mode') mode = el.value;
      if (k === 'chords') chords = el.checked;
      draw();
    });
    root.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-k]');
      if (!b) return;
      if (b.dataset.k === 'close') return close();
      if (b.dataset.k !== 'ok') return;
      const chosen = rows.filter((r) => r.on);
      if (!chosen.length && !chords) return;
      S.settings.midiExportMode = mode;
      if (hasChords) S.settings.midiChords = chords;
      TC.saveSettings();
      close();
      // (a melody track: no kit profile - nor in its file name "Title – Guitar.mid")
      exportTracks(chosen.map((r) => ({ track: r.t, profile: r.t.kind !== 'drums' || r.target === 'gm' ? null : TC.kits.byId(TC.kits.resolve(r.target)) })), mode, chords)
        .catch(() => TC.ui.status(TC.tr('Export cancelled')));
    });
    draw();
  };

  /** Writes the chosen tracks: [{ track, profile }] - one file each, or all in one (mode 'one'). */
  async function exportTracks(list, mode, chords) {
    const opts = { straight: S.doc.meta.swingMidi === false };
    const base = baseName(), lacks = [];
    const files = [];
    if (mode === 'one') {
      const of = new Map(list.map((x) => [x.track, x.profile]));
      const res = TC.midi.build(S.doc, null, Object.assign({ tracks: list.map((x) => x.track), targetOf: (t) => of.get(t), multi: true, chords }, opts));
      files.push({ name: base + '.mid', bytes: res.bytes });
      const lines = lackLines(res);
      if (lines.length) lacks.push(lines.join('\n'));
    } else {
      for (const x of list) {
        const res = TC.midi.build(S.doc, x.profile, Object.assign({ tracks: [x.track], name: x.track.name }, opts));
        files.push({ name: `${base} – ${cleanName(x.track.name)}${x.profile ? ' (' + cleanName(x.profile.name) + ')' : ''}.mid`, bytes: res.bytes });
        const lines = lackLines(res);
        if (lines.length) lacks.push(`${x.track.name} (${x.profile.name}):\n` + lines.join('\n'));
      }
      if (chords) files.push({ name: `${base} – ${cleanName(tr('Chords'))}.mid`, bytes: TC.midi.build(S.doc, null, Object.assign({ tracks: [], chords: true, name: tr('Chords') }, opts)).bytes });
    }
    await saveFiles(files);
    if (lacks.length) alert(TC.tr('MIDI exported. Not every instrument has a key in its kit profile:') + '\n\n' + lacks.join('\n\n'));
    else TC.ui.status(files.length > 1 ? TC.tr('MIDI exported: {n} files', { n: files.length }) : TC.tr('MIDI exported: {file}', { file: files[0].name }));
  }
  /**
   * Several files: into a folder chosen once (Chrome / Edge), otherwise one download after another
   * (the browser may ask once whether a page may download several files).
   */
  async function saveFiles(files) {
    if (files.length > 1 && typeof window.showDirectoryPicker === 'function') {
      try {
        const dir = await window.showDirectoryPicker({ id: 'tactus-midi', mode: 'readwrite' });
        for (const f of files) {
          const h = await dir.getFileHandle(f.name, { create: true });
          const w = await h.createWritable();
          await w.write(f.bytes);
          await w.close();
        }
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') throw e; // cancelled: nothing is written
      }
    }
    for (let k = 0; k < files.length; k++) {
      download(files[k].bytes, files[k].name);
      if (k < files.length - 1) await new Promise((r) => setTimeout(r, 400));
    }
  }
  A.zoomMenu = function () {
    const r = document.getElementById('zoom-label').getBoundingClientRect();
    TC.menu.open([
      { label: 'Zoom in', action: A.zoomIn, shortcut: 'Ctrl++' },
      { label: 'Zoom out', action: A.zoomOut, shortcut: 'Ctrl+-' },
      { label: 'Default size (160 %)', action: A.zoomReset, shortcut: 'Ctrl+0' },
      '-',
      { label: 'To the start', action: A.home, shortcut: 'Home' },
    ], r.left, r.bottom + 2);
  };

  /** Right-click on a bar. */
  // ---- Repeats and endings (played / exported written out, model.js playOrder) ----------------

  A.toggleRepeatStart = function (i = curBar()) {
    S.doc.bars[i].repeatStart = !S.doc.bars[i].repeatStart;
    TC.commit();
  };
  /** Repeat end at bar i: played n times in all (0: none). */
  A.setRepeatEnd = function (n, i = curBar()) {
    n = TC.clamp(Math.round(Number(n) || 0), 0, 9);
    S.doc.bars[i].repeatEnd = n > 1 ? n : 0;
    TC.commit();
  };
  /** Ending of bar i: '' none, '1', '2', '1,2' … */
  A.setVolta = function (v, i = curBar()) {
    S.doc.bars[i].volta = TC.cleanVolta(String(v || '').split(',').map(Number));
    TC.commit();
  };
  /** The selected bars as a repeat (|: … :|, twice). */
  A.repeatSelection = function (times = 2) {
    const R = TC.barRange();
    if (!R) return TC.ui.hint(tr('Select bars first'));
    S.doc.bars[R[0]].repeatStart = true;
    S.doc.bars[R[1]].repeatEnd = TC.clamp(Number(times) || 2, 2, 9);
    TC.commit();
    TC.ui.hint(tr('Bars {a}–{b} are repeated', { a: R[0] + 1, b: R[1] + 1 }));
  };
  /** Write the repeats out in the score: bar numbers as in Cubase (one undo step). */
  A.unfoldRepeats = function () {
    if (!TC.score.hasRepeats(S.doc)) return TC.ui.hint(tr('The score has no repeats'));
    if (!confirm(tr('Write the repeats out as bars of their own? The bar numbers will then be those of Cubase. (Undo is possible.)'))) return;
    const n = TC.score.unfold(S.doc);
    TC.selectBar(null);
    S.selection.clear();
    TC.commit();
    TC.ui.hint(tr('Repeats written out: {n} bars', { n }));
  };
  /** 𝄋 Segno / ⊕ Coda at the start of bar i ('' none); only one bar has each sign. */
  A.setMark = function (v, i = curBar()) {
    v = TC.MARKS.includes(v) ? v : '';
    if (v) S.doc.bars.forEach((b) => { if (b.mark === v) b.mark = ''; });
    S.doc.bars[i].mark = v;
    TC.commit();
  };
  /** Fine / To Coda at the end of bar i ('' none). */
  A.setEnd = function (v, i = curBar()) {
    S.doc.bars[i].end = TC.ENDS.includes(v) ? v : '';
    TC.commit();
  };
  /** D.C. / D.S. … at the end of bar i ('' none). */
  A.setJump = function (v, i = curBar()) {
    const h = S.doc.bars[i];
    h.jump = TC.JUMPS.includes(v) ? v : '';
    if (!h.jump) h.jumpRep = false;
    TC.commit();
    const p = TC.score.jumpProblems(S.doc).filter((x) => x.bar === i);
    if (p.length) TC.ui.hint(A.jumpProblemText(p[0]));
  };
  A.toggleJumpRep = function (i = curBar()) {
    S.doc.bars[i].jumpRep = !S.doc.bars[i].jumpRep;
    TC.commit();
  };
  A.jumpProblemText = (p) => tr({ noSegno: 'D.S.: no 𝄋 Segno in the score yet (bar menu or panel)', noFine: 'al Fine: no bar with Fine yet',
    noToCoda: 'al Coda: no bar with "To Coda" yet', noCoda: 'al Coda: no bar with ⊕ Coda (start of the coda) yet',
    noSegnoSegno: 'D.S.S.: no 𝄋𝄋 Segno Segno in the score yet', noToDoubleCoda: 'al Double Coda: no bar with "To Coda ⊕⊕" yet',
    noDoubleCoda: 'al Double Coda: no bar with ⊕⊕ Double Coda yet' }[p.problem]);
  const JUMP_LABELS = [['', '–'], ['dc', 'D.C. (from the start)'], ['dcFine', 'D.C. al Fine'], ['dcCoda', 'D.C. al Coda'], ['dcDoubleCoda', 'D.C. al Double Coda'],
    ['ds', 'D.S. (from 𝄋)'], ['dsFine', 'D.S. al Fine'], ['dsCoda', 'D.S. al Coda'], ['dsDoubleCoda', 'D.S. al Double Coda'],
    ['dss', 'D.S.S. (from 𝄋𝄋)'], ['dssFine', 'D.S.S. al Fine'], ['dssCoda', 'D.S.S. al Coda'], ['dssDoubleCoda', 'D.S.S. al Double Coda']];
  A.JUMP_LABELS = JUMP_LABELS;

  /** The manual (hilfe.html) in its own tab, at a chapter (anchor). */
  A.openHelp = function (anchor) {
    const url = 'hilfe.html' + (anchor ? '#' + anchor : '');
    const w = window.open(url, 'tactus-help');
    if (!w) location.href = url; // pop-ups blocked: open it here
  };
  /** How jumps work: the chapter of the manual. */
  A.jumpHelp = () => A.openHelp('spruenge');
  const VOLTAS = [['', '–'], ['1', '1.'], ['2', '2.'], ['3', '3.'], ['4', '4.'], ['1,2', '1., 2.'], ['1,2,3', '1., 2., 3.']];
  A.VOLTAS = VOLTAS;
  /** Submenu "Repeat" of bar i. */
  function repeatItems(i) {
    const h = S.doc.bars[i], R = TC.barRange(), vk = (h.volta || []).join(',');
    const items = [
      { label: 'Repeat starts here |:', checked: !!h.repeatStart, action: () => A.toggleRepeatStart(i) },
      { label: 'Repeat ends here :|', submenu: [0, 2, 3, 4, 5, 6].map((n) => ({
        label: n ? tr('{n} times', { n }) : tr('none'), checked: (h.repeatEnd || 0) === n, action: () => A.setRepeatEnd(n, i),
      })) },
      { label: 'Ending (1st / 2nd time bar)', submenu: VOLTAS.map(([v, l]) => ({ label: l, checked: vk === v, action: () => A.setVolta(v, i) })) },
      '-',
      { label: 'Sign at the start', submenu: [['', '–'], ['segno', '𝄋 Segno (D.S. jumps here)'], ['coda', '⊕ Coda (the coda starts here)']]
        .map(([v, l]) => ({ label: l, checked: (h.mark || '') === v, action: () => A.setMark(v, i) })) },
      { label: 'At the end', submenu: [['', '–'], ['fine', 'Fine'], ['toCoda', 'To Coda ⊕']]
        .map(([v, l]) => ({ label: l, checked: (h.end || '') === v, action: () => A.setEnd(v, i) })) },
      { label: 'Jump back at the end', submenu: JUMP_LABELS.map(([v, l]) => ({ label: l, checked: (h.jump || '') === v, action: () => A.setJump(v, i) })) },
      ...(h.jump ? [{ label: 'Play the repeats after the jump', checked: !!h.jumpRep, action: () => A.toggleJumpRep(i) }] : []),
      { label: 'How jumps work…', action: A.jumpHelp },
    ];
    if (R && R[1] > R[0]) {
      items.unshift({ label: tr('Repeat bars {a}–{b}', { a: R[0] + 1, b: R[1] + 1 }), action: () => A.repeatSelection(2) },
        { label: tr('𝄋 Segno on bar {a}', { a: R[0] + 1 }), action: () => A.setMark('segno', R[0]) },
        { label: tr('D.S. al Coda after bar {b}', { b: R[1] + 1 }), action: () => A.setJump('dsCoda', R[1]) }, '-');
    }
    items.push('-', { label: 'Write the repeats out (bar numbers as in Cubase)…', action: A.unfoldRepeats, disabled: !TC.score.hasRepeats(S.doc) });
    return items;
  }

  /** Select the bars from the selected one (or `from`) up to bar i (e.g. to play / loop them). */
  A.selectBarsTo = function (i, from) {
    i = Number(i);
    if (!S.doc.bars[i]) return;
    if (from !== undefined && from !== null) TC.selectBar(from);
    if (S.selBar === null) TC.selectBar(i);
    else TC.selectBar(i, true);
    S.selection.clear();
    TC.refresh();
    const [a, b] = TC.barRange();
    TC.ui.hint(a === b ? tr('Bar {n} selected', { n: a + 1 }) : tr('Bars {a}–{b} selected', { a: a + 1, b: b + 1 }));
  };

  /** Bar menu → Chord: the scale-degree chords for a place of bar i, typing one, removing. */
  /**
   * The bar menu's chords, at the place chosen in bar i as in the panel (A.slotOf - Rückmeldung 2026-12-23: at the
   * selected note, not always on beat 1): a selected note's place, else a place tapped in the panel, else beat 1.
   */
  function chordItems(i, t = chordTick(i)) {
    const P = TC.pitch, sc = TC.score.harmonyScale(S.doc, i), sev = !!S.settings.chordSev;
    const cur = (S.doc.bars[i].chords || []).find((c) => c.t === t);
    const items = P.degreeChords(sc, sev).map((c) => ({
      label: `${P.chordName(c, de())}   ${c.roman}`, checked: !!(cur && cur.deg === c.deg && !!cur.sev === sev),
      action: () => A.setChordDeg(c.deg, i, t),
    }));
    return items.concat(['-', { label: 'Type a chord…', action: () => A.editChord(i, t) },
      { label: 'Seventh chords', checked: sev, action: A.toggleChordSev },
      '-',
      cur ? { label: 'Remove this chord', action: () => A.clearChord(t, i) } : null,
      { label: 'Remove the chords of this bar', action: () => A.clearBarChords(i), disabled: !S.doc.bars[i].chords }]);
  }
  /** "Chord on 1 ▸" / "Chord on 2+ ▸": where the bar menu's chords go. */
  const chordRow = (i) => {
    const t = chordTick(i);
    return { label: tr('Chord on {at}', { at: TC.rhythm.countLabel(t, S.doc.bars[i].ts) }), raw: true, submenu: chordItems(i, t) };
  };

  /** Right-click / long press on bar i; before: the bar selected until then (offers "bars before … to i"). */
  A.barMenu = function (i, x, y, before) {
    const h = S.doc.bars[i];
    const R = TC.barRange();
    const multi = R && R[1] > R[0];
    // copy / duplicate / clear / delete work on all selected bars when the menu is opened on one of them
    const [ra, rb] = rangeAt(i), many = rb > ra, ab = { a: ra + 1, b: rb + 1 };
    const clipN = S.clipboard ? (S.clipboard.bars ? S.clipboard.bars.length : 1) : 0;
    const extend = before !== undefined && before !== null && before !== i && !(multi && i >= R[0] && i <= R[1])
      ? { label: tr('Select bars {a}–{b}', { a: Math.min(before, i) + 1, b: Math.max(before, i) + 1 }), action: () => A.selectBarsTo(i, before) }
      : null;
    const play = multi && i >= R[0] && i <= R[1]
      ? { label: tr('Play bars {a}–{b}', { a: R[0] + 1, b: R[1] + 1 }), action: () => TC.player.play(), shortcut: tr('Space') }
      : { label: 'Play from here', action: () => TC.player.play(i), shortcut: tr('Space') };
    const sigs = (mode) => TC.TIME_SIGS.map((ts) => ({
      label: ts.join('/'), checked: h.ts.join('/') === ts.join('/'), action: () => A.setTimeSig(ts.join('/'), i, mode),
    })).concat(['-', { label: 'Other…', action: () => A.customTimeSig(i, mode) }]);
    const groups = TC.beamChoices(h.ts);
    const cur = (TC.beamGroups(h.ts, h.beam) || []).join('+');
    const beamItems = groups.map((g, k) => ({
      label: g.join('+') + (k === 0 ? ' ' + tr('(default)') : ''), checked: g.join('+') === cur,
      action: () => A.setBeam(k === 0 ? 'default' : g.join('+'), i),
    }));
    // grouped (Rückmeldung 2026-12-23: keep the menu short): time signature, breaks and inserting a bar each one row
    // with a submenu; copy / paste / duplicate / play stay flat (often used, their keys shown)
    const nextBar = S.doc.bars[i + 1];
    const breaks = [
      { label: 'Line break after this bar', checked: !!(nextBar && nextBar.lineBreak), action: () => A.toggleBreakAfter(i), disabled: i === S.doc.bars.length - 1 },
      { label: 'New line from this bar', checked: !!h.lineBreak, action: () => A.toggleLineBreak(i), disabled: i === 0 },
      { label: 'New page from this bar', checked: !!h.pageBreak, action: () => A.togglePageBreak(i), disabled: i === 0 },
    ];
    const anyBreak = breaks.some((b) => b.checked && !b.disabled);
    // found by "Check notes" in these bars: on top (why the bar is held, most likely)
    const fix = A.fixMenuItem(A.fixBarScopes(i));
    TC.menu.open([
      fix, fix && '-',
      { label: tr('Time signature') + ': ' + h.ts.join('/'), raw: true, submenu: [
        { label: 'From here', submenu: sigs('from') },
        { label: 'This bar only', submenu: sigs('only') },
        { label: 'This bar only, the notes after it move along', submenu: sigs('shift') },
      ] },
      beamItems.length ? { label: 'Beam groups', submenu: beamItems } : null,
      { label: 'Repeat & jump', submenu: repeatItems(i) },
      '-',
      extend,
      play,
      A.sections().length ? { label: 'Jump to', submenu: sectionItems() } : null,
      '-',
      { label: many ? tr('Copy bars {a}–{b}', ab) : 'Copy bar', action: () => A.copyBar(i), shortcut: 'Ctrl+C' },
      // (several tracks: also only the one being written)
      S.doc.tracks.filter((t) => !t.lh).length > 1 ? { label: tr(many ? 'Copy bars {a}–{b} – only "{track}"' : 'Copy bar – only "{track}"', Object.assign({ track: TC.curTrack().name }, ab)), action: () => A.copyTrackBar(i), shortcut: 'Ctrl+Alt+C' } : null,
      { label: (clipN > 1 ? tr('Paste {n} bars from here', { n: clipN }) : tr('Paste into this bar')) + (S.clipboard && S.clipboard.only ? ' – ' + tr('only "{track}"', { track: TC.curTrack().name }) : ''), action: () => A.pasteBar(i), shortcut: 'Ctrl+V', disabled: !S.clipboard },
      { label: many ? tr('Duplicate bars {a}–{b}', ab) : 'Duplicate bar', action: () => A.duplicateBar(i), shortcut: 'Ctrl+D' },
      TC.curTrack().bars[i].simile ? { label: 'Show the notes instead of %', action: () => A.simileToNotes(i) }
        : { label: 'Repeat the bar before (%)', action: () => A.toggleSimile(i), disabled: i === 0 },
      TC.score.repeatAround(S.doc, i) ? { label: tr('Write this repeat out (bars {a}–{b}, {n}×)', (() => { const r = TC.score.repeatAround(S.doc, i); return { a: r.from + 1, b: r.to + 1, n: r.times }; })()), action: () => A.unfoldSection(i) } : null,
      '-',
      { label: TC.tr('Tempo from here…') + (i > 0 && h.tempo ? ` (${h.tempo})` : ''), action: () => A.editBarTempo(i) },
      { label: 'Part / text above the bar…', action: () => A.editMarker(i) },
      chordRow(i),
      { label: 'Line / page break', checked: anyBreak, submenu: breaks },
      '-',
      { label: 'Insert bar', submenu: [
        { label: 'Before this bar', action: () => A.insertBarBefore(i) },
        { label: 'After this bar', action: () => A.insertBarAfter(i) },
      ] },
      { label: many ? tr('Clear bars {a}–{b}', ab) : 'Clear bar', action: () => A.clearBar(i) },
      { label: many ? tr('Delete bars {a}–{b}', ab) : 'Delete bar', action: () => A.deleteBar(i), disabled: S.doc.bars.length < 2 },
    ].filter(Boolean), x, y);
  };
})(window.TC);
