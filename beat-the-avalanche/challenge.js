'use strict';

const board = window.FOURTH_PHASE_BOARD;
const byId = id => document.getElementById(id);
const arena = document.querySelector('.arena');
const slots = byId('slots');
const cards = byId('cards');
const snap = byId('snap');
const play = byId('play');
const result = byId('result');
const title = byId('result-title');
const shareStatus = byId('share-status');
const football = document.querySelector('.football');
const order = [];
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
let settled = null;
byId('target').textContent = number.format(board.target);

function span(className, text) {
  const element = document.createElement('span');
  element.className = className;
  element.textContent = text;
  return element;
}

const slotButtons = Array.from({ length: 3 }, (_, index) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'slot';
  const label = span('slot-text', '');
  const remove = span('slot-x', '×');
  remove.setAttribute('aria-hidden', 'true');
  button.append(span('slot-number', String(index + 1)), label, remove);
  button.addEventListener('click', () => {
    const [id] = order.splice(index, 1);
    drawBoard();
    cardButtons.get(id)?.button.focus();
  });
  slots.append(button);
  return { button, label, remove };
});

const cardButtons = new Map(board.hand.map(card => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'card';
  button.dataset.type = card.type;
  const selection = span('card-order', '');
  selection.setAttribute('aria-hidden', 'true');
  button.append(span('card-type', card.type), span('card-name', card.name), span('card-read', card.read), selection);
  button.addEventListener('click', () => {
    const index = order.indexOf(card.id);
    if (index >= 0) order.splice(index, 1);
    else if (order.length < slotButtons.length) order.push(card.id);
    drawBoard();
  });
  cards.append(button);
  return [card.id, { button, selection }];
}));

function drawBoard() {
  slotButtons.forEach(({ button, label, remove }, index) => {
    const card = board.hand.find(candidate => candidate.id === order[index]);
    button.classList.toggle('filled', Boolean(card));
    button.disabled = !card;
    label.textContent = card?.name ?? 'Open';
    remove.hidden = !card;
    button.setAttribute('aria-label', card ? `Remove ${card.name} from slot ${index + 1}` : `Slot ${index + 1} open`);
  });
  for (const [id, { button, selection }] of cardButtons) {
    const index = order.indexOf(id);
    button.setAttribute('aria-pressed', String(index >= 0));
    button.disabled = index < 0 && order.length === slotButtons.length;
    selection.textContent = index < 0 ? '' : String(index + 1);
  }
  byId('progress').textContent = `${order.length} / ${slotButtons.length} selected`;
  snap.disabled = order.length !== slotButtons.length;
}

function receiptRow(call, index) {
  const row = document.createElement('li');
  const label = span('receipt-name', `${index + 1}. ${call.name}`);
  if (call.blitzBonus) {
    const reason = document.createElement('small');
    reason.textContent = 'Blitz bonus';
    label.append(reason);
  }
  const yards = document.createElement('b');
  yards.textContent = `${call.yards >= 0 ? '+' : '−'}${number.format(Math.abs(call.yards))} yd`;
  row.append(label, yards);
  return row;
}

async function showResult() {
  const outcome = board.results[order.join(',')];
  if (!outcome || !result.hidden) return;
  const blitz = outcome.shell === 'BLITZ';
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const receipt = byId('receipt');
  const resultScore = byId('result-score');
  const resultContext = byId('result-context');
  const resultControls = [document.querySelector('.result-actions'), document.querySelector('.store')];
  arena.classList.add('settled');
  byId('scout-label').textContent = 'DEFENSE REVEALED';
  byId('scout-text').textContent = blitz ? 'Six-man blitz. The Avalanche brought pressure.' : 'Base defense. The Avalanche held back.';
  title.textContent = 'Series in progress';
  resultScore.textContent = '';
  resultContext.textContent = '';
  receipt.replaceChildren();
  resultControls.forEach(element => { element.hidden = true; });
  play.hidden = true;
  result.hidden = false;
  title.focus({ preventScroll: true });

  let yardsGained = 0;
  for (const [index, call] of outcome.calls.entries()) {
    if (!reducedMotion) await new Promise(resolve => setTimeout(resolve, 250));
    receipt.append(receiptRow(call, index));
    yardsGained += call.yards;
    football.style.setProperty('--ball', `${Math.max(2, Math.min(93, 22 + yardsGained))}%`);
  }

  settled = outcome;
  title.textContent = outcome.cleared ? 'Drive won' : 'Drive stopped';
  resultScore.textContent = `${number.format(outcome.points)} / ${number.format(board.target)} pts`;
  resultContext.textContent = outcome.cleared
    ? `${number.format(outcome.yards)} yards. ${number.format(outcome.margin)} points over the target.`
    : `${number.format(outcome.yards)} yards. ${number.format(Math.abs(outcome.margin))} points short.`;
  resultControls.forEach(element => { element.hidden = false; });
}

snap.addEventListener('click', showResult);
byId('retry').addEventListener('click', () => {
  order.length = 0;
  settled = null;
  shareStatus.textContent = '';
  result.hidden = true;
  play.hidden = false;
  arena.classList.remove('settled');
  football.style.removeProperty('--ball');
  byId('scout-label').textContent = 'SCOUTING REPORT';
  byId('scout-text').textContent = 'They bring six often. Call three plays before they show their hand.';
  drawBoard();
  cardButtons.values().next().value.button.focus({ preventScroll: true });
});

byId('share').addEventListener('click', async () => {
  if (!settled) return;
  const url = new URL(location.href);
  url.search = '';
  url.hash = board.id;
  const score = `${number.format(settled.points)}/${number.format(board.target)}`;
  const text = `Fourth Phase · The Avalanche · ${score} pts. Beat my drive.`;
  if (url.protocol === 'file:') {
    shareStatus.textContent = `${text} A hosted link will be available when the pilot goes live.`;
    return;
  }

  if (navigator.share) {
    try {
      await navigator.share({ title: 'Beat the Avalanche', text, url: url.href });
      return;
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url.href}`);
    shareStatus.textContent = 'Challenge link copied.';
  } catch {
    const link = document.createElement('a');
    link.href = url.href;
    link.textContent = url.href;
    shareStatus.replaceChildren(document.createTextNode('Copy this challenge link: '), link);
  }
});

drawBoard();
