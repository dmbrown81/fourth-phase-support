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
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    for (const control of controls) {
      if (typeof saved?.[control.id] !== 'string') continue;
      if (control.options && !Array.from(control.options).some(o => o.value === saved[control.id])) continue;
      control.value = saved[control.id];
    }
  } catch { /* A private tab can still mix audio. */ }

  let context, musicBus, fxBus, enabled = false, resultTimer;
  const layers = new Map();
  const clips = new Map();
  function reflect() {
    sound.setAttribute('aria-pressed', String(enabled));
    get('sound-state').textContent = enabled ? 'Sound on' : 'Sound off';
    get('listen').textContent = enabled ? 'Mute sound' : 'Turn sound on';
  }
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
  async function layer(select, bus, level) {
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
      next.gain.gain.setTargetAtTime(level, context.currentTime, .06);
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
    mute();
    get('sound-state').textContent = 'No audio';
    get('audio-status').textContent = 'Audio is unavailable in this browser. You can still play.';
  }
  function play() {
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
      get('audio-status').textContent = '';
      context.resume().catch(unavailable);
      volume();
      layer(track, musicBus, .78);
      layer(crowd, fxBus, .38);
    } catch { unavailable(); }
  }
  for (const button of [sound, get('listen')]) {
    button.addEventListener('click', () => enabled ? mute() : play());
  }
  get('tune').addEventListener('click', () => radio.showModal());
  for (const control of controls) {
    control.addEventListener('change', () => {
      try {
        localStorage.setItem(key, JSON.stringify(Object.fromEntries(controls.map(c => [c.id, c.value]))));
      } catch { /* Storage is optional. */ }
      if (enabled || (control.options && control.value)) play();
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
  document.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || button.disabled || radio.contains(button)) return;
    if (button.matches('.card, .slot, #edit-order, #reset, #copy')) {
      clearTimeout(resultTimer);
      cue(button.matches('.card') ? 'select' : button.id === 'reset' ? 'redraw' : 'navigate');
    }
  });
  window.puzzlePresentation = {
    result(solved, done) {
      if (!enabled) return;
      clearTimeout(resultTimer);
      cue('snap');
      resultTimer = setTimeout(() => cue(solved ? 'win' : done ? 'lose' : 'reveal'), 340);
    },
  };
})();
