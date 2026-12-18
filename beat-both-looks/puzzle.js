'use strict';

const board = window.FOURTH_PHASE_PUZZLE;
const maxTries = 3;
const storageKey = `fourth-phase:private-puzzle:${board.id}`;
const byId = id => document.getElementById(id);
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
const source = new URLSearchParams(window.location.search).get('source');
const tested = loadAttempts();
const order = tested.at(-1)?.split(',') ?? [];
let selectedSlot = null;

if (source === 'x' || source === 'tiktok') {
  const campaign = `${source}-bio-puzzle`;
  byId('store-iphone').href = `https://apps.apple.com/app/id6819810111?pt=129571685&ct=${campaign}&mt=8`;
  const referrer = new URLSearchParams({ utm_source: source, utm_campaign: campaign }).toString();
  byId('store-android').href = `https://play.google.com/store/apps/details?id=com.dominicbrown.fourthphase&referrer=${encodeURIComponent(referrer)}`;
}

function loadAttempts() {
  try {
    const entries = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    if (!Array.isArray(entries) || entries.length > maxTries || new Set(entries).size !== entries.length) return [];
    if (!entries.every(key => typeof key === 'string' && Object.hasOwn(board.results, key))) return [];
    if (entries.slice(0, -1).some(key => board.results[key].every(look => look.cleared))) return [];
    return entries;
  } catch {
    return [];
  }
}

function saveAttempts() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(tested));
  } catch {
    // A private browser can block storage and still play the full round.
  }
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = text;
  return node;
}

function attemptSolved(key) {
  return board.results[key]?.every(look => look.cleared) ?? false;
}

function finished() {
  return tested.length >= maxTries || attemptSolved(tested.at(-1));
}

const slotButtons = Array.from({ length: 3 }, (_, index) => {
  const button = element('button', '', 'slot');
  const label = element('span', '', 'slot-text');
  button.type = 'button';
  button.append(element('span', String(index + 1), 'slot-number'), label);
  button.addEventListener('click', () => {
    if (selectedSlot === null) selectedSlot = index;
    else {
      [order[selectedSlot], order[index]] = [order[index], order[selectedSlot]];
      selectedSlot = null;
    }
    renderOrder();
  });
  byId('slots').append(button);
  return { button, label };
});

const cardButtons = new Map(board.hand.map(card => {
  const button = element('button', '', 'card');
  const badge = element('span', '', 'card-order');
  badge.setAttribute('aria-hidden', 'true');
  button.type = 'button';
  button.dataset.type = card.type;
  button.append(element('span', card.type, 'card-type'), element('span', card.name, 'card-name'),
    element('span', card.read, 'card-read'), badge);
  button.addEventListener('click', () => {
    const index = order.indexOf(card.id);
    if (index >= 0) order.splice(index, 1);
    else if (order.length < slotButtons.length) order.push(card.id);
    else if (selectedSlot !== null) order[selectedSlot] = card.id;
    selectedSlot = null;
    renderOrder();
  });
  byId('cards').append(button);
  return [card.id, { button, badge, card }];
}));

function renderOrder() {
  slotButtons.forEach(({ button, label }, index) => {
    const card = cardButtons.get(order[index])?.card;
    button.disabled = !card;
    button.classList.toggle('filled', Boolean(card));
    button.setAttribute('aria-pressed', String(selectedSlot === index));
    button.setAttribute('aria-label', card ? `Slot ${index + 1}: ${card.name}` : `Slot ${index + 1} open`);
    label.textContent = card?.name ?? 'Open';
  });
  for (const [id, { button, badge }] of cardButtons) {
    const slot = order.indexOf(id);
    button.setAttribute('aria-pressed', String(slot !== -1));
    button.disabled = slot === -1 && selectedSlot === null && order.length === slotButtons.length;
    badge.textContent = slot === -1 ? '' : String(slot + 1);
  }

  const complete = order.length === slotButtons.length;
  const repeated = tested.includes(order.join(','));
  const snap = byId('snap');
  snap.disabled = !complete || repeated || finished();
  snap.textContent = repeated ? 'Change your order' : 'Test this order';
  byId('order-tip').hidden = !complete;
  byId('order-tip').textContent = selectedSlot === null
    ? 'Tap two slots to swap. Tap a selected card to remove it.'
    : 'Tap another slot to swap, or an unused card to replace this play.';
  byId('progress').textContent = `${order.length}/3 selected · Try ${Math.min(maxTries, tested.length + 1)} of ${maxTries}`;
}

function missFeedback(outcomes) {
  return outcomes.flatMap((outcome, lookIndex) => {
    if (outcome.cleared) return [];
    const look = board.looks[lookIndex];
    const lowest = Math.min(...outcome.gains);
    const slots = outcome.gains.flatMap((gain, index) => gain === lowest ? [index + 1] : []);
    const weakest = slots.length === 1
      ? `Slot ${slots[0]} gained the fewest yards (${number.format(lowest)}).`
      : `Slots ${slots.join(' and ')} tied for the fewest yards (${number.format(lowest)} each).`;
    const deficit = board.target - outcome.score;
    return [`${look.name} held you ${number.format(deficit)} ${deficit === 1 ? 'point' : 'points'} short. ${weakest} ${look.clue}`];
  });
}

