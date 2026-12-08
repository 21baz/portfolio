import { randomUUID } from 'node:crypto';
import { createSecret, digest, hashPassword, matchesPassword, token, verifyCode } from './auth.mjs';

const hour = 3_600_000;
const roles = { member: 1, coordinator: 2, manager: 3, owner: 4 };
const exampleEvents = [
  { id: 'welcome', title: 'Welcome and networking', date: '2027-01-21', venue: 'Main hall', status: 'published' },
  { id: 'workshop', title: 'Project showcase', date: '2027-02-04', venue: 'Studio 2', status: 'published' }
];
const cookieName = 'digm_session';

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function field(value, label, min, max) {
  if (typeof value !== 'string' || value.length < min || value.length > max) {
    fail(400, `${label} must be ${min}–${max} characters.`);
  }
  return value;
}

function usernameKey(value) {
  const name = field(value, 'Username', 3, 30).toLowerCase();
  if (!/^[a-z0-9][a-z0-9_-]+$/.test(name)) fail(400, 'Use letters, numbers, underscores or hyphens for the username.');
  return '@' + name;
}

function requireRole(user, minimum) {
  if (!user) fail(401, 'Sign in to continue.');
  if (roles[user.role] < roles[minimum]) fail(403, 'This account does not have access to that action.');
}

function loginResult(username, workspace, user, secret, enrollment) {
  const result = { challenge: secret };
  if (enrollment) {
    result.setupKey = user.secret;
    result.setupUri = `otpauth://totp/${encodeURIComponent(`DIGM:${username.slice(1)}@${workspace}`)}?secret=${user.secret}&issuer=DIGM`;
  }
  return result;
}

function cookie(value, age, secure) {
  return `${cookieName}=${value}; Path=/; Max-Age=${age}; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`;
}

function sessionValue(request) {
  const entry = request.headers.get('cookie')?.split('; ').find(part => part.startsWith(cookieName + '='));
  const value = entry?.slice(cookieName.length + 1);
  return /^[A-Za-z0-9_-]{32}$/.test(value ?? '') ? digest(value) : '';
}

function listEvents(state, user, username) {
  const events = state?.events ?? exampleEvents;
  return events.filter(event => event.status === 'published' || roles[user?.role] >= roles.coordinator)
    .map(({ id, title, date, venue, status, assignee, attendees = [] }) => ({
      id, title, date, venue, status, attending: Boolean(username && attendees.includes(username)),
      ...(roles[user?.role] >= roles.coordinator ? { rsvpCount: attendees.length, assignee } : {})
    })).sort((a, b) => a.date.localeCompare(b.date));
}

