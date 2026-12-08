import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createApp } from '../app.mjs';
import { totp } from '../auth.mjs';
import { localStorage } from '../local-storage.mjs';

test('authenticator codes match the RFC test vector', () => {
  assert.equal(totp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 1), '287082');
});

test('workspace owners, staff, members and guests see and perform only their allowed actions', async t => {
  const path = await mkdtemp(join(tmpdir(), 'digm-test-'));
  t.after(() => rm(path, { recursive: true, force: true }));
  let now = 1_800_000_000_000;
  const app = createApp(localStorage(path), () => now);
  const origin = 'https://digm.test';
  const password = 'test credential 812442';
  let workspace;
  async function call(route, data, cookie, expected = 200) {
    const url = new URL('/api/' + route, origin);
    const headers = { origin, 'content-type': 'application/json' };
    if (cookie) headers.cookie = cookie;
    if (!data && workspace) url.searchParams.set('workspace', workspace);
    const response = await app(new Request(url, data ? {
      method: 'POST', headers, body: JSON.stringify({ workspace, ...data })
    } : { headers }));
    const value = await response.json();
    assert.equal(response.status, expected, value.error);
    return { ...value, cookie: response.headers.get('set-cookie')?.split(';')[0] };
  }
  const owner = await call('register', { name: 'Events test', username: 'example-owner', password }, null, 201);
  workspace = owner.workspace;
  assert.equal((await call('events')).events.length, 2);
  await call('save-event', {}, null, 401);
  const ownerCode = totp(owner.setupKey, Math.floor(now / 30_000));
  const ownerSession = (await call('verify', { challenge: owner.challenge, code: ownerCode })).cookie;
  assert.match(ownerSession, /^digm_session=./);
  assert.equal((await call('events', null, ownerSession)).user.role, 'owner');
  const saved = await localStorage(path).read(workspace);
  assert.notEqual(saved.users['@example-owner'].password.hash, password);
  assert.equal(JSON.stringify(saved).includes(password), false);
  async function enroll(role) {
    const invitation = await call('invite', { role }, ownerSession);
    const join = await call('join', { username: role, password, invite: invitation.invite });
    const code = totp(join.setupKey, Math.floor(now / 30_000));
    const { cookie } = await call('verify', { challenge: join.challenge, code });
    await call('join', { username: role + '2', password, invite: invitation.invite }, null, 400);
    return cookie;
  }
  const [coordinator, member, manager] = await Promise.all(['coordinator', 'member', 'manager'].map(enroll));
  const event = { title: 'Workshop', date: '2027-05-12', venue: 'Example hall' };
  await call('invite', { role: 'member' }, manager, 403);
  await call('save-event', event, member, 403);
  await call('save-event', { ...event, publish: true }, coordinator, 403);
  await call('save-event', event, coordinator);
  const draft = (await call('events', null, coordinator)).events.find(item => item.title === event.title);
  assert.equal(draft.status, 'draft');
  assert.equal((await call('events')).events.some(item => item.id === draft.id), false);
  await call('rsvp', { id: draft.id, attending: true }, member, 404);
  await call('save-event', { ...event, id: draft.id, publish: true, assignee: 'member' }, manager, 400);
  await call('save-event', { ...event, id: draft.id, publish: true, assignee: 'coordinator' }, manager);
  const published = (await call('events')).events.find(item => item.id === draft.id);
  assert.equal(published.status, 'published');
  assert.equal(published.assignee, undefined);
  assert.equal(published.rsvpCount, undefined);
  await call('save-event', { ...event, id: draft.id }, coordinator, 403);
  await call('rsvp', { id: draft.id, attending: true }, member);
  assert.equal((await call('events', null, manager)).events.find(item => item.id === draft.id).rsvpCount, 1);
  await call('rsvp', { id: draft.id, attending: false }, member);
  await call('delete-event', { id: draft.id }, manager);
  assert.equal((await call('events')).events.some(item => item.id === draft.id), false);

  await call('logout', {}, ownerSession);
  assert.equal((await call('events', null, ownerSession)).user, null);
  const signIn = await call('login', { username: 'example-owner', password });
  assert.equal(signIn.setupKey, undefined);
  await call('verify', { challenge: signIn.challenge, code: ownerCode }, null, 401);
  now += 30_000;
  const nextCode = totp(owner.setupKey, Math.floor(now / 30_000));
  const newSession = await call('verify', { challenge: signIn.challenge, code: nextCode });
  assert.equal((await call('events', null, newSession.cookie)).user.role, 'owner');
});