function attemptRow(key, index) {
  const outcomes = board.results[key];
  const calls = key.split(',').map(id => cardButtons.get(id).card.name);
  const row = element('li', '', 'attempt');
  if (outcomes.some(look => look.cleared)) {
    const totals = outcomes[0].gains.map((gain, i) => gain + outcomes[1].gains[i]);
    const best = key.split(',')[totals.indexOf(Math.max(...totals))];
    const pose = element('img', '', 'highlight');
    pose.alt = '';
    pose.src = cardButtons.get(best).card.type === 'Run' ? 'assets/run.png' : 'assets/pass.png';
    row.append(pose);
  }
  const heading = element('h3', `Try ${index + 1}`);
  heading.tabIndex = -1;
  row.append(heading, element('p', calls.join(' → '), 'attempt-order'));
  const scores = element('div', '', 'look-results');
  outcomes.forEach((outcome, lookIndex) => {
    const score = element('div', '', 'look-score');
    score.dataset.cleared = String(outcome.cleared);
    score.append(element('strong', board.looks[lookIndex].name),
      element('span', `${number.format(outcome.score)} / ${board.target} · ${outcome.cleared ? 'Cleared' : 'Short'}`));
    scores.append(score);
  });
  row.append(scores);
  if (window.puzzleFilm) {
    const watch = element('button', 'Watch plays', 'watch secondary');
    watch.type = 'button';
    watch.addEventListener('click', () => window.puzzleFilm.show(row, key));
    row.append(watch);
  }
  const feedback = missFeedback(outcomes);
  for (const line of feedback) row.append(element('p', line, 'attempt-feedback'));
  if (!feedback.length) row.append(element('p', 'The same order cleared both defenses.', 'attempt-feedback'));
  return row;
}

function resultText() {
  const solved = attemptSolved(tested.at(-1));
  const tally = tested.map((key, index) => {
    const clears = board.results[key].filter(look => look.cleared).length;
    return `Try ${index + 1}: ${clears}/2 looks cleared`;
  });
  return [
    'Fourth Phase · Beat Both Looks',
    solved ? `Solved in ${tested.length}/${maxTries}` : `Unsolved in ${maxTries} tries`,
    ...tally,
    `Play the same puzzle: ${document.querySelector('link[rel="canonical"]').href}`,
  ].join('\n');
}

function render() {
  window.puzzleFilm?.stop();
  const done = finished();
  const solved = attemptSolved(tested.at(-1));
  const left = maxTries - tested.length;
  byId('attempts-panel').hidden = !tested.length;
  byId('attempts').replaceChildren(...tested.map(attemptRow));
  byId('tries-left').textContent = done ? 'Puzzle complete' : `${left} ${left === 1 ? 'try' : 'tries'} left`;
  byId('edit-order').hidden = done || !tested.length;
  byId('call-panel').hidden = done;
  byId('finish').hidden = !done;
  byId('celebration').hidden = !solved;
  if (done) {
    byId('outcome').textContent = solved ? 'You beat both looks' : 'The Ceiling held';
    byId('finish-detail').textContent = solved
      ? `You cleared both defenses in ${tested.length} ${tested.length === 1 ? 'try' : 'tries'}.`
      : 'All three tries are used. Your results show which look held on each attempt.';
    byId('share-result').value = resultText();
  }
  renderOrder();
}

byId('snap').addEventListener('click', () => {
  const key = order.join(',');
  if (finished() || !Object.hasOwn(board.results, key) || tested.includes(key)) return;
  tested.push(key);
  selectedSlot = null;
  saveAttempts();
  render();
  const row = byId('attempts').lastElementChild;
  const result = () => window.puzzlePresentation?.result(attemptSolved(key), finished());
  if (window.puzzleFilm) window.puzzleFilm.show(row, key, result);
  else {
    result();
    row.querySelector('h3').focus();
  }
});

byId('edit-order').addEventListener('click', () => {
  window.puzzleFilm?.stop();
  slotButtons[0].button.focus();
});

byId('copy').addEventListener('click', async () => {
  const result = byId('share-result');
  try {
    await navigator.clipboard.writeText(result.value);
    byId('copy-status').textContent = 'Spoiler-free result copied.';
  } catch {
    result.focus();
    result.select();
    byId('copy-status').textContent = 'Result selected. Copy it to share.';
  }
});

byId('reset').addEventListener('click', () => {
  tested.length = 0;
  order.length = 0;
  selectedSlot = null;
  byId('copy-status').textContent = '';
  saveAttempts();
  render();
  window.puzzlePresentation?.nextGame();
  cardButtons.values().next().value.button.focus();
});

// A restored attempt belongs to the existing game. Only new games reshuffle.
if (!tested.length) window.puzzlePresentation?.nextGame();
byId('target').textContent = number.format(board.target);
byId('looks').replaceChildren(...board.looks.map(look => {
  const box = element('div', '', 'look');
  box.append(element('strong', look.name), element('p', look.clue));
  return box;
}));
render();
