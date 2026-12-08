const $ = selector => document.querySelector(selector);
const dialog = $('#dialog');
const body = $('#dialog-body');
const inviteHash = new URLSearchParams(location.hash.slice(1)).get('invite');
let workspace = new URLSearchParams(location.search).get('workspace');
let challenge;
let account;
let staff = [];
const rank = { member: 1, coordinator: 2, manager: 3, owner: 4 };
const formatter = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });

function element(tag, text, css) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (css) node.className = css;
  return node;
}

function button(text, handler, css = 'secondary') {
  const node = element('button', text, css);
  node.type = 'button';
  node.addEventListener('click', handler);
  return node;
}

async function request(route, data) {
  const query = workspace ? '?workspace=' + encodeURIComponent(workspace) : '';
  const response = await fetch('/api/' + route + (data ? '' : query), data && {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...data, workspace })
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error ?? 'Please try again.');
  return payload;
}

function openForm(template, title) {
  $('#dialog-title').textContent = title;
  $('#dialog-status').textContent = '';
  body.replaceChildren($('#' + template).content.cloneNode(true));
  if (!dialog.open) dialog.showModal();
  body.querySelector('input:not([type="hidden"]), select')?.focus();
}

function editEvent(event) {
  openForm('save-event', event ? 'Edit event' : 'New event');
  const form = body.querySelector('form');
  const canPublish = rank[account.role] >= rank.manager;
  $('#publish-label').hidden = !canPublish || event?.status === 'published';
  $('#staff-label').hidden = !canPublish;
  form.elements.assignee.disabled = !canPublish;
  for (const name of staff) form.elements.assignee.add(new Option(name, name));
  form.elements.assignee.value = event?.assignee ?? '';
  if (event) {
    for (const key of ['id', 'title', 'date', 'venue']) form.elements[key].value = event[key];
  }
}

async function act(route, data, message, control) {
  control.disabled = true;
  try {
    await request(route, data);
    await refresh();
    $('#status').textContent = message;
  } catch (error) {
    $('#status').textContent = error.message;
    control.disabled = false;
  }
}

function eventRow(event) {
  const row = element('li', '', 'event');
  const date = element('time', formatter.format(new Date(event.date + 'T00:00:00Z')));
  date.dateTime = event.date;
  const detail = element('div', '');
  const title = element('h3', event.title);
  if (event.status === 'draft') title.append(element('span', 'Draft', 'badge'));
  let caption = event.venue;
  if (typeof event.rsvpCount === 'number') caption += ` · ${event.rsvpCount} RSVP${event.rsvpCount === 1 ? '' : 's'}`;
  if (event.assignee) caption += ` · Assigned to ${event.assignee}`;
  detail.append(title, element('p', caption));
  row.append(date, detail);

  const actions = element('div', '', 'actions');
  const level = rank[account?.role] ?? 0;
  if (level && event.status === 'published') {
    const rsvp = button(event.attending ? 'Cancel RSVP' : 'RSVP', click =>
      act('rsvp', { id: event.id, attending: !event.attending }, event.attending ? 'RSVP cancelled.' : 'RSVP saved.', click.currentTarget));
    rsvp.setAttribute('aria-label', rsvp.textContent + ' for ' + event.title);
    actions.append(rsvp);
  }
  if (level >= rank.manager || (level === rank.coordinator && event.status === 'draft')) {
    const edit = button('Edit', () => editEvent(event));
    edit.setAttribute('aria-label', 'Edit ' + event.title);
    actions.append(edit);
  }
  if (level >= rank.manager) {
    const remove = button('Delete', () => {
      openForm('delete-event', 'Delete event');
      body.querySelector('[name="id"]').value = event.id;
      $('#delete-context').textContent = event.title + ' and its RSVPs will be removed.';
    });
    remove.setAttribute('aria-label', 'Delete ' + event.title);
    actions.append(remove);
  }
  if (actions.childElementCount) row.append(actions);
  return row;
}

async function refresh() {
  const state = await request('events');
  account = state.user;
  staff = state.staff;
  $('#workspace-name').textContent = workspace ? state.name : 'Activity Manager';
  $('#intro-copy').textContent = workspace
    ? 'Share this workspace link so guests can view the published programme.'
    : 'Browse the sample programme or create a workspace to manage your own events.';
  const accountActions = $('#account-actions');
  const controls = [];
  if (account) {
    const role = account.role[0].toUpperCase() + account.role.slice(1);
    controls.push(element('span', `${account.username} · ${role}`, 'account'),
      button('Sign out', event => act('logout', {}, 'Signed out.', event.currentTarget)));
  } else if (workspace) {
    controls.push(button('Sign in', () => openForm('login', 'Sign in'), ''),
      button('Join with invite', openInvite));
  } else {
    controls.push(button('Create workspace', () => openForm('register', 'Create workspace'), ''));
  }
  accountActions.replaceChildren(...controls);
  $('#new-event').hidden = !(rank[account?.role] >= rank.coordinator);
  $('#invite-button').hidden = account?.role !== 'owner';
  $('#events').replaceChildren(...(state.events.length ? state.events.map(eventRow) : [element('li', 'No events to show.', 'empty')]));
}

function openInvite() {
  openForm('join', 'Join workspace');
  if (inviteHash) body.querySelector('[name="invite"]').value = inviteHash;
}

$('#close-dialog').addEventListener('click', () => dialog.close());
$('#new-event').addEventListener('click', () => editEvent());
$('#invite-button').addEventListener('click', () => openForm('invite', 'Invite a user'));
$('[data-open="register"]').addEventListener('click', () => openForm('register', 'Create workspace'));
dialog.addEventListener('close', () => {
  challenge = undefined;
  body.replaceChildren();
});
body.addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.target;
  const route = form.dataset.action;
  const data = Object.fromEntries(new FormData(form));
  if (route === 'verify') data.challenge = challenge;
  if (route === 'save-event') data.publish = form.elements.publish.checked;
  const submit = form.querySelector('button');
  submit.disabled = true;
  $('#dialog-status').textContent = '';
  try {
    const result = await request(route, data);
    if (['register', 'login', 'join'].includes(route)) {
      if (result.workspace) {
        workspace = result.workspace;
        history.replaceState(null, '', '?workspace=' + workspace);
        await refresh();
      }
      challenge = result.challenge;
      openForm('verify', result.setupKey ? 'Set up two-factor authentication' : 'Verify sign-in');
      if (result.setupKey) {
        $('#enrolment').hidden = false;
        $('#setup-key').textContent = result.setupKey;
      }
    } else if (route === 'invite') {
      const link = new URL(location.pathname, location.origin);
      link.searchParams.set('workspace', workspace);
      link.hash = new URLSearchParams({ invite: result.invite }).toString();
      $('#invite-result').hidden = false;
      $('#invite-link').value = link.href;
      $('#invite-link').select();
    } else {
      if (route === 'verify' && location.hash) history.replaceState(null, '', location.pathname + location.search);
      dialog.close();
      await refresh();
      $('#status').textContent = { verify: 'Signed in.', 'save-event': 'Event saved.', 'delete-event': 'Event deleted.' }[route];
    }
  } catch (error) {
    (dialog.open ? $('#dialog-status') : $('#status')).textContent = error.message;
  } finally {
    submit.disabled = false;
  }
});

refresh().then(() => {
  if (inviteHash && workspace && !account) openInvite();
}).catch(error => { $('#status').textContent = error.message; });
