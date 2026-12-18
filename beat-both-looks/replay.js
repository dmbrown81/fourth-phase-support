'use strict';

(() => {
  const get = id => document.getElementById(id);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let active;
  const assets = new Map();
  function image(src) {
    const img = new Image();
    img.src = src;
    return img.decode().then(() => img);
  }
  function load(system) {
    if (!assets.has(system)) {
      const bundle = Promise.all([
        fetch('assets/film-' + system + '.json').then(response => {
          if (!response.ok) throw new Error('Film unavailable');
          return response.json();
        }),
        image('assets/film-players.png'), image('assets/turf.png'),
      ]).catch(() => { assets.delete(system); return null; });
      assets.set(system, bundle);
    }
    return assets.get(system);
  }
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
    if (clip[40].phase.startsWith('CATCH') && receiver >= 0) {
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
    clearTimeout(active.timeout);
    active = null;
  }
  function show(puzzle, key, attempt, updateScore, onEnd) {
    stop();
    const session = active = {};
    const ctx = get('field').getContext('2d');
    const calls = key.split(',').map(id => puzzle.hand.find(c => c.id === id));
    const outcomes = puzzle.results[key];
    const panels = [...get('live-scores').children];
    const title = get('film-title');
    const pause = get('pause'), next = get('advance');
    let loaded, clips, turn = 0, elapsed = 0, last, drawn, paused = false;
    function end() {
      if (active !== session) return;
      stop();
      onEnd();
    }
    get('skip').onclick = end;
    get('film-label').textContent = puzzle.opponent + ' · TRY ' + (attempt+1);
    title.textContent = 'Your three plays';
    get('play-name').textContent = 'Loading the field…';
    get('phase').textContent = '';
    get('commentary').textContent = 'Watch the white jerseys. Follow the gold line to the ball.';
    get('field').hidden = true;
    pause.disabled = next.disabled = true;
    pause.textContent = 'Pause';
    next.textContent = 'Next play →';
    pause.hidden = reduced.matches;
    function paint(step) {
      if (step === drawn) return;
      drawn = step;
      const look = Math.floor(turn/3), i = turn%3;
      const clip = clips[turn], call = calls[i], gain = outcomes[look].gains[i];
      draw(ctx, loaded, clip, step);
      const earned = step === 40;
      const phase = clip[step].phase;
      get('phase').textContent = earned ? '+' + gain + ' yd' : phase;
      if (!earned) return;
      const total = outcomes[look].gains.slice(0,i+1).reduce((a,b) => a+b,0);
      updateScore(panels[look], total, i === 2);
      const bonus = Number((gain - call.baseline[look]).toFixed(1));
      const line = get('commentary');
      line.classList.toggle('bonus', bonus > 0);
      line.textContent = bonus > 0
        ? (call.name === 'Y Cross' ? 'Defense stretched!' : 'Good setup!') + ' ' + call.name + ' gained ' + gain + ' yd, including a ' + bonus + '-yard bonus.'
        : call.name + ' gained ' + gain + ' yards. ' + (i === 2 && look === 0 ? 'Same plays, next defense.' : panels[look].lastChild.textContent + '.');
      if (!reduced.matches) window.puzzlePresentation?.impact(phase.startsWith('CATCH') ? 'CATCH' : 'RUN');
    }
    function tick(now) {
      if (active !== session || paused || document.hidden || reduced.matches) return;
      if (last !== undefined) elapsed += Math.max(0,now-last);
      last = now;
      paint(Math.min(40,Math.max(0,Math.floor((elapsed - 120)/30))));
      if (elapsed >= (get('commentary').classList.contains('bonus') ? 2570 : 2000)) advance();
      else session.frame = requestAnimationFrame(tick);
    }
    function start() {
      cancelAnimationFrame(session.frame);
      last = drawn = undefined;
      elapsed = 0;
      const look = Math.floor(turn/3), i = turn%3;
      panels.forEach((panel,j) => panel.classList.toggle('active',look === j));
      title.textContent = 'Against ' + puzzle.looks[look].name;
      get('play-name').textContent = (i+1) + '/3 · ' + calls[i].name;
      get('commentary').classList.remove('bonus');
      get('commentary').textContent = turn === 0 ? 'Your team wears white. Follow the gold line.' :
        turn === 3 ? 'Now run the same three plays against ' + puzzle.looks[1].name + '.' : calls[i].read;
      next.textContent = turn === 5 ? 'Results →' : turn === 2 ? 'Next defense →' : 'Next play →';
      if (reduced.matches || paused) { paint(40); return; }
      window.puzzlePresentation?.snap();
      paint(0);
      session.frame = requestAnimationFrame(tick);
    }
    function advance() {
      if (drawn !== 40) paint(40);
      if (++turn === 6) end();
      else start();
    }
    function resumeClock() {
      cancelAnimationFrame(session.frame);
      last = undefined;
      if (!paused && !document.hidden && !reduced.matches) session.frame = requestAnimationFrame(tick);
    }
    session.visibility = () => { if (clips) resumeClock(); };
    session.motion = () => {
      pause.hidden = reduced.matches;
      if (clips && reduced.matches) { cancelAnimationFrame(session.frame); paint(40); }
      else if (clips) resumeClock();
    };
    next.onclick = advance;
    pause.onclick = () => {
      paused = !paused;
      pause.textContent = paused ? 'Resume' : 'Pause';
      if (!paused && drawn === 40) elapsed = 1320;
      resumeClock();
    };
    session.timeout = setTimeout(end, 6000);
    load(puzzle.system).then(data => {
      if (session !== active) return;
      clearTimeout(session.timeout);
      loaded = data;
      clips = puzzle.looks.flatMap((look,j) => calls.map((call,i) =>
        data?.[0]?.clips?.[[puzzle.system,look.id,call.id,outcomes[j].gains[i]].join('/')]));
      if (!ctx || clips.some(clip => clip?.length !== 41)) return end();
      get('field').hidden = false;
      pause.disabled = next.disabled = false;
      start();
    });
  }
  document.addEventListener('visibilitychange', () => active?.visibility());
  reduced.addEventListener('change', () => active?.motion());
  window.puzzleFilm = { show, stop, preload: load };
})();
