'use strict';

const puzzles = window.FOURTH_PHASE_BOARDS;
const byId = id => document.getElementById(id);
const maxTries = 3;
const search = new URLSearchParams(location.search);
const source = search.get('source');
const prefix = 'fourth-phase:private-puzzle:';
const cache = new Map();
const number = value => String(Number(value.toFixed(1)));
const eventName = kind => ({ STUFF: 'Stuffed', INCOMPLETE: 'Incomplete', SACK: 'Sack',
  TACKLE_FOR_LOSS: 'Tackled for loss', WRAP: 'Wrapped up', CONTESTED_CATCH: 'Contested catch' })[kind];
const yardLabel = n => n === 0 ? 'No gain' : (n > 0 ? '+' : '−') + number(Math.abs(n)) + ' yd';
const card = id => board.hand.find(c => c.id === id);
const solved = key => board.results[key]?.every(look => look.cleared) ?? false;
const finished = () => tested.length === maxTries || solved(tested.at(-1));
const find = id => puzzles.find(puzzle => puzzle.id === id);
const wins = () => Object.keys(board.results).filter(solved);
const today = () => new Date().toISOString().slice(0, 10);
let board, day, tested, order, selectedSlot, storageKey;
let cards, slots;

function read(key, fallback) {
  if (cache.has(key)) return cache.get(key);
  try { return JSON.parse(localStorage.getItem(prefix + key)) ?? fallback; }
  catch { return fallback; }
}
function save(key, value) {
  cache.set(key, value);
  try { localStorage.setItem(prefix + key, JSON.stringify(value)); }
  catch { /* Private browsing still supports a full session. */ }
}
function element(tag, text, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = text;
  return node;
}
function button(text, className, handler) {
  const node = element('button', text, className);
  node.type = 'button';
  node.addEventListener('click', handler);
  return node;
}
function showScreen(name, focus) {
  for (const section of ['planning', 'film', 'report', 'comparison']) byId(section).hidden = section !== name;
  byId('mode-actions').hidden = name === 'comparison' || name === 'film' || (!day && !read('unlocked', false));
  byId('switch-mode').textContent = day ? 'Return to practice' : 'Play today’s challenge';
  if (focus) {
    byId(focus).focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

if (source === 'x' || source === 'tiktok') {
  const campaign = source + '-bio-puzzle';
  byId('store-iphone').href = 'https://apps.apple.com/app/id6819810111?pt=129571685&ct=' + campaign + '&mt=8';
  const referrer = new URLSearchParams({ utm_source: source, utm_campaign: campaign });
  byId('store-android').href = 'https://play.google.com/store/apps/details?id=com.dominicbrown.fourthphase&referrer=' + encodeURIComponent(referrer);
}

// Only challenge selection depends on the UTC day. All scoring is fixed at build time.
function dailyPuzzle(date) {
  const n = Date.parse(date + 'T00:00:00Z') / 86400000;
  return puzzles[1 + (n * 7) % (puzzles.length - 1)];
}
function nextPuzzle() {
  const pool = puzzles.slice(1);
  const saved = read('remaining', []);
  let bag = pool.filter(p => Array.isArray(saved) && saved.includes(p.id));
  if (!bag.length) bag = pool.slice();
  // Reserve enough different opponents to avoid a repeat at the end of a cycle.
  const eligible = bag.filter(p => p.system !== board.system && p.id !== read('practice', null));
  const balanced = eligible.filter(p => bag.every(other =>
    bag.filter(b => b !== p && b.system === other.system).length <= Math.ceil((bag.length - 1) / 2)));
  const options = balanced.length ? balanced : eligible.length ? eligible : bag.filter(p => p !== board && p.id !== read('practice', null));
  // After the guided pass combo, let new players see a run defense immediately.
  // This still draws from the same without-replacement practice bag.
  const second = board === puzzles[0] && !day && Array.isArray(saved) && !saved.length && options.find(p => p.id === 'heavy-traffic');
  const next = second || options[Math.floor(Math.random() * options.length)] ||
    pool.find(p => p.system !== board.system && p.id !== read('practice', null));
  save('remaining', bag.filter(p => p !== next).map(p => p.id));
  openPuzzle(next, '', true);
}
function openPuzzle(puzzle, date = '', fresh = false, initial = false) {
  window.puzzleFilm?.stop();
  board = puzzle;
  day = date;
  const previousKey = day ? 'daily:' + day + ':' + board.id : board.id;
  storageKey = board.previous ? 'defense2:' + previousKey : previousKey;
  const past = board.previous && read(previousKey, []);
  const historyPanel = byId('history');
  historyPanel.hidden = !(Array.isArray(past) && past.length && past.length <= maxTries &&
    past.every(key => typeof key === 'string' && Object.hasOwn(board.previous.scores, key)));
  if (!historyPanel.hidden) {
    historyPanel.querySelector('div').replaceChildren(...past.map((key, i) => {
      const label = key.split(',').map(id => card(id).name).join(' → ');
      return element('p', 'Try ' + (i+1) + ' · ' + label + ' · ' +
        board.previous.scores[key].join(' / ') + ' yd · Target ' + board.previous.target);
    }));
  }
  if (!day) save('practice', board.id);
  if (fresh && !day) save(storageKey, []);
  const stored = read(storageKey, []);
  tested = Array.isArray(stored) && stored.length <= maxTries && new Set(stored).size === stored.length &&
    stored.every((k,i) => typeof k === 'string' && Object.hasOwn(board.results,k) && (i === stored.length-1 || !solved(k)))
    ? stored.slice() : [];
  order = tested.at(-1)?.split(',') ?? [];
  selectedSlot = null;
  if (!initial) {
    const url = new URL(location.href);
    url.searchParams.delete('daily');
    url.searchParams.delete('puzzle');
    if (day) url.searchParams.set('daily', day);
    else if (board !== puzzles[0]) url.searchParams.set('puzzle', board.id);
    history.replaceState(null, '', url);
  }
  if (fresh || !tested.length) window.puzzlePresentation?.nextGame();
  byId('match-label').textContent = (day ? 'DAILY ' + day.slice(5).replace('-', '/') + ' · ' : board === puzzles[0] ? 'FIRST GAME · ' : 'PRACTICE · ') + board.opponent;
  byId('target').textContent = board.target;
  byId('goal').textContent = board.target + ' yards against each defense';
  byId('crest').src = 'assets/' + board.system + '.png';
  byId('looks').replaceChildren(...board.looks.map(look => {
    const box = element('div', '', 'look');
    box.append(element('strong', look.name), element('p', look.clue));
    return box;
  }));
  byId('pressure').hidden = day !== '' || board !== puzzles[0];
  makeHand();
  if (tested.length) report(!initial);
  else plan(!initial);
}
function makeHand() {
  slots = [0,1,2].map(i => {
    const slot = button('', 'slot', () => {
      if (selectedSlot === null) selectedSlot = i;
      else {
        [order[selectedSlot], order[i]] = [order[i], order[selectedSlot]];
        selectedSlot = null;
      }
      renderOrder();
    });
    slot.append(element('span', i+1, 'slot-number'), element('span', '', 'slot-text'));
    return slot;
  });
  byId('slots').replaceChildren(...slots);
  cards = board.hand.map(c => {
    const tile = button('', 'card', () => {
      window.puzzleFilm?.preload(board.system);
      const i = order.indexOf(c.id);
      if (i >= 0) order.splice(i, 1);
      else if (selectedSlot !== null) order[selectedSlot] = c.id;
      else if (order.length < 3) order.push(c.id);
      selectedSlot = null;
      renderOrder();
    });
    tile.dataset.type = c.type;
    tile.append(element('span', c.type, 'card-type'), element('span', c.name, 'card-name'),
      element('span', board === puzzles[0] && c.name === 'Y Cross' ? 'Gain 4 extra yards after Curl Flat.' : c.read, 'card-read'), element('span', '', 'card-order'));
    return tile;
  });
  byId('cards').replaceChildren(...cards);
}
function plan(focus) {
  byId('back-result').hidden = !tested.length;
  renderOrder();
  showScreen('planning', focus ? 'challenge-title' : null);
}
function renderOrder() {
  slots.forEach((slot, i) => {
    const label = card(order[i])?.name ?? 'Open';
    slot.disabled = !order[i];
    slot.classList.toggle('filled', !slot.disabled);
    slot.setAttribute('aria-pressed', String(selectedSlot === i));
    slot.setAttribute('aria-label', 'Play ' + (i+1) + ', ' + label);
    slot.lastChild.textContent = label;
  });
  cards.forEach((tile,i) => {
    const position = order.indexOf(board.hand[i].id);
    tile.setAttribute('aria-pressed', String(position !== -1));
    tile.disabled = position === -1 && selectedSlot === null && order.length === 3;
    tile.lastChild.textContent = position === -1 ? '' : position+1;
  });
  const repeated = tested.includes(order.join(','));
  const complete = order.length === 3;
  byId('snap').disabled = !complete || repeated || finished();
  byId('snap').textContent = repeated ? 'Change your order' : complete ? 'Run all 3 plays' : 'Pick ' + (3-order.length) + (order.length === 2 ? ' more play' : order.length ? ' more plays' : ' plays');
  byId('progress').textContent = 'Try ' + (tested.length+1) + ' of 3';
  byId('edit-help').hidden = !complete;
  const tip = byId('order-tip');
  const ids = order.join(',');
  const combo = order.length && Object.keys(board.results).find(k => k === ids || k.startsWith(ids + ','));
  const linked = combo && order.findIndex((id,i) => board.results[combo].some((outcome,j) => outcome.gains[i] > card(id).baseline[j]));
  const active = !!combo && linked >= 0 && !repeated && selectedSlot === null;
  tip.classList.toggle('bonus', active);
  if (selectedSlot !== null) tip.textContent = 'Tap another slot to swap, or an unused card to replace this play.';
  else if (repeated) tip.textContent = coaching(order.join(','));
  else if (active) tip.textContent = bonusLine(board.results[combo], order, linked);
  else if (!order.length) tip.textContent = board === puzzles[0] ? 'Tap cards in order. One play can set up the next.' : 'Tap cards in order. Look for plays that work together.';
  else if (complete) tip.textContent = 'Ready. This order will face both defenses.';
  else tip.textContent = card(order.at(-1)).name + ' is in. Choose your ' + (order.length === 1 ? 'second' : 'last') + ' play.';
}
function bonusLine(outcomes, ids, i) {
  const c = card(ids[i]);
  const diffs = outcomes.map((o,j) => Number(number(o.gains[i] - c.baseline[j])));
  const escaped = outcomes.findIndex((o,j) => c.baseline[j] <= 0 && o.gains[i] > 0);
  if (escaped >= 0) return c.name + ' gets through against ' + board.looks[escaped].name + ' for ' + outcomes[escaped].gains[i] + ' yards.';
  const amount = diffs[0] === diffs[1] ? '+' + diffs[0] + ' yards' : 'extra yards';
  return (c.name === 'Y Cross' ? 'Defense stretched! ' : 'Good setup! ') + c.name + ' gets ' + amount + '.';
}
// Compare with the closest engine-verified winning order, prioritizing a
// reorder over a substitution. Never tell the player to drop a useful setup.
function coaching(key) {
  const ids = key.split(',');
  if (solved(key)) {
    const i = ids.findIndex((id,i) => board.results[key].some((o,j) => o.gains[i] > card(id).baseline[j]));
    return i >= 0 ? bonusLine(board.results[key], ids, i) : 'Your three plays gained enough yards against both defenses.';
  }
  const distance = win => win.reduce((sum,id,i) => sum + (ids.includes(id) ? 0 : 5) + Number(ids[i] !== id), 0);
  const best = wins().map(k => k.split(',')).sort((a,b) => distance(a) - distance(b))[0];
  const add = best.find(id => !ids.includes(id));
  const drop = ids.find(id => !best.includes(id));
  const outcomes = board.results[best.join(',')];
  for (const [j, result] of board.results[key].entries()) {
    const i = result.gains.findIndex(g => g <= 0);
    if (i < 0) continue;
    const name = card(ids[i]).name;
    const msg = {
      TACKLE_FOR_LOSS: 'They read the repeat. ' + name + ' lost ' + -result.gains[i] + ' yards.',
      SACK: 'The blitz got home. ' + name + ' lost ' + -result.gains[i] + ' yards.',
      INCOMPLETE: board.looks[j].name + ' broke up ' + name + '.',
      STUFF: board.looks[j].name + ' stopped ' + name + ' at the line.',
    }[result.events?.[i]];
    if (!msg) continue;
    if (add) return msg + ' Try ' + card(add).name + ' instead of ' + card(drop).name + '.';
    const move = best.findIndex((id,k) => ids[k] !== id);
    return msg + ' Try ' + card(best[move]).name + ' in slot ' + (move + 1) + '.';
  }
  const boosted = best.findIndex((id,i) => outcomes.some((o,j) => o.gains[i] > card(id).baseline[j]));
  if (add) {
    if (board === puzzles[0]) {
      if (card(add).name === 'Inside Zone') return 'The middle is open against Light Box. Try Inside Zone in place of RPO Glance.';
      if (card(add).name === 'Curl Flat') return 'Y Cross needs space. Try Curl Flat first to pull defenders toward the sideline.';
      return 'Curl Flat opens the middle. Follow it with Y Cross to gain 4 extra yards.';
    }
    return 'Try ' + card(add).name + ' in place of ' + card(drop).name + '. ' + card(add).read;
  }
  if (boosted >= 0) {
    const move = card(best[boosted]);
    if (move.name === 'Y Cross') {
      const wide = best.slice(0,boosted).find(id => ['Curl Flat','Stretch'].includes(card(id).name));
      if (wide) return 'You have the right three. Call ' + card(wide).name + ' before Y Cross to open the middle' + (board === puzzles[0] ? ' for 4 more yards.' : '.');
    }
    if (move.name === 'Zone Toss') return 'You have the right three. Save Zone Toss for last so the first two plays draw defenders inside.';
  }
  const pos = best.findIndex((id,i) => ids[i] !== id);
  return 'Keep these three plays. Try moving ' + card(best[pos]).name + ' into slot ' + (pos + 1) + '.';
}
function scoreboards(container, outcomes) {
  container.replaceChildren(...board.looks.map((look,j) => {
    const score = element('div', '', 'score');
    const o = outcomes?.[j];
    score.append(element('strong', look.name), element('span', '', 'tally'), element('span', '', 'meter'), element('span', '', 'balance'));
    score.children[2].append(element('i',''));
    updateScore(score, o?.score ?? 0, !!o);
    return score;
  }));
}
function updateScore(score, yards, settled) {
  const total = Number(number(yards));
  const cleared = total >= board.target;
  score.classList.toggle('clear', cleared);
  score.children[1].textContent = total + ' / ' + board.target + ' yd';
  score.children[2].firstChild.style.width = Math.max(0, Math.min(100, total / board.target * 100)) + '%';
  score.lastChild.textContent = cleared ? '✓ Cleared' : number(board.target - total) + (settled ? ' yd short' : ' yd to go');
}
function attemptRow(key, index) {
  const ids = key.split(',');
  const outcomes = board.results[key];
  const row = document.createElement('details');
  row.className = 'attempt';
  row.open = index === tested.length - 1;
  row.append(element('summary','Try ' + (index + 1) + ' · ' + outcomes.map(o => o.score + ' yd').join(' / ')));
  const table = document.createElement('table');
  const head = table.createTHead().insertRow();
  for (const name of ['Play', ...board.looks.map(l => l.name)]) head.append(element('th',name));
  const body = table.createTBody();
  ids.forEach((id,i) => {
    const tr = body.insertRow();
    tr.append(element('th', card(id).name));
    outcomes.forEach((o,j) => {
      const td = tr.insertCell();
      const event = o.events?.[i];
      td.textContent = o.gains[i] === 0 ? 'No gain' : number(o.gains[i]);
      if (event) td.append(element('small', eventName(event), 'event'));
      const extra = o.gains[i] - card(id).baseline[j];
      if (extra > 0 && card(id).baseline[j] > 0) td.append(element('small',' incl. +' + number(extra)));
    });
  });
  row.append(table,button('Watch this try', 'watch secondary', () => replay(key, index, false)));
  return row;
}
function report(focus = true) {
  const done = finished();
  const key = tested.at(-1);
  const won = solved(key);
  if (done) save('unlocked', true);
  byId('celebration').hidden = !won;
  const highlight = byId('highlight');
  highlight.hidden = !board.results[key].some(o => o.cleared);
  if (!highlight.hidden) {
    const [a,b] = board.results[key];
    const gains = a.gains.map((n,i) => n + b.gains[i]);
    const best = gains.indexOf(Math.max(...gains));
    highlight.src = 'assets/' + (board.results[key][0].actions[best] === 'RUN' ? 'run' : 'pass') + '.png';
  }
  byId('result-label').textContent = (day ? 'DAILY · ' + day : board.opponent) + ' · TRY ' + tested.length + ' OF 3';
  const missed = board.results[key].filter(o => !o.cleared);
  const close = missed.length === 1 && board.target - missed[0].score <= 2;
  byId('outcome').textContent = won ? 'You beat both looks!' : done ? 'Out of tries' : close ? 'So close!' : missed.length === 1 ? 'One defense down' : 'Try a new approach';
  scoreboards(byId('final-scores'), board.results[key]);
  if (tested.length > 1) {
    const prior = board.results[tested.at(-2)];
    [...byId('final-scores').children].forEach((panel, j) => {
      const delta = Number(number(board.results[key][j].score - prior[j].score));
      const label = delta === 0 ? 'Same' : yardLabel(delta);
      panel.append(element('span', label + ' vs try ' + (tested.length-1), 'delta' + (delta < 0 ? ' stopped' : '')));
    });
  }
  byId('coach').textContent = coaching(key);
  byId('edit-order').hidden = done;
  byId('edit-order').textContent = 'Change my plays · ' + (3-tested.length) + (tested.length === 2 ? ' try left' : ' tries left');
  byId('another').hidden = !done;
  byId('another').textContent = board === puzzles[0] && !day && !read('remaining', null)
    ? 'Next puzzle · Loaded Box' : 'Play another puzzle';
  byId('daily').hidden = !done || !!day;
  byId('solution').hidden = !done || won;
  byId('solution').open = false;
  byId('solution').querySelector('p').textContent = done && !won ? wins()[0].split(',').map(id => card(id).name).join(' → ') : '';
  byId('attempts').replaceChildren(...tested.map(attemptRow).reverse());
  byId('full-game').hidden = byId('finish').hidden = !done;
  byId('compare-open').textContent = tested.length > 1 ? 'Compare tries ' + (tested.length-1) + ' and ' + tested.length + ' →'
    : won ? 'See what made it work →' : 'Compare both defenses →';
  byId('compare-open').hidden = !window.puzzleCompare;
  byId('reset').hidden = !!day;
  byId('copy-status').textContent = '';
  byId('share-result').hidden = true;
  showScreen('report', focus ? 'outcome' : null);
  if (done && !day) byId('mode-actions').hidden = true;
}
function replay(key, index, fresh) {
  const end = () => {
    if (fresh) window.puzzlePresentation?.result(solved(key),finished());
    report();
  };
  if (!window.puzzleFilm || (fresh && matchMedia('(prefers-reduced-motion: reduce)').matches)) return end();
  scoreboards(byId('live-scores'));
  showScreen('film','film-title');
  window.puzzleFilm.show(board, key, index, updateScore, end);
}
byId('snap').addEventListener('click', () => {
  const key = order.join(',');
  if (finished() || tested.includes(key) || !Object.hasOwn(board.results,key) || byId('planning').hidden) return;
  tested.push(key);
  save(storageKey, tested.slice());
  selectedSlot = null;
  replay(key, tested.length - 1, true);
});
byId('edit-order').addEventListener('click', () => {
  plan(false);
  byId('play-title').tabIndex = -1;
  byId('play-title').focus({ preventScroll: true });
  byId('call-panel').scrollIntoView({ block: 'start' });
});
byId('back-result').addEventListener('click', () => report());
byId('pressure').addEventListener('click', () => openPuzzle(find('heavy-traffic')));
byId('compare-open').addEventListener('click', () => {
  showScreen('comparison', 'comparison-title');
  window.puzzleCompare.show(board, tested, solved(tested.at(-1)));
});
byId('back-report').addEventListener('click', () => {
  window.puzzleCompare.stop();
  showScreen('report');
  if (finished() && !day) byId('mode-actions').hidden = true;
  byId('compare-open').focus({ preventScroll: true });
  byId('compare-open').scrollIntoView({ block: 'nearest' });
});
byId('another').addEventListener('click', () => { if (finished()) nextPuzzle(); });
byId('reset').addEventListener('click', () => { if (!day) openPuzzle(board, '', true); });
function openDaily() {
  const date = today();
  openPuzzle(dailyPuzzle(date), date);
}
byId('daily').addEventListener('click', openDaily);
byId('switch-mode').addEventListener('click', () => {
  if (day) openPuzzle(find(read('practice', '')) ?? puzzles[0]);
  else openDaily();
});
byId('copy').addEventListener('click', async () => {
  const url = new URL(location.pathname, location.origin);
  url.searchParams.set(day ? 'daily' : 'puzzle', day || board.id);
  const text = ['Fourth Phase · Beat Both Looks', day ? 'Daily · ' + day : board.opponent,
    (solved(tested.at(-1)) ? 'Solved in ' : 'Unsolved in ') + tested.length + '/3',
    ...tested.map((key,i) => 'Try ' + (i+1) + ' · ' + board.results[key].filter(o => o.cleared).length + '/2 defenses'),
    url.href].join('\n');
  try {
    await navigator.clipboard.writeText(text);
    byId('copy-status').textContent = 'Spoiler-free result copied.';
  } catch {
    const box = byId('share-result');
    box.hidden = false;
    box.value = text;
    box.select();
    byId('copy-status').textContent = 'Result selected. Copy it to share.';
  }
});
const date = search.get('daily');
if (date && /^20\d\d-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().startsWith(date) && date <= today()) {
  openPuzzle(dailyPuzzle(date), date, false, true);
} else {
  openPuzzle(find(search.get('puzzle')) ?? find(read('practice','')) ?? puzzles[0], '', false, true);
}
