import { createEvent, entranceNames, scanTicket, setEntranceOnline } from './check-in.mjs';

const storageKey = 'fight-night-check-in-v1';
const warning = document.querySelector('#storage-warning');
const entrances = document.querySelector('#entrances');
const template = document.querySelector('#gate-template');
const reset = document.querySelector('#reset');
const panels = {};
let event = createEvent();

try {
  const saved = localStorage.getItem(storageKey);
  if (saved) event = JSON.parse(saved);
} catch {
  warning.hidden = false;
}

function save() {
  try { localStorage.setItem(storageKey, JSON.stringify(event)); }
  catch { warning.hidden = false; }
}

function updatePanels() {
  for (const [key, { panel, network }] of Object.entries(panels)) {
    const gate = event.entrances[key];
    const label = panel.querySelector('.connection');
    label.textContent = gate.online ? 'Online' : 'Offline';
    label.classList.toggle('online', gate.online);
    panel.querySelector('.queue-label').textContent = `${gate.queue.length} waiting to sync`;
    network.textContent = gate.online ? 'Take gate offline' : 'Reconnect and sync';
    network.setAttribute('aria-label', `${network.textContent} at ${entranceNames[key]}`);
  }
}

function updateLog() {
  const receipts = Object.values(event.receipts);
  document.querySelector('#admitted').textContent = Object.keys(event.admissions).length;
  document.querySelector('#queued').textContent = Object.values(event.entrances).reduce((total, gate) => total + gate.queue.length, 0);
  document.querySelector('#duplicates').textContent = receipts.filter(receipt => receipt.status === 'duplicate').length;
  document.querySelector('#empty-log').hidden = receipts.length > 0;
  document.querySelector('#log').replaceChildren(...receipts.slice().reverse().map(receipt => {
    const row = document.createElement('li');
    const ticket = document.createElement('strong');
    ticket.textContent = receipt.ticket;
    const decision = document.createElement('span');
    decision.className = receipt.status;
    decision.textContent = receipt.status === 'admitted' ? 'Admitted' : 'Duplicate';
    const details = document.createElement('span');
    details.textContent = receipt.status === 'admitted'
      ? entranceNames[receipt.entrance]
      : `${entranceNames[receipt.entrance]} · already admitted at ${entranceNames[receipt.admittedAt]}`;
    row.append(ticket, decision, details);
    return row;
  }));
}

function refresh() {
  save();
  updatePanels();
  updateLog();
}

const feedbackMessages = {
  unknown: 'Ticket not found. Try FN-104, FN-105, FN-106 or FN-107.',
  'already-queued': 'This ticket is already waiting to sync at this gate.',
  'already-admitted': 'This ticket has already been admitted at this gate.',
  queued: 'Ticket queued. Reconnect this gate to sync.',
  admitted: 'Ticket admitted.',
  duplicate: 'Duplicate flagged. This ticket has already been admitted.'
};

for (const [key, name] of Object.entries(entranceNames)) {
  const panel = template.content.firstElementChild.cloneNode(true);
  const heading = panel.querySelector('h2');
  const form = panel.querySelector('form');
  const feedback = panel.querySelector('.gate-feedback');
  const network = panel.querySelector('[data-network]');
  heading.id = `${key}-gate`;
  heading.textContent = name;
  panel.setAttribute('aria-labelledby', heading.id);
  form.querySelector('button').setAttribute('aria-label', `Check in ticket at ${name}`);

  form.addEventListener('submit', submit => {
    submit.preventDefault();
    const result = scanTicket(event, key, form.elements.ticket.value, crypto.randomUUID());
    feedback.textContent = feedbackMessages[result.status];
    refresh();
  });

  network.addEventListener('click', () => {
    const gate = event.entrances[key];
    const online = !gate.online;
    const count = gate.queue.length;
    setEntranceOnline(event, key, online);
    feedback.textContent = online ? `Reconnected. ${count} scanned ${count === 1 ? 'ticket' : 'tickets'} synced.` : 'Gate offline. New scans will queue.';
    refresh();
  });

  panels[key] = { panel, network, form, feedback };
  entrances.append(panel);
}

reset.hidden = false;
reset.addEventListener('click', () => {
  event = createEvent();
  for (const { form, feedback } of Object.values(panels)) {
    form.reset();
    feedback.textContent = '';
  }
  refresh();
});

refresh();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
