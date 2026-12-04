'use strict';
/*
 * Backing track: a recording (MP3, WAV, OGG, M4A, FLAC …) that plays along with the score - e.g. the song without
 * drums, while the cursor runs over the drum notes (Wunsch 2026-12-04).
 *
 * The score keeps only what describes it (doc.backing, model.js TC.cleanBacking: name, size, where bar 1 starts,
 * loudness, embed). The sound itself:
 *   - in this browser (IndexedDB 'tactus-backing', key name|size): chosen once, it is there again after a restart and
 *     in every score that uses the same file - no permission to ask, no path (a browser may not keep one).
 *   - with embed also in the score file (backingData, base64 - about a third larger than the file): opened on another
 *     device or the phone, it is put into that browser. Embed off: the next save writes the file without it.
 *   - neither (another device, the file not embedded): the panel asks for the file once ("missing").
 * Not in the undo history, not in the autosave text (only doc.backing), not in a share link.
 *
 * The player (js/audio.js) plays it on the audio clock with the strokes (timeline.backingSegments), so it stays in
 * time with the notes, the click and the cursor; from any bar, in a loop, through repeats and jumps.
 *
 *   TC.backing.attach(doc)        a score was opened: find its recording (memory, browser), decode it
 *   TC.backing.unpack(raw)        a file was read: its embedded recording into this browser (before normalizeDoc)
 *   TC.backing.fileData(doc)      the recording as base64 for the file (embed on and the sound here), else null
 *   TC.backing.loaded()           a promise: what attach started is done (before saving)
 *   TC.backing.state()            'none' | 'loading' | 'ready' | 'missing' | 'failed'
 *   TC.backing.buffer()           the decoded sound (AudioBuffer) when ready
 *   TC.backing.choose() / addFile(file) / remove() / setOffset(s) / setVol(v) / toggleMute() / setEmbed(on)
 */
