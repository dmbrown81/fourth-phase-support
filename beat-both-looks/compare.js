'use strict';

// Compare only committed tries. A first-try win can safely reveal a real missed
// ordering. On an unfinished first try, compare the two looks without spoilers.
(() => {
  const get = id => document.getElementById(id);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const slider = get('compare-time'), play = get('compare-play');
  const panels = [...get('comparison').querySelectorAll('article')];
  let current;

  function pause() {
    if (!current) return;
    cancelAnimationFrame(current.frame);
    current.frame = null;
    play.textContent = +slider.value === 40 ? 'Replay' : 'Play';
  }
  function stop() {
    pause();
    clearTimeout(current?.timer);
    current = null;
  }
  function paint(step) {
    const { data, clips } = current;
    if (!clips) return;
    slider.value = step;
    slider.setAttribute('aria-valuetext', Math.round(step * 2.5) + '% of play');
    clips.forEach((clip,i) => window.puzzleFilm.draw(panels[i].querySelector('canvas').getContext('2d'), data, clip, step));
  }
  function run() {
    if (!current?.clips) return;
    pause();
    const from = +slider.value === 40 ? 0 : +slider.value;
    paint(from);
    let started;
    function tick(now) {
      started ??= now;
      const step = Math.min(40, from + Math.floor((now-started)/48));
      paint(step);
      if (step === 40) pause();
      else current.frame = requestAnimationFrame(tick);
    }
    play.textContent = 'Pause';
    current.frame = requestAnimationFrame(tick);
  }
  play.onclick = () => current?.frame != null ? pause() : run();
  slider.oninput = () => { pause(); paint(+slider.value); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  reduced.addEventListener('change', () => { if (current && reduced.matches) { pause(); paint(40); } });

  function alternate(board, win) {
    const ids = win.split(',');
    return Object.keys(board.results).filter(k => k.split(',').every(id => ids.includes(id))
      && board.results[k].some(o => !o.cleared))
      .sort((a,b) => distance(a) - distance(b))[0];
    function distance(k) {
      return k.split(',').reduce((d,id,i) => d + Math.abs(i-ids.indexOf(id)), 0);
    }
  }
  function choice(text, pressed, fn) {
    const btn = button(text,'secondary',fn);
    btn.setAttribute('aria-pressed', String(pressed));
    return btn;
  }
  function show(board, tries, won) {
    stop();
    const latest = tries.at(-1);
    const session = current = {};
    const dual = tries.length === 1 && !won;
    const after = latest.split(',');
    const name = id => board.hand.find(c => c.id === id).name;
    let keys, ids, look, selected;
    const options = get('compare-options'), note = get('film-status'), pairs = get('compare-tries');
    const labels = tries.length === 1 ? ['Other order', 'Your win'] : ['', 'Try ' + tries.length];
    const result = side => board.results[keys[side]][dual ? side : look];
    // Follow the same call as it moves. If a card was traded, pair the outgoing
    // card with its replacement rather than comparing two unrelated slots.
    function slots(id) {
      return [ids[0].includes(id) ? ids[0].indexOf(id) : ids[0].findIndex(c => !after.includes(c)), after.indexOf(id)];
    }
    function choosePair(index) {
      keys = [dual ? latest : tries[index] ?? alternate(board,latest),latest];
      ids = keys.map(k => k.split(','));
      if (index >= 0) labels[0] = 'Try ' + (index+1);
      const impact = board.looks.map((_,j) => Math.abs(board.results[keys[1]][j].score - board.results[keys[0]][j].score));
      look = impact.indexOf(Math.max(...impact));
      for (const [i,btn] of [...pairs.children].entries()) btn.setAttribute('aria-pressed',String(i === index));
      selectLook(look);
    }
    function selectLook(j) {
      look = j;
      for (const [i,btn] of [...options.children].entries()) btn.setAttribute('aria-pressed',String(i === j));
      const diffs = after.map(id => {
        const [a,b] = slots(id);
        return Math.abs(result(1).gains[b] - result(0).gains[a]);
      });
      const best = diffs.some(Boolean) ? diffs.indexOf(Math.max(...diffs))
        : Math.max(0, after.findIndex((id,i) => id !== ids[0][i]));
      select(after[best]);
    }
    function select(id) {
      selected = id;
      const pos = slots(id);
      const values = pos.map((slot,i) => result(i).gains[slot]);
      const delta = Number(number(values[1] - values[0]));
      const same = ids[0][pos[0]] === id;
      const subject = same ? name(id) : name(ids[0][pos[0]]) + ' → ' + name(id);
      const verb = delta === 0 ? 'Same gain' : number(Math.abs(delta)) + (Math.abs(delta) === 1 ? ' yard' : ' yards') + (delta > 0 ? ' more' : ' less');
      const scoreChange = Number(number(result(1).score - result(0).score));
      get('change').textContent = subject + ' · ' + verb + (dual ? ' against ' + board.looks[1].name : '') +
        ' · ' + (scoreChange === 0 ? 'Same total' : yardLabel(scoreChange) + ' overall');
      panels.forEach((panel,i) => {
        const o = result(i), slot = pos[i], event = o.events?.[slot];
        panel.querySelector('strong').textContent = dual ? board.looks[i].name : labels[i];
        panel.querySelector('.compare-heading span').classList.toggle('cleared', o.cleared);
        panel.querySelector('.compare-heading span').textContent = o.score + ' / ' + board.target + ' yd' + (o.cleared ? ' ✓' : '');
        panel.querySelector('.compare-order').replaceChildren(...ids[i].map((c,k) => {
          const part = element('span', (k+1) + ' ' + name(c));
          if (slot === k) part.className = 'focus-call';
          return part;
        }));
        const line = panel.querySelector('.call-result');
        line.textContent = name(ids[i][slot]) + ' · ' + (event ? eventName(event) + ' · ' : '') + yardLabel(o.gains[slot]);
        line.classList.toggle('stopped', o.gains[slot] <= 0);
      });
      for (const [i,btn] of [...get('follow').children].entries()) btn.setAttribute('aria-pressed', String(after[i] === id));
      loadPair();
    }
    function loadPair() {
      pause();
      if (!session.data) return;
      const clips = slots(selected).map((slot,i) =>
        window.puzzleFilm.getClip(session.data,board,keys[i],dual ? i : look,slot));
      if (clips.some(clip => clip?.length !== 41) || panels.some(p => !p.querySelector('canvas').getContext('2d'))) return unavailable();
      session.clips = clips;
      get('comparison').classList.remove('no-film');
      note.textContent = '';
      play.disabled = slider.disabled = false;
      paint(40);
      play.textContent = 'Replay';
      if (!reduced.matches && !document.hidden) run();
    }
    function unavailable() {
      if (current !== session) return;
      session.clips = null;
      get('comparison').classList.add('no-film');
      note.textContent = 'Film unavailable. Both results are shown above.';
    }
    options.hidden = dual;
    options.replaceChildren(...board.looks.map((l,i) => choice(l.name,false,() => selectLook(i))));
    pairs.hidden = tries.length < 3;
    pairs.replaceChildren(...tries.slice(0,-1).map((k,i) => choice('Try ' + (i+1) + ' vs ' + tries.length, false,() => choosePair(i))));
    get('follow').replaceChildren(...after.map(id => choice(name(id),false,() => select(id))));
    get('comparison-title').textContent = dual ? 'Compare defenses' : 'Compare plays';
    note.textContent = 'Loading film…';
    get('comparison').classList.add('no-film');
    play.disabled = slider.disabled = true;
    choosePair(tries.length - 2);
    if (!window.puzzleFilm) return unavailable();
    session.timer = setTimeout(unavailable, 6000);
    window.puzzleFilm.preload(board.system).then(data => {
      if (current !== session) return;
      clearTimeout(session.timer);
      if (!data) return unavailable();
      session.data = data;
      loadPair();
    });
  }
  window.puzzleCompare = { show, stop };
})();
