'use strict';

(() => {
  const get = id => document.getElementById(id);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  // Match under_lights.lua. Each row is a sequence of patches over a complete first frame.
  function scene(id, base, motion, step, regions) {
    const canvas = get(id);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const still = new Image();
    const strip = new Image();
    let timer, frame = 0, visible = false;
    function draw() {
      if (!still.naturalWidth) return;
      ctx.drawImage(still, 0, 0);
      if (!frame || !strip.naturalWidth) return;
      let sx = 0;
      for (const [x, y, w, h] of regions) {
        ctx.drawImage(strip, sx, (frame - 1) * strip.height / 7, w, h, x, y, w, h);
        sx += w;
      }
    }
    function sync() {
      clearInterval(timer);
      frame = 0;
      draw();
      if (!visible || document.hidden) return;
      if (!still.src) still.src = 'assets/' + base + '.png?v=lights1';
      if (reduced.matches) return;
      if (!strip.src) strip.src = 'assets/' + motion + '.png';
      timer = setInterval(() => { frame = (frame + 1) % 8; draw(); }, step);
    }
    still.onload = draw;
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); }).observe(canvas);
    reduced.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
  }
  scene('lineup', 'stadium', 'title-motion', 245, [[670,300,170,60], [550,205,12,12], [282,229,12,12]]);
  scene('celebration', 'stands', 'stands-motion', 190, [[86,90,336,140], [55,113,12,12]]);

  const sound = get('sound'), radio = get('radio'), track = get('track'), crowd = get('crowd');
  const musicLevel = get('music-level'), fxLevel = get('effects-level');
  const controls = [track, crowd, musicLevel, fxLevel];
  const key = 'fourth-phase:beat-both-looks:mix';
  const muteKey = 'fourth-phase:beat-both-looks:muted';
  // Permission to play is separate from playback. A fresh page always starts silent.
  let muted = false, previous = null;
  try {
    muted = localStorage.getItem(muteKey) === 'true';
    const saved = JSON.parse(localStorage.getItem(key));
    for (const control of controls) {
      if (typeof saved?.[control.id] !== 'string') continue;
      if (control.options && !Array.from(control.options).some(o => o.value === saved[control.id])) continue;
      control.value = saved[control.id];
      if (control === track) previous = track.value;
    }
  } catch { /* A private tab can still mix audio. */ }

  let context, musicBus, fxBus, enabled = false, resultTimer;
  // The shuffle bag lives entirely outside the puzzle and its attempt storage.
  const shuffleKey = 'fourth-phase:beat-both-looks:shuffle';
  const songs = Array.from(track.options, option => option.value).filter(Boolean);
  let remaining = [];
  try {
    const saved = JSON.parse(localStorage.getItem(shuffleKey));
    if (Array.isArray(saved)) remaining = [...new Set(saved.filter(id => songs.includes(id)))];
  } catch { /* Use the in-memory bag. */ }
  function saveMix() {
    try {
      localStorage.setItem(key, JSON.stringify(Object.fromEntries(controls.map(c => [c.id, c.value]))));
      localStorage.setItem(shuffleKey, JSON.stringify(remaining));
    } catch { /* Storage is optional. */ }
  }
  function nextGame() {
    if (!track.value) return; // Respect Music off even when sound effects are enabled.
    const last = previous;
    if (!remaining.length) remaining = songs.slice();
    const choices = remaining.length > 1 ? remaining.filter(id => id !== last) : remaining;
    const id = choices[Math.floor(Math.random() * choices.length)];
    remaining = remaining.filter(song => song !== id);
    previous = track.value = id;
    saveMix();
    if (enabled) play(true);
  }
  const layers = new Map();
  const clips = new Map();
  function reflect() {
    sound.setAttribute('aria-pressed', String(!muted));
    get('sound-state').textContent = muted ? 'Sound off' : 'Sound on';
    sound.title = muted ? 'Turn sound on' : 'Mute sound';
    get('listen').textContent = enabled ? 'Mute sound' : muted ? 'Turn sound on' : 'Play now';
    get('audio-status').textContent = !muted && !enabled ? 'Sound starts with your first play.' : '';
  }
  reflect();
  function volume() {
    if (!context) return;
    musicBus.gain.setTargetAtTime(musicLevel.valueAsNumber / 100, context.currentTime, .025);
    fxBus.gain.setTargetAtTime(fxLevel.valueAsNumber / 100, context.currentTime, .025);
  }
  async function decode(id) {
    const response = await fetch('assets/radio/' + id + '.mp3');
    if (!response.ok) throw new Error('Audio unavailable');
    return context.decodeAudioData(await response.arrayBuffer());
  }
  // Keep only the active music and stadium buffers. Ignore late loads after a quick change.
  async function layer(select, bus, level, fade) {
    const old = layers.get(select);
    if (old?.id === select.value) return;
    if (old?.source) {
      old.gain.gain.setTargetAtTime(0, context.currentTime, .03);
      old.source.stop(context.currentTime + .15);
    }
    const next = { id: select.value };
    layers.set(select, next);
    if (!next.id) return;
    try {
      const buffer = await decode(next.id);
      if (layers.get(select) !== next) return;
      next.source = context.createBufferSource();
      next.source.buffer = buffer;
      next.source.loop = true;
      next.gain = context.createGain();
      next.gain.gain.value = 0;
      next.source.connect(next.gain).connect(bus);
      next.gain.gain.setTargetAtTime(level, context.currentTime, fade);
      next.source.start();
    } catch {
      if (layers.get(select) !== next) return;
      layers.delete(select);
      get('audio-status').textContent = 'One loop couldn’t load. Pick another or try again.';
    }
  }
  let lastCue, cueNumber = 0;
  async function cue(id) {
    if (!enabled || document.hidden || !fxLevel.valueAsNumber) return;
    const number = ++cueNumber;
    try {
      if (!clips.has(id)) clips.set(id, decode(id));
      const buffer = await clips.get(id);
      if (!enabled || document.hidden || number !== cueNumber) return;
      lastCue?.stop();
      lastCue = context.createBufferSource();
      lastCue.buffer = buffer;
      lastCue.connect(fxBus);
      lastCue.start();
    } catch { clips.delete(id); }
  }
  function mute() {
    enabled = false;
    clearTimeout(resultTimer);
    cueNumber++;
    lastCue?.stop();
    context?.suspend().catch(() => {});
    reflect();
  }
  function unavailable() {
    // A browser restriction is not a permanent preference. Allow a manual retry.
    muted = true;
    mute();
    get('sound-state').textContent = 'No audio';
    get('audio-status').textContent = 'Audio is unavailable in this browser. You can still play.';
  }
  function play(firstPlay = false) {
    try {
      if (!context) {
        context = new AudioContext();
        musicBus = context.createGain();
        fxBus = context.createGain();
        musicBus.connect(context.destination);
        fxBus.connect(context.destination);
      }
      enabled = true;
      reflect();
      context.resume().catch(unavailable);
      volume();
      const fade = firstPlay ? .35 : .06;
      layer(track, musicBus, .78, fade);
      layer(crowd, fxBus, .38, fade);
    } catch { unavailable(); }
  }
  function setMuted(value) {
    muted = value;
    try { localStorage.setItem(muteKey, String(muted)); } catch { /* Session only. */ }
    if (muted) mute();
    else play();
  }
  sound.addEventListener('click', () => setMuted(!muted));
  get('listen').addEventListener('click', () => setMuted(enabled));
  get('tune').addEventListener('click', () => radio.showModal());
  for (const control of controls) {
    control.addEventListener('change', () => {
      if (control === track) {
        previous = track.value;
        remaining = remaining.filter(id => id !== track.value);
      }
      saveMix();
      if (!muted && (enabled || (control.options && control.value))) play();
    });
  }
  for (const slider of [musicLevel, fxLevel]) slider.addEventListener('input', volume);
  document.addEventListener('visibilitychange', () => {
    if (!enabled) return;
    if (document.hidden) {
      clearTimeout(resultTimer);
      cueNumber++;
      lastCue?.stop();
      context.suspend().catch(() => {});
    } else context.resume().catch(unavailable);
  });
  // Use the actual card gesture for Web Audio. A returning player can also
  // submit a rearranged saved hand without selecting a new card.
  function startWithPlay(event) {
    if (event.isTrusted && !muted && !enabled && !document.hidden) play(true);
  }
  get('snap').addEventListener('click', startWithPlay);
  document.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || button.disabled || radio.contains(button)) return;
    if (button.matches('.card[aria-pressed="true"]')) startWithPlay(event);
    if (button.matches('.card, .slot, #edit-order, #reset, #copy')) {
      clearTimeout(resultTimer);
      cue(button.matches('.card') ? 'select' : button.id === 'reset' ? 'redraw' : 'navigate');
    }
  });
  window.puzzlePresentation = {
    nextGame,
    snap() {
      clearTimeout(resultTimer);
      cue('snap');
    },
    impact(phase) {
      cue(phase === 'CATCH' ? 'pass_catch' : 'run_hit');
    },
    result(solved, done) {
      if (!enabled) return;
      clearTimeout(resultTimer);
      resultTimer = setTimeout(() => cue(solved ? 'win' : done ? 'lose' : 'reveal'), 120);
    },
  };
})();