(function (TC) {
  const S = TC.state;
  const B = (TC.backing = {});
  const tr = (s, v) => TC.tr(s, v);
  const MAX_BYTES = 200 * 1024 * 1024;
  B.ACCEPT = 'audio/*,.mp3,.wav,.ogg,.oga,.opus,.m4a,.aac,.flac,.webm';
  B.FILE_RE = /\.(mp3|wav|ogg|oga|opus|m4a|aac|flac|webm)$/i;

  /** The key of a recording in the browser: its name and size. */
  B.keyOf = (m) => (m ? m.name + '|' + m.size : '');

  // ---- base64 (the recording in the score file) - own code: works the same in every browser and in the tests ----
  const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const CODE = new Uint8Array(64), VAL = new Uint8Array(128);
  for (let i = 0; i < 64; i++) { CODE[i] = ABC.charCodeAt(i); VAL[CODE[i]] = i; }
  B.toBase64 = function (u8) {
    const n = u8.length, out = new Uint8Array(Math.ceil(n / 3) * 4);
    let j = 0;
    for (let i = 0; i < n; i += 3) {
      const a = u8[i], b = i + 1 < n ? u8[i + 1] : 0, c = i + 2 < n ? u8[i + 2] : 0;
      out[j++] = CODE[a >> 2];
      out[j++] = CODE[((a & 3) << 4) | (b >> 4)];
      out[j++] = i + 1 < n ? CODE[((b & 15) << 2) | (c >> 6)] : 61; // ('=')
      out[j++] = i + 2 < n ? CODE[c & 63] : 61;
    }
    let s = '';
    for (let k = 0; k < out.length; k += 0x8000) s += String.fromCharCode.apply(null, out.subarray(k, k + 0x8000));
    return s;
  };
  B.fromBase64 = function (str) {
    const s = String(str).replace(/[^A-Za-z0-9+/]/g, ''), n = s.length; // ('=' and line breaks dropped)
    const out = new Uint8Array(Math.floor((n * 3) / 4));
    let j = 0;
    for (let i = 0; i < n; i += 4) {
      const a = VAL[s.charCodeAt(i)], b = VAL[s.charCodeAt(i + 1)] || 0, c = VAL[s.charCodeAt(i + 2)] || 0, d = VAL[s.charCodeAt(i + 3)] || 0;
      if (j < out.length) out[j++] = (a << 2) | (b >> 4);
      if (i + 2 < n && j < out.length) out[j++] = ((b & 15) << 4) | (c >> 2);
      if (i + 3 < n && j < out.length) out[j++] = ((c & 3) << 6) | d;
    }
    return out;
  };

  // ---- The browser's store (IndexedDB) ------------------------------------------------------------------
  const DB_NAME = 'tactus-backing', STORE = 'files', DAY = 864e5, KEEP_DAYS = 90;
  let dbp = null;
  function db() {
    if (!dbp) {
      dbp = new Promise((res, rej) => {
        if (typeof indexedDB === 'undefined') return rej(new Error('no IndexedDB'));
        const r = indexedDB.open(DB_NAME, 1);
        r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'key' });
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
    }
    return dbp;
  }
  /** One request on the store; its result (null when the browser has no store - private mode …). */
  function idb(mode, fn) {
    return db().then((d) => new Promise((res, rej) => {
      const tx = d.transaction(STORE, mode), req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => res(req ? req.result : null);
      tx.onerror = () => rej(tx.error);
      tx.onabort = () => rej(tx.error);
    })).catch(() => null);
  }
  const keep = (m, bytes) => idb('readwrite', (st) => st.put({ key: B.keyOf(m), name: m.name, type: m.type, bytes: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), used: Date.now() }));
  /** Recordings no score has used for KEEP_DAYS days leave the browser (the one open stays). */
  B.prune = function () {
    const now = Date.now(), open = S.doc && B.keyOf(S.doc.backing);
    return idb('readwrite', (st) => {
      const req = st.openCursor();
      req.onsuccess = () => {
        const c = req.result;
        if (!c) return;
        if (c.value.key !== open && !(c.value.used > now - KEEP_DAYS * DAY)) c.delete();
        c.continue();
      };
      return null;
    });
  };

  // ---- The recording of the open score ----------------------------------------------------------------
  // cur: { key, bytes (Uint8Array), buf (AudioBuffer), b64 (for the file), state }
  let cur = null, loading = Promise.resolve();

  B.state = () => (!S.doc || !S.doc.backing ? 'none' : cur && cur.key === B.keyOf(S.doc.backing) ? cur.state : 'loading');
  B.buffer = () => (S.doc && S.doc.backing && cur && cur.key === B.keyOf(S.doc.backing) && cur.state === 'ready' ? cur.buf : null);
  B.duration = () => { const b = B.buffer(); return b ? b.duration : 0; };
  B.loaded = () => loading;

  /** The bytes into sound (an offline context: no sound device needed, no tap first). */
  function decode(entry) {
    entry.state = 'loading';
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OAC) return Promise.resolve(fail(entry));
    const rate = (TC.audio && TC.audio.sampleRate && TC.audio.sampleRate()) || 48000;
    let oc;
    try { oc = new OAC(2, 1, rate); } catch (e) { return Promise.resolve(fail(entry)); }
    const data = entry.bytes.buffer.slice(entry.bytes.byteOffset, entry.bytes.byteOffset + entry.bytes.byteLength); // (decoding takes the buffer away)
    return new Promise((res) => {
      const ok = (buf) => {
        if (entry === cur) {
          entry.buf = buf;
          entry.state = 'ready';
          S.rev++; // (a run that is playing takes it up: js/audio.js)
          TC.refresh();
        }
        res();
      };
      const p = oc.decodeAudioData(data, ok, () => { fail(entry); res(); });
      if (p && p.catch) p.catch(() => { fail(entry); res(); });
    });
  }
  function fail(entry) {
    if (entry !== cur || entry.state === 'failed') return;
    entry.state = 'failed';
    TC.ui.hint(tr('The browser cannot play this recording ({name}) - try an MP3 or WAV.', { name: S.doc.backing ? S.doc.backing.name : '' }));
    TC.refresh();
  }

  /** A score was opened (or came back on start): its recording from memory or the browser, decoded. */
  B.attach = function (doc) {
    const m = doc && doc.backing;
    if (!m) return;
    const key = B.keyOf(m);
    if (cur && cur.key === key) {
      if (!cur.buf && cur.bytes && cur.state !== 'failed') loading = decode(cur);
      return;
    }
    const entry = (cur = { key, bytes: null, buf: null, b64: null, state: 'loading' });
    loading = idb('readonly', (st) => st.get(key)).then((rec) => {
      if (entry !== cur) return;
      if (rec && rec.bytes) {
        entry.bytes = new Uint8Array(rec.bytes);
        if (!(rec.used > Date.now() - DAY)) keep(m, entry.bytes); // (used again: it stays)
        return decode(entry);
      }
      entry.state = 'missing';
      TC.ui.hint(tr('Backing track "{name}" is not in this browser - choose the file: panel "Bar · score" → Score.', { name: m.name }));
      TC.refresh();
    });
  };

  /** A score file was read: its embedded recording (backingData) into this browser, before TC.normalizeDoc. */
  B.unpack = function (raw) {
    if (!raw || typeof raw !== 'object') return;
    const data = raw.backingData;
    delete raw.backingData;
    const m = TC.cleanBacking(raw.backing);
    if (!m || typeof data !== 'string' || !data) return;
    raw.backing.embed = true;
    const bytes = B.fromBase64(data);
    cur = { key: B.keyOf(m), bytes, buf: null, b64: data, state: 'loading' };
    keep(m, bytes);
  };

  /** The recording for the score file: base64 when it is to be embedded and is here, else null. */
  B.fileData = function (doc) {
    const m = doc && doc.backing;
    if (!m || !m.embed || !cur || cur.key !== B.keyOf(m) || !cur.bytes) return null;
    if (!cur.b64) cur.b64 = B.toBase64(cur.bytes);
    return cur.b64;
  };

  // ---- Changes from the panel -------------------------------------------------------------------------

  /** The score changed (not an undo step - like the chord pad): saved, a run playing follows (S.rev). */
  function changed(timing) {
    if (timing) S.rev++;
    S.dirty = true;
    if (TC.storage) TC.storage.scheduleAutosave();
    TC.refresh();
  }

  B.choose = function () {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = B.ACCEPT;
    inp.onchange = () => { if (inp.files && inp.files[0]) B.addFile(inp.files[0]); };
    inp.click();
  };

  /** A recording chosen or dropped on the window: the score's backing track (a missing one keeps its settings). */
  B.addFile = async function (file) {
    if (!file) return;
    if (file.size > MAX_BYTES) return void alert(tr('This file is too large for a backing track (more than 200 MB).'));
    const old = S.doc.backing;
    if (old && B.state() !== 'missing' && B.keyOf(old) !== file.name + '|' + file.size &&
      !confirm(tr('Replace the backing track "{name}"?', { name: old.name }))) return;
    let bytes;
    try {
      bytes = new Uint8Array(await file.arrayBuffer());
    } catch (e) {
      return void alert(tr('This file cannot be opened: {msg}', { msg: e && e.message }));
    }
    const m = TC.cleanBacking(Object.assign({}, old || {}, { name: file.name, size: bytes.length, type: file.type || '' }));
    const entry = (cur = { key: B.keyOf(m), bytes, buf: null, b64: null, state: 'loading' });
    S.doc.backing = m;
    keep(m, bytes);
    loading = decode(entry);
    changed(true);
    TC.ui.hint(tr('Backing track: {name} - set where bar 1 starts in the panel (Score).', { name: m.name }));
  };

  B.remove = function () {
    const m = S.doc.backing;
    if (!m) return;
    if (!confirm(tr('Remove the backing track "{name}" from this score?', { name: m.name }) + (m.embed ? '\n\n' + tr('It is taken out of the score file at the next save.') : ''))) return;
    delete S.doc.backing; // (the recording stays in the browser for a while: another score may use it)
    changed(true);
    TC.ui.hint(tr('Backing track removed'));
  };

  /** Where bar 1 starts in the recording (seconds). */
  B.setOffset = function (v) {
    const m = S.doc.backing, s = Number(String(v).replace(',', '.'));
    if (!m || !Number.isFinite(s)) return void TC.refresh();
    const n = Math.round(TC.clamp(s, -600, 3600) * 1000) / 1000;
    if (n === m.offset) return;
    m.offset = n;
    changed(true); // (playing: it starts again here, in time)
  };
  B.nudge = function (ms) {
    const m = S.doc.backing;
    if (m) B.setOffset(m.offset + Number(ms) / 1000);
  };
  B.setVol = function (v) {
    const m = S.doc.backing;
    if (!m) return;
    m.vol = TC.clamp(Math.round(Number(v) || 0), 0, 100);
    if (TC.audio.backingLevel) TC.audio.backingLevel();
    changed(false);
  };
  B.toggleMute = function () {
    const m = S.doc.backing;
    if (!m) return;
    m.mute = !m.mute;
    if (TC.audio.backingLevel) TC.audio.backingLevel();
    changed(false);
  };
  B.setEmbed = function (on) {
    const m = S.doc.backing;
    if (!m) return;
    m.embed = on === undefined ? !m.embed : !!on;
    changed(false);
    TC.ui.hint(tr(m.embed ? 'The backing track goes into the score file at the next save.' : 'The backing track stays out of the score file from the next save (it stays in this browser).'));
  };
})(window.TC);
