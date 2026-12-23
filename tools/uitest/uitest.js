// UI test: simulated clicks and keys on the real app; the result appears in a box at the bottom right.
// Open tools/uitest/index.html in Edge / Chrome (see tools/tests/README.md).
// Nothing is stored: autosave and settings are switched off here, so a score kept in the browser stays as it is.
TC.storage.autosave = () => {};
TC.storage.scheduleAutosave = () => {};
TC.saveSettings = () => {};
setTimeout(() => {
  const S = TC.state, out = [];
  const vp = document.getElementById('viewport');
  const ok = (label, cond) => out.push((cond ? 'ok   ' : 'FAIL ') + label);
  // start from an empty score
  S.dirty = false;
  window.confirm = () => true;
  TC.actions.newScore();
  TC.actions.setNotation('gp');                                // positions below are Guitar Pro lines
  const click = (bar, tick, line, opts = {}) => {
    const L = TC.render.layout, b = L.bars[bar], v = S.doc.view, r = vp.getBoundingClientRect();
    const z = L.staves.find((q) => q.track === (opts.track || TC.curTrack())) || L.staves[0]; // the staff of the track being written
    const wx = TC.render.tickX(b, tick) + (opts.dx || 0), wy = z.dy + TC.render.stepY(line) + (opts.dy || 0);
    const cx = r.left + v.x + wx * v.zoom, cy = r.top + v.y + wy * v.zoom;
    const init = { clientX: cx, clientY: cy, button: 0, buttons: 1, bubbles: true, pointerId: 1, shiftKey: !!opts.shift };
    vp.dispatchEvent(new PointerEvent('pointermove', init));
    vp.dispatchEvent(new PointerEvent('pointerdown', init));
    vp.dispatchEvent(new PointerEvent('pointerup', init));
  };
  const voice = (bar, v) => S.doc.tracks[0].bars[bar].voices[v].map((e) => e.tick + ':' + e.dur + ':' + e.notes.map((n) => n.art).join('+'));
  TC.actions.setValue(8);
  TC.actions.setArt(42);
  [0, 480, 960, 1440].forEach((t) => click(0, t, -1, { dx: 6 }));   // a bit off the grid: snaps
  ok('4 hi-hat eighths ' + voice(0, 0), voice(0, 0).join() === '0:480:42,480:480:42,960:480:42,1440:480:42');
  click(0, 960, 3);                                                 // snare line while hi-hat selected
  ok('snare joins beat 2 ' + voice(0, 0)[2], voice(0, 0)[2] === '960:480:42+38');
  click(0, 0, 7);                                                   // kick space -> voice 2
  ok('kick in voice 2 ' + voice(0, 1), voice(0, 1).join() === '0:480:36');
  TC.actions.setValue(16);
  click(0, 1680, -1, { dx: -3 });                                   // 16th grid now
  ok('16th at 1680 ' + voice(0, 0).slice(-2), voice(0, 0).slice(-2).join() === '1440:240:42,1680:240:42');
  click(0, 1680, -1);                                               // click the note: select
  ok('selected ' + S.selection.size, S.selection.size === 1);
  TC.actions.setAccent(1);
  ok('accent on selected', TC.score.findNote(S.doc, [...S.selection][0]).note.accent === 1);
  ok('next notes keep no accent', S.input.accent === 0);
  click(0, 1680, -1);                                               // click again: delete
  ok('deleted ' + voice(0, 0).length, voice(0, 0).length === 4);
  TC.actions.undo();
  ok('undo brings it back ' + voice(0, 0).length, voice(0, 0).length === 5);
  TC.actions.redo();
  ok('redo deletes again ' + voice(0, 0).length, voice(0, 0).length === 4);
  TC.actions.setValue(8); TC.actions.toggleTriplet();
  [1920, 2240, 2560].forEach((t) => click(0, t, 3));
  ok('triplets ' + voice(0, 0).slice(-3), voice(0, 0).slice(-3).join() === '1920:320:38,2240:320:38,2560:320:38');
  TC.actions.toggleTriplet();
  // bar menu: 3/4 on bar 2
  TC.actions.setTimeSig('3/4', 1);
  ok('3/4 from bar 2 ' + S.doc.bars.map((b) => b.ts.join('/')).join(' '), S.doc.bars[1].ts.join('/') === '3/4' && S.doc.bars[7].ts.join('/') === '3/4');
  click(1, 0, 3);
  ok('note in 3/4 bar', voice(1, 0).length === 1);
  const n0 = S.doc.bars.length;
  const a = TC.render.layout.add, v = S.doc.view, r = vp.getBoundingClientRect();
  const plus = { clientX: r.left + v.x + (a.x + 10) * v.zoom, clientY: r.top + v.y + (a.y + 10) * v.zoom, button: 0, bubbles: true };
  vp.dispatchEvent(new PointerEvent('pointerdown', plus)); vp.dispatchEvent(new PointerEvent('pointerup', plus));
  ok('+ adds a bar ' + S.doc.bars.length, S.doc.bars.length === n0 + 1);
  // keyboard
  document.dispatchEvent(new KeyboardEvent('keydown', { key: '5', bubbles: true }));
  ok('key 5 = sixteenth', S.input.value === 16);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', bubbles: true }));
  ok('key k = kick', S.input.art === 36);
  // instrument lock, magnet, Shift, drum map, kits, left-handed mode
  const clickWorld = (wx, wy, opts = {}) => {
    const v = S.doc.view, r = vp.getBoundingClientRect();
    const init = { clientX: r.left + v.x + wx * v.zoom, clientY: r.top + v.y + wy * v.zoom, button: 0, buttons: 1, bubbles: true, pointerId: 1, shiftKey: !!opts.shift };
    vp.dispatchEvent(new PointerEvent('pointermove', init));
    vp.dispatchEvent(new PointerEvent('pointerdown', init));
    vp.dispatchEvent(new PointerEvent('pointerup', init));
  };
  TC.actions.setValue(8); TC.actions.setArt(42); TC.actions.toggleLock();
  click(3, 0, 6);
  ok('lock: hi-hat written at floor tom height ' + voice(3, 0), voice(3, 0).join() === '0:480:42');
  TC.actions.toggleLock();
  click(3, 480, 4.3);
  ok('magnet: between snare and tom 4 -> tom 4 ' + voice(3, 0), voice(3, 0)[1] === '480:480:45');
  click(3, 960, 7, { shift: true });
  ok('Shift held = lock (kick height, hi-hat written) ' + voice(3, 0), voice(3, 0)[2] === '960:480:42');
  ok('drum map: 9 rows with the standard kit', TC.render.layout.map.length === 9);
  const row = TC.render.layout.map.find((m) => m.line === 3);
  clickWorld(row.x1 + 2, row.y);
  ok('drum map click chooses the snare', S.input.art === 38);
  clickWorld(row.x1 + 2, row.y);
  ok('again: next instrument on that line (side stick)', S.input.art === 37);
  TC.actions.setKit('all');
  ok('kit all: ' + document.querySelectorAll('#panel-notes .art').length + ' buttons', document.querySelectorAll('#panel-notes .art').length === TC.DRUM_ARTS.length);
  TC.actions.setKit('standard');
  ok('kit standard: ' + document.querySelectorAll('#panel-notes .art').length + ' buttons', document.querySelectorAll('#panel-notes .art').length === 17);
  TC.actions.toggleLeftHanded();
  const main = document.getElementById('main');
  ok('left-handed: note panel on the right', main.style.gridTemplateAreas === '"sp sr vp nr np"');
  TC.actions.toggleLeftHanded();
  ok('right-handed again', main.style.gridTemplateAreas === '"np nr vp sr sp"');
  // fingers: tap writes, drag scrolls, two fingers zoom
  const finger = (type, id, x, y) => vp.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, buttons: 1, bubbles: true, pointerId: id, pointerType: 'touch', isPrimary: id === 11 }));
  const screenOf = (bar, tick, line) => {
    const b = TC.render.layout.bars[bar], v = S.doc.view, r = vp.getBoundingClientRect();
    return [r.left + v.x + TC.render.tickX(b, tick) * v.zoom, r.top + v.y + TC.render.stepY(line) * v.zoom];
  };
  TC.actions.setValue(8); TC.actions.setArt(38);
  let [fx, fy] = screenOf(4, 0, 3);
  finger('pointerdown', 11, fx, fy); finger('pointerup', 11, fx, fy);
  ok('finger tap writes a snare ' + voice(4, 0), voice(4, 0).join() === '0:480:38');
  const n4 = voice(4, 0).length, vx0 = S.doc.view.x, vy0 = S.doc.view.y;
  [fx, fy] = screenOf(4, 960, 14); // beside the lines: a finger scrolls
  finger('pointerdown', 11, fx, fy);
  for (let k = 1; k <= 5; k++) finger('pointermove', 11, fx - k * 20, fy + k * 4);
  finger('pointerup', 11, fx - 100, fy + 20);
  ok('finger drag scrolls (' + Math.round(S.doc.view.x - vx0) + ', ' + Math.round(S.doc.view.y - vy0) + ') and writes nothing',
    Math.round(S.doc.view.x - vx0) === -100 && Math.round(S.doc.view.y - vy0) === 20 && voice(4, 0).length === n4);
  const z0 = S.doc.view.zoom;
  finger('pointerdown', 11, 300, 300); finger('pointerdown', 12, 400, 300);
  finger('pointermove', 12, 450, 300);  // distance 100 -> 150
  finger('pointerup', 12, 450, 300); finger('pointerup', 11, 300, 300);
  ok('two fingers zoom ' + z0 + ' -> ' + S.doc.view.zoom.toFixed(2), Math.abs(S.doc.view.zoom - Math.min(4, z0 * 1.5)) < 0.01 && voice(4, 0).length === n4);
  TC.actions.zoomReset();
  // drag: a row of hi-hat eighths in one go, one undo step
  TC.actions.setValue(8); TC.actions.setArt(42);
  const at = (bar, tick, line) => screenOf(bar, tick, line);
  // the window "Tracks & sound" (tracks, playback): opened when needed, closed after each block
  // the tracks: the track being written in the panel (section "Track"), the list of all in the window "Tracks & sound"
  const W = (sel) => document.querySelector('#panel-settings section[data-sec="track"] ' + sel) ||
    (TC.panel.isSettingsOpen() || TC.actions.openTracks(), document.querySelector('.settings-dialog ' + sel));
  const WA = (sel) => {
    const own = document.querySelectorAll('#panel-settings section[data-sec="track"] ' + sel);
    if (own.length) return own;
    if (!TC.panel.isSettingsOpen()) TC.actions.openTracks();
    return document.querySelectorAll('.settings-dialog ' + sel);
  };
  const mouse = (type, [x, y], o = {}) => vp.dispatchEvent(new PointerEvent(type, Object.assign({ clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1, bubbles: true, pointerId: 1, pointerType: 'mouse' }, o)));
  // a row: write the first note, then Ctrl + drag from it (hold + drag works too, see the finger test)
  const drawRow = (bar, ticks, line) => { click(bar, 0, line); const c = { ctrlKey: true }; mouse('pointerdown', at(bar, 0, line), c); ticks.forEach((t) => mouse('pointermove', at(bar, t, line), c)); mouse('pointerup', at(bar, ticks[ticks.length - 1], line), c); };
  drawRow(5, [480, 960, 1440, 1920, 2400], -1);
  ok('Ctrl + drag from a note writes 6 hi-hat eighths (3/4) ' + voice(5, 0).length, voice(5, 0).length === 6 && voice(5, 0).every((s) => s.endsWith(':42')));
  TC.actions.undo();
  ok('one undo removes the whole row (the first note stays)', voice(5, 0).length === 1);
  TC.actions.redo();
  // dotted eighths and triplets: the row steps by the note length, the pointer passes every grid position
  TC.actions.toggleDotted();
  drawRow(8, [240, 480, 720, 960, 1200, 1440, 1680, 1920, 2160, 2400], -1);
  TC.actions.toggleDotted();
  ok('drag dotted eighths (3/4) ' + voice(8, 0).join(' '), voice(8, 0).join() === '0:720:42,720:720:42,1440:720:42,2160:720:42');
  TC.actions.addBar();
  TC.actions.toggleTriplet();
  drawRow(9, [320, 640, 960, 1280, 1600, 1920, 2240, 2560], -1);
  TC.actions.toggleTriplet();
  ok('drag triplet eighths (3/4): 9 ' + voice(9, 0).length, voice(9, 0).length === 9 && voice(9, 0).every((s) => s.split(':')[1] === '320'));
  {
    // a note selected: the value buttons change it only, the setting for the next notes stays
    const v9 = S.doc.tracks[0].bars[9].voices[0], last = v9[v9.length - 1], before = JSON.stringify(S.input);
    S.selection = new Set([last.notes[0].id]);
    TC.actions.setValue(32);
    TC.actions.toggleDotted();
    const now = S.doc.tracks[0].bars[9].voices[0].slice(-1)[0];
    ok('selected note: value buttons change it only (dotted 32nd = ' + now.dur + '), the next notes keep theirs', now.dur === 180 && JSON.stringify(S.input) === before);
    TC.actions.undo();
    TC.actions.undo();
    S.selection.clear();
    TC.refresh();
  }
  // copy / paste / simile
  TC.actions.copyBar(5);
  TC.actions.pasteBar(7);
  ok('paste: bar 8 = bar 6', voice(7, 0).join() === voice(5, 0).join());
  TC.actions.toggleSimile(6);
  ok('% bar: flagged and empty', S.doc.tracks[0].bars[6].simile && voice(6, 0).length === 0 && document.querySelector('#score .static').innerHTML.includes(''));
  click(6, 960, 3);
  ok('click into a % bar writes nothing', voice(6, 0).length === 0);
  TC.actions.toggleSimile(6);
  ok('% off: the notes are written out', voice(6, 0).join() === voice(5, 0).join());
  // flam, roll, sticking on a selected note; counting
  click(5, 0, -1);
  TC.actions.setOrn('flam'); TC.actions.setTrem(2); TC.actions.setStick('R');
  const sn = TC.score.findNote(S.doc, [...S.selection][0]).note;
  ok('flam, roll, sticking on the selected note', sn.orn === 'flam' && sn.trem === 2 && sn.stick === 'R');
  ok('drawn: grace note and sticking ' + document.querySelectorAll('#score g.grace').length + ' ' + (document.querySelector('#score .sticking') || {}).textContent, document.querySelectorAll('#score g.grace').length === 1 && document.querySelector('#score .sticking').textContent === 'R');
  ok('next notes stay plain', !S.input.orn && !S.input.trem && !S.input.stick);
  TC.actions.selectNone();
  TC.actions.toggleCounts();
  ok('counting under the staff ' + document.querySelectorAll('#score .count').length, document.querySelectorAll('#score .count').length > 20);
  // own syllables (⚙ → look of this score): "ke ti na" from the list, triplets typed ("ka ba")
  TC.actions.openSettings();
  const setHeads = [...document.querySelectorAll('.settings-dialog section > h3:not(.sub)')].map((h) => h.textContent);
  ok('⚙: score / device in the headings (' + setHeads.join(' | ') + ')', setHeads.length === 4 && /Stück/.test(setHeads[0]) && setHeads.slice(1).every((h) => /Gerät/.test(h)) &&
    !!document.querySelector('.settings-dialog select[data-action="setWake"]') && !!document.querySelector('.settings-dialog [data-action="toggleDrumMap"]'));
  const sndBtn = () => document.querySelector('#panel-notes .tool-seg [data-action="toggleSound"]');
  const snd0 = S.settings.sound;
  sndBtn().click();
  ok('note panel: 🔊 beside the tools switches the sound when writing', !!sndBtn() && S.settings.sound === !snd0 && sndBtn().textContent === (S.settings.sound ? '🔊' : '🔇'));
  sndBtn().click();
  const c16 = document.querySelector('.settings-dialog select[data-action="setCountPreset"][data-kind="16"]');
  ok('⚙ look of this score: notation, stems, counting with its syllables', !!c16 && !!document.querySelector('.settings-dialog select[data-action="setNotation"]') &&
    !!document.querySelector('.settings-dialog select[data-action="setStems"]') && !!document.querySelector('.settings-dialog [data-action="toggleCounts"]'));
  c16.value = 'ke ti na';
  c16.dispatchEvent(new Event('change', { bubbles: true }));
  const c3 = document.querySelector('.settings-dialog select[data-action="setCountPreset"][data-kind="3"]');
  c3.value = 'own';
  c3.dispatchEvent(new Event('change', { bubbles: true }));
  const own3 = document.querySelector('.settings-dialog input[data-countsyl="3"]');
  ok('counting: "Own…" shows a field', !!own3);
  own3.value = 'ka ba';
  own3.dispatchEvent(new Event('change', { bubbles: true }));
  const cnt = [...document.querySelectorAll('#score .count')].map((t) => t.textContent);
  ok('counting: the own syllables of the score drawn (' + [...new Set(cnt)].slice(0, 8).join(' ') + ')', S.doc.page.count16 === 'ke ti na' && S.doc.page.count3 === 'ka ba' && cnt.includes('ti'));
  TC.actions.undo();
  TC.actions.undo();
  TC.panel.closeSettings();
  ok('counting: the syllables undone', !S.doc.page.count16 && !S.doc.page.count3);
  TC.actions.toggleCounts();
  // 7/8 with beam groups
  S.selBar = 7; TC.actions.setTimeSig('7/8', 7, true);
  ok('7/8: beam choice in the panel', !!document.querySelector('#panel-settings select[data-action="setBeam"]'));
  TC.actions.setBeam('3+2+2', 7);
  ok('beam groups 3+2+2', S.doc.bars[7].beam.join('+') === '3+2+2');
  // every instrument makes a sound without errors; playback starts and stops
  let bad = '';
  TC.DRUM_ARTS.forEach((a) => { try { TC.audio.hit(a.id, TC.audio.context().currentTime + 0.05, 0.5, a.tech === 'choke'); } catch (e) { bad += a.id + ':' + e.message + ' '; } });
  try { TC.audio.click(TC.audio.context().currentTime + 0.05, 2); } catch (e) { bad += 'click:' + e.message; }
  ok('all ' + TC.DRUM_ARTS.length + ' instruments + click sound ' + bad, !bad);
  TC.player.play(0);
  ok('playing ' + document.getElementById('play-btn').textContent, TC.player.playing && document.getElementById('play-btn').textContent === '■');
  TC.player.stop();
  ok('stopped', !TC.player.playing && document.getElementById('play-btn').textContent === '▶');
  // "Follow" off: the view stays while the cursor runs
  TC.actions.toggleFollowPlay();
  ok('follow off: button not active', S.settings.followPlay === false && !document.getElementById('follow-btn').classList.contains('active'));
  const fv = S.doc.view.x;
  S.doc.view.x = 5000; TC.render.applyView(); // the cursor of bar 1 is far out of view
  TC.player.play(0); // places the cursor at once (with "follow" it would scroll there)
  TC.player.stop();
  ok('follow off: the view did not jump to the cursor', S.doc.view.x === 5000);
  S.doc.view.x = fv; TC.render.applyView();
  TC.actions.toggleFollowPlay();
  ok('follow on again', S.settings.followPlay === true && document.getElementById('follow-btn').classList.contains('active'));
  // several bars: Shift + click beside the lines, the panel field, the bar menu; playback plays them
  click(1, 480, 11.5);
  click(3, 480, 11.5, { shift: true });
  ok('Shift + click beside the lines: bars 2-4 ' + JSON.stringify(TC.barRange()), JSON.stringify(TC.barRange()) === '[1,3]' && document.querySelectorAll('#score .bar-sel').length === 3);
  TC.player.play();
  ok('play: only bars 2-4 ' + JSON.stringify(TC.player.range()), JSON.stringify(TC.player.range()) === '[1,3]');
  TC.player.stop();
  S.settings.loop = true; TC.player.play();
  ok('loop: bars 2-4', JSON.stringify(TC.player.range()) === '[1,3]');
  // the playback cursor: inside a bar only its line moves (the bar and the loop frame are not built again every frame)
  TC.render.drawCursor(1, 0, [1, 3]);
  const curEl = document.querySelector('#overlay .play-cursor'), x0c = curEl && curEl.getAttribute('x');
  TC.render.drawCursor(1, 480, [1, 3]);
  const sameEl = document.querySelector('#overlay .play-cursor') === curEl && curEl.getAttribute('x') !== x0c && document.querySelectorAll('#overlay .loop-range').length >= 1;
  TC.render.drawCursor(2, 0, [1, 3]);
  ok('cursor: moved inside the bar (same line, loop frame kept), built again in the next bar', !!curEl && sameEl && document.querySelector('#overlay .play-cursor') !== curEl);
  TC.render.drawCursor(null);
  TC.player.stop(); S.settings.loop = false;
  // ran to the end without loop: the next start is from bar 1, the whole piece; with loop the selection again
  TC.player.play(); TC.player.finish(); TC.player.play();
  ok('after the end (no loop): from bar 1, the whole piece ' + JSON.stringify(TC.player.range()), JSON.stringify(TC.player.range()) === JSON.stringify([0, S.doc.bars.length - 1]));
  TC.player.stop(); TC.player.play();
  ok('stopped by hand: the selected bars again', JSON.stringify(TC.player.range()) === '[1,3]');
  TC.player.finish(); TC.selectBar(2); TC.player.play();
  ok('after the end, another bar chosen: from that bar ' + JSON.stringify(TC.player.range()), TC.player.range()[0] === 2);
  TC.player.stop(); TC.selectBar(1); TC.selectBar(3, true); TC.refresh();
  const toSel = document.querySelector('#panel-settings select[data-action="selectBarsTo"]');
  ok('panel: to bar field shows bar 4', !!toSel && toSel.value === '3');
  TC.actions.selectBarsTo(1);
  ok('to bar = the same bar: one bar again', JSON.stringify(TC.barRange()) === '[1,1]');
  TC.actions.barMenu(4, 300, 300, 1);
  const bm = document.getElementById('context-menu').textContent;
  TC.menu.close();
  ok('bar menu offers bars 2-5', /Takte 2–5 auswählen/.test(bm));
  TC.actions.selectBarsTo(4, 1);
  ok('bar menu: bars 2-5 selected', JSON.stringify(TC.barRange()) === '[1,4]');
  // repeats: the selection as a repeat, an ending, the play order, the bar menu
  TC.actions.repeatSelection(2);
  ok('repeat bars 2-5: |: and :| drawn', S.doc.bars[1].repeatStart && S.doc.bars[4].repeatEnd === 2 && document.querySelectorAll('#score .repeat-dot').length === 4);
  TC.actions.setVolta('1', 4);
  ok('ending "1." drawn', !!document.querySelector('#score .volta') && document.querySelector('#score .volta-text').textContent === '1.');
  ok('played: 2 3 4 5 2 3 4 (bar 5 only the first time) ' + TC.timeline.build(S.doc, { from: 1, to: 4 }).bars.map((b) => b.bar + 1).join(' '),
    TC.timeline.build(S.doc, { from: 1, to: 4 }).bars.map((b) => b.bar + 1).join(' ') === '2 3 4 5 2 3 4');
  TC.actions.barMenu(1, 300, 300);
  ok('bar menu: Repeat submenu', /Wiederholung beginnt hier/.test(document.getElementById('context-menu').textContent));
  ok('bar menu: time signature ▸ this bar only / notes move along', /Nur dieser Takt/.test(document.getElementById('context-menu').textContent) && /Noten danach rücken nach/.test(document.getElementById('context-menu').textContent));
  ok('bar panel: "Gilt" choice', !!document.querySelector('#panel-settings select[data-action="setTsMode"]'));
  TC.menu.close();
  ok('panel: repeat controls', !!document.querySelector('#panel-settings select[data-action="setRepeatEnd"]') && !!document.querySelector('#panel-settings select[data-action="setVolta"]'));
  TC.actions.undo(); TC.actions.undo();
  ok('undo: no repeats left', !TC.score.hasRepeats(S.doc));
  // jumps: panel section, signs drawn, warning, the manual
  TC.selectBar(S.doc.bars.length - 1); TC.refresh();
  ok('panel: section "Repeats & jumps"', [...document.querySelectorAll('#panel-settings h3')].some((h) => h.textContent === 'Wiederholungen & Sprünge') &&
    !!document.querySelector('#panel-settings select[data-action="setJump"]'));
  TC.actions.setJump('dsCoda');
  ok('D.S. al Coda drawn, missing segno / coda reported in the panel', [...document.querySelectorAll('#score .jump-text')].some((t) => t.textContent === 'D.S. al Coda') &&
    /Segno/.test(document.querySelector('#panel-settings .hint.warn').textContent));
  TC.actions.setMark('segno', 1);
  ok('segno drawn on bar 2', !!document.querySelector('#score .jump-sign') && S.doc.bars[1].mark === 'segno');
  ok('played: … then from bar 2 again ' + TC.score.playOrder(S.doc).map((o) => o.bar + 1).join(' '),
    TC.score.playOrder(S.doc).filter((o) => o.via === 'ds').length === 1 && TC.score.playOrder(S.doc).find((o) => o.via).bar === 1);
  const realOpen = window.open, opened = [];
  window.open = (url, name) => { opened.push(url + ' ' + name); return {}; };
  document.querySelector('#panel-settings [data-action="jumpHelp"]').click();
  document.getElementById('help-btn').click();
  ok('ⓘ jumps and ? in the toolbar open the manual in its own tab ' + opened.join(', '), opened.join() === 'hilfe.html#spruenge tactus-help,hilfe.html tactus-help');
  window.open = realOpen;
  TC.actions.undo(); TC.actions.undo();
  ok('undo: no jumps left', !S.doc.bars.some((b) => b.jump || b.mark));
  // examples: File → Examples, and the links of the manual (index.html?beispiel=…)
  TC.actions.fileMenu();
  ok('File menu: examples', /Beispiele/.test(document.getElementById('context-menu').textContent) && /Sprünge \(D\.S\. al Coda\)/.test(document.getElementById('context-menu').textContent));
  TC.menu.close();
  const keepDoc = S.doc, keepDirty = S.dirty;
  S.dirty = false;
  TC.storage.loadExample('spruenge');
  const po = TC.score.playOrder(S.doc).map((o) => o.bar + 1).join(' ');
  ok('example "jumps": D.S. al Coda played ' + po, po === '1 2 3 4 5 6 7 8 3 4 5 9 10' && TC.score.jumpProblems(S.doc).length === 0);
  S.dirty = false;
  TC.storage.loadExample('wiederholungen');
  const pr = TC.score.playOrder(S.doc).map((o) => o.bar + 1).join(' ');
  ok('example "repeats": endings, %, chorus 3× ' + pr, pr === '1 2 3 4 5 2 3 4 6 7 8 9 10 7 8 9 10 7 8 9 10 11 12 13 14');
  TC.storage.setDoc(keepDoc, 'Untitled.tactus.json'); S.dirty = keepDirty;
  TC.refresh();
  // several bars: duplicate / delete the selected bars; tempo from a bar on
  const nBars = S.doc.bars.length;
  TC.selectBar(1); TC.selectBar(2, true); TC.refresh();
  TC.actions.barMenu(1, 300, 300);
  ok('bar menu names the range', /Takte 2–3 kopieren/.test(document.getElementById('context-menu').textContent));
  TC.menu.close();
  TC.actions.duplicateBar(1);
  ok('duplicate bars 2-3: two more bars, the copies selected ' + JSON.stringify(TC.barRange()), S.doc.bars.length === nBars + 2 && JSON.stringify(TC.barRange()) === '[3,4]');
  TC.actions.deleteBar(3);
  ok('delete bars 4-5 (the selection): as many bars as before', S.doc.bars.length === nBars);
  TC.actions.setBarTempo(140, 2);
  ok('tempo 140 from bar 3: drawn above it', S.doc.bars[2].tempo === 140 && [...document.querySelectorAll('#score .tempo')].some((t) => t.textContent.includes('140')));
  TC.selectBar(2); TC.refresh();
  ok('bar panel: tempo field', !!document.querySelector('#panel-settings input[data-bartempo]') && document.querySelector('#panel-settings input[data-bartempo]').value === '140');
  TC.actions.undo(); TC.actions.undo(); TC.actions.undo();
  ok('undo: tempo and bars as before', !S.doc.bars[2].tempo && S.doc.bars.length === nBars);
  // swing / shuffle: panel, label above the first bar, MIDI option
  TC.actions.setSwing(67);
  ok('shuffle: written above the music, panel shows it', [...document.querySelectorAll('#score .tempo.swing')].some((t) => t.textContent === 'Shuffle') &&
    document.querySelector('#panel-settings select[data-action="setSwing"]').value === '67' && !!document.querySelector('#panel-settings [data-action="toggleSwingMidi"]'));
  TC.actions.undo();
  ok('undo: straight again', S.doc.meta.swing === 50 && !document.querySelector('#score .tempo.swing'));
  TC.actions.selectNone();
  // file menu: Dropbox entry (as a file page: only the hint that it needs the online version)
  TC.actions.fileMenu();
  const menuText = document.getElementById('context-menu').textContent;
  TC.menu.close();
  ok('file menu has the Dropbox entry', /Dropbox/.test(menuText) && /Öffnen/.test(menuText));
  TC.setLang('en');
  ok('English toolbar', document.getElementById('file-btn').textContent === 'File ▾');
  TC.setLang('de');
  TC.actions.toggleTheme(); TC.actions.toggleTheme();
  ok('dark theme attr ' + document.documentElement.dataset.theme, document.documentElement.dataset.theme === 'dark');
  TC.actions.toggleTheme();
  // aim: the note is written on release, on the line the pointer reached
  const nb = S.doc.bars.length;
  TC.actions.addBar();
  TC.actions.setValue(8); TC.actions.setArt(38);
  mouse('pointerdown', at(nb, 0, -1));
  ok('press writes nothing yet', voice(nb, 0).length === 0);
  mouse('pointermove', at(nb, 0, 1));
  mouse('pointermove', at(nb, 0, 3));
  mouse('pointerup', at(nb, 0, 3));
  ok('released on the snare line: snare written ' + voice(nb, 0).join(' '), voice(nb, 0).join() === '0:480:38');
  click(nb, 0, 3);
  mouse('pointerdown', at(nb, 0, 3));
  mouse('pointermove', at(nb, 0, 14));
  mouse('pointerup', at(nb, 0, 14));
  ok('note dragged off the lines and released: stays, not deleted', voice(nb, 0).join() === '0:480:38');
  // aim: the new note follows the pointer sideways too; moving and choosing bars
  const nb2 = S.doc.bars.length;
  TC.actions.addBar();
  mouse('pointerdown', at(nb2, 0, 3));
  mouse('pointermove', at(nb2, 480, 3));
  mouse('pointermove', at(nb2, 960, 3));
  ok('aiming: nothing written while held', voice(nb2, 0).length === 0);
  mouse('pointerup', at(nb2, 960, 3));
  ok('aim moved sideways: written where released ' + voice(nb2, 0).join(' '), voice(nb2, 0).join() === '960:480:38');
  mouse('pointerdown', at(nb2, 0, 3));
  mouse('pointermove', at(nb2, 0, 14));
  mouse('pointerup', at(nb2, 0, 14));
  ok('aim released off the lines: no note', voice(nb2, 0).length === 1);
  mouse('pointerdown', at(nb2, 960, 3));
  mouse('pointermove', at(nb2, 1440, 3));
  mouse('pointerup', at(nb2, 1440, 3));
  ok('drag a note sideways: moved in time ' + voice(nb2, 0).join(' '), voice(nb2, 0).join() === '1440:480:38' && S.selection.size === 1);
  mouse('pointerdown', at(nb2, 1440, 3));
  mouse('pointermove', at(nb2, 1440, -1));
  mouse('pointerup', at(nb2, 1440, -1));
  ok('drag a note up: other instrument (hi-hat) ' + voice(nb2, 0).join(' '), voice(nb2, 0).join() === '1440:480:42');
  TC.actions.undo();
  ok('move: one undo step', voice(nb2, 0).join() === '1440:480:38');
  // strength: hold (here: Ctrl) a note, then up = accent, down = ghost; sideways would be a row
  const vn = () => S.doc.tracks[0].bars[nb2].voices[0][0].notes[0];
  const [vx, vy] = at(nb2, 1440, 3), cK = { ctrlKey: true };
  mouse('pointerdown', [vx, vy], cK);
  mouse('pointermove', [vx + 1, vy - 20], cK);
  ok('strength meter shown while held', !!document.querySelector('#overlay .vel-seg.on'));
  mouse('pointermove', [vx + 1, vy - 40], cK);
  mouse('pointerup', [vx + 1, vy - 40], cK);
  ok('up: accent ' + JSON.stringify([vn().accent, vn().ghost]), vn().accent === 1 && !vn().ghost && voice(nb2, 0).join() === '1440:480:38');
  mouse('pointerdown', [vx, vy], cK);
  mouse('pointermove', [vx, vy + 30], cK);
  mouse('pointermove', [vx, vy + 95], cK);
  mouse('pointerup', [vx, vy + 95], cK);
  ok('down (four steps): ghost', vn().ghost && !vn().accent);
  TC.actions.undo();
  ok('strength: one undo step per drag (accent again)', vn().accent === 1 && !vn().ghost);
  TC.actions.undo();
  ok('… and normal again', !vn().accent && !vn().ghost);
  // tools: select (frame, Shift + click, move several, arrow keys), eraser (wipe)
  TC.actions.selectNone(); // (a selected note would take the instrument chosen next)
  const nb3 = S.doc.bars.length;
  TC.actions.addBar();
  TC.actions.setValue(8); TC.actions.setArt(42);
  [0, 480, 960, 1440].forEach((t) => click(nb3, t, -1));
  click(nb3, 960, 3);
  TC.actions.setTool('select');
  ok('select tool active', S.tool === 'select' && document.querySelector('#panel-notes [data-action="setTool"][data-value="select"]').classList.contains('active'));
  mouse('pointerdown', at(nb3, -150, -5));
  mouse('pointermove', at(nb3, 300, 1));
  mouse('pointermove', at(nb3, 600, 1));
  ok('frame drawn while dragging', !!document.querySelector('#overlay .sel-frame'));
  mouse('pointerup', at(nb3, 600, 1));
  ok('frame selects the hi-hats at 1 and 1+ ' + S.selection.size, S.selection.size === 2 && !document.querySelector('#overlay .sel-frame'));
  mouse('pointerdown', at(nb3, 0, -1));
  mouse('pointermove', at(nb3, 960, -1));
  mouse('pointermove', at(nb3, 1920, -1));
  mouse('pointerup', at(nb3, 1920, -1));
  ok('drag a selected note: both move by two beats ' + voice(nb3, 0).join(' '), voice(nb3, 0).join() === '960:480:42+38,1440:480:42,1920:480:42,2400:480:42');
  click(nb3, 1440, -1, { shift: true });
  ok('Shift + click adds a note', S.selection.size === 3);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  ok('→ blocked at the end of the score (3/4, last bar): nothing moves', voice(nb3, 0).join() === '960:480:42+38,1440:480:42,1920:480:42,2400:480:42');
  click(nb3, 960, 3);
  ok('a click selects the snare alone', S.selection.size === 1);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  ok('→ moves the snare one step later ' + voice(nb3, 0).join(' '), voice(nb3, 0).join() === '960:480:42,1440:480:42+38,1920:480:42,2400:480:42');
  TC.actions.undo(); TC.actions.undo();
  ok('undo: back where they were', voice(nb3, 0).join() === '0:480:42,480:480:42,960:480:42+38,1440:480:42');
  // a note selected, another instrument chosen: the note changes - and the next notes (and the lock) get it too
  S.selection = new Set([S.doc.tracks[0].bars[nb3].voices.flat().find((ev) => ev.tick === 960 && ev.notes.some((n) => n.art === 38)).notes.find((n) => n.art === 38).id]);
  TC.actions.setArt(40);
  ok('instrument chosen with a note selected: the note changes, the next notes get it too ' + voice(nb3, 0).join(' '), S.input.art === 40 && voice(nb3, 0).join().includes('960:480:42+40'));
  TC.actions.undo();
  S.selection.clear();
  TC.actions.setTool('erase');
  mouse('pointerdown', at(nb3, 0, -1));
  [480, 960, 1440, 1920].forEach((t) => mouse('pointermove', at(nb3, t, -1)));
  const eraseFrozen = !!(S.drag && S.drag.mode === 'erase' && S.drag.freeze && S.drag.freeze.bars.length === S.doc.bars.length);
  mouse('pointerup', at(nb3, 1920, -1));
  ok('eraser: the bars keep their widths and lines while wiping, laid out anew after', eraseFrozen && !S.drag);
  ok('eraser wiped the hi-hats, the snare stays ' + voice(nb3, 0).join(' '), voice(nb3, 0).join() === '960:480:38');
  TC.actions.undo();
  ok('eraser: one undo step', voice(nb3, 0).length === 4);
  TC.actions.setTool('write');
  S.selection.clear();
  TC.actions.deleteBar(nb3); // the bar of these tests goes again
  TC.actions.setArt(38); // as before these tests
  S.selBar = 0; TC.refresh();
  click(nb2, 480, 11.5);
  ok('tap below the lines: the bar is selected, no note', S.selBar === nb2 && voice(nb2, 0).length === 1 && voice(nb2, 1).length === 0);
  S.selBar = 0; TC.actions.toggleLock();
  click(nb2, 2400, 11.5);
  ok('instrument lock: below the lines still selects the bar', S.selBar === nb2 && voice(nb2, 0).length === 1);
  click(nb2, 2400, 6);
  ok('instrument lock: on the lines writes the snare anywhere ' + voice(nb2, 0).join(' '), voice(nb2, 0).join() === '1440:480:38,2400:480:38');
  TC.actions.toggleLock();
  const fp = screenOf(nb2, 0, 3);
  finger('pointerdown', 11, fp[0], fp[1]);
  const fq = screenOf(nb2, 480, 3);
  finger('pointermove', 11, fq[0], fq[1]);
  finger('pointerup', 11, fq[0], fq[1]);
  ok('finger: aim and release writes where released ' + voice(nb2, 0).join(' '), voice(nb2, 0)[0] === '480:480:38');
  TC.actions.toggleFingerWrites();
  const fr = screenOf(nb2, 2880, 3);
  finger('pointerdown', 11, fr[0], fr[1]); finger('pointerup', 11, fr[0], fr[1]);
  ok('fingers do not write (setting off): a tap selects the bar', !voice(nb2, 0).some((s) => s.startsWith('2880')) && S.selBar === nb2);
  TC.actions.toggleFingerWrites();
  // rest cleanup: kick on 1 and 3 drawn as quarters, setting saved in the score and undoable
  ok('rest cleanup default: beat', S.doc.tracks[0].fill === 'beat');
  TC.actions.setFill('next');
  ok('rest cleanup: next', S.doc.tracks[0].fill === 'next');
  TC.actions.undo();
  ok('rest cleanup: undo', S.doc.tracks[0].fill === 'beat');
  // page view: lines, a click on a later line, bar text, line break, bars per line, print
  TC.actions.layout('page');
  const PL = () => TC.render.layout;
  ok('page view: ' + PL().systems.length + ' lines on ' + PL().pages.length + ' page(s)', PL().page && PL().systems.length >= 2);
  const onPage = (bar, tick, line) => {
    const b = PL().bars[bar], s = PL().systems[b.sys], v = S.doc.view, r = vp.getBoundingClientRect();
    return [r.left + v.x + (TC.render.tickX(b, tick) + s.tx) * v.zoom, r.top + v.y + (TC.render.stepY(line) + s.ty) * v.zoom];
  };
  const lastBar = S.doc.bars.length - 1;
  ok('the last bar is on a later line', PL().bars[lastBar].sys > 0);
  TC.actions.setArt(38);
  mouse('pointerdown', onPage(lastBar, 960, 3));
  mouse('pointerup', onPage(lastBar, 960, 3));
  ok('page view: click writes into a bar of a later line ' + voice(lastBar, 0).join(' '), voice(lastBar, 0).some((s) => s.startsWith('960:') && s.endsWith(':38')));
  TC.actions.setMarker('Chorus', 2);
  ok('bar text drawn ' + (document.querySelector('#score .marker-text') || {}).textContent, S.doc.bars[2].marker === 'Chorus' && document.querySelector('#score .marker-text').textContent === 'Chorus');
  TC.actions.toggleBreakAfter(1);
  ok('line break after bar 2: bar 3 starts a line, marked', PL().systems.some((s) => s.first === 2) && S.doc.bars[2].lineBreak && !!document.querySelector('#score .break-mark'));
  TC.actions.undo();
  TC.actions.toggleLineBreak(2);
  ok('new line from bar 3', PL().systems.some((s) => s.first === 2));
  TC.actions.undo();
  TC.actions.togglePageBreak(2);
  const pbSys = PL().systems.find((s) => s.first === 2);
  ok('new page from bar 3: its line starts page 2, marked ↡', !!pbSys && pbSys.page === 1 && PL().pages.length >= 2 && [...document.querySelectorAll('#score .break-mark')].some((m) => m.textContent.includes('↡')) &&
    TC.musicxml && TC.musicxml.build(S.doc).includes('<print new-page="yes"/>'));
  TC.actions.undo();
  ok('page break undone: bar 3 back on page 1', PL().bars[2].sys !== undefined && PL().systems[PL().bars[2].sys].page === 0);
  TC.actions.setBarsPerLine(2);
  ok('2 bars per line', PL().systems.every((s) => s.last - s.first + 1 <= 2) && PL().systems[0].last === 1);
  TC.actions.setBarNumbers('every');
  ok('bar numbers on every bar ' + document.querySelectorAll('#score .barno').length, document.querySelectorAll('#score .barno').length === S.doc.bars.length);
  TC.actions.undo(); TC.actions.undo();
  // margins and the running header on the following pages
  const m15 = PL().systems[0].tx + PL().systems[0].ox;
  TC.actions.setMargin(25);
  const m25 = PL().systems[0].tx + PL().systems[0].ox;
  ok('margin 25 mm: lines start further in ' + m15 + ' → ' + m25, S.doc.page.margin === 25 && m25 === Math.round(25 * 1200 / 210) && m25 > m15);
  TC.actions.undo();
  while (S.doc.bars.length < 40) TC.actions.addBar();
  // multi-bar rest: the empty bars at the end become one ▬ with their number
  const mr = PL().bars.filter((b) => b.multi);
  const mrLast = mr[mr.length - 1];
  ok('multi-bar rest over the empty bars at the end: ' + mr.map((b) => (b.i + 1) + '+' + b.multi).join(' '),
    mrLast && mrLast.i + mrLast.multi === 40 && [...document.querySelectorAll('#score .multirest-n')].some((t) => t.textContent === String(mrLast.multi)));
  ok('bars inside it share its place', PL().bars[39].x === mrLast.x && PL().bars[39].sys === mrLast.sys);
  mouse('pointerdown', onPage(mrLast.i, 0, 3));
  mouse('pointerup', onPage(mrLast.i, 0, 3));
  ok('writing into the multi-bar rest fills its first bar, the rest stays combined ' + voice(mrLast.i, 0).join(' '),
    voice(mrLast.i, 0).length > 0 && PL().bars[mrLast.i].multi === undefined && PL().bars[mrLast.i + 1].multi === mrLast.multi - 1);
  TC.actions.undo();
  TC.actions.toggleMultiRest();
  ok('combining switched off: every bar of its own', !PL().bars.some((b) => b.multi) && !document.querySelector('#score .multirest'));
  [2, 3, 4, 5].forEach((k) => TC.actions.toggleSimile(k));
  ok('%-bars 3-6: one % with "4" above', PL().bars[2].multi === 4 && PL().bars[2].simile && (document.querySelector('#score .multisimile .multirest-n') || {}).textContent === '4');
  TC.actions.setSimileMode('count');
  ok('… narrow and counted: 2 3 4 5, narrower than a bar with notes ' + [...document.querySelectorAll('#score .simile-n')].map((t) => t.textContent).join(' ') + ' w ' + Math.round(PL().bars[2].w) + '/' + Math.round(PL().bars[1].w), [...document.querySelectorAll('#score .simile-n')].map((t) => t.textContent).join(' ') === '2 3 4 5' &&
    PL().bars[2].w < PL().bars[1].w / 2);
  TC.actions.setSimileMode('single');
  ok('… each one as it is: no numbers', !document.querySelector('#score .simile-n') && !PL().bars[2].multi);
  TC.actions.undo(); TC.actions.undo(); [0, 1, 2, 3].forEach(() => TC.actions.undo());
  TC.actions.setBarsPerLine(2);
  const heads = [...document.querySelectorAll('#score .runhead.right')].map((t) => t.textContent);
  ok('running header on every page after the first: ' + heads.join(', '), PL().pages.length > 1 && heads.length === PL().pages.length - 1 && heads[0] === 'Seite 2 / ' + PL().pages.length);
  TC.actions.togglePageHeader();
  ok('without running header: only the page number at the bottom', !document.querySelector('#score .runhead') && document.querySelectorAll('#score .pageno').length === PL().pages.length - 1);
  TC.actions.undo(); TC.actions.undo();
  while (S.doc.bars.length > lastBar + 1) TC.actions.undo();
  const realPrint = window.print;
  window.print = () => {};
  const np = TC.render.print();
  ok('print: ' + np + ' A4 page(s) as SVG', np >= 1 && document.querySelectorAll('#print-root svg').length === np && !document.querySelector('#print-root .grid'));
  window.print = realPrint;
  window.dispatchEvent(new Event('afterprint'));
  ok('print: emptied afterwards, page view kept', !document.querySelector('#print-root svg') && TC.render.isPage());
  // page view, zoomed in: the view follows the cursor sideways and down to its line
  const pv = S.doc.view, vw = vp.clientWidth, vh = vp.clientHeight;
  Object.assign(pv, { zoom: 3, x: 0, y: 0 }); TC.render.applyView();
  const endBar = PL().systems[0].last;
  let c = TC.render.drawCursor(endBar, 0);
  ok('(cursor at the end of line 1 is out of view)', pv.x + c.x * pv.zoom > vw);
  TC.player.keepInView(c);
  ok('page view zoomed in: follows sideways', pv.x + c.x * pv.zoom > 0 && pv.x + c.x * pv.zoom < vw);
  const lastLineBar = PL().systems[PL().systems.length - 1].first;
  c = TC.render.drawCursor(lastLineBar, 0);
  TC.player.keepInView(c);
  const cy = pv.y + c.y * pv.zoom, cx = pv.x + c.x * pv.zoom;
  ok('page view zoomed in: follows down to a later line (' + Math.round(cx) + ', ' + Math.round(cy) + ')', cy > 0 && cy < vh && cx > 0 && cx < vw);
  TC.render.drawCursor(null);
  TC.actions.zoomReset();
  TC.actions.layout('endless');
  ok('back to the endless view: one line', PL().systems.length === 1 && !PL().page);
  // finger: hold a note, then drag = a row of its instrument (waits for the hold)
  const [hx, hy] = screenOf(nb, 0, 3);
  finger('pointerdown', 11, hx, hy);
  setTimeout(() => {
    [480, 960, 1440].forEach((t) => { const [x, y] = screenOf(nb, t, 3); finger('pointermove', 11, x, y); });
    const [ux, uy] = screenOf(nb, 1440, 3);
    finger('pointerup', 11, ux, uy);
    ok('finger: hold a note + drag writes a snare row ' + voice(nb, 0).join(' '),
      voice(nb, 0).join() === '0:480:38,480:480:38,960:480:38,1440:480:38' && !TC.menu.isOpen());
    TC.actions.undo();
    ok('finger row: one undo step', voice(nb, 0).join() === '0:480:38');
    // notation layout: Tactus puts kick and pedal hi-hat on the bottom line, toms from the top line down
    TC.actions.setNotation('tactus');
    ok('notation tactus: kick on the bottom line, floor tom on G4, crash 2 above', TC.drums.byId(36).line === 8 && TC.drums.byId(45).line === 6 && TC.drums.byId(57).line === -3);
    ok('notation tactus: a click on the bottom line writes the kick (not the pedal)', TC.drums.resolve(8, 42, TC.drums.kit()).id === 36);
    ok('notation tactus: a click on the top line writes the ride (not tom 1)', TC.drums.resolve(0, 42, TC.drums.kit()).id === 51);
    ok('right panel is short: no drum kit, page, view there', !document.querySelector('#panel-settings select[data-action="setNotation"]') && !document.querySelector('#panel-settings select[data-action="setKit"]') && !!document.querySelector('#panel-settings [data-action="openSettings"]'));
    TC.actions.openSettings();
    ok('notation: the settings window offers it', !!document.querySelector('.settings-dialog select[data-action="setNotation"] option[value="tactus"][selected]') && document.getElementById('settings-btn').classList.contains('active'));
    TC.actions.setKit('all');
    ok('drum kit at the track (not in ⚙): "all" for the track being written, the settings window stays open', TC.panel.isSettingsOpen() && TC.curTrack().kitPreset === 'all' &&
      !document.querySelector('.settings-dialog select[data-action="setKit"]') && document.querySelector('#panel-settings section[data-sec="track-inst"] select[data-action="setTrackKit"]').value === 'all');
    TC.actions.setKit('standard');
    TC.actions.setStems('up');
    ok('stems all up: the kick of bar 1 joins the upper voice', voice(0, 1).length === 0 && voice(0, 0)[0].includes('36'));
    TC.actions.setStems('low');
    ok('stems low: kick down again, choice of toms shown', voice(0, 1).join() === '0:480:36' && !!document.querySelector('.settings-dialog .stem-toms'));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    ok('settings window: Escape closes it', !TC.panel.isSettingsOpen() && !document.querySelector('.settings-dialog'));
    // recorded sounds: switch in the panel; here (file://) they cannot load, the synth plays on
    TC.actions.toggleSamples();
    ok('samples: switched on in the panel, credits shown', S.settings.samples && !!W('input[data-action="toggleSamples"]:checked') &&
      /MuldjordKit/.test(document.querySelector('.settings-dialog').textContent));
    TC.audio.preview(TC.newDrumNote(38, {}));
    ok('samples not loaded yet: a written note still sounds (synth), no error', TC.samples.state() !== 'ready');
    TC.actions.toggleSamples();
    TC.actions.setAudioDelay(150);
    ok('output delay 150 ms: in the panel, the cursor waits for it', W('input[data-audiodelay]').value === '150' && TC.audio.outputDelay() >= 0.15);
    TC.actions.setAudioDelay(0);
    TC.panel.closeSettings();
    // tempo changes listed in the panel: click goes to the bar, ✕ removes the change
    TC.actions.setBarTempo(140, 1);
    const ti = document.querySelector('#panel-settings .tempo-item [data-action="gotoBar"]');
    ok('tempo list: bar 2 ♩ = 140 ' + (ti && ti.textContent), !!ti && /2: ♩ = 140/.test(ti.textContent));
    ti.click();
    ok('tempo list: click selects bar 2', S.selBar === 1);
    document.querySelector('#panel-settings .tempo-item [data-action="clearBarTempo"]').click();
    ok('tempo list: ✕ removes the change', !S.doc.bars[1].tempo && !document.querySelector('#panel-settings .tempo-item'));
    // tracks: add one, write into it, switch back, delete it
    const st = document.getElementById('status-track');
    ok('tracks: one track, listed in "Tracks & sound", nothing in the status bar', WA('.track-item').length === 1 && st.hidden);
    const first = S.doc.tracks[0], before = JSON.stringify(first.bars);
    const savePrompt = window.prompt; window.prompt = () => 'Snare';
    TC.actions.addTrack();
    window.prompt = savePrompt;
    const sn = TC.curTrack();
    ok('tracks: added "Snare", writing into it, status bar shows it', S.doc.tracks.length === 2 && sn.name === 'Snare' && sn !== first &&
      WA('.track-item').length === 2 && !st.hidden && /Snare/.test(st.textContent));
    TC.selectBar(0);
    TC.refresh();
    click(0, 0, 3);
    ok('tracks: a click writes into the new track only', sn.bars[0].voices.flat().length === 1 && JSON.stringify(first.bars) === before);
    ok('tracks: the view shows the new track (one note head)', TC.render.layout.bars[0].voices.flat().filter((it) => it.kind === 'note').length === 1);
    st.click();
    ok('tracks: status bar click goes to the next track', TC.curTrack() === first && /Drums/.test(st.textContent));
    W(`.track-item [data-action="deleteTrack"][data-value="${sn.id}"]`).click();
    ok('tracks: ✕ deletes the track (asked first: it has a note)', S.doc.tracks.length === 1 && st.hidden && JSON.stringify(first.bars) === before);
    TC.actions.undo();
    ok('tracks: undo brings it back with its note', S.doc.tracks.length === 2 && S.doc.tracks[1].bars[0].voices.flat().length === 1);
    TC.actions.undo();
    TC.actions.undo();
    ok('tracks: undo back to one track', S.doc.tracks.length === 1 && TC.curTrack() === S.doc.tracks[0]);
    TC.panel.closeSettings();
    // several staves: a track only for the snare (one line), click into the other staff, hide / show
    const drums = S.doc.tracks[0], drumsBefore = JSON.stringify(drums.bars), undoStaves = TC.history.undoStack.length;
    TC.actions.setArt(38);
    TC.actions.addTrackFor();
    const sn2 = TC.curTrack();
    ok('staves: "+ track for snare": own kit [snare], one line, two staves', sn2.kit.join() === '38' && sn2.oneLine && TC.render.layout.staves.length === 2 &&
      TC.render.layout.staves[1].dy > 0 && TC.render.layout.staves[1].one);
    ok('staves: names above the staves', document.querySelectorAll('#score .staff-name').length === 2);
    click(1, 0, 4);
    ok('staves: a click on the one line writes the snare into its track', sn2.bars[1].voices.flat().map((e) => e.notes[0].art).join() === '38' && JSON.stringify(drums.bars) === drumsBefore);
    ok('staves: its head sits on the middle line of the lower staff', TC.render.layout.heads.some((h) => h.track === sn2 && h.line === 4 && h.dy === TC.render.layout.staves[1].dy));
    const d1 = drums.bars[1].voices.flat().length;
    click(1, 960, 3, { track: drums });
    ok('staves: a click into the upper staff makes it the track being written and writes there ' + [TC.curTrack().name, drums.bars[1].voices.flat().length, sn2.bars[1].voices.flat().length], TC.curTrack() === drums && drums.bars[1].voices.flat().length === d1 + 1 && sn2.bars[1].voices.flat().length === 1);
    TC.actions.toggleTrackHidden(sn2.id);
    ok('staves: hidden track: one staff, still in the score', TC.render.layout.staves.length === 1 && S.doc.tracks.length === 2);
    TC.actions.toggleTrackHidden(drums.id);
    ok('staves: the last visible track cannot be hidden', !drums.hidden);
    TC.actions.toggleTrackHidden(sn2.id);
    ok('staves: shown again', TC.render.layout.staves.length === 2);
    TC.actions.toggleLayout();
    ok('page view: both staves in every line', TC.render.layout.page && TC.render.layout.systems.every((s) => s.above && TC.render.layout.stackH > 8 * TC.render.SP));
    const sysGap = () => { const ss = TC.render.layout.systems; return ss.length > 1 ? ss[1].ty - ss[0].ty : 0; };
    const g100 = sysGap();
    TC.actions.setLineGap(50);
    ok('line spacing 50 %: the lines of the page view move closer (' + [Math.round(sysGap()), Math.round(g100)] + ')', g100 > 0 && sysGap() < g100);
    TC.actions.setLineGap(100);
    const dy100 = TC.render.layout.staves[1].dy;
    TC.actions.setStaffGap(60);
    const dy60 = TC.render.layout.staves[1].dy;
    TC.actions.setStaffGap(160);
    ok('staff spacing 60 % / 160 %: the lower staff moves up / down (' + [dy60, dy100, TC.render.layout.staves[1].dy].map(Math.round) + ')', dy60 < dy100 && TC.render.layout.staves[1].dy > dy100);
    TC.actions.setStaffGap(100);
    TC.actions.toggleLayout();
    while (TC.history.undoStack.length > undoStaves) TC.actions.undo(); // (the spacings of the page too: part of the score)
    ok('staves: undo back to one track (' + S.doc.tracks.length + ')', S.doc.tracks.length === 1 && JSON.stringify(S.doc.tracks[0].bars) === drumsBefore);
    // tracks and MIDI: mute / solo in the panel, the export dialog, the sound rows of a track
    TC.actions.setArt(38);
    TC.actions.addTrackFor();
    const sn3 = TC.curTrack();
    const msBtn = (a) => W(`.track-item [data-action="${a}"][data-value="${sn3.id}"]`);
    msBtn('toggleMute').click();
    ok('M: the track is muted, the button lit, not in the playback', sn3.mute && msBtn('toggleMute').classList.contains('active') &&
      !TC.timeline.build(S.doc).hits.some((h) => h.trk === sn3));
    msBtn('toggleSolo').click();
    ok('S: solo, the button lit', sn3.solo && msBtn('toggleSolo').classList.contains('active'));
    ok('the track being written: a kit profile row', !!W('select[data-action="setTrackProfile"]'));
    TC.panel.closeSettings();
    TC.actions.exportMidiCurrent();
    const exd = document.querySelector('.midi-export-backdrop');
    ok('Ctrl+E with two tracks: the export dialog, a row each, one file per track', !!exd && exd.querySelectorAll('.export-row').length === 2 &&
      exd.querySelector('select[data-k="mode"]').value === 'files' && /2/.test(exd.querySelector('[data-k="ok"]').textContent));
    // a template no profile was made from yet is offered too (Superior Drummer 3 …) - chosen at the track: its profile made, set
    const tplOpt = [...exd.querySelectorAll('select[data-k="target"] option')].some((o) => o.value === 'tpl:superior-drummer-3' && /Superior Drummer 3/.test(o.textContent));
    const kitsBefore = TC.kits.list.length;
    TC.actions.setTrackProfile('tpl:superior-drummer-3');
    const sdP = TC.kits.ofTrack(S.doc, TC.curTrack());
    ok('templates in the lists: "Template: Superior Drummer 3" in the export; chosen at the track - its profile made and set',
      tplOpt && TC.kits.list.length === kitsBefore + 1 && !!sdP && sdP.template === 'superior-drummer-3' && TC.curTrack().profile === sdP.id);
    TC.actions.undo();
    TC.kits.list = TC.kits.list.filter((p) => p !== sdP);
    TC.kits.save();
    const cb = exd.querySelector('input[data-k="on"]');
    cb.checked = false;
    cb.dispatchEvent(new Event('change', { bubbles: true }));
    ok('one track unticked: its drum map greyed, "Export" one file', exd.querySelector('select[data-k="target"]').disabled && !/2/.test(exd.querySelector('[data-k="ok"]').textContent));
    exd.querySelector('[data-k="close"]').click();
    ok('export dialog: closed', !document.querySelector('.midi-export-backdrop'));
    TC.actions.undo(); TC.actions.undo(); TC.actions.undo();
    ok('tracks and MIDI: undo back to one track', S.doc.tracks.length === 1);
    // following the playback smoothly: the view glides part of the way, not all at once
    const vw = S.doc.view, vx0 = vw.x;
    TC.player.keepInView({ x: 3000, y: 0 }, true);
    const vx1 = vw.x;
    TC.player.keepInView({ x: 3000, y: 0 }, false);
    ok('follow smooth: a part of the way; jumping: all of it (' + [vx0, vx1, vw.x].map(Math.round) + ')', vx1 < vx0 && vw.x < vx1);
    vw.x = vx0;
    TC.render.applyView();
    // smooth while following the parts: no glide along, but at the edge it glides (not a jump)
    const inView = { x: (document.getElementById('viewport').clientWidth * 0.5 - vw.x) / vw.zoom, y: -vw.y / vw.zoom + 200 / vw.zoom };
    const vy0 = vw.y;
    TC.player.keepInView(inView, true, true);
    const still = vw.x === vx0 && vw.y === vy0;
    TC.player.dropGlide(); // (a new glide: its first step one frame long)
    TC.player.keepInView({ x: 20000, y: 0 }, true, true);
    const ex1 = vw.x, full = document.getElementById('viewport').clientWidth * 0.15 - 20000 * vw.zoom;
    ok('follow smooth with parts: still in the middle, at the edge a glide (' + [vx0, ex1, full].map(Math.round) + ')', still && ex1 < vx0 && ex1 > full);
    TC.player.dropGlide();
    vw.x = vx0;
    vw.y = vy0;
    TC.render.applyView();
    // stage view: only the pages; Page Down, a tap at the side and MIDI (gotoPage) turn; nothing is written
    TC.score.insertBars(S.doc, S.doc.bars.length, 40);
    Object.assign(S.doc.page, { multiRest: false, barsPerLine: 2 }); // (every empty bar a bar of its own, two a line: several pages)
    TC.commit();
    const wasEndless = !TC.render.isPage();
    const keepLayout = TC.render.layout;
    const pob = TC.render.pagesOfBars();
    ok('pages of the bars (' + (Math.max(...pob) + 1) + ' pages), the view stays as it is', pob.length === S.doc.bars.length && Math.max(...pob) >= 2 && TC.render.layout === keepLayout);
    TC.actions.togglePerform();
    const pbar = document.getElementById('perform-bar');
    ok('stage view: page view, toolbar hidden, "1 / n" (' + (pbar && pbar.textContent) + ')', document.body.classList.contains('perform') && TC.render.isPage() &&
      getComputedStyle(document.getElementById('toolbar')).display === 'none' && /^‹1 \//.test(pbar.textContent) && TC.actions.currentPage() === 0);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true }));
    ok('Page Down: page 2', TC.actions.currentPage() === 1);
    const notesBefore = JSON.stringify(S.doc.tracks);
    const vr = vp.getBoundingClientRect(), tap = (x) => {
      const init = { clientX: vr.left + vr.width * x, clientY: vr.top + vr.height / 2, button: 0, buttons: 1, bubbles: true, pointerId: 3, pointerType: 'touch', isPrimary: true };
      vp.dispatchEvent(new PointerEvent('pointerdown', init));
      vp.dispatchEvent(new PointerEvent('pointerup', Object.assign({}, init, { buttons: 0 })));
    };
    tap(0.9);
    ok('a tap in the right third: page 3, no note written', TC.actions.currentPage() === 2 && JSON.stringify(S.doc.tracks) === notesBefore);
    tap(0.1);
    ok('a tap in the left third: page 2 again', TC.actions.currentPage() === 1);
    TC.actions.gotoPage(0);
    ok('MIDI "page 1" (gotoPage): the first page', TC.actions.currentPage() === 0);
    // timer mode (js/pacer.js): ▶ in the bar starts it on the page shown, turning by hand jumps it, Esc stops it
    const keepTurn = S.settings.turnMode;
    TC.actions.setTurnMode('timer');
    const tbtn = () => document.querySelector('#perform-bar button[data-p="toggleTimer"]');
    ok('timer mode: ▶ in the stage bar', !!tbtn() && tbtn().textContent === '▶');
    tbtn().click();
    ok('▶: the timer runs, the button shows ■', TC.pacer.running() && tbtn().textContent === '■' && TC.actions.currentPage() === 0);
    ok('timer: the cursor at the start of the first bar (where we are)', !!document.querySelector('#overlay .play-cursor'));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true }));
    ok('turned by hand while it runs: page 2, the timer goes on', TC.actions.currentPage() === 1 && TC.pacer.running());
    // ♩ in the stage bar: the click at one tap - on / off (lit), loudness, count-in; Esc closes it, not the stage view
    const keepMetro = S.settings.metronome, keepCount = S.settings.countIn;
    const cbtn = () => document.querySelector('#perform-bar button[data-p="clickMenu"]');
    cbtn().click();
    const popEl = () => document.querySelector('.practice-pop');
    ok('♩ in the stage bar: the click pop-up (on / off, loudness, count-in)', !!popEl() && !!popEl().querySelector('[data-action="toggleMetronome"]') &&
      !!popEl().querySelector('input[data-clickvol]') && !!popEl().querySelector('[data-action="toggleCountIn"]'));
    if (!!S.settings.metronome === keepMetro) popEl().querySelector('[data-action="toggleMetronome"]').click();
    ok('♩: the click switched (the button lit while it clicks), the pop-up stays', !!S.settings.metronome !== !!keepMetro && cbtn().classList.contains('on') === !!S.settings.metronome && !!popEl());
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    ok('Esc: the pop-up closes, the stage view stays', !popEl() && document.body.classList.contains('perform'));
    S.settings.metronome = keepMetro;
    S.settings.countIn = keepCount;
    TC.refresh();
    TC.actions.togglePlay();
    ok('Space (togglePlay) in the stage view: the timer stops, no playback, the cursor goes', !TC.pacer.running() && !TC.player.playing && tbtn().textContent === '▶' && !document.querySelector('#overlay .play-cursor'));
    TC.actions.toggleTimer();
    TC.actions.gotoPage(0); // (the view as before: the tests after this one start from there)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    ok('Esc: the stage view ends, the bar goes, the timer stops', !document.body.classList.contains('perform') && !document.getElementById('perform-bar') && !TC.pacer.running());
    TC.actions.setTurnMode(keepTurn);
    // parts (texts above bars): "Parts ▾" lists them, a click jumps there - the bar at the top left
    const secBtn = document.getElementById('section-btn'), secBefore = TC.actions.sections().length;
    TC.actions.setMarker('UI-Intro', 1);
    TC.actions.setMarker('UI-Chorus', 20);
    const names = TC.actions.sections().map((s) => s.name);
    ok('parts: "Parts ▾" in the toolbar, the parts in order (' + names.join(', ') + ')', !secBtn.hidden && names.length === secBefore + 2 && names.indexOf('UI-Intro') < names.indexOf('UI-Chorus'));
    secBtn.click();
    const chorusItem = [...document.querySelectorAll('#context-menu .menu-item')].find((m) => /UI-Chorus/.test(m.textContent));
    ok('"Parts ▾": a menu with the parts and their bars', !!chorusItem && /21/.test(chorusItem.textContent));
    chorusItem.click();
    const Lc = TC.render.layout, bc = Lc.bars[20], yc = S.doc.view.y + (Lc.systems[bc.sys].ty - 9 * TC.render.SP) * S.doc.view.zoom;
    ok('jump to "UI-Chorus": bar 21 selected, its line at the top (' + Math.round(yc) + ' px)', S.selBar === 20 && Math.abs(yc - 8) < 2);
    // ▾ at ▶: playing & practising - click, count-in, loop, following, the parts (a part tapped: jumps, the pop-up closes)
    document.getElementById('practice-btn').click();
    const pp = document.querySelector('.practice-pop');
    const ppParts = pp ? [...pp.querySelectorAll('[data-action="jumpToBar"]')] : [];
    ok('▾ at ▶: click, count-in, loop, following and the parts (' + ppParts.map((b) => b.textContent).join(', ') + ')', !!pp &&
      ['toggleMetronome', 'toggleCountIn', 'toggleLoop', 'toggleFollowPlay'].every((a) => pp.querySelector(`[data-action="${a}"]`)) &&
      ppParts.some((b) => b.textContent === 'UI-Intro' && b.dataset.value === '1') && ppParts.some((b) => b.textContent === 'UI-Chorus' && b.classList.contains('active')));
    ppParts.find((b) => b.textContent === 'UI-Intro').click();
    ok('▾ at ▶: "UI-Intro" tapped - bar 2 selected, the pop-up closed', S.selBar === 1 && !document.querySelector('.practice-pop'));
    TC.selectBar(20);
    TC.player.play();
    const jr = TC.player.range().slice();
    TC.player.stop();
    ok('jumped while stopped: ▶ starts at "UI-Chorus" (bars ' + jr.map((x) => x + 1).join('–') + ')', jr[0] === 20);
    const keepLoop = S.settings.loop;
    S.settings.loop = true;
    TC.actions.jumpToBar(1);
    const pr = TC.barRange(), want = TC.actions.sectionRange(1);
    ok('loop on: jump to "UI-Intro" selects the whole part (bars ' + pr.map((x) => x + 1).join('–') + ')', pr[0] === 1 && pr[1] === want[1] && want[1] >= 1 && want[1] < 20);
    S.settings.loop = keepLoop;
    TC.selectBar(20);
    TC.actions.barMenu(5, 200, 200);
    ok('bar menu: "Jump to" with the parts', [...document.querySelectorAll('#context-menu .menu-item.has-sub')].some((m) => /UI-Chorus/.test(m.textContent)));
    {
      // grouped: time signature (its value shown; from here / this bar only / … each with the signatures), breaks, inserting a bar
      const top = [...document.querySelectorAll('#context-menu > .menu-item > .menu-label')].map((m) => m.textContent);
      const subOf = (re) => { const el = [...document.querySelectorAll('#context-menu > .menu-item.has-sub')].find((m) => re.test(m.querySelector('.menu-label').textContent)); return el ? [...el.querySelectorAll(':scope > .menu-sub > .menu-item > .menu-label')].map((m) => m.textContent) : null; };
      const tsSub = subOf(/^(Taktart|Time signature): \d+\/\d+$/), brSub = subOf(/^(Umbruch|Line \/ page break)$/), insSub = subOf(/^(Takt einfügen|Insert bar)$/);
      const tsNested = [...document.querySelectorAll('#context-menu > .menu-item.has-sub')].some((m) => m.querySelectorAll(':scope > .menu-sub > .menu-item.has-sub').length === 3 && /4\/4/.test(m.textContent));
      ok('bar menu grouped: time signature ▸ (3 ways, each with the signatures), break ▸ (3), insert bar ▸ (2) - ' + top.length + ' rows: ' + top.join(' | '),
        !!tsSub && tsSub.length === 3 && tsNested && !!brSub && brSub.length === 3 && !!insSub && insSub.length === 2 && !top.some((t) => /^(Takt davor|Insert bar before|Neue Seite|New page)/.test(t)));
    }
    TC.menu.close();
    TC.actions.undo();
    TC.actions.undo();
    ok('parts: undone, "Parts ▾" as before', TC.actions.sections().length === secBefore && secBtn.hidden === !secBefore);
    // panel sections fold to their heading (a tap on it) and stay folded when the panel is drawn anew
    const keepFold = S.settings.fold;
    const repHead = () => document.querySelector('#panel-settings section[data-sec="repeats"] > h3.fold-head');
    const valHead = () => document.querySelector('#panel-notes section[data-sec="value"] > h3.fold-head');
    ok('panels: the sections have a heading to fold', !!repHead() && !!valHead());
    repHead().click();
    valHead().click();
    const repSec = () => repHead().parentElement;
    const shownRows = (s) => [...s.children].filter((c) => c.tagName !== 'H3' && getComputedStyle(c).display !== 'none').length;
    ok('a heading tapped: only the heading stays (bar · score and notes)', repSec().classList.contains('folded') && shownRows(repSec()) === 0 &&
      valHead().parentElement.classList.contains('folded') && shownRows(valHead().parentElement) === 0);
    TC.panel.update(true);
    ok('drawn anew: still folded', repSec().classList.contains('folded') && valHead().parentElement.classList.contains('folded'));
    repHead().click();
    valHead().click();
    ok('tapped again: unfolded', !repSec().classList.contains('folded') && shownRows(repSec()) > 0 && !valHead().parentElement.classList.contains('folded'));
    S.settings.fold = keepFold;
    if (wasEndless) TC.actions.layout('endless');
    TC.actions.undo();
    const sk = document.getElementById('status-kit');
    ok('status bar: kit General MIDI for a new score (' + sk.textContent + ')', /General MIDI/.test(sk.textContent));
    const saveKits = TC.kits.save; TC.kits.save = () => true;
    TC.kits.list.push({ id: 'ui-test', name: 'UI-Kit', drm: '<DrumMap><list name="Map"></list></DrumMap>', assign: {} });
    TC.actions.setKitProfile('ui-test');
    ok('status bar shows the kit profile of the score', /UI-Kit/.test(sk.textContent) && S.doc.meta.kitName === 'UI-Kit');
    ok('kit profile lacks instruments: the check opens by itself, ⚠ in the status bar (' + document.querySelectorAll('.kit-check .check-row').length + ' rows)',
      TC.kits.isCheckOpen() && document.querySelectorAll('.kit-check .check-row').length === TC.kits.check(S.doc, TC.kits.byId('ui-test')).length && /⚠/.test(sk.textContent));
    const csel = document.querySelector('.kit-check select[data-k="subst"]');
    csel.value = 'off';
    csel.dispatchEvent(new Event('change', { bubbles: true }));
    ok('check: "do not play" is kept in the profile', Object.values(TC.kits.byId('ui-test').subst || {}).includes(0));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    ok('check: Escape closes it', !TC.kits.isCheckOpen());
    TC.actions.undo();
    ok('kit profile: undo', /General MIDI/.test(sk.textContent));
    TC.kits.list = TC.kits.list.filter((p) => p.id !== 'ui-test'); TC.kits.save = saveKits;
    const mt = TC.actions.midiTargets();
    ok('MIDI export: General MIDI and kit profiles in the menu', mt[0].label.startsWith('General MIDI') && mt.some((x) => x.label === 'Kit profiles (Cubase)…'));
    const mb = TC.midi.build(S.doc, null).bytes;
    ok('MIDI export: a MIDI file (' + mb.length + ' bytes)', String.fromCharCode(...mb.slice(0, 4)) === 'MThd' && mb.length > 40);
    TC.midiIn.open(TC.midi.build(S.doc, null).bytes, 'Test.mid');
    ok('MIDI import: dialog with source, grid and a preview', !!document.querySelector('.midi-dialog select[data-k="source"]') && /Takten|bars/.test(document.querySelector('.midi-dialog').textContent));
    document.querySelector('.midi-dialog [data-k="close"]').click();
    ok('MIDI import: cancel closes it, score unchanged', !TC.midiIn.isOpen() && voice(nb, 0).join() === '0:480:38');
    // into the open score: behind its last bar (bars are added), one undo step
    const barsNow = S.doc.bars.length;
    TC.midiIn.open(TC.midi.build(S.doc, null).bytes, 'Part.mid');
    const md = () => document.querySelector('.midi-dialog');
    const tgt = md().querySelector('select[data-k="target"]');
    tgt.value = 'into'; tgt.dispatchEvent(new Event('change', { bubbles: true }));
    const atIn = md().querySelector('input[data-k="at"]'), fromIn = md().querySelector('input[data-k="from"]'), toIn = md().querySelector('input[data-k="to"]');
    ok('MIDI import: target "into the open score" with from bar / file bars', !!atIn && !!fromIn && !!toIn);
    atIn.value = String(barsNow + 1); atIn.dispatchEvent(new Event('change', { bubbles: true }));
    fromIn.value = '1'; fromIn.dispatchEvent(new Event('change', { bubbles: true }));
    toIn.value = '2'; toIn.dispatchEvent(new Event('change', { bubbles: true }));
    md().querySelector('[data-k="ok"]').click();
    ok('MIDI import into: 2 bars added after the last one ' + (S.doc.bars.length - barsNow), S.doc.bars.length === barsNow + 2 && !TC.midiIn.isOpen());
    const tickArt = (bi) => voice(bi, 0).map((s) => s.split(':')[0] + ':' + s.split(':')[2].split('+').sort().join('+')).join(' ');
    ok('… with the notes of bar 1 of the file (' + tickArt(barsNow) + ')', tickArt(barsNow) === tickArt(0));
    TC.actions.undo();
    ok('… one undo step', S.doc.bars.length === barsNow);
    // a file with drums and a guitar (Guitar Pro): each row drums or a melody, a melody with its keyswitch profile
    {
      const SC = TC.score, d2 = TC.emptyScore(1);
      SC.place(d2, d2.tracks[0], 0, 1, 0, 960, TC.newDrumNote(36, {}));
      const gt = SC.addTrack(d2, 'Guitar', null, 'pitched');
      gt.program = 29;
      SC.place(d2, gt, 0, 0, 0, 960, TC.newPitchNote(76, null, {})); // (as Guitar Pro: no Iron keys in the file - the note stays as it sounds)
      const nTracks = S.doc.tracks.length;
      TC.midiIn.open(TC.midi.build(d2, null, { multi: true }).bytes, 'Song.mid');
      const kinds = [...md().querySelectorAll('select[data-k="kind"]')].map((s) => s.value);
      ok('MIDI import of a song: a row per track, drums / melody guessed (' + kinds + ')', kinds.join() === 'drums,melody');
      const ksSel = md().querySelector('select[data-k="ks"]');
      ok('… the melody row: a keyswitch profile to choose (templates)', !!ksSel && [...ksSel.options].some((o) => o.value === 'tpl:ujam-iron2'));
      ksSel.value = 'tpl:ujam-iron2'; ksSel.dispatchEvent(new Event('change', { bubbles: true }));
      const vb = md().querySelector('input[data-k="vst"]');
      ok('… with a profile: "played for this VST" - off for a file without its keys (Guitar Pro)', !!vb && !vb.checked);
      ksSel.value = 'tpl:ujam-iron2'; ksSel.dispatchEvent(new Event('change', { bubbles: true }));
      const kd = md().querySelectorAll('select[data-k="kind"]')[0];
      kd.value = 'melody'; kd.dispatchEvent(new Event('change', { bubbles: true }));
      ok('… drums switched to melody: its row gets a keyswitch choice', md().querySelectorAll('select[data-k="ks"]').length === 2 && !md().querySelector('select[data-k="src"]'));
      kd.value = 'drums'; md().querySelectorAll('select[data-k="kind"]')[0].dispatchEvent(new Event('change', { bubbles: true }));
      const tg = md().querySelector('select[data-k="target"]');
      tg.value = 'into'; tg.dispatchEvent(new Event('change', { bubbles: true }));
      const atI = md().querySelector('input[data-k="at"]');
      atI.value = '1'; atI.dispatchEvent(new Event('change', { bubbles: true }));
      md().querySelector('[data-k="ok"]').click();
      const gNew = S.doc.tracks.find((t) => t.kind === 'pitched' && /Guitar/.test(t.name));
      ok('… into the open score: a new melody track with Iron 2 and the guitar\'s tone (' + (gNew && gNew.name) + ')',
        !!gNew && gNew.ksw && gNew.ksw.tpl === 'ujam-iron2' && gNew.bars[0].voices[0].some((e) => e.notes.some((n) => n.pitch === 76)) && gNew.inst === 'guitar');
      TC.actions.undo();
      ok('… one undo step', S.doc.tracks.length === nTracks);
      S.settings.importTarget = 'into';
    }
    S.settings.importTarget = 'new';
    TC.actions.openKits();
    ok('kit profiles: dialog opens', !!document.querySelector('.kit-dialog') && TC.kits.isOpen());
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    ok('kit profiles: Escape closes it', !document.querySelector('.kit-dialog') && !TC.kits.isOpen());
    TC.actions.setNotation('gp');
    ok('notation gp: kick back on F4, score unchanged', TC.drums.byId(36).line === 7 && voice(nb, 0).join() === '0:480:38');
    // finger held still on an empty place of the lines: the bar menu, no note
    const [ex, ey] = screenOf(nb, 1920, 3);
    finger('pointerdown', 11, ex, ey);
    setTimeout(() => {
      ok('finger held on the lines: bar menu opens', TC.menu.isOpen());
      finger('pointerup', 11, ex, ey);
      ok('… and no note is written on release ' + voice(nb, 0).join(' '), voice(nb, 0).join() === '0:480:38');
      TC.menu.close();
      // finger held on the hi-hat of bar 1 and released: menu with the instruments of its line
      const [hhx, hhy] = screenOf(0, 0, -1);
      finger('pointerdown', 11, hhx, hhy);
      setTimeout(() => {
        finger('pointerup', 11, hhx, hhy);
        const menu = document.getElementById('context-menu');
        const open = [...menu.querySelectorAll('.menu-item')].find((el) => el.textContent.trim() === TC.drums.label(TC.drums.byId(46)));
        ok('hold + release a hi-hat: menu with closed / half / open and ghost / accent', TC.menu.isOpen() && !!open && /Akzent/.test(menu.textContent));
        const drTop = [...menu.querySelectorAll(':scope > .menu-item > .menu-label')].map((m) => m.textContent);
        const drStr = [...menu.querySelectorAll(':scope > .menu-item.has-sub')].find((m) => /^(Stärke|Strength): /.test(m.querySelector('.menu-label').textContent));
        ok('drum note menu: the instruments of the line flat, the strength one row "Strength: …" ▸ with its 5 levels: ' + drTop.join(' | '),
          !!drStr && drStr.querySelectorAll(':scope > .menu-sub > .menu-item').length === 5 && !drTop.some((t) => /^(Akzent|Accent|Ghost)$/.test(t)) && drTop.includes(TC.drums.label(TC.drums.byId(46))));
        if (open) open.click();
        ok('menu: open hi-hat chosen ' + voice(0, 0)[0], voice(0, 0)[0].startsWith('0:') && voice(0, 0)[0].includes('46') && !TC.menu.isOpen());
        TC.actions.undo();
        ok('… one undo step: closed again', voice(0, 0)[0].includes('42'));
        // share link: packed and compressed, opened again from the address
        (async () => {
          const countNotes = (d) => { let n = 0; TC.score.eachNote(d, () => n++); return n; };
          const before = countNotes(S.doc), bars = S.doc.bars.length;
          const url = await TC.share.link(S.doc);
          ok('share link: compressed (' + url.length + ' characters)', /#s=z[A-Za-z0-9_-]+$/.test(url) && url.length < 6000);
          S.dirty = false;
          history.replaceState(null, '', location.pathname + '#s=' + url.split('#s=')[1]);
          await TC.share.openFromHash();
          ok('share link opened: same notes and bars, address cleaned', countNotes(S.doc) === before && S.doc.bars.length === bars && !location.hash);
          ok('menu entry', (() => { TC.actions.fileMenu(); const t = document.getElementById('context-menu').textContent; TC.menu.close(); return /Link zum Teilen kopieren/.test(t); })());
        })().catch((e) => ok('share link: ' + e.message, false)).then(() => {
          // MIDI output (Web MIDI stubbed): the strokes go to the port with the keys of the kit profile
          const sent = [];
          const port = { name: 'Test Port', send: (m) => sent.push(Array.from(m)), clear: () => sent.push('clear') };
          const sent2 = [], port2 = { name: 'Test Port 2', send: (m) => sent2.push(Array.from(m)), clear: () => sent2.push('clear') };
          Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: () => Promise.resolve({ outputs: new Map([['p', port], ['q', port2]]) }) });
          return TC.midiOut.init().then(() => {
            // every track its own output (one VST per instrument): chosen in the playback list or at the track
            const dr = S.doc.tracks.find((t) => t.kind === 'drums');
            TC.actions.selectTrack(dr.id);
            TC.actions.openTracks();
            TC.panel.update(true);
            ok('MIDI output: the track lists the outputs ("Plays on")', !!document.querySelector('select[data-action="setTrackMidiOut"] option[value="Test Port"]') && !TC.midiOut.active());
            TC.actions.setTrackMidiOut('Test Port');
            TC.panel.update(true);
            ok('MIDI output: the drum track plays there (its track settings show it)', dr.midiOut === 'Test Port' && TC.midiOut.active() &&
              [...document.querySelectorAll('select[data-action="setTrackMidiOut"] option')].some((o) => o.value === 'Test Port' && o.selected));
            sent.length = 0;
            const testBtn = W('[data-action="testTrackOut"]');
            const test = TC.midiOut.test(dr);
            ok('MIDI output: ▶ test at the track - the snare on channel 10 at once ' + JSON.stringify(sent), !!testBtn && !!test && sent.length === 2 && sent[0].join() === [0x99, 38, 100].join());
            sent.length = 0;
            TC.audio.preview(TC.newDrumNote(38, { accent: 1 }));
            const noteMsgs = sent.filter((m) => (m[0] & 0xf0) !== 0xb0); // (the fader: CC 7 once before)
            ok('MIDI output: a written note goes to the port (General MIDI: channel 10, 38, accent 127) ' + JSON.stringify(sent),
              noteMsgs.length === 2 && noteMsgs[0].join() === [0x99, 38, 127].join() && noteMsgs[1][0] === 0x89);
            dr.volume = 64;
            sent.length = 0;
            TC.audio.preview(TC.newDrumNote(38, {}));
            const cc7d = sent.filter((m) => (m[0] & 0xf0) === 0xb0 && m[1] === 7), notesD = sent.filter((m) => (m[0] & 0xf0) === 0x90);
            ok('MIDI output: the fader of a drum track (64) - CC 7 64 on channel 10, the strength as written (91) ' + JSON.stringify(sent),
              cc7d.length === 1 && cc7d[0].join() === [0xb9, 7, 64].join() && notesD.length === 1 && notesD[0][2] === Math.round(0.72 * 127));
            dr.volume = 100;
            {
              // one clock for a run (notes swallowed live): the audio clock moving in a step of 12 ms between a keyswitch and
              // its note (two scheduler beats) - they stay 20 ms apart (worked out anew each time: 8 ms); and nothing starts
              // before what was handed over before it on that output
              TC.midiOut.resetClock();
              const p0 = performance.now(), c0 = 10;
              const ctxAt = (skew) => ({ currentTime: c0 + (performance.now() - p0) / 1000 - skew });
              const aKs = TC.midiOut.timeAt(port, c0 + 0.5, ctxAt(0)), aNote = TC.midiOut.timeAt(port, c0 + 0.52, ctxAt(0.012));
              const aEarly = TC.midiOut.timeAt(port, c0 + 0.3, ctxAt(0));
              ok('MIDI clock: a keyswitch and its note 20 ms apart, though the audio clock stepped 12 ms between them (' + (aNote - aKs).toFixed(1) + ' ms); nothing earlier after them',
                Math.abs(aNote - aKs - 20) < 1.5 && aEarly >= aNote && typeof TC.player.lateRun === 'function');
              TC.midiOut.resetClock();
            }
            TC.actions.setMidiLead(200);
            ok('MIDI output: lead 200 ms set in the panel', TC.midiOut.lead() === 0.2 && document.querySelector('input[data-midilead]').value === '200');
            // two outputs: a melody track on its own (Test Port 2), the drums on theirs, a track without one: Tactus' sounds
            const mt2 = TC.score.addTrack(S.doc, 'Synth', null, 'pitched');
            mt2.midiOut = 'Test Port 2';
            const plain = TC.score.addTrack(S.doc, 'Shaker', null, 'drums');
            sent.length = 0; sent2.length = 0;
            TC.audio.tone(60, 0.1, 0.3, 0.7, null, mt2);
            TC.audio.hit(38, 0.1, 0.7, false, null, dr);
            TC.audio.hit(42, 0.1, 0.7, false, null, plain);
            ok('MIDI output: melody on its output, drums on theirs, a track without one not on MIDI ' + JSON.stringify(sent2) + ' ' + JSON.stringify(sent),
              sent2.some((m) => m[0] === 0x90 && m[1] === 60) && sent.some((m) => m[1] === 38) && !sent.some((m) => m[1] === 60 || m[1] === 42));
            // stopped while a note (a held keyswitch) still sounds: a real release for it, not only "all notes off"
            sent2.length = 0;
            TC.midiOut.note(64, 0, 10, 0.8, null, mt2);
            TC.midiOut.stop();
            const ci = sent2.indexOf('clear');
            ok('MIDI output: on stop a held note gets a real note off ' + JSON.stringify(sent2), ci >= 0 && sent2.slice(ci).some((m) => Array.isArray(m) && m[0] === 0x80 && m[1] === 64));
            S.doc.tracks = S.doc.tracks.filter((t) => t !== mt2 && t !== plain);
            TC.actions.setMidiLead(0);
            TC.panel.closeSettings();
            // own kit profile (no drum map from the maker): key view, ▶ plays the key on the MIDI output
            const realSave = TC.kits.save, realPrompt = window.prompt;
            TC.kits.save = () => true;
            window.prompt = () => 'Test-Kit';
            TC.actions.openKits();
            document.querySelector('.kit-dialog [data-k="blank"]').click();
            ok('own kit profile: key view with all 128 keys', document.querySelectorAll('.kit-dialog select[data-keyart]').length === 128);
            sent.length = 0;
            document.querySelector('.kit-dialog [data-k="play"][data-note="38"]').click();
            ok('▶ plays the key on the MIDI output ' + JSON.stringify(sent[0]), sent.length === 2 && sent[0][1] === 38 && sent[0][0] === 0x99);
            const sel = document.querySelector('.kit-dialog select[data-keyart="47"]');
            sel.value = '48';
            sel.dispatchEvent(new Event('change', { bubbles: true }));
            ok('key view: key 47 becomes tom 2', TC.kits.list.find((q) => q.name === 'Test-Kit').assign[48].includes(47));
            document.querySelector('.kit-dialog [data-k="template"]').click();
            const tm = [...document.querySelectorAll('#context-menu .menu-label')].find((x) => x.textContent === 'MT Power Drum Kit 2');
            ok('templates: menu with MT Power Drum Kit 2', !!tm);
            tm.closest('[data-path]').click();
            ok('template chosen: a new profile with its keys, shown in the dialog', TC.kits.list.some((q) => q.template === 'mt-power-drum-kit-2' && q.assign[44][0] === 65) &&
              document.querySelector('.kit-dialog select[data-k="pick"]').selectedOptions[0].textContent === 'MT Power Drum Kit 2');
            TC.kits.list = TC.kits.list.filter((q) => q.template !== 'mt-power-drum-kit-2');
            TC.kits.close();
            TC.kits.list = TC.kits.list.filter((q) => q.name !== 'Test-Kit');
            TC.kits.save = realSave;
            window.prompt = realPrompt;
            const sb = document.getElementById('sound-btn');
            ok('toolbar: sound switch shows MIDI', !sb.hidden && sb.textContent === 'MIDI' && sb.classList.contains('active'));
            sb.click();
            ok('toolbar: click → MIDI off, Tactus sounds (the output of the track stays)', !TC.midiOut.active() && sb.textContent === 'Tactus' && !sb.hidden && dr.midiOut === 'Test Port');
            sb.click();
            return new Promise((r) => setTimeout(r, 50)).then(() => {
              ok('toolbar: click again → MIDI on', TC.midiOut.active() && sb.textContent === 'MIDI');
              TC.actions.setTrackMidiOut('', dr);
              ok('track back on Tactus sounds: nothing on MIDI, the switch goes', !TC.midiOut.active() && document.getElementById('sound-btn').hidden);
            });
          }).catch((e) => ok('MIDI output: ' + e.message, false));
        }).then(() => {
          // chord symbols: a tap in the chord bar of the panel, typed, shown above the staff, removed (undo restores)
          TC.selectBar(0);
          TC.panel.update(true);
          const cb = document.querySelector('#panel-settings .chord-btn');
          if (cb) cb.click();
          ok('chords: the chord bar of the panel sets a chord above bar 1', !!cb && !!S.doc.bars[0].chords && !!document.querySelector('.chord-sym'));
          TC.actions.typeChord('F#m7/C#', 0, 0);
          ok('chords: a typed chord is shown', [...document.querySelectorAll('.chord-sym')].some((e) => e.textContent === 'F♯m7/C♯'));
          // a chord symbol pressed as a note: tapped - selected; dragged - it moves (to beat 3); its menu; tapped again - it goes
          const chPress = (id, toTick) => {
            const el = document.querySelector('#score .chord-hit');
            if (!el) return false;
            const r = el.getBoundingClientRect(), y = r.top + r.height / 2, x0 = r.left + 4;
            const vr = vp.getBoundingClientRect(), v = S.doc.view, b0 = TC.render.layout.bars[0];
            const x1 = toTick === undefined ? x0 : vr.left + v.x + (TC.render.tickX(b0, toTick) + TC.render.layout.systems[b0.sys].tx) * v.zoom;
            const pe = (type, x) => new PointerEvent(type, { bubbles: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, pointerId: id, pointerType: 'mouse', clientX: x, clientY: y });
            el.dispatchEvent(pe('pointerdown', x0));
            if (toTick !== undefined) vp.dispatchEvent(pe('pointermove', x1));
            vp.dispatchEvent(pe('pointerup', x1));
            return true;
          };
          const chTap = chPress(31), chSel = TC.actions.chordSelected(), chColoured = !!document.querySelector('#score .chord-sym.sel');
          chPress(32, 1920);
          const chMoved = JSON.stringify(S.doc.bars[0].chords), chSel2 = TC.actions.chordSelected();
          TC.actions.dynMenu(10, 10);
          const chItems = [...document.querySelectorAll('#context-menu .menu-item')], chLabels = chItems.map((m) => m.querySelector('.menu-label').textContent);
          if (chItems[0]) chItems[0].click(); // (the first chord of the scale, in its place)
          const chDeg = JSON.stringify(S.doc.bars[0].chords);
          chPress(33);
          const chGone = !S.doc.bars[0].chords;
          ok('chords: the symbol tapped - selected; dragged to beat 3 - moved there; its menu - the chords of the scale; tapped again - removed ' + JSON.stringify([chMoved, chLabels.slice(0, 2), chDeg]),
            chTap && !!chSel && chSel.t === 0 && chColoured && /"t":1920/.test(chMoved) && !/"t":0/.test(chMoved) && !!chSel2 && chSel2.t === 1920 &&
            chLabels.length > 6 && chLabels.includes('Entfernen') && /"t":1920,"deg":1/.test(chDeg) && chGone);
          TC.actions.typeChord('F#m7/C#', 0, 0);
          TC.actions.clearBarChords(0);
          ok('chords: removed', !S.doc.bars[0].chords && !document.querySelector('.chord-sym'));
          // dynamics: the notes are the help to find the place - p at a tapped note, a hairpin from the first selected note to
          // the target note (its start or its end), signs and hairpins tapped in the score and changed in the panel
          const undoDyn = TC.history.undoStack.length, dt = TC.curTrack();
          const evs0 = dt.bars[0].voices.flat().filter((ev) => ev.notes.length).sort((a, b) => a.tick - b.tick);
          const ticks0 = [...new Set(evs0.map((ev) => ev.tick))];
          const evAt = (tk) => evs0.find((ev) => ev.tick === tk);
          TC.selectBar(0);
          S.selection = new Set([evAt(ticks0[0]).notes[0].id]);
          TC.panel.update(true);
          const pBtn = document.querySelector('#panel-notes [data-action="setDyn"][data-value="p"]'); // (the note panel)
          if (pBtn) pBtn.click();
          ok('dynamics: p at the tapped note - in the track, drawn under the staff', !!pBtn && JSON.stringify(dt.bars[0].dyn) === JSON.stringify([{ t: ticks0[0], v: 'p' }]) && !!document.querySelector('.score .mus.dyn'));
          ok('dynamics: no beats to choose any more in the panel', !document.querySelector('#panel-notes .chord-slots [data-action="setChordSlot"]') || !/Dynami/.test(document.querySelector('#panel-notes .chord-slots').closest('section').textContent));
          // a hairpin: the first note, then the target note (Shift) - up to its start (the target note has the new level)
          const k2 = ticks0[Math.min(2, ticks0.length - 1)];
          S.selection = new Set([evAt(ticks0[0]).notes[0].id, evAt(k2).notes[0].id]);
          TC.panel.update(true);
          const selIn = (a, v) => { const el = document.querySelector(`#panel-notes select[data-action="${a}"]`); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
          selIn('setWedgeTo', 'f');
          document.querySelector('#panel-notes [data-action="makeWedge"]').click();
          const wd0 = (dt.bars[0].dyn || []).find((d) => d.w);
          ok('dynamics: hairpin "p < f" from the first selected note up to the start of the target note ' + JSON.stringify(dt.bars[0].dyn),
            !!wd0 && wd0.t === ticks0[0] && wd0.len === k2 - ticks0[0] && wd0.to === 'f' && TC.score.levelAt(S.doc, dt, 0, k2) === 5 && document.querySelectorAll('.score .hairpin').length === 2);
          // tapped in the score: selected (coloured), the panel shows it on top; the switch: up to the end of the target note
          // (set, it is selected - tapped then it would go, as a selected note: first deselected)
          S.dynSel = null;
          TC.refresh();
          const tapEl = (el, id) => {
            el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, buttons: 1, pointerId: id, pointerType: 'mouse', clientX: 1, clientY: 1 }));
            vp.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, pointerId: id, pointerType: 'mouse', clientX: 1, clientY: 1 }));
          };
          const hitRect = document.querySelector('.score .dyn-hit[data-dyn$="|w"]:not([data-dynh])'); // (not a handle of it: that would start dragging)
          if (hitRect) tapEl(hitRect, 7);
          ok('dynamics: the hairpin tapped in the score - selected, its section on top of the panel', !!hitRect && !!S.dynSel && S.dynSel.w && document.querySelectorAll('.score .hairpin.sel').length === 2 &&
            !!document.querySelector('#panel-notes section.has-sel [data-action="setWedgeToEnd"]'));
          const endBtn = document.querySelector('#panel-notes [data-action="setWedgeToEnd"][data-value="1"]');
          if (endBtn) endBtn.click();
          const k2end = Math.min(TC.barTicks(S.doc.bars[0].ts), k2 + evAt(k2).dur);
          ok('dynamics: switched to the end of the target note ' + JSON.stringify(dt.bars[0].dyn), (dt.bars[0].dyn || []).some((d) => d.w && d.len === k2end - ticks0[0]));
          selIn('setWedgeTo', 'ff');
          ok('dynamics: its end level changed in the panel', (dt.bars[0].dyn || []).some((d) => d.w && d.to === 'ff'));
          // its handles dragged: they snap to the notes - the start (the p at it goes along), then the end; each undone
          const dragHandle = (h, tick, css) => {
            const el = document.querySelector(css || `#score .dyn-handle[data-dynh="${h}"]`);
            if (!el) return false;
            const r0 = el.getBoundingClientRect(), y = r0.top + r0.height / 2, vr = vp.getBoundingClientRect(), v = S.doc.view;
            const x = vr.left + v.x + TC.render.tickX(TC.render.layout.bars[0], tick) * v.zoom;
            const ev = (type, cx) => new PointerEvent(type, { clientX: cx, clientY: y, button: 0, buttons: 1, bubbles: true, pointerId: 9, pointerType: 'mouse' });
            el.dispatchEvent(ev('pointerdown', r0.left + r0.width / 2));
            vp.dispatchEvent(ev('pointermove', x));
            const shown = !!document.querySelector('#overlay .dyn-drag');
            vp.dispatchEvent(ev('pointerup', x));
            return shown;
          };
          const wEnd = ticks0[0] + (dt.bars[0].dyn.find((d) => d.w) || {}).len;
          const shownS = dragHandle('s', ticks0[1]);
          const ws = (dt.bars[0].dyn || []).find((d) => d.w);
          ok('dynamics: the start handle dragged to the 2nd note - the hairpin starts there, its end stays, the p went along ' + JSON.stringify(dt.bars[0].dyn),
            shownS && !!ws && ws.t === ticks0[1] && ws.t + ws.len === wEnd && (dt.bars[0].dyn || []).some((d) => d.v === 'p' && d.t === ticks0[1]) && !!S.dynSel && S.dynSel.t === ticks0[1]);
          dragHandle('s', ticks0[0]);
          ok('dynamics: … dragged back - as before, the p too', (dt.bars[0].dyn || []).some((d) => d.w && d.t === ticks0[0] && ticks0[0] + d.len === wEnd) && (dt.bars[0].dyn || []).some((d) => d.v === 'p' && d.t === ticks0[0]));
          dragHandle('e', ticks0[1]);
          ok('dynamics: the end handle dragged to the 2nd note ' + JSON.stringify(dt.bars[0].dyn), (dt.bars[0].dyn || []).some((d) => d.w && d.t === ticks0[0] && d.len === ticks0[1] - ticks0[0]));
          dragHandle('e', wEnd >= TC.barTicks(S.doc.bars[0].ts) ? TC.barTicks(S.doc.bars[0].ts) : wEnd);
          ok('dynamics: … and back to where it ended ' + JSON.stringify(dt.bars[0].dyn), (dt.bars[0].dyn || []).some((d) => d.w && d.t === ticks0[0] && ticks0[0] + d.len === wEnd));
          TC.actions.selectDyn(dt.id, 0, ticks0[0], 'w');
          // a sign tapped: another level
          const sign = document.querySelector('.score .dyn-hit[data-dyn$="|v"]');
          if (sign) tapEl(sign, 8);
          const mpBtn = document.querySelector('#panel-notes section.has-sel [data-action="setDyn"][data-value="mp"]');
          if (mpBtn) mpBtn.click();
          ok('dynamics: the p tapped in the score becomes mp from the panel', !!sign && !!mpBtn && (dt.bars[0].dyn || []).some((d) => d.v === 'mp' && d.t === ticks0[0]));
          dragHandle('v', ticks0[1], '#score .dyn-hit[data-dynh="v"]');
          ok('dynamics: the selected mp dragged to the 2nd note - it stands there, the hairpin stays ' + JSON.stringify(dt.bars[0].dyn),
            (dt.bars[0].dyn || []).some((d) => d.v === 'mp' && d.t === ticks0[1]) && !(dt.bars[0].dyn || []).some((d) => d.v && d.t === ticks0[0]) && (dt.bars[0].dyn || []).some((d) => d.w && d.t === ticks0[0]));
          dragHandle('v', ticks0[0], '#score .dyn-hit[data-dynh="v"]');
          ok('dynamics: … and back', (dt.bars[0].dyn || []).some((d) => d.v === 'mp' && d.t === ticks0[0]));
          // as a note: the selected sign tapped once more (a double click) - it goes (put back by hand: an undo would
          // give the score new track objects, dt would be stale)
          const dynBefore = JSON.stringify(dt.bars[0].dyn);
          const mpSel = !!TC.actions.dynSelected(), mpEl = document.querySelector('#score .dyn-hit[data-dynh="v"]');
          if (mpEl) tapEl(mpEl, 8);
          const mpGone = !(dt.bars[0].dyn || []).some((d) => d.v === 'mp') && !TC.actions.dynSelected();
          dt.bars[0].dyn = JSON.parse(dynBefore);
          TC.commit();
          ok('dynamics: the selected mp tapped again - removed (as a note)', mpSel && !!mpEl && mpGone);
          // its menu (held and released, right click): the levels, a hairpin to the next sign, remove; a hairpin's: the level it goes to
          const dynMenuLabels = () => [...document.querySelectorAll('#context-menu .menu-label')].map((m) => m.textContent);
          TC.actions.selectDyn(dt.id, 0, ticks0[0], 'v');
          TC.actions.dynMenu(10, 10);
          const signMenu = dynMenuLabels();
          TC.menu.close();
          TC.actions.selectDyn(dt.id, 0, ticks0[0], 'w');
          TC.actions.dynMenu(10, 10);
          const wMenu = dynMenuLabels();
          TC.menu.close();
          ok('dynamics: the sign\'s menu - its levels, remove; the hairpin\'s - the level it goes to ' + JSON.stringify([signMenu.slice(0, 4), wMenu.slice(0, 3)]),
            signMenu.includes('mp') && signMenu.includes('ff') && signMenu.includes('Entfernen') && wMenu.includes('< ff') && wMenu.includes('Entfernen'));
          // a note over the sign: a tap there takes the note, not the sign (pressed on the head, where both are)
          TC.actions.selectNone();
          const hd = TC.render.layout.heads.find((h) => h.track === dt && h.bar === 0);
          if (hd) {
            const [hx, hy0] = screenOf(0, hd.tick, hd.line), hy = hy0 + (hd.dy || 0) * S.doc.view.zoom;
            const signEl = document.querySelector('.score .dyn-hit[data-dyn$="|v"]');
            const pe = (type) => new PointerEvent(type, { clientX: hx, clientY: hy, button: 0, buttons: type === 'pointerup' ? 0 : 1, bubbles: true, pointerId: 12, pointerType: 'mouse' });
            (signEl || vp).dispatchEvent(pe('pointerdown')); // (as if the sign lay over it)
            vp.dispatchEvent(pe('pointerup'));
          }
          ok('dynamics: a tap on a note over the sign selects the note, not the sign', !!hd && !S.dynSel && S.selection.size === 1);
          TC.actions.selectNone();
          ok('dynamics: the notes stay as written', dt.bars[0].voices.flat().every((ev) => ev.notes.every((n) => !n.ghost || n.ghost === true)));
          S.selection = new Set([evAt(ticks0[0]).notes[0].id]);
          TC.actions.setDyn('mp');
          ok('dynamics: mp once more - it goes, the hairpin stays', JSON.stringify(dt.bars[0].dyn.map((d) => d.w || d.v)) === '["cresc"]');
          TC.actions.toggleDynAll();
          TC.actions.setDyn('ff');
          ok('dynamics: "for all tracks" - every track gets it', S.doc.tracks.every((t) => (t.bars[0].dyn || []).some((d) => d.v === 'ff')));
          TC.actions.toggleDynAll();
          W('input[data-trackvol]').value = '64';
          W('input[data-trackvol]').dispatchEvent(new Event('change', { bubbles: true }));
          ok('fader: the track volume set in "Tracks & sound"', TC.curTrack().volume === 64);
          TC.panel.closeSettings();
          // the mixer: a strip per track - volume, pan (a double-click: middle), output; the panel "Track" has the pan too
          TC.actions.openTracks();
          const strips = document.querySelectorAll('.settings-dialog .mix-strip:not(.chord-strip):not(.master-strip)');
          ok('mixer: the master volume on top, the output of this device below (delay always there)', !!document.querySelector('.settings-dialog .mixer > .master-strip:first-child input[data-volume]') &&
            !!document.querySelector('.settings-dialog input[data-audiodelay]'));
          const t0id = TC.score.instruments(S.doc)[0].id;
          const panIn = document.querySelector(`.settings-dialog input[data-trackpan][data-id="${t0id}"]`);
          ok('mixer: a strip per track with volume and pan (' + strips.length + ')', strips.length === TC.score.instruments(S.doc).length && !!panIn &&
            !!document.querySelector(`.settings-dialog input[data-trackvol][data-id="${t0id}"]`) && /Mischpult|Mixer/.test(document.querySelector('.settings-dialog h2').textContent));
          panIn.value = '-40';
          panIn.dispatchEvent(new Event('change', { bubbles: true }));
          const t0 = () => S.doc.tracks.find((t) => t.id === t0id);
          ok('mixer: pan set - the track left 40, the strip says so', t0().pan === -40 && /40/.test(document.querySelector(`.settings-dialog input[data-trackpan][data-id="${t0id}"]`).parentElement.textContent));
          document.querySelector(`.settings-dialog input[data-trackpan][data-id="${t0id}"]`).dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
          ok('mixer: pan double-clicked - back to the middle', t0().pan === 0);
          ok('panel "Track": pan of the track being written', !!document.querySelector('#panel-settings section[data-sec="track-sound"] input[data-trackpan]'));
          TC.panel.closeSettings();
          while (TC.history.undoStack.length > undoDyn) TC.actions.undo();
          ok('dynamics and fader: undone', S.doc.tracks.every((t) => t.bars.every((b) => !b.dyn) && t.volume === 100));
          // melody in two voices: voice 2 chosen in the panel, a tap writes there (stems down), the voice 1 note stays
          TC.actions.addMelody();
          const mt = S.doc.tracks.find((t) => t.kind === 'pitched');
          TC.actions.selectTrack(mt.id);
          TC.actions.setTool && TC.actions.setTool('write');
          S.selection.clear(); TC.panel.update(true);
          click(2, 0, 6, { track: mt });
          S.selection.clear(); TC.panel.update(true);
          const v2 = document.querySelector('#panel-notes [data-action="setMelodyVoice"][data-value="1"]');
          if (v2) v2.click();
          click(2, 0, 9, { track: mt });
          ok('melody: voice 2 from the panel, a tap writes there ' + mt.bars[2].voices.map((v) => v.length).join('/'), !!v2 && mt.bars[2].voices[0].length === 1 && (mt.bars[2].voices[1] || []).length === 1);
          TC.actions.setMelodyVoice(0);
          // lyrics: typed into the field under the notes - Space / "-" move on, pasted text spreads, one undo step
          [0, 960, 1920, 2880].forEach((t) => click(3, t, 7, { track: mt }));
          S.selection.clear();
          const undoBefore = TC.history.undoStack.length;
          TC.actions.startLyrics();
          const lf = () => document.querySelector('.lyric-edit');
          const type = (s) => { lf().value = s; lf().dispatchEvent(new Event('input')); };
          ok('lyrics: Ctrl+L / panel opens the field under the first note', !!lf() && S.lyricEdit && S.lyricEdit.ev === mt.bars[2].voices[0][0]);
          type('Hal-');
          ok('lyrics: "-" moves on to the next note', S.lyricEdit && S.lyricEdit.ev !== mt.bars[2].voices[0][0] && lf().value === '');
          type('lo Welt, wie geht');
          const syl = TC.score.lyricSlots(S.doc, mt).map((s) => TC.score.lyricOf(s.ev, 0));
          ok('lyrics: typed / pasted text spreads over the notes ' + syl.join('|'), syl.slice(0, 4).join('|') === 'Hal-|lo|Welt,|wie' && lf().value === 'geht');
          lf().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
          const drawn = [...document.querySelectorAll('.score .lyric')].map((e) => e.textContent).join(' ');
          ok('lyrics: Enter closes, drawn under the notes ' + drawn, !lf() && !S.lyricEdit && /Hal - lo Welt, wie geht/.test(drawn));
          ok('lyrics: one undo step', TC.history.undoStack.length === undoBefore + 1);
          TC.actions.toggleLyrics();
          ok('lyrics: hidden - nothing drawn, no room taken (bar width, row)', !document.querySelector('.score .lyric') && !TC.render.layout.lyrInfo.size &&
            !TC.render.layout.staves.some((z) => z.lyrRows) && S.doc.page.lyrics === false && TC.score.lyricVerses(S.doc.tracks.find((t) => t.id === mt.id)) === 1);
          TC.actions.startLyrics();
          ok('lyrics: hidden, but shown while typing', !!lf() && !!document.querySelector('.score .lyric'));
          lf().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          ok('lyrics: hidden again after typing', !lf() && !document.querySelector('.score .lyric'));
          TC.actions.toggleLyrics();
          ok('lyrics: shown again', S.doc.page.lyrics !== false && !!document.querySelector('.score .lyric'));
          while (TC.history.undoStack.length > undoBefore + 1) TC.actions.undo(); // (hidden / shown: steps of their own)
          TC.actions.undo();
          ok('lyrics: undone at once', TC.score.lyricVerses(S.doc.tracks.find((t) => t.id === mt.id)) === 0);
          // only chord tones (chords locked): a note dragged up / down lands on a chord tone, as a tap writes it
          const undoChord = TC.history.undoStack.length;
          TC.actions.typeChord('C', 3, 0);
          TC.actions.setGuide('lock', 3);
          TC.panel.update(true);
          const tsec = (k, sel) => document.querySelector(`#panel-settings section[data-sec="${k}"] ${sel}`);
          ok('panel "Track" of the melody: instrument, writing (scale, chord help), sound - the chord help no longer under the bar\'s chords',
            !!tsec('track-inst', 'select[data-action="setTrackInstrument"]') && !!tsec('track-write', 'select[data-action="setGuide"]') && !!tsec('track-write', 'select[data-action="setTrackScaleId"]') &&
            !!tsec('track-sound', 'input[data-trackvol]') && !document.querySelector('#panel-settings section[data-sec="chords"] select[data-action="setGuide"]'));
          const mtNow = S.doc.tracks.find((t) => t.id === mt.id);
          ok('chord help of the melody track: only chord tones from bar 4 (before: marked; a drum track: none)', TC.score.guideAt(S.doc, 3, mtNow) === 'lock' &&
            TC.score.guideAt(S.doc, 2, mtNow) === 'mark' && TC.score.guideAt(S.doc, 3, S.doc.tracks[0]) === 'off');
          TC.actions.setTool('select');
          const mat = (bar, tick, line) => { const [x, y] = at(bar, tick, line), z = TC.render.layout.staves.find((q) => q.track.id === mt.id); return [x, y + z.dy * S.doc.view.zoom]; };
          const pitch0 = () => S.doc.tracks.find((t) => t.id === mt.id).bars[3].voices[0][0].notes[0].pitch;
          const startPitch = pitch0(), got = [];
          [1, 2, 3, -1, -2].forEach((k) => {
            S.selection.clear();
            mouse('pointerdown', mat(3, 0, 7));
            mouse('pointermove', mat(3, 0, 7 - k / 2));
            mouse('pointermove', mat(3, 0, 7 - k));
            mouse('pointerup', mat(3, 0, 7 - k));
            got.push(pitch0());
            if (pitch0() !== startPitch) TC.actions.undo();
          });
          ok('chords locked: dragged up / down onto chord tones only ' + got.join(' '), got.every((p) => [0, 4, 7].includes(p % 12)) && new Set(got).size >= 3);
          TC.actions.setTool('write');
          // the write tool: a note grabbed and dragged up / down lands on chord tones too (no way out but ♯ / ♭ or Shift)
          const gotW = [], wStart = pitch0();
          [1, 2, -1].forEach((k) => {
            S.selection.clear();
            mouse('pointerdown', mat(3, 0, 7));
            mouse('pointermove', mat(3, 0, 7 - k / 2));
            mouse('pointermove', mat(3, 0, 7 - k));
            mouse('pointerup', mat(3, 0, 7 - k));
            gotW.push(pitch0());
            if (pitch0() !== wStart) TC.actions.undo();
          });
          ok('chords locked: dragged with the write tool, onto chord tones only ' + gotW.join(' '), gotW.every((p) => [0, 4, 7].includes(p % 12)) && gotW.some((p) => p !== wStart));
          TC.actions.setTool('select');
          S.selection.clear();
          mouse('pointerdown', mat(3, 960, 7));
          mouse('pointermove', mat(3, 1440, 7));
          mouse('pointerup', mat(3, 1440, 7));
          ok('chords locked: moved sideways only, the tone stays', S.doc.tracks.find((t) => t.id === mt.id).bars[3].voices[0].some((ev) => ev.tick === 1440 && ev.notes[0].pitch === 65));
          S.selection = new Set([S.doc.tracks.find((t) => t.id === mt.id).bars[3].voices[0][0].notes[0].id]);
          const keys = [];
          ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowDown'].forEach((key) => {
            document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
            keys.push(pitch0());
          });
          ok('chords locked: ↑ ↓ go from chord tone to chord tone (from F: G C G E C) ' + keys.join(' '), keys.join() === '67,72,67,64,60');
          TC.actions.setTool('write');
          ok('panel "Track → Writing": the scale help (not marked / pale / only scale tones)', !!tsec('track-write', 'select[data-action="setScaleGuide"]'));
          while (TC.history.undoStack.length > undoChord) TC.actions.undo();
          // a guitar from the menu's entries: treble 8 below, 6 strings; tuned in the panel - Drop, 2 semitones lower = Drop C,
          // its strings shown, "Check notes" from C2
          const undoGtr = TC.history.undoStack.length;
          TC.actions.addInstrument('guitar');
          TC.selectBar(0);
          TC.panel.update(true);
          const gtr2 = TC.curTrack(), dropSel = document.querySelector('select[data-action="setTrackDrop"]'), downSel = document.querySelector('select[data-action="setTrackDown"]');
          if (dropSel) { dropSel.value = '1'; dropSel.dispatchEvent(new Event('change', { bubbles: true })); }
          const downSel2 = document.querySelector('select[data-action="setTrackDown"]');
          if (downSel2) { downSel2.value = '2'; downSel2.dispatchEvent(new Event('change', { bubbles: true })); }
          TC.panel.update(true);
          const tunText = (document.querySelector('select[data-action="setTrackDown"]') || { closest: () => null }).closest('.row');
          const tunHint = tunText && tunText.nextElementSibling ? tunText.nextElementSibling.textContent : '';
          ok('guitar: from the menu entries (treble 8 below, 6 strings), tuned Drop C in the panel - strings shown, range from C2 (' + tunHint + ')',
            !!dropSel && !!downSel && gtr2.inst === 'guitar' && gtr2.clef === 'treble8' && gtr2.voice === 'gtr6' && JSON.stringify(gtr2.tuning) === '{"drop":true,"down":2}' &&
            /C G C F A D/.test(tunHint) && TC.check.rangeOf(S.doc, gtr2).range[0] === 36);
          // ways of playing without a keyswitch profile (Tactus' own): a note selected - its place chosen in "Way of playing"
          // and "Chords" (an off-beat eighth too), P.M. set right there, drawn under the staff
          const gn = TC.newPitchNote(52, null, {});
          TC.score.place(S.doc, gtr2, 0, 0, 1440, 480, gn);
          TC.commit();
          S.selection = new Set([gn.id]);
          TC.selectBar(0);
          TC.panel.update(true);
          const pmBtn0 = document.querySelector('#panel-notes [data-action="setKs"][data-value="muted"]');
          const wayOn = document.querySelector('#panel-notes [data-sec="way"] [data-action="setChordSlot"].active');
          const chordOn = document.querySelector('[data-sec="chords"] [data-action="setChordSlot"].active');
          if (pmBtn0) pmBtn0.click();
          TC.refresh();
          ok('ways of playing without a keyswitch profile: P.M. offered on a guitar; the selected note\'s place chosen (way: ' + (wayOn && wayOn.dataset.value) + ', chords: ' + (chordOn && chordOn.dataset.value) + '); P.M. set there, drawn',
            !gtr2.ksw && !!pmBtn0 && !!wayOn && wayOn.dataset.value === '1440' && (!chordOn || chordOn.dataset.value === '1440') && JSON.stringify(gtr2.bars[0].ks) === '[{"t":1440,"k":"muted"}]' &&
            [...document.querySelectorAll('#score .ks-mark')].some((m) => m.textContent === 'P.M.'));
          // a hairpin to the next sign: p at the selected note, f in bar 2 - the p's menu (right click) → "Hairpin to the next sign (p → f)"
          const gn2 = TC.newPitchNote(55, null, {});
          TC.score.place(S.doc, gtr2, 1, 0, 0, 960, gn2);
          TC.commit();
          S.selection = new Set([gn.id]); TC.actions.setDyn('p');
          S.selection = new Set([gn2.id]); TC.actions.setDyn('f');
          S.selection.clear();
          TC.actions.selectDyn(gtr2.id, 0, 1440, 'v');
          TC.refresh();
          const pSign = document.querySelector(`#score [data-dyn="${gtr2.id}|0|1440|v"]`), sr = pSign && pSign.getBoundingClientRect();
          // (the menu a right click / a held finger opens on the sign - js/interaction.js onContextMenu → A.dynMenu)
          if (pSign) TC.actions.dynMenu(sr.left + 2, sr.top + 2);
          const panelOffers = !!document.querySelector('[data-action="wedgeToNext"]');
          const wItem = [...document.querySelectorAll('#context-menu .menu-item')].find((m) => /^(Gabel bis zum nächsten Zeichen|Hairpin to the next sign) \(p → f\)$/.test(m.querySelector('.menu-label').textContent));
          if (wItem) wItem.click();
          const wd = (gtr2.bars[0].dyn || []).find((x) => x.w);
          ok('hairpin to the next sign: the p\'s menu - p < f up to the f (2400 ticks), selected ' + JSON.stringify([!!pSign, !!wItem, gtr2.bars[0].dyn, gtr2.bars[1].dyn, [...document.querySelectorAll('#context-menu .menu-label')].map((m) => m.textContent).slice(0, 3)]),
            !!pSign && panelOffers && !!wItem && !!wd && wd.t === 1440 && wd.w === 'cresc' && wd.len === 2400 && !!TC.actions.dynSelected() && TC.actions.dynSelected().w);
          // P.M. over the selected notes: from the first, "let ring" after the last; its end dragged one beat on
          S.selection = new Set([gn.id, gn2.id]);
          TC.selectBar(0);
          TC.panel.update(true);
          const pmB = document.querySelector('#panel-notes [data-action="setKs"][data-value="muted"]');
          if (pmB) pmB.click();
          TC.refresh();
          const ksOver = JSON.stringify([gtr2.bars[0].ks, gtr2.bars[1].ks]), grips = document.querySelectorAll(`#score [data-ksh^="e|${gtr2.id}|"], #score [data-ksh^="s|${gtr2.id}|"]`).length;
          // its start grip dragged with the pointer to the start of bar 1 (snaps like a hairpin's ends)
          const sGrip = document.querySelector(`#score [data-ksh^="s|${gtr2.id}|"]`);
          let ksDragShown = false;
          if (sGrip) {
            const r0 = sGrip.getBoundingClientRect(), y = r0.top + r0.height / 2, vr = vp.getBoundingClientRect(), v = S.doc.view, b0 = TC.render.layout.bars[0];
            const x = vr.left + v.x + (TC.render.tickX(b0, 0) + TC.render.layout.systems[b0.sys].tx) * v.zoom + 2;
            const ev = (type, cx) => new PointerEvent(type, { clientX: cx, clientY: y, button: 0, buttons: 1, bubbles: true, pointerId: 19, pointerType: 'mouse' });
            sGrip.dispatchEvent(ev('pointerdown', r0.left + r0.width / 2));
            vp.dispatchEvent(ev('pointermove', x));
            ksDragShown = !!document.querySelector('#overlay .dyn-drag');
            vp.dispatchEvent(ev('pointerup', x));
          }
          const ksDragged = JSON.stringify(gtr2.bars[0].ks);
          TC.actions.moveKsSpan(gtr2.id, 'mute', 'e', 0, 3840 + 960, 3840 + 1920);
          ok('P.M. over the selected notes (from the first, let ring after the last), grips drawn; its start dragged to beat 1 (' + ksDragged + '), its end a beat on ' + ksOver + ' → ' + JSON.stringify(gtr2.bars[1].ks),
            ksOver === '[[{"t":1440,"k":"muted"}],[{"t":960,"k":"open"}]]' && grips === 2 && ksDragShown && ksDragged === '[{"t":0,"k":"muted"}]' && JSON.stringify(gtr2.bars[1].ks) === '[{"t":1920,"k":"open"}]');
          // a way of playing pressed as a note: tapped - selected (coloured); tapped again - it goes (its "let ring" at the end
          // of the line too; put back by hand - an undo would give new track objects); its menu (held, right click): the other
          // ways of its group, remove - another one chosen there takes its place
          TC.actions.selectNone();
          const ksBefore = JSON.stringify([gtr2.bars[0].ks, gtr2.bars[1].ks]);
          const tapKs = () => {
            const g = document.querySelector(`#score [data-ksh^="s|${gtr2.id}|"]`);
            if (!g) return false;
            const r = g.getBoundingClientRect(), pe = (type) => new PointerEvent(type, { bubbles: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, pointerId: 21, pointerType: 'mouse', clientX: r.left + 2, clientY: r.top + 2 });
            g.dispatchEvent(pe('pointerdown'));
            vp.dispatchEvent(pe('pointerup'));
            return true;
          };
          const ksTap1 = tapKs(), ksSel1 = TC.actions.ksSelected(), ksColoured = !!document.querySelector('#score .ks-mark.sel');
          const ksTap2 = tapKs(), ksGone = JSON.stringify([gtr2.bars[0].ks, gtr2.bars[1].ks]), ksUnsel = !TC.actions.ksSelected();
          [gtr2.bars[0].ks, gtr2.bars[1].ks] = JSON.parse(ksBefore);
          TC.commit();
          TC.actions.selectKs(gtr2.id, 0, 0, 'muted');
          TC.actions.dynMenu(10, 10);
          const ksItems = [...document.querySelectorAll('#context-menu .menu-item')], ksMenu = ksItems.map((m) => m.querySelector('.menu-label').textContent);
          const other = TC.ksw.scoreKeys(gtr2).find((o) => o.kind === 'art' && o.group === 'mute' && o.id !== 'muted' && !o.def);
          const otherItem = other && ksItems.find((m) => m.querySelector('.menu-label').textContent === TC.tr(other.name));
          if (otherItem) otherItem.click();
          const ksReplaced = JSON.stringify(gtr2.bars[0].ks);
          ok('a way of playing tapped: selected; tapped again: removed with its end; its menu: another one of its group in its place ' + JSON.stringify([ksGone, ksMenu, ksReplaced]),
            ksTap1 && ksTap2 && !!ksSel1 && ksSel1.m.k === 'muted' && ksColoured && ksGone === '[null,null]' && ksUnsel &&
            ksMenu.includes(TC.tr(TC.ksw.keyOf(gtr2, 'muted').name)) && ksMenu.includes('Entfernen') && !!otherItem && ksReplaced === `[{"t":0,"k":"${other.id}"}]`);
          [gtr2.bars[0].ks, gtr2.bars[1].ks] = JSON.parse(ksBefore);
          TC.commit();
          TC.actions.selectNone();
          // the track's velocity range (panel → Track → Sound): ghost 40, accent 100 - the steps between spread evenly; ↺ back
          TC.panel.update(true);
          const setNum = (k, v) => { const el = document.querySelector(`input[data-velrange="${k}"]`); if (el) { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); } return !!el; };
          const velOk = setNum('lo', 40) && setNum('hi', 100);
          TC.panel.update(true);
          const velHint = (document.querySelector('input[data-velrange="hi"]') || { closest: () => null }).closest('.row');
          const velTxt = velHint && velHint.nextElementSibling ? velHint.nextElementSibling.textContent : '';
          const velSet = JSON.stringify(gtr2.velRange);
          // its normal stroke: 90 - soft / strong halfway (40 · 65 · 90 · 95 · 100); an accent set below it takes it along
          const midOk = setNum('mid', 90);
          TC.panel.update(true);
          const midSteps = [0, 1, 2, 3, 4].map((k) => TC.levelVel(k, gtr2)).join(' · ');
          setNum('hi', 80);
          TC.panel.update(true);
          ok('velocity range: normal 90 → ' + midSteps + '; accent 80 → normal ' + gtr2.velRange.mid, midOk && midSteps === '40 · 65 · 90 · 95 · 100' && gtr2.velRange.hi === 80 && gtr2.velRange.mid === 78);
          const velReset = document.querySelector('[data-action="resetTrackVel"]');
          if (velReset) velReset.click();
          ok('velocity range in the panel: ghost 40, accent 100 → 40 · 55 · 70 · 85 · 100 (' + velTxt.slice(0, 40) + '); ↺ back to Tactus\' steps',
            velOk && velSet === '{"lo":40,"hi":100}' && /40 · 55 · 70 · 85 · 100/.test(velTxt) && !!velReset && !gtr2.velRange);
          // Alt + click a note: the whole chord on its beat (both voices of the staff); Alt + Shift: added to the selection
          const ch = [60, 64, 67].map((p) => TC.newPitchNote(p, null, {})), low = TC.newPitchNote(48, null, {});
          const chEv = TC.score.place(S.doc, gtr2, 1, 0, 1920, 960, ch[0]).ev;
          chEv.notes.push(ch[1], ch[2]);
          TC.score.place(S.doc, gtr2, 1, 1, 1920, 960, low);
          TC.commit();
          S.selection.clear();
          TC.refresh();
          const headAt = (id) => { const hh = TC.render.headsInView().find((x) => x.id === id), vr = vp.getBoundingClientRect(), v = S.doc.view; return hh ? [vr.left + v.x + hh.wx * v.zoom, vr.top + v.y + hh.wy * v.zoom] : null; };
          const altClick = (id, o) => { const p = headAt(id); if (!p) return false; mouse('pointerdown', p, o); mouse('pointerup', p, o); return true; };
          const clicked = altClick(ch[1].id, { altKey: true });
          const chordSel = [...S.selection].sort().join();
          altClick(gn2.id, { altKey: true, shiftKey: true });
          ok('Alt + click a note: its chord on that beat - both voices (4 notes), nothing deleted; Alt + Shift adds another (5) · ' + S.selection.size,
            clicked && chordSel === [ch[0].id, ch[1].id, ch[2].id, low.id].sort().join() && chEv.notes.length === 3 && S.selection.size === 5 &&
            TC.actions.chordOf(gn2.id).length === 1);
          while (TC.history.undoStack.length > undoGtr) TC.actions.undo();
          // piano: "+ Track…" in the panel → "Piano (two staves)" - two staves with a brace, one entry in the list; a tap into
          // the lower staff writes the left hand
          const undoPiano = TC.history.undoStack.length;
          S.selection.clear(); TC.panel.update(true);
          const pb = W('[data-action="addTrackMenu"]');
          if (pb) pb.click();
          const menuItem = (re) => [...document.querySelectorAll('#context-menu .menu-item')].find((m) => re.test(m.querySelector('.menu-label').textContent));
          const menuLabels = [...document.querySelectorAll('#context-menu .menu-label')].map((m) => m.textContent);
          const pianoItem = menuItem(/^(Klavier \(zwei Systeme\)|Piano \(two staves\))$/);
          ok('"+ Track…": one button, a menu - drums, percussion (one line), voice, choir, guitar, bass, piano, keyboard, strings, winds ' + menuLabels.length,
            !!pb && !W('[data-action="addMelody"]') && !!pianoItem && !!menuItem(/^(Perkussion \(eine Linie\)|Percussion \(one line\))$/) && !!menuItem(/^(Chor|Choir)$/) && !!menuItem(/^(Bläser|Winds)$/) && !!menuItem(/^(Posaune|Trombone)$/));
          if (pianoItem) pianoItem.click();
          const pianoListed = [...WA('.track-item [data-action="selectTrack"]')].map((b) => b.dataset.value);
          TC.panel.closeSettings();
          const pf = TC.curTrack(), plh = TC.score.leftHand(S.doc, pf);
          ok('piano: added from the menu - two staves (treble, bass), a brace, one entry in the track list',
            !!pianoItem && !!plh && pf.clef === 'treble' && plh.clef === 'bass' && !!document.querySelector('.score .brace') &&
            pianoListed.includes(pf.id) && !pianoListed.includes(plh.id));
          click(1, 0, 3, { track: plh });
          ok('piano: a tap into the lower staff writes the left hand', TC.curTrack() === plh && plh.bars[1].voices[0].length === 1 && pf.bars[1].voices[0].length === 0);
          click(1, 0, 3, { track: pf });
          ok('piano: … into the upper staff the right hand', TC.curTrack() === pf && pf.bars[1].voices[0].length === 1);
          const lowPitch = plh.bars[1].voices[0][0].notes[0].pitch, highPitch = pf.bars[1].voices[0][0].notes[0].pitch;
          ok('piano: the same place on the staff is lower in the bass clef ' + highPitch + ' / ' + lowPitch, highPitch - lowPitch > 12);
          TC.actions.toggleMute(pf.id);
          ok('piano: mute holds for both hands', pf.mute && plh.mute);
          TC.actions.toggleMute(pf.id);
          TC.actions.selectTrack(plh.id);
          TC.actions.togglePiano();
          ok('piano: one staff again - the left hand is gone (asked: it had a note), no brace, writing the upper staff',
            !S.doc.tracks.includes(plh) && !TC.score.isPiano(S.doc, pf) && !document.querySelector('.score .brace') && TC.curTrack() === pf);
          TC.actions.togglePiano();
          ok('piano: on again - one left hand, empty', S.doc.tracks.filter((t) => t.lh).length === 1 && TC.score.leftHand(S.doc, pf).bars.every((b) => !b.voices.flat().length));
          while (TC.history.undoStack.length > undoPiano) TC.actions.undo();
          ok('piano: undone', !S.doc.tracks.some((t) => t.lh) && S.doc.tracks.every((t) => t.name !== pf.name));
          // chords written like notes: a guitar track, a chord in bar 1, "↓" in the note panel, a tap - the grip struck down
          const undoAcc = TC.history.undoStack.length;
          const gtr = TC.score.addTrack(S.doc, 'Gitarre', null, 'pitched');
          gtr.program = 25;
          gtr.inst = 'guitar';
          TC.score.setChord(S.doc, 0, 0, { name: 'C' });
          TC.commit();
          TC.actions.selectTrack(gtr.id);
          S.selection.clear();
          TC.selectBar(0);
          TC.refresh();
          const modeBtn = document.querySelector('#panel-notes [data-action="setChordMode"][data-value="d"]');
          if (modeBtn) modeBtn.click();
          click(0, 0, 4, { track: gtr });
          const gev = gtr.bars[0].voices[0];
          ok('chords: "↓" in the note panel, a tap - the C grip struck down, drawn ⊓ ' + (gev[0] ? gev[0].notes.map((n) => n.pitch).join(',') : '-'),
            !!modeBtn && gev.length === 1 && gev[0].notes.map((n) => n.pitch).sort((a, b) => a - b).join() === '48,52,55,60,64' &&
            gev[0].notes.every((n) => n.stroke === 'd' && n.chordNote) && [...document.querySelectorAll('.score text.mus')].some((x) => x.textContent === ''));
          S.selection = new Set([gev[0].notes[0].id]);
          TC.refresh();
          const upBtn = document.querySelector('#panel-notes [data-action="setStroke"][data-value="u"]');
          if (upBtn) upBtn.click();
          ok('chords: the selected chord - its stroke ↑ in the panel', !!upBtn && gev[0].notes.every((n) => n.stroke === 'u'));
          S.selection.clear();
          TC.refresh();
          // held (Ctrl) and moved down: a down stroke - its tones stay
          const gh = TC.render.headsInView().find((h) => h.track && h.track.id === gtr.id), vw = S.doc.view, vr = vp.getBoundingClientRect();
          const [hx, hy] = [vr.left + vw.x + gh.wx * vw.zoom, vr.top + vw.y + gh.wy * vw.zoom];
          mouse('pointerdown', [hx, hy], { ctrlKey: true });
          mouse('pointermove', [hx, hy + 20], { ctrlKey: true });
          mouse('pointermove', [hx, hy + 45], { ctrlKey: true });
          mouse('pointerup', [hx, hy + 45], { ctrlKey: true });
          ok('chords: a chord held and moved down - a down stroke, the tones stay', gev[0].notes.every((n) => n.stroke === 'd') && gev[0].notes.map((n) => n.pitch).sort((a, b) => a - b).join() === '48,52,55,60,64');
          // dragged (no hold): the whole chord moves - all its tones to beat 3
          S.selection.clear();
          TC.refresh();
          const gh2 = TC.render.headsInView().find((h) => h.track && h.track.id === gtr.id), sx3 = vr.left + vw.x + (TC.render.tickX(TC.render.layout.bars[0], 1920) + (gh2.wx - TC.render.tickX(TC.render.layout.bars[0], 0))) * vw.zoom, sy3 = vr.top + vw.y + gh2.wy * vw.zoom;
          mouse('pointerdown', [vr.left + vw.x + gh2.wx * vw.zoom, sy3]);
          mouse('pointermove', [sx3 - 20, sy3]);
          mouse('pointermove', [sx3, sy3]);
          mouse('pointerup', [sx3, sy3]);
          const movedEv = gtr.bars[0].voices[0].find((e) => e.tick === 1920);
          ok('chords: a chord dragged - all its tones move to beat 3 ' + gtr.bars[0].voices[0].map((e) => e.tick + ':' + e.notes.length).join(' '), !!movedEv && movedEv.notes.length === 5 && !gtr.bars[0].voices[0].some((e) => e.tick === 0));
          const G = () => S.doc.tracks.find((t) => t.id === gtr.id); // (dragging a length rebuilds the tracks: look the track up again)
          // held (Ctrl) and dragged sideways: the whole chord longer - to the end of the bar
          const sx4 = vr.left + vw.x + (TC.render.tickX(TC.render.layout.bars[0], 3360) + (gh2.wx - TC.render.tickX(TC.render.layout.bars[0], 0))) * vw.zoom;
          mouse('pointerdown', [sx3, sy3], { ctrlKey: true });
          mouse('pointermove', [sx3 + 25, sy3], { ctrlKey: true });
          mouse('pointermove', [sx4, sy3], { ctrlKey: true });
          const lenMode = S.drag ? S.drag.mode : 'none';
          mouse('pointerup', [sx4, sy3], { ctrlKey: true });
          const longEv = G().bars[0].voices[0].find((e) => e.tick === 1920);
          ok('chords: held and dragged sideways - the whole chord longer (' + (longEv && longEv.dur) + ' ' + lenMode + ')', !!longEv && longEv.notes.length === 5 && longEv.dur > 480);
          // dragged on into the next bar: it stops at the end of its bar (longer: a tie by hand), the bars keep their widths meanwhile
          TC.actions.undo();
          TC.refresh();
          const notesIn1 = () => ((G().bars[1] && G().bars[1].voices[0]) || []).reduce((a, e) => a + e.notes.length, 0), n1 = notesIn1();
          const sx5 = vr.left + vw.x + (TC.render.tickX(TC.render.layout.bars[1], 960) + (gh2.wx - TC.render.tickX(TC.render.layout.bars[0], 0))) * vw.zoom;
          mouse('pointerdown', [sx3, sy3], { ctrlKey: true });
          mouse('pointermove', [sx3 + 25, sy3], { ctrlKey: true });
          mouse('pointermove', [sx5, sy3], { ctrlKey: true });
          const lenFrozen = !!(S.drag && S.drag.mode === 'len' && S.drag.freeze), lenStatus = document.getElementById('status') ? document.getElementById('status').textContent : '';
          mouse('pointerup', [sx5, sy3], { ctrlKey: true });
          const capEv = G().bars[0].voices[0].find((e) => e.tick === 1920);
          ok('chords: dragged on past the bar line - stops at the end of its bar, no tie into the next (' + (capEv && capEv.dur) + ', bars ' + S.doc.bars.length + ', ' + lenStatus + ')',
            lenFrozen && !!capEv && capEv.dur === 1920 && !capEv.notes.some((n) => n.tie) && notesIn1() === n1);
          // two chords tied over the bar line, the second one held and dragged sideways (Rückmeldung 2026-12-17): it gets
          // longer itself, the tie into it stays (before: measured from the first chord, it could not get longer)
          {
            const keep0 = JSON.stringify(G().bars[0]), keep1 = JSON.stringify(G().bars[1]);
            G().bars[1].voices[0] = [];
            TC.score.setMelodyLength(S.doc, G(), 0, 0, G().bars[0].voices[0].find((e) => e.tick === 1920), 1920 + 960);
            TC.commit();
            const tied0 = G().bars[1].voices[0].find((e) => e.tick === 0);
            const th = TC.render.headsInView().find((h) => h.track && h.track.id === gtr.id && h.bar === 1 && h.tick === 0);
            let tieOk = false, tiedLen = null;
            if (tied0 && th) {
              const tx = vr.left + vw.x + th.wx * vw.zoom, ty = vr.top + vw.y + th.wy * vw.zoom;
              const tx2 = tx + (TC.render.tickX(TC.render.layout.bars[1], 2880) - TC.render.tickX(TC.render.layout.bars[1], 0)) * vw.zoom;
              mouse('pointerdown', [tx, ty], { ctrlKey: true });
              mouse('pointermove', [tx + 25, ty], { ctrlKey: true });
              mouse('pointermove', [tx2, ty], { ctrlKey: true });
              mouse('pointerup', [tx2, ty], { ctrlKey: true });
              const ev1 = G().bars[1].voices[0].find((e) => e.tick === 0), ev0 = G().bars[0].voices[0].find((e) => e.tick === 1920);
              tiedLen = ev1 && ev1.dur;
              tieOk = !!ev1 && ev1.dur >= 2880 && ev1.notes.length === 5 && ev1.notes.every((n) => n.tie) && !!ev0 && ev0.dur === 1920;
            }
            ok('chords: tied over the bar line, the second chord held and dragged sideways - longer itself, still tied (' + tiedLen + ')', !!tied0 && !!th && tieOk);
            G().bars[0] = JSON.parse(keep0);
            G().bars[1] = JSON.parse(keep1);
            TC.commit();
          }
          // a track's own chord symbols (panel Track → Instrument → Chord symbols: from its notes): Cmaj7 in the score, the
          // guitar plays C E G - "C" over the guitar (smaller, in italics); off: gone
          {
            S.trackId = gtr.id;
            const chords0 = JSON.stringify(S.doc.bars[0].chords || null);
            TC.actions.typeChord('Cmaj7', 0, 0);
            const wasOn = !!G().chordSyms;
            TC.actions.setTrackChordSyms('off');
            TC.panel.update(true);
            const onBtn = document.querySelector('#panel-settings [data-action="setTrackChordSyms"][data-value="on"], #panel-notes [data-action="setTrackChordSyms"][data-value="on"]');
            if (onBtn) onBtn.click();
            const own = [...document.querySelectorAll('#score .chord-sym.own')].map((x) => x.textContent.replace(/^So spielt.*?\)|^Played.*?\)/, ''));
            TC.actions.setTrackChordSyms('off');
            const gone = !document.querySelector('#score .chord-sym.own');
            if (JSON.parse(chords0)) S.doc.bars[0].chords = JSON.parse(chords0); else delete S.doc.bars[0].chords;
            TC.commit();
            ok('own chord symbols: Cmaj7 in the score, the guitar plays C E G - "C" over the guitar; off: gone ' + JSON.stringify(own),
              !!onBtn && own.includes('C') && gone);
            if (wasOn) TC.actions.setTrackChordSyms('on');
          }
          S.selection.clear();
          TC.actions.setChordMode('d');
          TC.refresh();
          const pwBtn = document.querySelector('#panel-notes [data-action="setChordSize"][data-value="5"]');
          if (pwBtn) pwBtn.click();
          click(0, 2880, 4, { track: G() });
          const pwEv = G().bars[0].voices[0].find((e) => e.tick === 2880);
          ok('chords: "Power" in the panel - root, fifth, octave on the A string (C3 G3 C4)', !!pwBtn && !!pwEv && pwEv.notes.map((x) => x.pitch).sort((a, b) => a - b).join() === '48,55,60');
          TC.refresh();
          const offGrip = document.querySelector('#panel-notes [data-action="setChordTight"]'), offPos = document.querySelector('#panel-notes [data-action="setChordPos"]');
          ok('chords: Power on a guitar greys out grip and position (with a word why)', !!offGrip && offGrip.disabled && !!offPos && offPos.disabled && /E- oder A-Saite|E or A string/.test(document.querySelector('#panel-notes [data-sec="chordtap"]').textContent));
          TC.actions.setChordSize('');
          TC.refresh();
          const sym = document.querySelector('#panel-notes [data-action="setChordSize"][data-value=""]');
          ok('chords: "Tones" first button reads "as the symbol", grip enabled again', !!sym && /wie Symbol|As the symbol/.test(sym.textContent) && !document.querySelector('#panel-notes [data-action="setChordTight"]').disabled);
          // a grid of its own: quarter chords on the second sixteenth
          TC.actions.setValue(4);
          TC.refresh();
          const gsel = document.querySelector('#panel-notes select[data-action="setGrid"]');
          if (gsel) { gsel.value = '16'; gsel.dispatchEvent(new Event('change', { bubbles: true })); }
          TC.actions.setChordMode('n');
          click(1, 240, 4, { track: G() });
          const g16 = G().bars[1].voices[0].find((e) => e.tick === 240);
          ok('grid 1/16 (note panel) with quarters: a chord on the second sixteenth, a quarter long', !!gsel && !!g16 && g16.dur === 960);
          TC.actions.setGrid('');
          TC.actions.setValue(8);
          TC.actions.setChordMode('');
          TC.score.setChord(S.doc, 1, 0, null);
          ok('chords: no chord symbol there - nothing written, said', (() => { TC.actions.setChordMode('n'); const before = G().bars[1].voices[0].length; click(1, 0, 4, { track: G() }); TC.actions.setChordMode(''); return G().bars[1].voices[0].length === before || !!TC.score.chordAt(S.doc, 1, 0); })());
          while (TC.history.undoStack.length > undoAcc) TC.actions.undo();
          ok('chords: undone', !S.doc.tracks.some((t) => t.name === 'Gitarre') && !S.doc.bars[0].chords);
          // the instrument (Tracks & sound): "Bass" - a bass sound and the bass clef suggested, a tapped chord: one tone
          const undoInst = TC.history.undoStack.length, bt = TC.score.addTrack(S.doc, 'Bass', null, 'pitched');
          TC.score.setChord(S.doc, 0, 0, { name: 'C' });
          TC.commit();
          TC.actions.selectTrack(bt.id);
          const instSel = W('select[data-action="setTrackInstrument"]');
          if (instSel) { instSel.value = 'bass'; instSel.dispatchEvent(new Event('change', { bubbles: true })); }
          TC.panel.closeSettings();
          ok('instrument: Bass chosen - a bass sound and the bass clef 8 below suggested (as Guitar Pro), 4 strings', !!instSel && bt.inst === 'bass' && bt.program === 33 && bt.clef === 'bass8' && bt.voice === 'bass4');
          TC.actions.setChordMode('n');
          TC.selectBar(0);
          TC.refresh();
          click(0, 0, 6, { track: bt });
          ok('instrument: a chord tapped on a bass - one tone, the root', bt.bars[0].voices[0].length === 1 && bt.bars[0].voices[0][0].notes.length === 1 && bt.bars[0].voices[0][0].notes[0].pitch % 12 === 0);
          TC.actions.setChordMode('');
          while (TC.history.undoStack.length > undoInst) TC.actions.undo();
          // keyswitches: UJAM Iron 2 chosen at the track (Tracks & sound), P.M. set in the note panel - drawn above the staff
          const undoKs = TC.history.undoStack.length, it = TC.score.addTrack(S.doc, 'Iron', null, 'pitched');
          TC.commit();
          TC.actions.selectTrack(it.id);
          const kswSel = W('select[data-action="setTrackKsw"]');
          if (kswSel) { kswSel.value = 'ujam-iron2'; kswSel.dispatchEvent(new Event('change', { bubbles: true })); }
          ok('keyswitches: the Iron profile at the track, its keys listed with ▶', !!kswSel && !!it.ksw && WA('[data-action="testKsw"]').length === it.ksw.keys.length);
          TC.panel.closeSettings();
          TC.selectBar(0);
          S.chordSlot = 0;
          TC.refresh();
          const pmBtn = document.querySelector('#panel-notes [data-action="setKs"][data-value="muted"]');
          if (pmBtn) pmBtn.click();
          ok('keyswitches: P.M. from the note panel - in the bar, written above the staff with its line', !!pmBtn && JSON.stringify(it.bars[0].ks) === '[{"t":0,"k":"muted"}]' &&
            [...document.querySelectorAll('.score .ks-mark')].some((x) => x.textContent === 'P.M.') && !!document.querySelector('.score .ks-line'));
          // Tactus' own ways Iron has no key for (legato …): still offered, coloured, explained; set: drawn coloured (not sent)
          TC.panel.update(true);
          const bendBtn = document.querySelector('#panel-notes [data-action="setKs"][data-value="legato"]');
          const legend = document.querySelector('#panel-notes [data-sec="way"] .found-dot.nokey');
          if (bendBtn) bendBtn.click();
          TC.refresh();
          ok('keyswitches: a way of playing Iron has no key for (legato) - offered in colour with its legend, set: drawn in colour ' + JSON.stringify([!!bendBtn, bendBtn && bendBtn.className, !!legend, it.bars[0].ks, [...document.querySelectorAll('.score .ks-mark')].map((x) => x.className.baseVal + ':' + x.textContent)]),
            !!bendBtn && bendBtn.classList.contains('nokey') && !pmBtn.classList.contains('nokey') && !!legend && it.bars[0].ks.some((m) => m.k === 'legato') &&
            [...document.querySelectorAll('.score .ks-mark.nokey')].some((x) => x.textContent === 'legato'));
          // the MIDI export dialog: a melody track shows what goes along (its keyswitch profile) instead of a drum map
          TC.actions.exportMidiDialog();
          const exd2 = document.querySelector('.midi-export-backdrop'), exRows = exd2 ? [...exd2.querySelectorAll('.export-row')] : [];
          const ironRow = exRows.find((r) => /Iron/.test(r.querySelector('b') ? r.querySelector('b').textContent : ''));
          ok('export dialog: the Iron track without a drum map, its keyswitch profile named ' + (ironRow ? ironRow.textContent.replace(/\s+/g, ' ').trim() : '-'),
            !!ironRow && !ironRow.querySelector('select') && /UJAM Iron 2/.test(ironRow.querySelector('.export-info').textContent) && /Noten \+24/.test(ironRow.textContent) &&
            exRows.some((r) => r !== ironRow && r.querySelector('select[data-k="target"]')));
          if (exd2) exd2.querySelector('[data-k="close"]').click();
          // … exported with a kit profile chosen for all (Datei → MIDI exportieren für …): the melody track's file has no drum VST in its name
          window.__exNames = [];
          const pickerBefore = window.showDirectoryPicker;
          window.showDirectoryPicker = async () => ({ getFileHandle: async (n) => { window.__exNames.push(n); return { createWritable: async () => ({ write: async () => {}, close: async () => {} }) }; } });
          TC.kits.list.push({ id: 'fakekit', name: 'FakeKit', keys: {} });
          TC.actions.exportMidiDialog('fakekit');
          const exd3 = document.querySelector('.midi-export-backdrop');
          if (exd3) {
            [...exd3.querySelectorAll('.export-row')].forEach((r) => { if (r.querySelector('select[data-k="target"]')) { const c = r.querySelector('input[data-k="on"]'); c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); } });
            const chk = exd3.querySelector('input[data-k="chords"]');
            if (chk && chk.checked) { chk.checked = false; chk.dispatchEvent(new Event('change', { bubbles: true })); }
            exd3.querySelector('[data-k="ok"]').click();
          }
          TC.kits.list = TC.kits.list.filter((p) => p.id !== 'fakekit');
          window.__exRestore = () => { window.showDirectoryPicker = pickerBefore; };
          while (TC.history.undoStack.length > undoKs) TC.actions.undo();
          // the bar of one track only (Ctrl+Alt+C): pasted into the track being written alone (melody into melody); drums not into a melody track
          const undoCp = TC.history.undoStack.length, m1 = TC.score.addTrack(S.doc, 'M1', null, 'pitched'), m2 = TC.score.addTrack(S.doc, 'M2', null, 'pitched');
          TC.score.place(S.doc, m1, 0, 0, 0, 960, TC.newPitchNote(64, null, {}));
          TC.commit();
          const key = (k, o) => document.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true }, o)));
          const drumsBefore = JSON.stringify(S.doc.tracks[0].bars[2].voices);
          TC.actions.selectTrack(m1.id); TC.selectBar(0);
          key('c', { ctrlKey: true, altKey: true });
          const onlyClip = !!(S.clipboard && S.clipboard.only) && S.clipboard.bars[0].tracks.length === 1;
          TC.actions.selectTrack(m2.id); TC.selectBar(2);
          key('v', { ctrlKey: true });
          const p2 = S.doc.tracks.find((t) => t.id === m2.id).bars[2].voices.flat().flatMap((e) => e.notes.map((n) => n.pitch));
          ok('copy one track (Ctrl+Alt+C), paste (Ctrl+V): into M2 alone, the drums of that bar stay ' + JSON.stringify(p2),
            onlyClip && JSON.stringify(p2) === '[64]' && JSON.stringify(S.doc.tracks[0].bars[2].voices) === drumsBefore);
          TC.actions.selectTrack(S.doc.tracks[0].id); TC.selectBar(0);
          TC.actions.copyTrackBar();
          TC.actions.selectTrack(m1.id); TC.selectBar(3);
          const revCp = S.rev;
          TC.actions.pasteBar();
          ok('drums copied alone: not pasted into a melody track', S.rev === revCp && S.doc.tracks.find((t) => t.id === m1.id).bars[3].voices.flat().length === 0);
          while (TC.history.undoStack.length > undoCp) TC.actions.undo();
          S.clipboard = null;
          S.trackId = S.doc.tracks[0].id;
          // check notes: a melody under Am -> F (the E held into F, an F♯ outside C major) - switched on in the panel,
          // rings in the score, a list; set right in one undo step; the note menu offers the nearest chord tone
          // (run at the end of the chain: it scrolls to the notes, and the menu needs the hold time)
          const ckTest = (done) => {
          const undoCk = TC.history.undoStack.length, ck = TC.score.addTrack(S.doc, 'Check', null, 'pitched');
          const ckNote = (bar, tick, dur, pitch, tie) => { const n = Object.assign(TC.newPitchNote(pitch, null, {}), tie ? { tie: true } : {}); TC.score.place(S.doc, ck, bar, 0, tick, dur, n); return n; };
          TC.score.setScale(ck, 0, { l: 0, a: 0, id: 'major' }); ck.bars.forEach((b) => { b.scale = null; }); // (C major: the F♯ is outside)
          TC.score.setChord(S.doc, 0, 0, { name: 'Am' });
          TC.score.setChord(S.doc, 1, 0, { name: 'F' });
          ckNote(0, 0, 1920, 69);
          const ckE = ckNote(0, 1920, 1920, 76), ckE2 = ckNote(1, 0, 960, 76, true), ckFis = ckNote(1, 1440, 480, 78); // (bar 2 may be 3/4 here)
          S.trackId = ck.id;
          TC.commit();
          {
            // bar menu → chord: at the selected note (the F♯ on "2 +"), not on beat 1 (Rückmeldung 2026-12-23); one undo step
            S.selection = new Set([ckFis.id]);
            TC.selectBar(1);
            TC.actions.barMenu(1, 200, 200);
            const chRow = [...document.querySelectorAll('#context-menu > .menu-item.has-sub')].find((m) => /^(Akkord auf|Chord on) /.test(m.querySelector('.menu-label').textContent));
            const chLab = chRow ? chRow.querySelector('.menu-label').textContent : '-';
            const chFirst = chRow && chRow.querySelector(':scope > .menu-sub > .menu-item');
            const undoCh = TC.history.undoStack.length;
            if (chFirst) chFirst.click();
            const at = (S.doc.bars[1].chords || []).map((c) => c.t);
            ok('bar menu: "' + chLab + '" - the chord goes to the selected note (tick 1440), beat 1 keeps its F: ' + at.join(','),
              /2 (und|\+)$/.test(chLab) && at.includes(1440) && at.includes(0) && TC.history.undoStack.length === undoCh + 1);
            TC.menu.close();
            if (at.includes(1440)) { TC.score.setChord(S.doc, 1, 1440, null); TC.commit(); } // (no undo: the test holds the note objects)
            S.selection = new Set();
          }
          const ckBox = (v) => document.querySelector(`#panel-settings input[data-action="toggleCheck"][data-value="${v}"]`);
          ok('check notes: a section in the right panel, all off - no rings', !!ckBox('chord') && !ckBox('chord').checked && !document.querySelector('.score .chk'));
          ckBox('chord').click();
          ckBox('scale').click();
          const ckList = () => [...document.querySelectorAll('#panel-settings [data-action="showCheck"]')];
          ok('check notes: chord and scale on - the E held into F and the F♯ ringed and listed: ' + ckList().map((b) => b.textContent).join(' | '),
            document.querySelectorAll('.score .chk.chord').length === 1 && document.querySelectorAll('.score .chk.scale').length === 1 && ckList().length === 2);
          if (ckList()[1]) ckList()[1].click();
          ok('check notes: a find tapped in the list - its note selected', S.selection.size === 1 && S.selection.has(ckFis.id));
          TC.actions.selectNone();
          const ckFix = document.querySelector('#panel-settings [data-action="fixCheck"][data-value="chord"]');
          if (ckFix) ckFix.click();
          ok('check notes: "Onto chord tones" - the held E becomes C (in Am and F), the whole tie', !!ckFix && ckE.pitch === 72 && ckE2.pitch === 72 && document.querySelectorAll('.score .chk.chord').length === 0);
          const ckUndo = TC.history.undoStack.length;
          TC.actions.undo();
          ok('check notes: one undo step brings it back', TC.history.undoStack.length === ckUndo - 1 && TC.score.findNote(S.doc, ckE.id).note.pitch === 76);
          // "Correct notes" for the held E (its tied-on half): this note, its bar (E and F♯) - the track and all are the same notes
          const ckSc = TC.actions.fixScopes(ckE2.id).map((s) => s.scope + ':' + s.ids.length + ':' + s.kinds.join('+')).join(' ');
          ok('check notes: "Correct notes" for the held E - this note, its bar: ' + ckSc, ckSc === 'note:1:chord bar:2:chord+scale');
          // the bar menu: bar 2 (E and F♯ found) offers "Correct: this bar (2)" on top; bar 1 (nothing found) nothing
          S.trackId = ck.id;
          TC.selectBar(1);
          TC.actions.barMenu(1, 200, 200);
          const bmFirst = document.querySelector('#context-menu > .menu-item > .menu-label');
          const bmFix = bmFirst ? bmFirst.textContent : '-';
          TC.menu.close();
          TC.selectBar(0);
          TC.actions.barMenu(0, 200, 200);
          const bm0 = [...document.querySelectorAll('#context-menu .menu-label')].some((m) => /Korrigieren|Correct/.test(m.textContent));
          TC.menu.close();
          ok('check notes: the bar menu of bar 2 starts with "' + bmFix + '", bar 1 (nothing found) has none',
            /^◎ (Korrigieren: Dieser Takt|Correct: This bar) \(2\)$/.test(bmFix) && !bm0 && TC.actions.fixBarScopes(1).map((s) => s.scope).join() === 'bar');
          const ckSel = document.querySelector('#panel-settings [data-action="fixCheck"][data-value="scale"]');
          if (ckSel) ckSel.click();
          ok('check notes: "Onto the scale" - the F♯ goes up to G', !!ckSel && TC.score.findNote(S.doc, ckFis.id).note.pitch === 79);
          // the note menu: the E (still found) offers the nearest chord tone
            S.trackId = ck.id;
            TC.refresh();
            const ckNow = S.doc.tracks.find((t) => t.id === ck.id); // (undo builds the tracks anew)
            const L = TC.render.layout, z = L.staves.find((q) => q.track === ckNow), ckHead = L.heads.find((h) => h.id === ckE2.id);
            if (!ckHead || !z) { ok('check notes: the head of the held E is drawn', false); return done(); }
            const v = S.doc.view, r = vp.getBoundingClientRect();
            const hx = r.left + v.x + ckHead.x * v.zoom, hy = r.top + v.y + (z.dy + ckHead.y) * v.zoom;
            const realOpen = TC.menu.open;
            let ckMenu = false;
            let ckItems = [];
            TC.menu.open = (items) => { ckItems = items; ckMenu = items.find((it) => it && it.label && /Correct|Korrigieren/.test(it.label)); };
            const pe = (type) => new PointerEvent(type, { clientX: hx, clientY: hy, button: 0, buttons: type === 'pointerup' ? 0 : 1, bubbles: true, pointerId: 13, pointerType: 'mouse' });
            vp.dispatchEvent(pe('pointermove'));
            vp.dispatchEvent(pe('pointerdown'));
            setTimeout(() => {
              vp.dispatchEvent(pe('pointerup'));
              TC.menu.open = realOpen;
              // (the F♯ set right already: only this note is left - one row, no submenu)
              ok('check notes: the note menu of a note found offers "Correct: this note" (one row, → chord tone): ' + (ckMenu && ckMenu.label + ' ' + ckMenu.shortcut),
                !!ckMenu && !ckMenu.submenu && /chord tone|Akkordton/.test(ckMenu.shortcut));
              // the melody note menu grouped: on top what fits now, then pitch ▸ / strength: … ▸ (a single tone: no stroke),
              // delete at the bottom; no separator first, last or twice
              const lab = (it) => (it === '-' ? '-' : it.label + (it.submenu ? ' ▸' + it.submenu.filter(Boolean).length : ''));
              const ckLabs = ckItems.map(lab);
              const sepOk = ckItems[0] !== '-' && ckItems[ckItems.length - 1] !== '-' && !ckItems.some((it, k) => it === '-' && ckItems[k + 1] === '-');
              ok('check notes: the melody note menu grouped - ' + ckLabs.join(' | '),
                sepOk && ckLabs[0] === lab(ckMenu) && ckLabs.some((l) => /^(Tonhöhe|Pitch) ▸[23]$/.test(l)) && ckLabs.some((l) => /^(Stärke|Strength): .+ ▸5$/.test(l)) &&
                !ckLabs.some((l) => /^(Anschlag|Stroke)/.test(l)) && /🗑/.test(ckLabs[ckLabs.length - 1]) && ckItems.length <= 9);
              const ckUndo2 = TC.history.undoStack.length;
              if (ckMenu && ckMenu.action) ckMenu.action();
              const ckE2Now = TC.score.findNote(S.doc, ckE2.id);
              ok('check notes: corrected from the menu - the held E becomes C, one undo step', !!ckE2Now && ckE2Now.note.pitch === 72 && TC.history.undoStack.length === ckUndo2 + 1);
              ['chord', 'scale'].forEach((k) => { if (S.settings['check' + k[0].toUpperCase() + k.slice(1)]) TC.actions.toggleCheck(k); });
              while (TC.history.undoStack.length > undoCk) TC.actions.undo();
              S.trackId = S.doc.tracks[0].id;
              TC.refresh();
              ok('check notes: switched off, undone - no rings, the track gone', !document.querySelector('.score .chk') && !S.doc.tracks.some((t) => t.name === 'Check'));
              done();
            }, 500);
          };
          // MusicXML import: a packed .mxl (a zip, the score deflated as MuseScore writes it) - the dialog lists its parts
          // (drums, a piano on two staves), the import replaces the score: drum track, piano with its left hand, tempo
          // backing track (js/backing.js): a recording chosen, decoded, played along from where bar 1 starts, in the score
          // file or not, kept in the browser, missing on "another device", removed
          // tablature (js/tab.js): switched on in the panel, the frets drawn under the staff, a fret tapped selects its note,
          // the string chosen in the note panel
          const tabTest = (done) => {
            try {
              const d = TC.emptyScore(2), g = TC.score.addTrack(d, 'Gitarre', null, 'pitched');
              g.inst = 'guitar'; g.clef = 'treble8';
              d.tracks.splice(0, 1);
              const r0 = TC.score.place(d, g, 0, 0, 0, 1920, TC.newPitchNote(48, null, {}));
              [52, 55, 60, 64].forEach((p) => r0.ev.notes.push(TC.newPitchNote(p, null, {})));
              TC.storage.setDoc(TC.normalizeDoc(JSON.parse(JSON.stringify(d))), 'Tab.tactus.json');
              TC.refresh();
              const tabBtn = document.querySelector('[data-action="setTrackTab"][data-value="below"]');
              ok('tablature: the switch in the panel for a guitar', !!tabBtn);
              if (tabBtn) tabBtn.click();
              const L = TC.render.layout, z = L.staves[0];
              ok('tablature: under the staff, six lines, the C chord as 3 2 0 1 0 (' + (L.tabs || []).map((h) => h.str).join(',') + ')',
                S.doc.tracks[0].tab === 'below' && z.tabY > 4 * TC.render.SP && document.querySelectorAll('#score .tab-line').length >= 6 &&
                [...document.querySelectorAll('#score .tab-fret')].map((x) => x.textContent).sort().join('') === '00123');
              const c = L.tabs.find((h) => h.str === 5); // (C3 on the A string, 3rd fret)
              S.selection.clear();
              click(c.bar, c.tick, 0, { dy: c.y });
              const sel = [...S.selection], hit = sel.length === 1 && TC.score.findNote(S.doc, sel[0]);
              ok('tablature: a fret tapped selects its note (C3), nothing written', !!hit && hit.note.pitch === 48 && S.doc.tracks[0].bars[0].voices[0].length === 1 && S.doc.tracks[0].bars[0].voices[0][0].notes.length === 5);
              const s4 = document.querySelector('[data-action="setNoteStr"][data-value="6"]');
              ok('tablature: the note panel offers the strings that can play it (5, 6)', !!s4 && !document.querySelector('[data-action="setNoteStr"][data-value="4"]'));
              if (s4) s4.click();
              ok('tablature: on string 6 its fret is 8', hit && hit.note.str === 6 && TC.tab.fingering(S.doc.tracks[0]).get(hit.note.id).fret === 8);
              // the note menu (held): "String: 6 ▸" - Auto, the strings that can play it with their frets; Auto chosen there
              const LH = TC.render.layout, zh = LH.staves[0], head = hit && LH.heads.find((h) => h.id === hit.note.id);
              if (!head || !zh) { ok('tablature: the head of the C3 is drawn', false); return done(); }
              const v = S.doc.view, rr = vp.getBoundingClientRect();
              const hx = rr.left + v.x + head.x * v.zoom, hy = rr.top + v.y + (zh.dy + head.y) * v.zoom;
              const realOpen = TC.menu.open;
              let strItem = null;
              TC.menu.open = (items) => { strItem = items.find((it) => it && it !== '-' && /^(Saite|String): /.test(it.label)); };
              const pe = (type) => new PointerEvent(type, { clientX: hx, clientY: hy, button: 0, buttons: type === 'pointerup' ? 0 : 1, bubbles: true, pointerId: 14, pointerType: 'mouse' });
              vp.dispatchEvent(pe('pointermove'));
              vp.dispatchEvent(pe('pointerdown'));
              setTimeout(() => {
                try {
                  vp.dispatchEvent(pe('pointerup'));
                  TC.menu.open = realOpen;
                  const subs = strItem ? strItem.submenu.filter((x) => x && x !== '-') : [];
                  ok('tablature: the note menu has "String: 6 ▸" - Auto, string 5 (fret 3), string 6 (fret 8; ✓): ' + (strItem ? strItem.label + ' ▸ ' + subs.map((x) => (x.checked ? '✓' : '') + x.label).join(' | ') : '-'),
                    !!strItem && /: 6$/.test(strItem.label) && subs.length === 3 && /(Bund|fret) 3/.test(subs[1].label) && /(Bund|fret) 8/.test(subs[2].label) && subs[2].checked && !subs[0].checked);
                  if (subs[0]) subs[0].action();
                  const now = TC.score.findNote(S.doc, hit.note.id);
                  ok('tablature: "Auto" from the menu - the string chosen by Tactus again (5, fret 3)', !!now && !now.note.str && TC.tab.fingering(S.doc.tracks[0]).get(hit.note.id).str === 5);
                  // text above the bar and chord symbols (Rückmeldung 2026-12-23: they overlapped): very high notes push the
                  // chord row up - the text row goes above it; without them it stays where it always is
                  const textVsChord = (pitch) => {
                    const dd = TC.emptyScore(2), mt = TC.score.addTrack(dd, 'Hoch', null, 'pitched');
                    dd.tracks.splice(0, 1);
                    [0, 960, 1920, 2880].forEach((tk) => TC.score.place(dd, mt, 0, 0, tk, 960, TC.newPitchNote(pitch, null, {})));
                    dd.bars[0].marker = 'Refrain';
                    TC.score.setChord(dd, 0, 0, { name: 'C' });
                    TC.storage.setDoc(TC.normalizeDoc(JSON.parse(JSON.stringify(dd))), 'Text.tactus.json');
                    TC.refresh();
                    const SPx = TC.render.SP, box = document.querySelector('#score .marker-box'), cs = document.querySelector('#score .chord-sym');
                    const row = box && box.closest('.text-row'), dy = row ? Number(/translate\(0,(-?[\d.]+)\)/.exec(row.getAttribute('transform'))[1]) : 0;
                    return box && cs ? { gap: Number(cs.getAttribute('y')) - 1.5 * SPx - (Number(box.getAttribute('y')) + Number(box.getAttribute('height')) + dy), moved: !!row } : null;
                  };
                  const hi = textVsChord(100), lo = textVsChord(72);
                  ok('text above the bar: above the chord symbol over very high notes (moved up), in its place over normal ones: ' + JSON.stringify([hi, lo]),
                    !!hi && hi.gap >= 0 && hi.moved && !!lo && lo.gap >= 0 && !lo.moved);
                } catch (err) { ok('tablature menu: ' + err.message, false); }
                done();
              }, 500);
              return;
            } catch (err) { ok('tablature: ' + err.message, false); }
            done();
          };
          const bkTest = (done) => {
            (async () => {
              try {
                const rate = 8000, n = rate * 3, ab = new ArrayBuffer(44 + n * 2), dv = new DataView(ab); // a WAV of 3 s
                const w = (o, s) => [...s].forEach((c, i) => dv.setUint8(o + i, c.charCodeAt(0)));
                w(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
                dv.setUint32(24, rate, true); dv.setUint32(28, rate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); w(36, 'data'); dv.setUint32(40, n * 2, true);
                for (let i = 0; i < n; i++) dv.setInt16(44 + i * 2, Math.round(Math.sin(i / 10) * 1000), true);
                const file = new File([ab], 'Backing Test.wav', { type: 'audio/wav' }), BK = TC.backing;
                TC.storage.setDoc(TC.emptyScore(4), 'Backing.tactus.json');
                const panelHas = (sel) => !!document.querySelector('#panel-settings ' + sel);
                ok('backing: none at first, the panel offers it', BK.state() === 'none' && panelHas('[data-action="chooseBacking"]'));
                await BK.addFile(file);
                await BK.loaded();
                ok('backing: chosen and decoded (' + BK.state() + ', ' + BK.duration().toFixed(2) + ' s)', BK.state() === 'ready' && Math.abs(BK.duration() - 3) < 0.05 && S.doc.backing.name === 'Backing Test.wav');
                TC.refresh();
                ok('backing: its settings in the panel (bar 1 at, volume)', panelHas('input[data-backingoffset]') && panelHas('input[data-backingvol]'));
                BK.setOffset('0,5');
                BK.setVol(50);
                ok('backing: bar 1 at 0.5 s (comma typed), volume 50', S.doc.backing.offset === 0.5 && S.doc.backing.vol === 50);
                TC.player.play(0);
                const pc = TC.player.backingPieces();
                ok('backing: played along from 0.5 s of the recording ' + JSON.stringify(pc), pc.sources === 1 && pc.segs[0].at === 0.5);
                TC.player.play(1);
                const pc2 = TC.player.backingPieces();
                ok('backing: from bar 2 - the recording from bar 2 (2.5 s at 120) ' + JSON.stringify(pc2.segs), pc2.segs[0].at === 2.5);
                TC.player.stop();
                ok('backing: not in the file unless wanted', !TC.storage.fileText().includes('backingData'));
                TC.actions.toggleBackingEmbed();
                const text = TC.storage.fileText();
                ok('backing: "save it in the score file" - the recording in the file (' + Math.round(text.length / 1024) + ' KB)', text.includes('"backingData"') && S.doc.backing.embed === true);
                ok('backing: not in the autosave / undo of the score', !JSON.stringify(S.doc).includes('backingData'));
                // "another device": a score with a recording this browser does not have
                TC.storage.setDoc(TC.normalizeDoc({ bars: [{}], backing: { name: 'Not here.mp3', size: 12345 } }), 'Other.tactus.json');
                await BK.loaded();
                TC.refresh();
                ok('backing: not in this browser - missing, the panel asks for the file', BK.state() === 'missing' && panelHas('[data-action="chooseBacking"]') && /Not here/.test(document.getElementById('panel-settings').textContent));
                // the file with the recording in it opened: there again (and the browser keeps it)
                TC.storage.setDoc(TC.storage.parse(text), 'Backing.tactus.json');
                await BK.loaded();
                ok('backing: the file opened - the recording from it (' + BK.state() + ')', BK.state() === 'ready' && S.doc.backing.embed && S.doc.backing.offset === 0.5);
                // the same score without the recording in it: from the browser's store
                TC.storage.setDoc(TC.normalizeDoc({ bars: [{}], backing: { name: 'Not here.mp3', size: 12345 } }), 'Other.tactus.json');
                await BK.loaded();
                const plain = JSON.parse(text);
                delete plain.backingData;
                TC.storage.setDoc(TC.storage.parse(JSON.stringify(plain)), 'Backing.tactus.json');
                await BK.loaded();
                await new Promise((r) => setTimeout(r, 300)); // (decoding)
                ok('backing: a score without it in the file - kept in this browser (' + BK.state() + ')', BK.state() === 'ready');
                TC.actions.toggleBackingEmbed();
                ok('backing: "save it in the score file" off - out of the file at the next save', !TC.storage.fileText().includes('backingData'));
                TC.actions.removeBacking();
                TC.refresh();
                ok('backing: removed', !S.doc.backing && BK.state() === 'none' && !TC.storage.fileText().includes('backingData'));
              } catch (e) {
                ok('backing: crashed ' + (e && e.stack || e), false);
              }
              done();
            })();
          };
          const xmlTest = (done) => {
            (async () => {
              try {
                const xml = `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="3.1"><work><work-title>Mxl Song</work-title></work><part-list>
                  <score-part id="P1"><part-name>Drums</part-name><score-instrument id="P1-I1"><instrument-name>Snare</instrument-name></score-instrument><midi-instrument id="P1-I1"><midi-channel>10</midi-channel><midi-unpitched>39</midi-unpitched></midi-instrument></score-part>
                  <score-part id="P2"><part-name>Piano</part-name><midi-instrument id="P2-I1"><midi-program>1</midi-program></midi-instrument></score-part></part-list>
                  <part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>percussion</sign></clef></attributes>
                    <direction><sound tempo="88"/></direction><note><unpitched><display-step>C</display-step><display-octave>5</display-octave></unpitched><duration>4</duration><instrument id="P1-I1"/><voice>1</voice></note></measure></part>
                  <part id="P2"><measure number="1"><attributes><divisions>1</divisions><key><fifths>-1</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>
                    <note><pitch><step>A</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><staff>1</staff></note><backup><duration>4</duration></backup>
                    <note><pitch><step>F</step><octave>2</octave></pitch><duration>4</duration><voice>5</voice><staff>2</staff></note></measure></part></score-partwise>`;
                const enc = (s) => new TextEncoder().encode(s);
                const deflate = async (b) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
                const files = [['META-INF/container.xml', enc('<container><rootfiles><rootfile full-path="score.xml"/></rootfiles></container>'), 0], ['score.xml', enc(xml), 8]];
                const parts = [], central = [];
                let off = 0;
                const u16 = (n) => [n & 255, (n >> 8) & 255], u32 = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
                for (const [name, raw, method] of files) {
                  const data = method ? await deflate(raw) : raw, nb = enc(name);
                  const head = new Uint8Array([...u32(0x04034b50), ...u16(20), ...u16(0), ...u16(method), ...u16(0), ...u16(0), ...u32(0), ...u32(data.length), ...u32(raw.length), ...u16(nb.length), ...u16(0), ...nb]);
                  central.push(...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0), ...u16(method), ...u16(0), ...u16(0), ...u32(0), ...u32(data.length), ...u32(raw.length), ...u16(nb.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off), ...nb);
                  parts.push(head, data);
                  off += head.length + data.length;
                }
                parts.push(new Uint8Array([...central, ...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(central.length), ...u32(off), ...u16(0)]));
                const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
                await TC.xmlIn.open(bytes, 'Mxl Song.mxl');
                const dlg = document.querySelector('.midi-dialog');
                const rows = dlg ? dlg.querySelectorAll('input[data-k="sel"]').length : 0;
                ok('MusicXML import: a packed .mxl opens the dialog, its two parts listed (drums, piano on two staves)', !!dlg && rows === 2 && /Klavier \(zwei Systeme\)|Piano \(two staves\)/.test(dlg.textContent));
                const conf = window.confirm;
                window.confirm = () => true;
                const tgt = dlg.querySelector('select[data-k="target"]');
                if (tgt && tgt.value !== 'new') { tgt.value = 'new'; tgt.dispatchEvent(new Event('change', { bubbles: true })); }
                document.querySelector('.midi-dialog button[data-k="ok"]').click();
                window.confirm = conf;
                const D = S.doc, tk = D.tracks;
                ok('MusicXML import: the score replaced - title, tempo 88, drum track (snare), piano with its left hand (F major) ' + tk.map((t) => t.name + (t.lh ? '(lh)' : '')).join(','),
                  !TC.xmlIn.isOpen() && D.meta.title === 'Mxl Song' && D.meta.tempo === 88 && tk.length === 3 && tk[0].kind === 'drums' && tk[0].bars[0].voices[0][0].notes[0].art === 38 &&
                  tk[1].name === 'Piano' && tk[2].lh && tk[1].bars[0].voices[0][0].notes[0].pitch === 69 && tk[2].bars[0].voices[0][0].notes[0].pitch === 41 && tk[1].scale.l === 3 && tk[2].scale.l === 3);
              } catch (e) {
                ok('MusicXML import: ' + (e && e.message), false);
              }
              done();
            })();
          };
          // piano: a note dragged from the right hand into the left one (the tone of the line there), back with the panel
          // button (the tone stays exactly); one undo step each
          const handTest = (done) => {
            const undoH = TC.history.undoStack.length, pf = TC.score.addTrack(S.doc, 'Piano', null, 'pitched');
            pf.program = 0;
            const lh = TC.score.setPiano(S.doc, pf, true);
            TC.score.setScale(pf, 0, { l: 0, a: 0, id: 'major' });
            pf.bars.forEach((b) => { b.scale = null; });
            TC.score.syncHands(S.doc);
            const g4 = TC.newPitchNote(67, null, {});
            TC.score.place(S.doc, pf, 0, 0, 0, 960, g4);
            S.trackId = pf.id;
            TC.commit();
            const L = TC.render.layout, zr = L.staves.find((q) => q.track.id === pf.id), zl = L.staves.find((q) => q.track.id === lh.id);
            const head = L.heads.find((h) => h.id === g4.id);
            if (!zr || !zl || !head) { ok('hands: both staves and the note drawn', false); return done(); }
            const v = S.doc.view, r = vp.getBoundingClientRect();
            const scr = (x, y) => [r.left + v.x + x * v.zoom, r.top + v.y + y * v.zoom];
            const [x0, y0] = scr(head.x, zr.dy + head.y), [x1, y1] = scr(head.x, zl.dy + TC.render.stepY(5)); // (bass clef: step 5 is C3)
            const pe = (type, x, y) => new PointerEvent(type, { clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1, bubbles: true, pointerId: 14, pointerType: 'mouse' });
            vp.dispatchEvent(pe('pointermove', x0, y0));
            vp.dispatchEvent(pe('pointerdown', x0, y0));
            vp.dispatchEvent(pe('pointermove', x0, (y0 + y1) / 2));
            vp.dispatchEvent(pe('pointermove', x1, y1));
            vp.dispatchEvent(pe('pointerup', x1, y1));
            const inL = TC.score.findNote(S.doc, g4.id);
            ok('hands: a note of the right hand dragged into the left one - the tone of the place there (C3), same place, the left hand written on ' + JSON.stringify(inL && [inL.track.lh, inL.note.pitch, inL.bar, inL.ev.tick]),
              !!inL && inL.track.lh === true && inL.note.pitch === 48 && inL.bar === 0 && inL.ev.tick === 0 && S.trackId === lh.id && TC.history.undoStack.length === undoH + 2);
            S.selection = new Set([g4.id]);
            TC.refresh();
            const back = document.querySelector('#panel-notes [data-action="toOtherHand"]');
            if (back) back.click();
            const inR = TC.score.findNote(S.doc, g4.id);
            ok('hands: the panel button "Into the right hand" - the tone stays (C3), the right hand written on', !!back && /rechte|right/.test(back.textContent) && !!inR && !inR.track.lh && inR.note.pitch === 48 && S.trackId === pf.id);
            // the position of a tapped chord: left hand, "Bass low + chord" - the bass an octave or more under the chord
            TC.score.setChord(S.doc, 0, 0, { name: 'C' });
            S.selection = new Set();
            S.trackId = lh.id;
            TC.actions.setChordMode('n');
            const posBtn = document.querySelector('#panel-notes [data-action="setChordPos"][data-value="bass"]');
            if (posBtn) posBtn.click();
            click(0, 1920, 4, { track: S.doc.tracks.find((t) => t.id === lh.id) });
            const lhNow = S.doc.tracks.find((t) => t.id === lh.id), chordEv = lhNow && lhNow.bars[0].voices[0].find((e) => e.tick === 1920);
            const ps = chordEv ? chordEv.notes.map((n) => n.pitch).sort((a, b) => a - b) : [];
            ok('position: "Bass + chord" in the panel, a C tapped in the left hand - C low, an octave under the chord ' + JSON.stringify(ps),
              !!posBtn && ps.length === 4 && ps[0] % 12 === 0 && ps[1] - ps[0] >= 12 && S.input.chordPos === 'bass');
            TC.actions.setChordMode('');
            TC.actions.setChordPos('');
            while (TC.history.undoStack.length > undoH) TC.actions.undo();
            S.trackId = S.doc.tracks[0].id;
            S.selection = new Set();
            TC.refresh();
            ok('hands: undone - the piano gone', !S.doc.tracks.some((t) => t.name === 'Piano'));
            done();
          };
          S.trackId = S.doc.tracks[0].id;
          // the view dragged with the middle button: held, a pause does not draw it anew (a jolt); let go: drawn anew
          // (first the samples loaded or failed: when they are done, the score is drawn anew - not a pause)
          const midTest = () => {
          if (TC.samples && TC.samples.state() === 'loading') return void setTimeout(midTest, 100);
          const svgEl = document.getElementById('score'), rr = vp.getBoundingClientRect();
          const pe = (type, x) => new PointerEvent(type, { clientX: x, clientY: rr.top + 100, button: 1, buttons: type === 'pointerup' ? 0 : 4, bubbles: true, pointerId: 11, pointerType: 'mouse' });
          vp.dispatchEvent(pe('pointerdown', rr.left + 300));
          vp.dispatchEvent(pe('pointermove', rr.left + 260));
          setTimeout(() => {
            const heldT = svgEl.style.transform;
            vp.dispatchEvent(pe('pointerup', rr.left + 260));
            setTimeout(() => {
              ok('MIDI export of a melody track with a kit profile chosen: its file without the drum VST in the name ' + JSON.stringify(window.__exNames),
                window.__exNames.length > 0 && window.__exNames.every((n) => !/FakeKit/.test(n)) && window.__exNames.some((n) => /Iron\.mid$/.test(n)));
              if (window.__exRestore) window.__exRestore();
              ok('view held with the middle button: not drawn anew in a pause (' + heldT + '), drawn when let go', !!heldT && svgEl.style.transform === '');
              ckTest(() => handTest(() => xmlTest(() => bkTest(() => tabTest(() => {
                S.doc.view.x = 190; TC.refresh();
                const pre = document.createElement('pre');
                pre.style.cssText = 'position:fixed;right:10px;bottom:30px;background:#fff;color:#000;border:2px solid #333;padding:8px;font:12px monospace;z-index:9999';
                pre.textContent = out.join('\n');
                document.body.appendChild(pre);
              })))));
            }, 300);
          }, 400);
          };
          midTest();
        });
      }, 700);
    }, 700);
  }, 700);
}, 500);
window.addEventListener('error', (e) => { document.title = 'ERR ' + e.message; const d = document.createElement('pre'); d.style.cssText='position:fixed;top:0;left:0;background:red;color:#fff;z-index:99999'; d.textContent = e.message + ' ' + e.filename + ':' + e.lineno; document.body.appendChild(d); });
window.addEventListener('unhandledrejection', (e) => { const r = e.reason || {}; document.title = 'ERR ' + (r.message || r); const d = document.createElement('pre'); d.style.cssText = 'position:fixed;top:0;left:0;background:red;color:#fff;z-index:99999'; d.textContent = 'ERR ' + (r.message || r) + ' ' + (r.stack || ''); document.body.appendChild(d); });
