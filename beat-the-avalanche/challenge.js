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
const multiplier = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });
const params = new URL(location.href).searchParams;
const [scoreParam, ...otherScores] = params.getAll('score');
const friendScore = params.get('board') === board.id && !otherScores.length
  && Object.values(board.results).some(outcome => String(outcome.points) === scoreParam)
  ? Number(scoreParam)
  : null;
const friendTarget = byId('friend-target');
const friendResult = byId('friend-result');
let settled = null;
byId('target').textContent = number.format(board.target);
byId('instruction-target').textContent = number.format(board.target);
if (friendScore !== null) {
  friendTarget.textContent = `Your friend scored ${number.format(friendScore)} points. Can you beat it?`;
  friendTarget.hidden = false;
}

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
  friendResult.hidden = true;
  byId('score-reason').hidden = true;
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
  if (friendScore !== null) {
    const benchmark = `${number.format(friendScore)} points`;
    friendResult.textContent = outcome.points > friendScore
      ? `You beat your friend's ${benchmark}.`
      : outcome.points === friendScore
        ? `You tied your friend at ${benchmark}.`
        : `Your friend's ${benchmark} still leads.`;
    friendResult.hidden = false;
  }
  const setup = multiplier.format(outcome.setupMultiplier);
  const bigPlay = outcome.bigPlayMultiplier === 1 ? '' : ` × ${multiplier.format(outcome.bigPlayMultiplier)} Big Play`;
  byId('reason-text').textContent = outcome.explanation;
  byId('score-math').textContent = `${number.format(outcome.yards)} yards × ${setup} setup${bigPlay} = ${number.format(outcome.points)} points.`;
  byId('score-reason').hidden = false;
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

function challengeInvite() {
  if (!settled) return null;
  if (location.protocol === 'file:') {
    shareStatus.textContent = 'This is a local preview. Friend links need the hosted build.';
    return null;
  }
  const url = new URL(location.href);
  url.search = new URLSearchParams({ board: board.id, score: String(settled.points) }).toString();
  url.hash = board.id;
  const title = 'Beat the Avalanche';
  const text = `I scored ${number.format(settled.points)} points against The Avalanche in Fourth Phase. Can you beat my drive?`;
  return { title, text, url: url.href };
}

async function copyInvite(invite) {
  try {
    await navigator.clipboard.writeText(invite.url);
    shareStatus.textContent = 'Challenge link copied with your score.';
  } catch {
    const link = document.createElement('a');
    link.href = invite.url;
    link.textContent = invite.url;
    shareStatus.replaceChildren(document.createTextNode('Copy this challenge link: '), link);
  }
}

byId('copy').addEventListener('click', () => {
  const invite = challengeInvite();
  if (invite) void copyInvite(invite);
});

byId('share').addEventListener('click', async () => {
  const invite = challengeInvite();
  if (!invite) return;
  if (navigator.share) {
    try {
      await navigator.share(invite);
      return;
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  await copyInvite(invite);
});

drawBoard();
