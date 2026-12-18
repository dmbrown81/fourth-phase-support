'use strict';

(() => {
  const puzzle = window.FOURTH_PHASE_PUZZLE;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const template = document.getElementById('film-template');
  let assets, active;
  function image(src) {
    const img = new Image();
    img.src = src;
    return img.decode().then(() => img);
  }
  function load() {
    if (!assets) {
      assets = Promise.all([
        fetch('assets/film.json').then(response => {
          if (!response.ok) throw new Error('Film unavailable');
          return response.json();
        }),
        image('assets/film-players.png'), image('assets/turf.png'),
      ]).catch(() => { assets = null; return null; });
    }
    return assets;
  }
  // The first card gives the film time to arrive. Scoring never waits for it.
  document.getElementById('cards').addEventListener('click', load, { once: true });

  function oval(ctx, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  function draw(ctx, [film, players, turf], clip, step) {
    const { ball, players: lineup } = clip[step];
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(turf, 0, 0);
    ctx.fillStyle = '#031b2142';
    ctx.fillRect(0, 0, 640, 300);
    ctx.fillStyle = '#ffe18c';
    ctx.fillRect(0, 188, 640, 3);
    ctx.fillStyle = '#fff8e6';
    ctx.font = '20px Jersey, sans-serif';
    ctx.fillText('LOS', 9, 181);
    const [bx, by, flight] = ball;
    // Show the receiver's actual route separately from the flight of the pass.
    const receiver = clip[40].players.findIndex(player => player[3] > 0);
    if (clip[40].phase === 'CATCH' && receiver >= 0) {
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i <= step; i++) {
        const [x, y] = clip[i].players[receiver];
        ctx.lineTo(x, y);
      }
      ctx.strokeStyle = '#fff8e6d0';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.stroke();
      ctx.restore();
    }
    // Follow the native possession samples, including the snap and handoff.
    ctx.beginPath();
    for (let i = 0; i <= step; i++) ctx.lineTo(clip[i].ball[0], clip[i].ball[1]);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#082218a0';
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.strokeStyle = '#ffda68';
    ctx.lineWidth = 3.5;
    ctx.stroke();
    const size = Math.round(film.size);
    for (const [x, y, sprite, grip] of lineup) {
      oval(ctx, x + 2, y + 7, 11, 5, '#0417219e');
      if (sprite >= 104) {
        ctx.fillStyle = '#ed5b30';
        ctx.fillRect(x - 9, y + 6, 18, 5);
      } else oval(ctx, x, y + 8, 9, 3, '#fff4ce');
      if (grip) oval(ctx, x, y + 8, 15, 7, 'rgba(255,199,50,' + grip / 100 + ')');
      ctx.drawImage(players, (sprite % 8) * 32, Math.floor(sprite / 8) * 32, 32, 32,
        x - size / 2, y - size / 2, size, size);
    }
    const lift = Math.sin(Math.PI * flight / 100);
    const r = 8 + lift * 3;
    oval(ctx, bx, by + 6 + lift * 10, 8, 4, '#001a2099');
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(-.48);
    oval(ctx, 0, 0, r + 4, r * .63 + 4, '#091421');
    oval(ctx, 0, 0, r + 2, r * .63 + 2, '#ffdf79');
    oval(ctx, 0, 0, r, r * .63, '#9b3d14');
    ctx.fillStyle = '#fff8e6';
    ctx.fillRect(-5, -1, 10, 2);
    for (const x of [-3, 0, 3]) ctx.fillRect(x, -2.5, 1, 5);
    ctx.restore();
  }

  function stop() {
    if (!active) return;
    cancelAnimationFrame(active.frame);
    active.watch.hidden = false;
    active.panel.remove();
    active = null;
  }
  function show(row, key, result) {
    stop();
    const panel = template.content.firstElementChild.cloneNode(true);
    const watch = row.querySelector('.watch');
    const scores = row.querySelector('.look-results');
    const title = panel.querySelector('.film-call');
    const toggle = panel.querySelector('.film-toggle');
    const figures = [...panel.querySelectorAll('figure')];
    const calls = key.split(',').map(id => puzzle.hand.find(card => card.id === id));
    const outcomes = puzzle.results[key];
    watch.hidden = true;
    scores.before(panel);
    const session = active = { panel, watch, frame: 0 };
    const contexts = figures.map((figure, index) => {
      figure.querySelector('strong').textContent = puzzle.looks[index].name;
      return figure.querySelector('canvas').getContext('2d');
    });
    let data, clips, slot = 0, currentStep = -1, running = false;
    let startTime, pausedAt, single;
    function complete() {
      if (result) result();
      result = null;
    }
    function revealScores() {
      scores.tabIndex = -1;
      scores.focus({ preventScroll: true });
      scores.scrollIntoView({ block: 'start' });
    }
    function finish() {
      cancelAnimationFrame(session.frame);
      running = false;
      toggle.textContent = 'Replay';
      complete();
    }
    function paint(step) {
      if (step === currentStep) return;
      currentStep = step;
      figures.forEach((figure, look) => {
        const clip = clips[slot][look];
        draw(contexts[look], data, clip, step);
        figure.querySelector('span').textContent = step === 40
          ? '+' + outcomes[look].gains[slot] + ' yd' : clip[step].phase;
      });
    }
    function tick(now) {
      if (active !== session || !running) return;
      if (document.hidden) return;
      startTime ??= now;
      const elapsed = now - startTime;
      const step = Math.max(0, Math.min(40, Math.floor((elapsed - 150) / 40)));
      if (step === 40 && currentStep < 40) window.puzzlePresentation?.impact(clips[slot][0][40].phase);
      paint(step);
      if (elapsed >= 2180) {
        if (!single && slot < calls.length - 1) play(slot + 1, false);
        else {
          finish();
          // Don't pull the player back if they've already scrolled to the results.
          const top = panel.getBoundingClientRect().top;
          if (!single && top > 0 && top < 120 && document.activeElement === toggle) revealScores();
        }
      } else session.frame = requestAnimationFrame(tick);
    }
    function play(index, justOne) {
      cancelAnimationFrame(session.frame);
      slot = index;
      single = justOne;
      startTime = pausedAt = null;
      currentStep = -1;
      title.textContent = (index + 1) + '/3 · ' + calls[index].name;
      buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === slot)));
      running = !reduced.matches;
      toggle.textContent = running ? 'Skip' : 'Results';
      if (!running) {
        paint(40);
        complete();
        return;
      }
      window.puzzlePresentation?.snap();
      paint(0);
      session.frame = requestAnimationFrame(tick);
    }
    const buttons = calls.map((card, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = card.name;
      button.disabled = true;
      button.addEventListener('click', () => play(index, true));
      panel.querySelector('.film-calls').append(button);
      return button;
    });
    toggle.addEventListener('click', () => {
      if (!data) { complete(); stop(); revealScores(); }
      else if (!running && !reduced.matches) play(0, false);
      else { paint(40); finish(); if (reduced.matches) toggle.textContent = 'Results'; revealScores(); }
    });
    session.visibility = () => {
      if (!running) return;
      cancelAnimationFrame(session.frame);
      if (document.hidden) pausedAt = performance.now();
      else {
        if (startTime != null && pausedAt != null) startTime += performance.now() - pausedAt;
        pausedAt = null;
        session.frame = requestAnimationFrame(tick);
      }
    };
    session.motion = () => {
      if (!data) return;
      if (reduced.matches) play(slot, true);
      else toggle.textContent = 'Replay';
    };
    title.textContent = 'Loading plays…';
    toggle.focus({ preventScroll: true });
    panel.scrollIntoView({ block: 'start' });
    load().then(loaded => {
      if (active !== session) return;
      clips = calls.map((card, i) => puzzle.looks.map((look, j) =>
        loaded?.[0]?.clips?.[[look.id, card.id, outcomes[j].gains[i]].join('/')]));
      if (contexts.some(ctx => !ctx) || clips.flat().some(clip => clip?.length !== 41)) {
        complete();
        stop();
        watch.textContent = 'Retry replay';
        revealScores();
        return;
      }
      data = loaded;
      buttons.forEach(b => { b.disabled = false; });
      play(0, false);
    });
  }
  document.addEventListener('visibilitychange', () => active?.visibility());
  reduced.addEventListener('change', () => active?.motion());
  window.puzzleFilm = { show, stop };
})();
