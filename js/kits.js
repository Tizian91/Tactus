'use strict';
/*
 * Kit profiles: which key of a drum VST plays which Tactus instrument.
 *
 * The instruments are fixed (TC.DRUM_ARTS: line and notehead come from the notation layout),
 * a profile only says which input note(s) of the VST's Cubase drum map belong to each one.
 * So no instrument can end up on a wrong line. The first key of an instrument is used for
 * export, the others are recognised on import (e.g. EZDrummer has four keys for "hi-hat closed").
 *
 *   profile = { id, name, mapName, drm, assign: { artId: [inote, …] } }
 *     drm   the vendor's drum map (text of the .drm file): key names, output notes, order
 *
 * Profiles live in the browser (localStorage 'tactus.kits') and can be exported / imported as
 * one file (*.tactus-kits.json). From a profile Tactus writes a Cubase drum map with the
 * notation of Tactus (display note from the line, notehead, instrument / technique).
 */
(function (TC) {
  const K = (TC.kits = {});
  const C = TC.cubase;
  const KEY = 'tactus.kits';

  // ---- Tactus instrument <-> drum map role (js/cubase.js) ---------------------------------

  /** Role (cubase.js) of each Tactus instrument: gives Cubase instrument / technique. */
  K.ART_ROLE = {
    36: 'kick', 35: 'kick2', 38: 'snare', 37: 'sidestick', 91: 'rimshot', 40: 'snare2', 39: 'clap', 54: 'tambourine',
    50: 'tomHigh', 48: 'tomMid', 47: 'tomMidLow', 45: 'tomLow', 43: 'tomFloor', 41: 'tomFloor2',
    42: 'hhClosed', 92: 'hhHalf', 46: 'hhOpen', 44: 'hhPedal',
    51: 'ride', 93: 'rideEdge', 53: 'rideBell', 94: 'ride:muted', 126: 'ride2', 59: 'ride2Edge', 127: 'ride2Bell',
    49: 'crash1', 97: 'crash1:muted', 57: 'crash2', 98: 'crash2:muted',
    52: 'china', 96: 'china:muted', 55: 'splash', 95: 'splash:muted', 56: 'cowbell',
    244: 'hhPedalOpen', 82: 'shaker', 75: 'accent',
    250: 'tomHigh:rimshot', 248: 'tomMid:rimshot', 247: 'tomMidLow:rimshot', 245: 'tomLow:rimshot', 243: 'tomFloor:rimshot', 241: 'tomFloor2:rimshot',
    350: 'tomHigh:rim', 348: 'tomMid:rim', 347: 'tomMidLow:rim', 345: 'tomLow:rim', 343: 'tomFloor:rim', 341: 'tomFloor2:rim',
  };
  /** Role -> Tactus instrument for the automatic assignment (variants join their instrument). */
  K.ROLE_ART = Object.assign({}, ...Object.entries(K.ART_ROLE).map(([id, r]) => ({ [r]: +id })), {
    snareEdge: 38, snare2: 40, snareRim: 37, clapPerc: 39, // rim only ~ side stick; BeatMaker's clap-like FX 1
    // more crashes join the two crash lines (high / low, like crash L / R), so the score stays
    // readable; the keys still sound different in the VST
    crash3: 49, crash4: 57, 'crash3:muted': 97, 'crash4:muted': 98,
  });

  // ---- Staff line <-> pitch (treble clef positions, as Cubase display notes) --------------

  const SEMI = [0, 2, 4, 5, 7, 9, 11];
  const F5 = 5 * 7 + 3; // diatonic index of F5 (top line = line 0)
  K.linePitch = function (line) {
    const d = F5 - line, oct = Math.floor(d / 7), deg = d - oct * 7;
    return 12 * (oct + 1) + SEMI[deg];
  };
  K.lineName = function (line) {
    const d = F5 - line, oct = Math.floor(d / 7), deg = d - oct * 7;
    return 'CDEFGAB'[deg] + oct;
  };
  /** Cubase notehead set of a Tactus notehead (used when the role has none). */
  const CUBASE_HEAD = { normal: 0, x: 34, circleX: 3, circleSlash: 3, heavyX: 34, heavyXHat: 34, diamond: 25, triangle: 28, slashed: 0 };

  /** Cubase notation of a Tactus instrument in the current layout. */
  /**
   * Cubase drum maps always get the Tactus layout, whatever the view shows: in the Guitar Pro
   * layout "crash medium" shares the hi-hat line (only a bolder cross), Cubase would show both alike.
   */
  K.LAYOUT = 'tactus';
  K.place = (a) => TC.drums.inLayout(a, K.LAYOUT);

  /** Cubase notation of a Tactus instrument. */
  K.styleOf = function (a) {
    const pl = K.place(a), role = K.ART_ROLE[a.id];
    const s = (role && C.style(role)) || { head: CUBASE_HEAD[pl.head] || 0, instrument: '', technique: '' };
    return { display: K.linePitch(pl.line), head: s.head, instrument: s.instrument, technique: s.technique, old: C.OLD_HEAD[pl.head] || 0 };
  };

  // ---- Profiles (pure) ------------------------------------------------------------------

  const parsed = new Map();
  /** The parsed vendor drum map of a profile (cached). */
  K.map = function (p) {
    if (!parsed.has(p.drm)) parsed.set(p.drm, C.parse(p.drm));
    return parsed.get(p.drm);
  };

  /** A key without a real name ("", "-", Cubase's "Sound 12"). */
  K.noName = (e) => !e.name || /^-+$/.test(e.name.trim()) || /^sound \d+$/i.test(e.name);
  /** MIDI channel of a key: -1 in a drum map means "the track's channel" - drums: channel 10 (9). */
  K.channel = (e) => (e && e.channel >= 0 && e.channel <= 15 ? e.channel : 9);

  /**
   * Keys of a profile's drum map that can be chosen (in Cubase's order): named ones, and unnamed
   * ones that were set up (instrument or display note set) - e.g. UJAM's keys 30 and 34.
   */
  K.keys = function (p) {
    const m = K.map(p), by = new Map(m.entries.map((e) => [e.inote, e]));
    if (p.blank) return m.entries.slice().sort((a, b) => a.inote - b.inote); // own profile: every key
    const order = m.order.concat(m.entries.map((e) => e.inote)).filter((n, i, a) => a.indexOf(n) === i);
    return order.map((n) => by.get(n)).filter((e) => e && (!K.noName(e) || e.instrument || (e.display !== 0 && e.display !== e.inote)));
  };

  /**
   * A profile without a maker's drum map (most makers have none): 128 keys, each playing its own
   * note. gm: start with General MIDI (36 kick, 38 snare, 42 hi-hat …) - many drum VSTs follow it
   * for the main sounds; every key is then checked by ear (▶) and corrected.
   */
  K.blank = function (name, gm = true) {
    const assign = {};
    if (gm) {
      for (let n = 0; n < 128; n++) {
        const own = TC.drums.byId(n), a = own && own.midi === n ? own : TC.DRUM_ARTS.find((x) => x.midi === n);
        if (a && !assign[a.id]) assign[a.id] = [n];
      }
    }
    return { id: 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, mapName: name,
      drm: C.blank(name), assign, blank: true };
  };

  /**
   * Ready-made profiles for free drum VSTs (keys taken from the makers' key charts; no file of the
   * maker is shipped). Kit profiles → "New from template…".
   */
  K.TEMPLATES = [
    { id: 'gm', name: 'General MIDI (Groove Agent SE, Windows …)', gm: true },
    {
      id: 'mt-power-drum-kit-2', name: 'MT Power Drum Kit 2',
      // Manda Audio, free; Kick 36, Snare 38 (+39, 40), Side-stick 37, Toms Hi 48 (+50) / Mid 45 (+47) / Low 41 (+43),
      // Hi-hat closed 42 (+62, 63) / half 44 (+61) / open 46 (+60) / pedal 65, Crash R (main) 57 / choked 58, Crash L 49,
      // Splash 55, China 52, Ride 51 / bell 53
      assign: { 36: [36], 38: [38, 39, 40], 37: [37], 48: [48, 50], 47: [45, 47], 43: [41, 43],
        42: [42, 62, 63], 92: [44, 61], 46: [46, 60], 44: [65], 49: [57], 97: [58], 57: [49], 55: [55], 52: [52], 51: [51], 53: [53] },
    },
    {
      // Toontrack Superior Drummer 3, its own MIDI mapping (the "MIDI Mapping Keys" list in SD3, read 2026-12-03 from the
      // user's SD3; keys 0 … 5 not shown there) - the key names as SD3 shows them; Tactus assigns them by name (cubase.js:
      // the cymbals by number, the General MIDI keys first). Snare brush keys 126 / 127: their names cut off in SD3's list.
      id: 'superior-drummer-3', name: 'Superior Drummer 3', mapName: 'Superior Drummer 3',
      names: Object.assign({}, ...[
        'Snare: Zone Trigger', 'Hi-Hat: Edge Trigger', 'Hi-Hat: Tip Trigger', 'Hi-Hat: Bell Trigger', 'Hi-Hat: Closed Pedal', 'Hi-Hat: Closed Tip',
        'Hi-Hat: Open Tip 0', 'Hi-Hat: Open Tip 1', 'Hi-Hat: Open Tip 2', 'Hi-Hat: Open Tip 3', 'Hi-Hat: Open Tip 4', 'Hi-Hat: Open Tip 5',
        'Hi-Hat: Edge Trigger', 'Hi-Hat: Tip Trigger', 'Hi-Hat: Shaft Trigger', 'Hi-Hat: Closed Pedal', 'Hi-Hat: Closed Edge', 'Hi-Hat: Open Pedal',
        'Hi-Hat: Open Edge 1', 'Hi-Hat: Open Edge 2', 'Hi-Hat: Open Edge 3', 'Cymbal 2: Bow Tip', 'Cymbal 2: Bell Shank', 'Ride: Bow Shank',
        'Ride: Bell Tip', 'Cymbal 4: Bow Tip', 'Cymbal 4: Bell Shank', 'Snare: Edge', 'Kick: Open', 'Kick: Hit', 'Kick: Open', 'Snare: Sidestick',
        'Snare: Center', 'Snare: Closed Roll', 'Snare: Rimshot', 'Floortom 2: Center', 'Hi-Hat: Closed Tip', 'Floortom 1: Center',
        'Hi-Hat: Closed Pedal', 'Racktom 3: Center', 'Hi-Hat: Open Edge 2', 'Racktom 2: Center', 'Racktom 1: Center', 'Cymbal 2: Crash',
        'Cymbal 2: Mute Hit', 'Ride: Bow Tip', 'Cymbal 5: Crash', 'Ride: Bell Shank', 'Cymbal 5: Mute Hit', 'Cymbal 3: Crash', 'Cymbal 3: Mute Hit',
        'Cymbal 4: Crash', 'Cymbal 4: Mute Hit', 'Ride: Edge', 'Hi-Hat: Open Edge 4', 'Hi-Hat: Closed Tip', 'Hi-Hat: Tight Edge', 'Hi-Hat: Tight Tip',
        'Hi-Hat: Open Edge 0', 'Hi-Hat: Sequenced Hits', 'Snare: Backward Swirl', 'Snare: Forward Swirl', 'Snare: Muted', 'Snare: Flam',
        'Snare: Muted Accent', 'Snare: Rim Only', 'Floortom 2: Rim Only', 'Floortom 2: Rimshot', 'Floortom 1: Rim Only', 'Floortom 1: Rimshot',
        'Snare: Sidestick', 'Racktom 3: Rim Only', 'Racktom 3: Rimshot', 'Racktom 2: Rim Only', 'Racktom 2: Rimshot', 'Racktom 1: Rim Only',
        'Racktom 1: Rimshot', 'Cymbal 1: Mute Hit', 'Cymbal 1: Bow Tip', 'Cymbal 1: Bell Shank', 'Cymbal 1: Crash', 'Cymbal 1: Bow Shank',
        'Cymbal 1: Bell Tip', 'Cymbal 2: Bow Tip', 'Cymbal 2: Bell Shank', 'Cymbal 2: Crash', 'Cymbal 2: Bow Shank', 'Cymbal 2: Bell Tip',
        'Cymbal 2: Mute Hit', 'Cymbal 3: Mute Hit', 'Cymbal 3: Bow Tip', 'Cymbal 3: Bell Shank', 'Cymbal 3: Crash', 'Cymbal 3: Bow Shank',
        'Cymbal 3: Bell Tip', 'Cymbal 4: Bow Tip', 'Cymbal 4: Bell Shank', 'Cymbal 4: Crash', 'Cymbal 4: Bow Shank', 'Cymbal 4: Bell Tip',
        'Cymbal 4: Mute Hit', 'Cymbal 5: Mute Hit', 'Cymbal 5: Bow Tip', 'Cymbal 5: Bell Shank', 'Cymbal 5: Crash', 'Cymbal 5: Bow Shank',
        'Cymbal 5: Bell Tip', 'Ride: Bow Tip', 'Ride: Bell Shank', 'Ride: Edge', 'Ride: Bow Shank', 'Ride: Bell Tip', 'Ride: Mute Hit',
        'Hi-Hat: Closed Bell', 'Hi-Hat: Open Bell 0', 'Hi-Hat: Open Bell 1', 'Hi-Hat: Open Bell 2', 'Hi-Hat: Open Bell 3', 'Hi-Hat: Open Bell 4',
        'Snare: Off Center', 'Snare: Backward Brush', 'Snare: Forward Brush',
      ].map((name, k) => ({ [k + 6]: name }))),
    },
    {
      // GetGood Drums One Kit Wonder: Architects, its mapping preset "Invasion" (Settings → Articulations, read 2026-12-03 from
      // the user's plugin; GGD counts C3 = 60: Kick C1 = 36). The key names as GGD shows them; assigned here by hand - "Tom 1"
      // does not say which tom (Tom 1 high, Tom 2 mid, Tom 3 the floor tom; check with ▶). The mini china has no instrument of
      // Tactus (a free key - "what's missing" can use it); the CC hi-hat and the X-hats count as the closed hi-hat (import).
      id: 'ggd-architects', v: 2, name: 'GGD One Kit Wonder: Architects (Invasion)', mapName: 'GGD Architects', // (v 2: CC hi-hat, X-hats)
      names: {
        36: 'Kick: Hit', 38: 'Snare: Hit', 37: 'Snare: Cross Stick', 43: 'Tom 1: Hit', 47: 'Tom 2: Hit', 45: 'Tom 3: Hit',
        51: 'Ride: Bell', 50: 'Ride: Bow', 52: 'Ride: Crash', 53: 'Ride: Choke',
        48: 'Crash Main L: Hit', 72: 'Crash Main L: Choke', 49: 'Crash Main R: Hit', 73: 'Crash Main R: Choke', 74: 'Crash Wide R: Hit', 75: 'Crash Wide R: Choke',
        60: 'Hats: Tip Tight', 61: 'Hats: Edge Tight', 42: 'Hats: Tip Closed', 62: 'Hats: Edge Closed', 63: 'Hats: Open 1', 64: 'Hats: Open 2',
        46: 'Hats: Open 3', 41: 'Hats: Pedal', 65: 'Hats: CC',
        44: 'China: Hit', 67: 'China: Choke', 55: 'Splash: Hit', 68: 'Splash: Choke', 69: 'Mini China: Hit', 70: 'Mini China: Choke', 83: 'X-Hats: Hit',
      },
      // Tactus instrument -> keys (the first one is written): main R = crash high (on 49, as in General MIDI), main L = crash medium,
      // wide R joins crash high; ride crash = the ride's edge; open 1 / 2 = half open, open 3 = open
      assign: {
        36: [36], 38: [38], 37: [37], 50: [43], 48: [47], 45: [45],
        51: [50], 53: [51], 93: [52], 94: [53],
        49: [49, 74], 97: [73, 75], 57: [48], 98: [72],
        42: [42, 62, 60, 61, 65, 83], 92: [63, 64], 46: [46], 44: [41], // (65 "Hats: CC", 83 "X-Hats": read as the closed hi-hat on import - not lost)
        52: [44], 96: [67], 55: [55], 95: [68],
      },
    },
  ];
  /** A new profile from a template (its own id; the drum map for Cubase is made from the instruments). */
  K.fromTemplate = function (id) {
    const t = K.TEMPLATES.find((x) => x.id === id);
    if (!t) return null;
    // a maker's key names (no file of the maker shipped): a drum map from them, assigned by name like a .drm
    // (names and an assignment: the names only shown, the keys as given - a maker whose names do not say enough)
    if (t.names) {
      const q = K.fromDrm(C.blank(t.mapName || t.name, 9, t.names), t.name);
      if (t.assign) q.assign = JSON.parse(JSON.stringify(t.assign));
      q.template = t.id;
      q.templateV = t.v || 1;
      return q;
    }
    const q = K.blank(t.name, !!t.gm);
    if (t.assign) q.assign = JSON.parse(JSON.stringify(t.assign));
    q.template = t.id;
    return q;
  };

  /** Assignment guessed from the key names (and known misleading names of a map). */
  K.autoAssign = function (map) {
    const known = C.knownRoles(map);
    const by = new Map(map.entries.map((e) => [e.inote, e]));
    const order = map.order.concat(map.entries.map((e) => e.inote)).filter((n, i, a) => a.indexOf(n) === i);
    const assign = {};
    for (const n of order) {
      const e = by.get(n);
      if (!e) continue;
      const art = K.ROLE_ART[known[n] || C.roleOf(e)];
      if (art && TC.drums.byId(art)) (assign[art] = assign[art] || []).push(n);
    }
    // a key whose output note another instrument's key also sends is probably mislabelled: not first
    const odd = new Set(K.suspicious({ assign }, map).map((e) => e.inote));
    for (const id of Object.keys(assign)) assign[id] = assign[id].filter((n) => !odd.has(n)).concat(assign[id].filter((n) => odd.has(n)));
    // keys the map's maker means as the main one (C.FIRST) come first
    const first = C.first(map.name), rank = (n) => (first.includes(n) ? first.indexOf(n) : first.length);
    if (first.length) for (const id of Object.keys(assign)) assign[id] = assign[id].map((n, i) => [n, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map((x) => x[0]);
    return assign;
  };

  /**
   * Assigned keys whose output note (ONote) is also sent by a key of another instrument,
   * e.g. EZDrummer key 40 "Hi-Hat Closed Tip" -> 43, the note of "Floortom 1".
   */
  K.suspicious = function (p, map = K.map(p)) {
    const by = new Map(map.entries.map((e) => [e.inote, e]));
    const arts = new Map(); // onote -> Set of instruments
    for (const [id, notes] of Object.entries(p.assign)) {
      for (const n of notes) {
        const e = by.get(n);
        if (!e) continue;
        if (!arts.has(e.onote)) arts.set(e.onote, new Set());
        arts.get(e.onote).add(+id);
      }
    }
    const out = [];
    for (const [id, notes] of Object.entries(p.assign)) {
      for (const n of notes) {
        const e = by.get(n);
        if (e && arts.get(e.onote).size > 1 && e.inote !== e.onote) out.push(Object.assign({ art: +id }, e));
      }
    }
    return out;
  };

  /** A profile from the key names of another program (Reaper .txt, Studio One .pitchlist), or null. */
  K.fromNames = function (text, name) {
    const r = C.parseNames(text);
    if (!r) return null;
    const q = K.fromDrm(C.blank(name, 9, r.names), name);
    q.mapName = name;
    q.from = r.format;
    return q;
  };
  /** Name of every key of a profile for other programs: Tactus' instrument where assigned, else the maker's name. */
  K.keyNames = function (p) {
    const out = [];
    for (const e of K.map(p).entries) {
      const art = K.artOfKey(p, e.inote);
      const name = art !== null ? TC.drums.label(TC.drums.byId(art)) : K.noName(e) ? '' : e.name.trim();
      if (name) out.push({ note: e.inote, name });
    }
    return out;
  };
  K.toReaper = (p) => C.toReaper(K.keyNames(p));
  K.toPitchList = (p) => C.toPitchList(K.keyNames(p));

  K.fromDrm = function (text, name) {
    const map = C.parse(text);
    return { id: 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: name || map.name.replace(/\s*\[\d+\]$/, ''),
      mapName: map.name, drm: text, assign: K.autoAssign(map) };
  };

  /** Sets the keys of an instrument; a key belongs to one instrument only. */
  K.setKeys = function (p, artId, notes) {
    notes = notes.filter((n, i, a) => Number.isInteger(n) && n >= 0 && n <= 127 && a.indexOf(n) === i);
    delete p.assign[artId];
    for (const id of Object.keys(p.assign)) {
      p.assign[id] = p.assign[id].filter((n) => !notes.includes(n));
      if (!p.assign[id].length) delete p.assign[id];
    }
    if (notes.length) p.assign[artId] = notes;
    if (p.subst && notes.length) K.setSubst(p, artId, 'auto'); // it has a key of its own now
  };

  /** Instrument a key plays in a profile (null = none). */
  K.artOfKey = function (p, inote) {
    for (const [id, notes] of Object.entries(p.assign)) if (notes.includes(inote)) return +id;
    return null;
  };

  /** Recognised drum keys of the map that no Tactus instrument uses (e.g. tom rim shots, crash 3). */
  K.unassigned = function (p) {
    const known = C.knownRoles(K.map(p));
    return K.keys(p).filter((e) => K.artOfKey(p, e.inote) === null && (known[e.inote] || C.roleOf(e)));
  };

  /**
   * Assigned instruments of different kinds that would look the same in Cubase (display note and
   * notehead), e.g. hi-hat and a crash. Variants of one kind (ride / ride edge) are fine.
   */
  K.lookalikes = function (p) {
    const groups = new Map();
    for (const a of K.rows()) {
      if (!p.assign[a.id]) continue;
      const s = K.styleOf(a), k = s.display + '|' + s.head;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(a);
    }
    return [...groups.values()].filter((g) => new Set(g.map((a) => a.el)).size > 1);
  };

  /** Instruments in the order of the dialog and of the Cubase map: top of the staff first. */
  K.rows = function () {
    return TC.DRUM_ARTS.map((a, i) => [a, i, K.place(a).line]).sort((x, y) => x[2] - y[2] || x[1] - y[1]).map((x) => x[0]);
  };

  /** Cubase drum map of a profile: every assigned key gets the notation of its instrument. */
  K.toDrm = function (p, opts = {}) {
    const styles = {}, order = [];
    for (const a of K.rows()) {
      for (const n of p.assign[a.id] || []) {
        styles[n] = K.styleOf(a);
        const e = K.map(p).entries.find((x) => x.inote === n);
        if (e && K.noName(e)) styles[n].name = TC.drums.label(a); // unnamed key: name it after the instrument
        order.push(n);
      }
    }
    // drum keys without a Tactus instrument: placed like their kind, but no Cubase instrument,
    // so they cannot be mistaken for one of ours
    const known = C.knownRoles(K.map(p));
    for (const e of K.unassigned(p)) {
      const s = C.style(known[e.inote] || C.roleOf(e));
      if (s) styles[e.inote] = { display: s.display, head: s.head, instrument: '', technique: '', old: C.OLD_FROM_SET[s.head] || 0 };
    }
    // opts.legacy: Cubase 13 and older (head symbols only, no instruments / techniques)
    return C.write(p.drm, styles, { name: p.name + (opts.legacy ? ' (Tactus, Cubase 13)' : ' (Tactus)'), order, legacy: !!opts.legacy });
  };

  // ---- Instruments of a score the profile lacks -------------------------------------------
  //
  // p.subst = { artId: otherArtId | 0 }   chosen by the user: play it as that instrument of the
  // profile, or 0 = not at all. Without a choice the related instrument (js/midi.js FALLBACK).

  /**
   * The tracks that play with kit profile p (their own, or the one of the score); p undefined, or a
   * profile no track uses (checked from the kit profile dialog): all of them.
   */
  const tracksOf = (doc, p) => {
    const list = p === undefined ? [] : doc.tracks.filter((t) => K.ofTrack(doc, t) === p);
    return list.length ? list : doc.tracks;
  };

  /** How often each instrument occurs in the score (in the tracks that use profile p): Map artId -> count. */
  K.used = function (doc, p) {
    const n = new Map();
    for (const b of tracksOf(doc, p).flatMap((t) => t.bars)) for (const v of b.voices) for (const ev of v) {
      for (const x of ev.notes) n.set(x.art, (n.get(x.art) || 0) + 1);
    }
    return n;
  };

  /**
   * Instruments of the score without a key in the profile:
   * [{ art, count, by: artId played instead | null, silent, chosen: the user decided }]
   */
  K.check = function (doc, p) {
    if (!p) return [];
    const out = [];
    for (const [art, count] of K.used(doc, p)) {
      if ((p.assign[art] || []).length) continue;
      const a = TC.drums.byId(art);
      if (!a) continue;
      const report = { replaced: new Map(), missing: new Set() };
      const k = TC.midi.keyFor(a, p, report);
      const chosen = !!p.subst && Object.prototype.hasOwnProperty.call(p.subst, art);
      out.push({ art, count, by: k ? report.replaced.get(art) || null : null, silent: !k, chosen });
    }
    return out.sort((x, y) => y.count - x.count);
  };

  /** The user's choice for an instrument the profile lacks: 'auto', 0 (silent) or an instrument id. */
  K.setSubst = function (p, art, value) {
    p.subst = p.subst || {};
    if (value === 'auto') delete p.subst[art];
    else p.subst[art] = Number(value) || 0;
    if (!Object.keys(p.subst).length) delete p.subst;
  };

  /** Keys of the profile no instrument uses yet (offered for an instrument it lacks). */
  K.freeKeys = (p) => K.keys(p).filter((e) => K.artOfKey(p, e.inote) === null);

  /**
   * In the score: every note of instrument `from` becomes `to` (the notation changes); where the
   * same beat already has `to`, the note goes. Returns how many notes changed.
   */
  K.replaceInScore = function (doc, from, to, p) {
    let n = 0;
    for (const b of tracksOf(doc, p).flatMap((t) => t.bars)) for (const v of b.voices) for (const ev of v) {
      if (!ev.notes.some((x) => x.art === from)) continue;
      const has = b.voices.some((w) => w.some((e) => e.tick === ev.tick && e.notes.some((x) => x.art === to)));
      if (has) ev.notes = ev.notes.filter((x) => x.art !== from);
      else ev.notes.forEach((x) => { if (x.art === from) x.art = to; });
      n++;
    }
    // empty beats left behind are dropped
    for (const b of tracksOf(doc, p).flatMap((t) => t.bars)) b.voices = b.voices.map((v) => v.filter((ev) => ev.notes.length));
    return n;
  };

  // ---- Storage ----------------------------------------------------------------------------

  K.list = [];
  K.load = function () {
    try {
      const d = JSON.parse(localStorage.getItem(KEY) || 'null');
      K.list = d && Array.isArray(d.profiles) ? d.profiles.filter((p) => p && p.drm && p.assign) : [];
    } catch (e) {
      K.list = [];
    }
    if (K.list.filter(K.upgrade).length) K.save();
  };
  /**
   * A profile made from an older version of its template (template.v): the keys the template gives now, where they are
   * still free in the profile, are added (2026-12-03: GGD's CC hi-hat and X-hats) - what was changed by hand stays.
   * Returns true when it changed.
   */
  K.upgrade = function (p) {
    const t = p && p.template && K.TEMPLATES.find((x) => x.id === p.template);
    if (!t || !t.assign || (p.templateV || 1) >= (t.v || 1)) return false;
    const keys = new Set(K.map(p).entries.map((e) => e.inote));
    for (const [art, notes] of Object.entries(t.assign)) {
      for (const n of notes) if (keys.has(n) && K.artOfKey(p, n) === null) (p.assign[art] = p.assign[art] || []).push(n);
    }
    p.templateV = t.v || 1;
    return true;
  };
  /** Keep the profiles in the browser; when connected also in Dropbox (fromSync: they came from there). */
  K.save = function (fromSync) {
    try {
      localStorage.setItem(KEY, JSON.stringify({ version: 1, profiles: K.list }));
    } catch (e) {
      return false;
    }
    if (!fromSync && TC.dropbox) TC.dropbox.kitsChanged();
    return true;
  };
  K.byId = (id) => K.list.find((p) => p.id === id) || null;

  // ---- Templates offered where a kit profile is chosen (Rückmeldung 2026-12-03: "Superior Drummer is not in the MIDI
  // export" - a template was only there after "New from template…") ------------------------------------------------------
  /** The templates no profile was made from yet (not General MIDI - that is offered anyway): [{ id, name }]. */
  K.openTemplates = () => K.TEMPLATES.filter((t) => !t.gm && !K.list.some((p) => p.template === t.id));
  /** The choices of a template in a list: [value 'tpl:<id>', label]. */
  K.templateChoices = () => K.openTemplates().map((t) => ['tpl:' + t.id, TC.tr ? TC.tr('Template: {name}', { name: t.name }) : 'Template: ' + t.name]);
  /**
   * A profile id from a list's value: 'tpl:<template>' - its profile (made from the template now, kept with the others;
   * one made before: that one); any other value as it is.
   */
  K.resolve = function (v) {
    const m = /^tpl:(.+)$/.exec(String(v || ''));
    if (!m) return v;
    const had = K.list.find((p) => p.template === m[1]);
    if (had) return had.id;
    const q = K.fromTemplate(m[1]);
    if (!q) return '';
    K.list.push(q);
    K.save();
    return q.id;
  };

  /**
   * A copy of a kit profile the score carries (doc.kitProfiles, K.embed) - for a device that does not have it: by id,
   * else by name.
   */
  K.inDoc = (doc, id, name) => {
    const list = (doc && Array.isArray(doc.kitProfiles)) ? doc.kitProfiles : [];
    return list.find((p) => p.id === id) || (name ? list.find((p) => p.name === name) : null) || null;
  };
  /** Is this profile only the score's copy (not among the profiles of this device)? */
  K.fromDoc = (p) => !!p && !K.list.includes(p);
  /** Kit profile of a score (doc.meta.kit; by name when the id is unknown here; else the copy it carries), null = General MIDI. */
  K.current = function (doc) {
    const m = doc && doc.meta;
    if (!m || (!m.kit && !m.kitName)) return null;
    return K.byId(m.kit) || K.list.find((p) => p.name === m.kitName) || K.inDoc(doc, m.kit, m.kitName);
  };

  /**
   * Kit profile of a track: its own (track.profile: an id, found by name on another computer;
   * 'gm' = General MIDI), else the one of the score. null = General MIDI.
   */
  K.ofTrack = function (doc, track) {
    if (!track || !track.profile) return K.current(doc);
    if (track.profile === 'gm') return null;
    return K.byId(track.profile) || K.list.find((p) => p.name === track.profileName) || K.inDoc(doc, track.profile, track.profileName);
  };
  /**
   * The score carries a copy of every kit profile it uses (doc.kitProfiles) - opened on another device, its drum VSTs
   * still get the right keys. Done when it is saved; a copy no profile of this device replaces stays.
   */
  K.embed = function (doc) {
    if (!doc || !Array.isArray(doc.tracks)) return;
    const used = new Map();
    const add = (p) => { if (p && p.id && !used.has(p.id)) used.set(p.id, p); };
    add(K.current(doc));
    doc.tracks.forEach((t) => { if (t.kind === 'drums' && t.profile && t.profile !== 'gm') add(K.ofTrack(doc, t)); });
    if (used.size) doc.kitProfiles = [...used.values()].map((p) => JSON.parse(JSON.stringify(p)));
    else delete doc.kitProfiles;
  };
  /** The score's copy of a kit profile becomes one of this device's profiles (and Dropbox's, when connected). */
  K.adopt = function (p) {
    if (!p || K.byId(p.id)) return false;
    K.list.push(JSON.parse(JSON.stringify(p)));
    K.save();
    return true;
  };
  /** A track names a kit profile that is not on this computer. */
  K.trackMissing = (doc, track) => !!track && !!track.profile && track.profile !== 'gm' && !K.ofTrack(doc, track);

  K.exportText = () => JSON.stringify({ format: 'tactus-kits', version: 1, profiles: K.list }, null, 1);
  /** Adds the profiles of an exported file (same id: replaced). Returns how many. */
  K.importText = function (text) {
    const d = JSON.parse(text);
    if (!d || d.format !== 'tactus-kits' || !Array.isArray(d.profiles)) throw new Error('not a Tactus kit file');
    let n = 0;
    for (const p of d.profiles) {
      if (!p || typeof p.drm !== 'string' || !p.assign) continue;
      const i = K.list.findIndex((q) => q.id === p.id);
      if (i >= 0) K.list[i] = p;
      else K.list.push(p);
      n++;
    }
    return n;
  };

  // ---- Dialog -----------------------------------------------------------------------------

  const tr = (s, v) => TC.tr(s, v);
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  let root = null, cur = null;

  K.isOpen = () => !!root;

  K.open = function () {
    K.load();
    if (!root) {
      root = document.createElement('div');
      root.className = 'dialog-backdrop';
      root.innerHTML = '<div class="dialog kit-dialog" role="dialog" aria-modal="true"></div>';
      root.addEventListener('click', onClick);
      root.addEventListener('change', onChange);
      root.addEventListener('pointerdown', (e) => { if (e.target === root) K.close(); });
      document.body.appendChild(root);
    }
    if (!K.byId(cur)) cur = K.list.length ? K.list[0].id : null;
    draw();
  };

  K.close = function () {
    if (root) root.remove();
    root = null;
    if (TC.refresh) TC.refresh(); // status bar: name of the kit profile
  };

  function keyLabel(e) {
    return `${e.inote} · ${K.noName(e) ? C.noteName(e.inote) : e.name}` + (e.onote !== e.inote ? ` (→ ${e.onote})` : '');
  }

  /** ▶: a key through the MIDI output (the drum VST plays it); without one: Tactus' sound of the instrument. */
  function audition(p, note) {
    const e = K.map(p).entries.find((x) => x.inote === note);
    if (TC.midiOut && TC.midiOut.sendKey(note, K.channel(e))) return;
    const art = K.artOfKey(p, note);
    if (art !== null && TC.audio) TC.audio.preview(TC.newDrumNote(art, {}));
  }

  let view = 'arts'; // 'arts': one row per instrument · 'keys': one row per key (like the maker's key chart)

  function playBtn(note) {
    return note === undefined || note === null ? '' : `<button type="button" class="icon play" data-k="play" data-note="${note}" title="${tr('Play this key')}">▶</button>`;
  }

  function draw() {
    const box = root.querySelector('.dialog');
    const p = K.byId(cur);
    const opts = K.list.map((q) => `<option value="${q.id}"${q.id === cur ? ' selected' : ''}>${esc(q.name)}</option>`).join('');
    let body = '';
    const midiHint = TC.midiOut && TC.midiOut.active() ? ''
      : `<p class="hint tight">${tr('▶ plays a key on your drum VST once a drum track has a MIDI output (at the track: "Plays on"). None has one now: ▶ plays Tactus\' sound of the instrument.')}</p>`;
    if (!p) {
      body = `<div class="kit-empty"><p>${tr('No kit profile yet.')}</p>
        <p class="hint">${tr('Load the drum map of your drum VST (Cubase .drm, or the note names for Reaper .txt / Studio One .pitchlist). Tactus guesses from the key names which key is which instrument; you only correct what does not fit.')}</p>
        <p class="hint">${tr('No drum map from the maker? Start without one: General MIDI is filled in, you check each key by ear (▶) and correct it.')}</p>
        <button type="button" data-k="new">${tr('Load drum map…')}</button> <button type="button" data-k="blank">${tr('New without drum map…')}</button> <button type="button" data-k="template">${tr('New from template…')}</button></div>`;
    } else if (view === 'keys') {
      // one row per key, in the order of the maker's key chart: key, ▶, which instrument
      const artOpts = (sel) => `<option value="">—</option>` + K.rows().map((a) =>
        `<option value="${a.id}"${a.id === sel ? ' selected' : ''}>${esc(TC.drums.label(a))} (${K.lineName(K.place(a).line)})</option>`).join('');
      const rows = K.keys(p).map((e) => {
        const art = K.artOfKey(p, e.inote), first = art !== null && p.assign[art][0] === e.inote;
        return `<tr class="${art === null ? 'none' : ''}">
          <td class="key">${e.inote} <span class="muted">${C.noteName(e.inote)}</span></td>
          <td class="name">${K.noName(e) ? '' : esc(e.name)}${e.onote !== e.inote ? ` <span class="muted">→ ${e.onote}</span>` : ''}</td>
          <td>${playBtn(e.inote)}</td>
          <td><select data-keyart="${e.inote}">${artOpts(art)}</select>${art !== null && !first ? ` <span class="muted" title="${tr('More key of this instrument (the first one is used for export)')}">+</span>` : ''}</td></tr>`;
      }).join('');
      body = `<p class="hint tight">${tr('Go through the key chart of your drum VST: play each key (▶) and choose what it is. A second key of an instrument becomes a "more key" (recognised on import).')}</p>${midiHint}
        <table class="kit-table"><thead><tr><th>${tr('Key')}</th><th>${tr('Name in the drum map')}</th><th></th><th>${tr('Instrument')}</th></tr></thead><tbody>${rows}</tbody></table>`;
    } else {
      const keys = K.keys(p);
      const rows = K.rows().map((a) => {
        const notes = p.assign[a.id] || [];
        const first = notes[0];
        const options = `<option value="">—</option>` + keys.map((e) => {
          const other = K.artOfKey(p, e.inote);
          const mark = other !== null && other !== a.id ? ' ◦' : '';
          return `<option value="${e.inote}"${e.inote === first ? ' selected' : ''}>${esc(keyLabel(e))}${mark}</option>`;
        }).join('');
        const pl = K.place(a), g = TC.HEADS[pl.head] || TC.HEADS.normal;
        return `<tr class="${notes.length ? '' : 'none'}">
          <td class="pos"><span class="mus-head">${g.g[0]}</span> ${K.lineName(pl.line)}</td>
          <td class="name">${esc(TC.drums.label(a))}</td>
          <td><select data-art="${a.id}">${options}</select></td>
          <td>${playBtn(first)}</td>
          <td><input type="text" data-extra="${a.id}" value="${notes.slice(1).join(', ')}" placeholder="${tr('more keys')}"></td></tr>`;
      }).join('');
      const free = K.unassigned(p), odd = K.suspicious(p), alike = K.lookalikes(p);
      body = `<p class="hint tight">${tr('Line and notehead are fixed per instrument (Tactus notation, also in the Cubase drum map). Choose the key of your drum map for each one; more keys (e.g. 11, 61) are recognised on import.')}</p>${midiHint}
        <table class="kit-table"><thead><tr><th>${tr('Line')}</th><th>${tr('Instrument')}</th><th>${tr('Key in the drum map')}</th><th></th><th>${tr('More keys')}</th></tr></thead><tbody>${rows}</tbody></table>
        ${alike.length ? `<p class="hint warn"><b>${tr('Look the same in Cubase (same line and notehead):')}</b> ${alike.map((g) => g.map((a) => esc(TC.drums.label(a))).join(' / ') + ' (' + K.lineName(K.place(g[0]).line) + ')').join(' · ')}</p>` : ''}
        ${odd.length ? `<p class="hint warn"><b>${tr('Please check (same output note as another instrument):')}</b> ${odd.map((e) => esc(keyLabel(e)) + ' = ' + esc(TC.drums.label(TC.drums.byId(e.art)))).join(' · ')}</p>` : ''}
        ${free.length ? `<details class="hint kit-free"><summary>${tr('{n} more keys of the drum map have no Tactus instrument (info)', { n: free.length })}</summary>${free.map((e) => esc(keyLabel(e))).join(' · ')}</details>` : ''}`;
    }
    box.innerHTML = `<header><h2>${tr('Kit profiles')} <a class="help-link" href="hilfe.html#kit-profile" target="tactus-help" title="${tr('Help: how this works')}">ⓘ</a></h2><button type="button" class="icon" data-k="close" title="${tr('Close')}">✕</button></header>
      <div class="kit-bar">
        ${K.list.length ? `<select data-k="pick">${opts}</select>` : ''}
        <button type="button" data-k="new">${tr('New from drum map…')}</button>
        <button type="button" data-k="blank">${tr('New without drum map…')}</button>
        <button type="button" data-k="template">${tr('New from template…')}</button>
        ${p && TC.state.doc && K.current(TC.state.doc) !== p ? `<button type="button" data-k="use" class="primary">${tr('Use for this score')}</button>` : p ? `<span class="muted">✓ ${tr('used by this score')}</span>` : ''}
        ${p ? `<button type="button" data-k="copy">${tr('Copy')}</button><button type="button" data-k="rename">${tr('Rename…')}</button><button type="button" class="danger" data-k="delete">${tr('Delete')}</button>` : ''}
      </div>
      ${p ? `<div class="kit-tabs"><button type="button" data-k="view" data-v="arts" class="${view === 'arts' ? 'active' : ''}">${tr('By instrument')}</button><button type="button" data-k="view" data-v="keys" class="${view === 'keys' ? 'active' : ''}">${tr('By key (key chart)')}</button></div>` : ''}
      <div class="kit-body">${body}</div>
      <footer>
        ${p ? `<button type="button" data-k="drm" class="primary" title="${tr('With noteheads, instruments and playing techniques')}">${tr('Drum map for Cubase 14+')}</button><button type="button" data-k="drm13" title="${tr('Older format: noteheads only (Cubase 13 knows no playing techniques)')}">${tr('… for Cubase 13 and older')}</button><button type="button" data-k="daw" title="${tr('Key names for the MIDI editor of Reaper or Studio One')}">${tr('Other DAWs…')}</button>` : ''}
        <span class="grow"></span>
        <button type="button" data-k="export"${K.list.length ? '' : ' disabled'}>${tr('Export profiles')}</button>
        <button type="button" data-k="import">${tr('Import profiles…')}</button>
      </footer>`;
  }

  function changed() {
    K.save();
    const scroll = root.querySelector('.kit-body').scrollTop;
    draw();
    root.querySelector('.kit-body').scrollTop = scroll;
  }

  function pickFile(accept, done) {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = accept;
    inp.addEventListener('change', () => {
      const f = inp.files && inp.files[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => done(String(r.result), f.name);
      r.readAsText(f);
    });
    inp.click();
  }

  function download(text, name, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  const fileName = (s) => s.replace(/[\\/:*?"<>|]+/g, '-');

  function onClick(e) {
    const b = e.target.closest('[data-k]');
    if (!b || b.tagName === 'SELECT') return;
    const p = K.byId(cur);
    switch (b.dataset.k) {
      case 'close': K.close(); break;
      case 'new':
        // a Cubase drum map, or the key names of Reaper (.txt) / Studio One (.pitchlist)
        pickFile('.drm,.txt,.pitchlist', (text, fname) => {
          const base = fname.replace(/\.(drm|txt|pitchlist)$/i, '').replace(/_/g, ' ');
          try {
            const q = /<DrumMap/.test(text) ? K.fromDrm(text) : K.fromNames(text, base);
            if (!q) throw new Error('unknown');
            if (!q.name) q.name = base;
            K.list.push(q);
            cur = q.id;
            changed();
          } catch (err) {
            alert(tr('This is not a drum map Tactus knows (Cubase .drm, Reaper .txt, Studio One .pitchlist).'));
          }
        });
        break;
      case 'blank': {
        const name = prompt(tr('Name of the drum VST / kit (e.g. "Superior Drummer – Rock Kit"):'), '');
        if (!name || !name.trim()) break;
        const q = K.blank(name.trim(), true);
        K.list.push(q);
        cur = q.id;
        view = 'keys';
        changed();
        break;
      }
      case 'template': {
        // free drum VSTs: a profile with the keys already set
        const r = b.getBoundingClientRect();
        TC.menu.open(K.TEMPLATES.map((t) => ({ label: t.name, action: () => {
          const q = K.fromTemplate(t.id);
          K.list.push(q);
          cur = q.id;
          view = 'arts';
          changed();
        } })), r.left, r.bottom + 2);
        break;
      }
      case 'play':
        audition(p, +b.dataset.note);
        break;
      case 'view':
        view = b.dataset.v === 'keys' ? 'keys' : 'arts';
        draw();
        root.querySelector('.kit-body').scrollTop = 0;
        break;
      case 'use':
        TC.actions.setKitProfile(p.id);
        draw();
        break;
      case 'copy': {
        const q = JSON.parse(JSON.stringify(p));
        q.id = 'k' + Date.now().toString(36);
        q.name = tr('{name} (copy)', { name: p.name });
        K.list.push(q);
        cur = q.id;
        changed();
        break;
      }
      case 'rename': {
        const name = prompt(tr('Name of the kit profile:'), p.name);
        if (name && name.trim()) {
          p.name = name.trim();
          if (TC.state.doc && TC.state.doc.meta.kit === p.id) TC.state.doc.meta.kitName = p.name;
          changed();
        }
        break;
      }
      case 'delete':
        if (confirm(tr('Delete the kit profile "{name}"?', { name: p.name }))) {
          K.list = K.list.filter((q) => q !== p);
          cur = null;
          K.save();
          K.open();
        }
        break;
      case 'daw': {
        // key names for other programs (no notation there, only the names in the MIDI editor)
        const r = b.getBoundingClientRect();
        TC.menu.open([
          { label: tr('Reaper: note names (.txt)'), action: () => download(K.toReaper(p), fileName(p.name) + ' (Tactus) Reaper.txt', 'text/plain') },
          { label: tr('Studio One: pitch list (.pitchlist)'), action: () => download(K.toPitchList(p), fileName(p.name) + ' (Tactus).pitchlist', 'application/xml') },
        ], r.left, r.top - 70);
        break;
      }
      case 'drm13':
        download(K.toDrm(p, { legacy: true }), fileName(p.name) + ' (Tactus, Cubase 13).drm', 'application/xml');
        break;
      case 'drm':
        download(K.toDrm(p), fileName(p.name) + ' (Tactus).drm', 'application/xml');
        break;
      case 'export':
        download(K.exportText(), 'Kits.tactus-kits.json', 'application/json');
        break;
      case 'import':
        pickFile('.json', (text) => {
          try {
            const n = K.importText(text);
            K.save();
            K.open();
            TC.ui && TC.ui.status && TC.ui.status(tr('{n} kit profile(s) imported.', { n }));
          } catch (err) {
            alert(tr('This is not a Tactus kit file.'));
          }
        });
        break;
    }
  }

  function onChange(e) {
    const t = e.target, p = K.byId(cur);
    if (t.dataset.k === 'pick') { cur = t.value; draw(); return; }
    if (!p) return;
    if (t.dataset.keyart !== undefined) {
      // key view: this key plays that instrument (added after its other keys) - or nothing
      const n = +t.dataset.keyart, old = K.artOfKey(p, n);
      if (old !== null) K.setKeys(p, old, p.assign[old].filter((x) => x !== n));
      if (t.value !== '') K.setKeys(p, +t.value, (p.assign[+t.value] || []).concat(n));
      changed();
      if (t.value !== '') audition(p, n);
    } else if (t.dataset.art) {
      const id = +t.dataset.art, rest = (p.assign[id] || []).slice(1);
      K.setKeys(p, id, t.value === '' ? rest : [+t.value].concat(rest));
      changed();
    } else if (t.dataset.extra) {
      const id = +t.dataset.extra, first = (p.assign[id] || [])[0];
      const more = t.value.split(/[^0-9]+/).filter(Boolean).map(Number);
      K.setKeys(p, id, (first === undefined ? [] : [first]).concat(more));
      changed();
    }
  }

  // ---- "What the profile lacks" (status bar, after choosing the score's profile) -----------

  let checkRoot = null;
  K.isCheckOpen = () => !!checkRoot;
  K.closeCheck = function () {
    if (checkRoot) checkRoot.remove();
    checkRoot = null;
    if (TC.refresh) TC.refresh();
  };

  /** Instrument played automatically for `art` (without the user's choice), or null. */
  function autoBy(p, art) {
    const q = Object.assign({}, p, { subst: undefined }), report = { replaced: new Map(), missing: new Set() };
    return TC.midi.keyFor(TC.drums.byId(art), q, report) ? report.replaced.get(art) : null;
  }

  /** Shows which instruments of the open score the profile `p` has no key for, and what is played instead. */
  K.openCheck = function (p = K.current(TC.state.doc)) {
    if (!p) return;
    K.closeCheck();
    checkRoot = document.createElement('div');
    checkRoot.className = 'dialog-backdrop';
    checkRoot.innerHTML = '<div class="dialog kit-check" role="dialog" aria-modal="true"></div>';
    document.body.appendChild(checkRoot);
    checkRoot.addEventListener('pointerdown', (e) => { if (e.target === checkRoot) K.closeCheck(); });
    const lab = (id) => TC.drums.label(TC.drums.byId(id));
    const draw = () => {
      const rows = K.check(TC.state.doc, p);
      const assigned = K.rows().filter((a) => (p.assign[a.id] || []).length);
      const free = K.freeKeys(p);
      const body = rows.length ? rows.map((r) => {
        const auto = autoBy(p, r.art);
        const val = r.chosen ? (p.subst[r.art] ? 'a:' + p.subst[r.art] : 'off') : 'auto';
        const opt = (v, text) => `<option value="${v}"${v === val ? ' selected' : ''}>${esc(text)}</option>`;
        const sel = opt('auto', tr('Automatic: {x}', { x: auto ? lab(auto) : tr('not played') })) +
          `<optgroup label="${esc(tr('Play as'))}">${assigned.map((a) => opt('a:' + a.id, lab(a.id))).join('')}</optgroup>` +
          (free.length ? `<optgroup label="${esc(tr('Free key of the VST (saved in the profile)'))}">${free.map((e) => opt('k:' + e.inote, keyLabel(e))).join('')}</optgroup>` : '') +
          opt('off', tr('Do not play'));
        return `<div class="check-row" data-art="${r.art}">
          <div class="check-name"><b>${esc(lab(r.art))}</b> <span class="muted">${r.count}×</span></div>
          <div class="check-ctl"><select data-k="subst">${sel}</select>
            <button type="button" class="icon play" data-k="play" title="${esc(tr('Play this key'))}"${r.silent ? ' disabled' : ''}>▶</button>
            <button type="button" data-k="replace"${r.by ? '' : ' disabled'} title="${esc(tr('Changes the notation of this score (undo: Ctrl+Z)'))}">${esc(r.by ? tr('In the score: → {x}', { x: lab(r.by) }) : tr('In the score …'))}</button></div>
        </div>`;
      }).join('') : `<p>${tr('Everything there: every instrument of this score has a key in the profile.')}</p>`;
      checkRoot.querySelector('.dialog').innerHTML = `<header><h2>${tr('Kit profile: {name}', { name: esc(p.name) })} <a class="help-link" href="hilfe.html#kit-profile" target="tactus-help" title="${tr('Help: how this works')}">ⓘ</a></h2>
          <button type="button" class="icon" data-k="close" title="${tr('Close')}">✕</button></header>
        <div class="kit-body">
          ${rows.length ? `<p class="hint">${tr('These instruments of the score have no key in the profile. Choose what plays instead (saved in the profile, for every score), or change the notes of this score.')}</p>` : ''}
          ${body}
        </div>
        <footer class="btn-row"><button type="button" data-k="kits">${tr('Kit profiles…')}</button><button type="button" data-k="close">${tr('Close')}</button></footer>`;
    };
    checkRoot.addEventListener('change', (e) => {
      const row = e.target.closest('[data-art]');
      if (!row || e.target.dataset.k !== 'subst') return;
      const art = +row.dataset.art, v = e.target.value;
      if (v.startsWith('k:')) K.setKeys(p, art, [+v.slice(2)]);
      else K.setSubst(p, art, v === 'auto' ? 'auto' : v === 'off' ? 0 : +v.slice(2));
      K.save();
      draw();
    });
    checkRoot.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-k]');
      if (!b) return;
      const row = b.closest('[data-art]'), art = row ? +row.dataset.art : null;
      if (b.dataset.k === 'close') return K.closeCheck();
      if (b.dataset.k === 'kits') { K.closeCheck(); cur = p.id; return K.open(); }
      if (b.dataset.k === 'play') {
        const k = TC.midi.keyFor(TC.drums.byId(art), p, { replaced: new Map(), missing: new Set() });
        if (k && TC.midiOut && TC.midiOut.sendKey(k.note, k.ch)) { /* played by the drum VST */ }
        else if (k && TC.audio) TC.audio.preview(TC.newDrumNote(K.artOfKey(p, k.note) || art, {}));
      }
      if (b.dataset.k === 'replace') {
        const to = K.check(TC.state.doc, p).find((r) => r.art === art);
        if (!to || !to.by) return;
        const n = K.replaceInScore(TC.state.doc, art, to.by, p); // (the tracks that play with this profile)
        TC.score.revoice(TC.state.doc);
        TC.pruneSelection && TC.pruneSelection();
        TC.commit();
        TC.ui.hint(tr('{n}× {a} → {b} (undo: Ctrl+Z)', { n, a: lab(art), b: lab(to.by) }));
        draw();
      }
    });
    draw();
  };
})(window.TC);