export function createApp(storage, clock = Date.now) {
  return async function handle(request) {
    const url = new URL(request.url);
    const route = url.pathname.split('/').filter(Boolean).at(-1);
    const secure = url.protocol === 'https:';
    const now = clock();
    try {
      if (request.method === 'GET' && route === 'events') {
        const workspace = url.searchParams.get('workspace') || null;
        if (workspace && !/^[a-f0-9]{16}$/.test(workspace)) fail(404, 'Workspace not found.');
        const state = workspace && await storage.read(workspace);
        if (workspace && !state) fail(404, 'Workspace not found.');
        const active = state?.sessions[sessionValue(request)];
        const user = active?.expires > now ? state.users[active.username] : null;
        return respond({
          workspace, name: state?.name ?? 'Public event board',
          user: user ? { username: active.username.slice(1), role: user.role } : null,
          events: listEvents(state, user, user ? active.username : null),
          staff: roles[user?.role] >= roles.manager
            ? Object.entries(state.users).filter(([, account]) => account.enrolled && roles[account.role] >= roles.coordinator)
              .map(([name]) => name.slice(1)).sort()
            : []
        });
      }
      if (request.method !== 'POST') fail(404, 'Page not found.');
      if (request.headers.get('origin') !== url.origin) fail(403, 'Submit the form from the app.');
      if (!request.headers.get('content-type')?.startsWith('application/json')) fail(415, 'Send JSON.');
      if (Number(request.headers.get('content-length')) > 8192) fail(413, 'The request is too large.');
      const raw = await request.text();
      if (raw.length > 8192) fail(413, 'The request is too large.');
      let data;
      try { data = JSON.parse(raw); } catch { fail(400, 'Enter a valid request.'); }
      if (!data || typeof data !== 'object' || Array.isArray(data)) fail(400, 'Enter a valid request.');

      if (route === 'register') {
        const name = field(typeof data.name === 'string' ? data.name.trim() : '', 'Workspace name', 2, 60);
        const username = usernameKey(data.username);
        const password = field(data.password, 'Password', 12, 128);
        const workspace = randomUUID().replaceAll('-', '').slice(0, 16);
        const challenge = token();
        const user = { role: 'owner', password: await hashPassword(password), secret: createSecret(), enrolled: false, lastStep: -1 };
        await storage.change(workspace, existing => {
          if (existing) fail(409, 'Please try creating the workspace again.');
          return {
            state: {
              name, users: { [username]: user }, invites: {}, sessions: {},
              challenges: { [digest(challenge)]: { username, expires: now + 15 * 60_000, enrollment: true } },
              events: structuredClone(exampleEvents)
            }
          };
        });
        return respond({ workspace, ...loginResult(username, workspace, user, challenge, true) }, 201);
      }

      const { workspace } = data;
      if (typeof workspace !== 'string' || !/^[a-f0-9]{16}$/.test(workspace)) fail(404, 'Workspace not found.');
      const outcome = await storage.change(workspace, async state => {
        if (!state) fail(404, 'Workspace not found.');
        const sessionKey = sessionValue(request);
        const active = state.sessions[sessionKey];
        const username = active?.expires > now ? active.username : '';
        const user = state.users[username];
        for (const collection of [state.sessions, state.challenges, state.invites]) {
          for (const [key, entry] of Object.entries(collection)) {
            if (entry.expires <= now) delete collection[key];
          }
        }

        let body = { ok: true };
        let setCookie;
        let status = 200;
        switch (route) {
          case 'join': {
            const inviteKey = digest(field(data.invite, 'Invite code', 32, 32));
            const invite = state.invites[inviteKey];
            if (!invite) fail(400, 'That invitation is invalid or expired.');
            const name = usernameKey(data.username);
            if (state.users[name]) fail(409, 'That username is already taken.');
            const password = field(data.password, 'Password', 12, 128);
            const account = { role: invite.role, password: await hashPassword(password), secret: createSecret(), enrolled: false, lastStep: -1 };
            state.users[name] = account;
            delete state.invites[inviteKey];
            const challenge = token();
            state.challenges[digest(challenge)] = { username: name, expires: now + 15 * 60_000, enrollment: true };
            body = loginResult(name, workspace, account, challenge, true);
            break;
          }
          case 'login': {
            const name = usernameKey(data.username);
            const password = field(data.password, 'Password', 1, 128);
            const account = state.users[name];
            if (account?.lockedUntil > now) fail(429, 'Too many attempts. Try again in 15 minutes.');
            if (!account) {
              await hashPassword(password);
              fail(401, 'Username or password is incorrect.');
            }
            if (!await matchesPassword(password, account.password)) {
              account.failures = (account.failures ?? 0) + 1;
              if (account.failures >= 5) {
                account.lockedUntil = now + 15 * 60_000;
                account.failures = 0;
              }
              body = { error: 'Username or password is incorrect.' };
              status = 401;
              break;
            }
            account.failures = 0;
            for (const [key, record] of Object.entries(state.challenges)) {
              if (record.username === name) delete state.challenges[key];
            }
            const challenge = token();
            state.challenges[digest(challenge)] = {
              username: name, expires: now + 15 * 60_000, enrollment: !account.enrolled
            };
            body = loginResult(name, workspace, account, challenge, !account.enrolled);
            break;
          }
          case 'verify': {
            const challengeKey = digest(field(data.challenge, 'Challenge', 32, 32));
            const record = state.challenges[challengeKey];
            if (!record) fail(401, 'Sign in again to request a new verification challenge.');
            const account = state.users[record.username];
            if (account.mfaLockedUntil > now) fail(429, 'Too many verification attempts. Try again in 15 minutes.');
            const step = verifyCode(account.secret, String(data.code ?? ''), account.lastStep, now);
            if (step === null) {
              account.mfaFailures = (account.mfaFailures ?? 0) + 1;
              if (account.mfaFailures >= 5) {
                account.mfaFailures = 0;
                account.mfaLockedUntil = now + 15 * 60_000;
                delete state.challenges[challengeKey];
              }
              body = { error: 'Enter a current, unused code from your authenticator.' };
              status = 401;
              break;
            }
            account.mfaFailures = 0;
            account.enrolled = true;
            account.lastStep = step;
            delete state.challenges[challengeKey];
            if (sessionKey) delete state.sessions[sessionKey];
            const secret = token();
            state.sessions[digest(secret)] = { username: record.username, expires: now + 8 * hour };
            setCookie = cookie(secret, 8 * 3600, secure);
            break;
          }
          case 'logout':
            delete state.sessions[sessionKey];
            setCookie = cookie('', 0, secure);
            break;
          case 'invite': {
            requireRole(user, 'owner');
            if (!['member', 'coordinator', 'manager'].includes(data.role)) fail(400, 'Select a role.');
            if (Object.keys(state.users).length + Object.keys(state.invites).length >= 30) fail(409, 'This workspace has reached its account limit.');
            const invite = token();
            state.invites[digest(invite)] = { role: data.role, expires: now + 24 * hour };
            body = { invite };
            break;
          }
          case 'save-event': {
            requireRole(user, 'coordinator');
            const current = state.events.find(event => event.id === data.id);
            if (data.id && !current) fail(404, 'Event not found.');
            if (current?.status === 'published' || data.publish === true) requireRole(user, 'manager');
            if (!current && state.events.length >= 60) fail(409, 'This workspace has reached its event limit.');
            const title = field(typeof data.title === 'string' ? data.title.trim() : '', 'Event title', 2, 100);
            const venue = field(typeof data.venue === 'string' ? data.venue.trim() : '', 'Venue', 2, 80);
            const date = data.date;
            if (typeof date !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(date)
              || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) fail(400, 'Choose a valid event date.');
            let assignee = current?.assignee ?? '';
            if (Object.hasOwn(data, 'assignee')) {
              requireRole(user, 'manager');
              const staff = data.assignee && state.users[usernameKey(data.assignee)];
              if (data.assignee && (!staff?.enrolled || roles[staff.role] < roles.coordinator)) fail(400, 'Select an active staff account.');
              assignee = data.assignee ? usernameKey(data.assignee).slice(1) : '';
            }
            const event = { id: current?.id ?? randomUUID(), title, venue, date,
              status: data.publish === true || current?.status === 'published' ? 'published' : 'draft',
              attendees: current?.attendees ?? [], assignee };
            if (current) Object.assign(current, event);
            else state.events.push(event);
            break;
          }
          case 'delete-event': {
            requireRole(user, 'manager');
            if (!state.events.some(event => event.id === data.id)) fail(404, 'Event not found.');
            state.events = state.events.filter(event => event.id !== data.id);
            break;
          }
          case 'rsvp': {
            requireRole(user, 'member');
            const event = state.events.find(item => item.id === data.id && item.status === 'published');
            if (!event) fail(404, 'Published event not found.');
            const attendees = new Set(event.attendees ?? []);
            if (data.attending === true) attendees.add(username);
            else attendees.delete(username);
            event.attendees = [...attendees];
            break;
          }
          default: fail(404, 'Page not found.');
        }
        return { state, body, status, setCookie };
      });
      return respond(outcome.body, outcome.status, outcome.setCookie);
    } catch (error) {
      if (!error.status) console.error(error);
      return respond({ error: error.status ? error.message : 'The request could not be completed.' }, error.status ?? 500);
    }
  };
}

function respond(body, status = 200, setCookie) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  if (setCookie) headers['Set-Cookie'] = setCookie;
  return new Response(JSON.stringify(body), { status, headers });
}
