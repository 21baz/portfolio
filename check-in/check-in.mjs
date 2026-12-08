export const entranceNames = { north: 'North gate', south: 'South gate' };
export const tickets = ['FN-104', 'FN-105', 'FN-106', 'FN-107'];

export function createEvent() {
  return {
    entrances: { north: { online: false, queue: [] }, south: { online: false, queue: [] } },
    admissions: {},
    receipts: {}
  };
}

export function reconcile(event, scans) {
  for (const scan of scans) {
    // A retried queue item returns the same decision even if the other gate has since synced.
    if (Object.hasOwn(event.receipts, scan.id)) continue;
    const first = event.admissions[scan.ticket];
    const receipt = { ...scan, status: first ? 'duplicate' : 'admitted', admittedAt: first?.entrance ?? scan.entrance };
    event.receipts[scan.id] = receipt;
    if (!first) event.admissions[scan.ticket] = receipt;
  }
}

export function syncEntrance(event, entrance) {
  const gate = event.entrances[entrance];
  if (!gate.online) return;
  reconcile(event, gate.queue);
  gate.queue = [];
}

export function scanTicket(event, entrance, input, id) {
  const ticket = input.trim().toUpperCase();
  if (!tickets.includes(ticket)) return { status: 'unknown' };

  const gate = event.entrances[entrance];
  if (gate.queue.some(scan => scan.ticket === ticket)) return { status: 'already-queued' };
  if (event.admissions[ticket]?.entrance === entrance) return { status: 'already-admitted' };

  const scan = { id, entrance, ticket };
  if (gate.online) {
    reconcile(event, [scan]);
    return event.receipts[scan.id];
  }

  gate.queue.push(scan);
  return { status: 'queued' };
}

export function setEntranceOnline(event, entrance, online) {
  event.entrances[entrance].online = online;
  syncEntrance(event, entrance);
}
