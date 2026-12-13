import test from 'node:test';
import assert from 'node:assert/strict';
import { CloudStore } from '../scripts/cloud-store.js';
import { emptyDay, emptyWorkspace, ensureDay, saveWorkspace, STORAGE_KEY } from '../scripts/store.js';

const clone = (value) => JSON.parse(JSON.stringify(value));
function memory() {
  const entries = new Map();
  return { getItem: (key) => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value), removeItem: (key) => entries.delete(key) };
}
function repository() {
  const rows = {};
  return {
    rows, calls: [],
    async list() { return clone(Object.values(rows)); },
    async save(day, attempt) {
      this.calls.push(clone({ day, attempt }));
      const current = rows[day];
      if (current?.revision === attempt.revision) return clone(current);
      if ((current?.revision ?? null) !== attempt.expected) throw Object.assign(new Error('Conflict'), { code: '40001' });
      rows[day] = { day, content: clone(attempt.data), revision: attempt.revision };
      return clone(rows[day]);
    },
    async import(records) {
      for (const row of records) rows[row.day] ??= { ...clone(row), revision: `import-${row.day}` };
    },
  };
}
function setup(options = {}) {
  let counter = 0;
  return new CloudStore({ repository: repository(), storage: memory(), key: 'account-a', makeId: () => `write-${++counter}`, ...options });
}

test('signed-in writes never replace the guest workspace', async () => {
  const storage = memory();
  const guest = emptyWorkspace();
  ensureDay(guest, '2026-12-13').blank = 'Guest note';
  saveWorkspace(storage, guest);
  const store = setup({ storage });
  const workspace = await store.load();
  ensureDay(workspace, '2026-12-13').blank = 'Account note';
  assert.equal(store.capture(workspace), true);
  assert.equal(await store.flush(), true);
  assert.equal(JSON.parse(storage.getItem(STORAGE_KEY)).days['2026-12-13'].blank, 'Guest note');
  assert.equal(store.repository.rows['2026-12-13'].content.blank, 'Account note');
});

test('JSON key ordering from PostgreSQL does not dirty unedited days', async () => {
  const repo = repository();
  const original = emptyDay();
  repo.rows['2026-12-12'] = { day: '2026-12-12', revision: 'original', content: Object.fromEntries(Object.entries(original).reverse()) };
  const store = setup({ repository: repo });
  const workspace = await store.load();
  ensureDay(workspace, '2026-12-13').gratitude = 'Today';
  store.capture(workspace);
  await store.flush();
  assert.deepEqual(repo.calls.map((call) => call.day), ['2026-12-13']);
});

test('a lost response is retried with the same write ID after reload', async () => {
  const storage = memory();
  const repo = repository();
  const save = repo.save.bind(repo);
  repo.save = async (...args) => { await save(...args); throw new Error('Response lost'); };
  const first = setup({ repository: repo, storage });
  const workspace = await first.load();
  ensureDay(workspace, '2026-12-13').blank = 'Keep me';
  first.capture(workspace);
  assert.equal(await first.flush(), false);
  first.stop();
  repo.save = save;
  const second = setup({ repository: repo, storage, makeId: () => 'unexpected-new-id' });
  await second.load();
  assert.equal(await second.flush(), true);
  assert.equal(repo.calls[0].attempt.revision, repo.calls[1].attempt.revision);
  assert.deepEqual(second.pending, {});
});

test('typing during a request retains the newer edit and a newly edited day', async () => {
  const repo = repository();
  const save = repo.save.bind(repo);
  let release;
  const waiting = new Promise((resolve) => { release = resolve; });
  repo.save = async (...args) => { await waiting; return save(...args); };
  const store = setup({ repository: repo });
  const workspace = await store.load();
  ensureDay(workspace, '2026-12-13').blank = 'First';
  store.capture(workspace);
  const pending = store.flush();
  workspace.days['2026-12-13'].blank = 'Latest';
  ensureDay(workspace, '2026-12-14').gratitude = 'Tomorrow';
  store.capture(workspace);
  release();
  assert.equal(await pending, true);
  assert.equal(repo.rows['2026-12-13'].content.blank, 'Latest');
  assert.equal(repo.rows['2026-12-14'].content.gratitude, 'Tomorrow');
  store.stop();
});

test('a stale device preserves its unsynced copy and cannot overwrite cloud data', async () => {
  const repo = repository();
  repo.rows['2026-12-13'] = { day: '2026-12-13', content: emptyDay(), revision: 'old' };
  const store = setup({ repository: repo });
  const workspace = await store.load();
  repo.rows['2026-12-13'].content.blank = 'Other device';
  repo.rows['2026-12-13'].revision = 'new';
  workspace.days['2026-12-13'].blank = 'This device';
  store.capture(workspace);
  assert.equal(await store.flush(), false);
  assert.equal(store.status, 'conflict');
  assert.equal(repo.rows['2026-12-13'].content.blank, 'Other device');
  assert.equal(store.pending['2026-12-13'].desired.blank, 'This device');
});

test('account-scoped caches do not expose another account’s pending pages', async () => {
  const storage = memory();
  const first = setup({ storage, key: 'account-a' });
  const workspace = await first.load();
  ensureDay(workspace, '2026-12-13').blank = 'Private A';
  first.capture(workspace);
  first.stop();
  const second = setup({ storage, key: 'account-b' });
  assert.deepEqual((await second.load()).days, {});
});

test('guest import skips existing cloud dates without deleting guest data', async () => {
  const repo = repository();
  repo.rows['2026-12-12'] = { day: '2026-12-12', content: { ...emptyDay(), blank: 'Cloud' }, revision: 'cloud' };
  const store = setup({ repository: repo });
  await store.load();
  const guest = emptyWorkspace();
  ensureDay(guest, '2026-12-12').blank = 'Guest conflict';
  ensureDay(guest, '2026-12-13').gratitude = 'Guest new day';
  ensureDay(guest, '2026-12-14');
  const result = await store.importGuest(guest);
  assert.equal(result.days['2026-12-12'].blank, 'Cloud');
  assert.equal(result.days['2026-12-13'].gratitude, 'Guest new day');
  assert.equal(result.days['2026-12-14'], undefined);
  assert.equal(guest.days['2026-12-12'].blank, 'Guest conflict');
});

test('failed cloud reload does not discard pending changes', async () => {
  const store = setup();
  const workspace = await store.load();
  ensureDay(workspace, '2026-12-13').blank = 'Unsynced';
  store.capture(workspace);
  store.repository.list = async () => { throw new Error('Offline'); };
  await assert.rejects(store.useCloudCopy());
  assert.equal(store.pending['2026-12-13'].desired.blank, 'Unsynced');
  store.stop();
});

test('unavailable local storage is reported and a successful cloud write still works', async () => {
  const store = setup({ storage: { getItem() { throw new Error(); }, setItem() { throw new Error(); } } });
  const workspace = await store.load();
  ensureDay(workspace, '2026-12-13').blank = 'Save directly';
  assert.equal(store.capture(workspace), false);
  assert.equal(store.status, 'local-error');
  assert.equal(await store.flush(), true);
  assert.equal(store.repository.rows['2026-12-13'].content.blank, 'Save directly');
});

test('stopping an account prevents a late response from changing its UI or outbox', async () => {
  const repo = repository();
  let release;
  const original = repo.save.bind(repo);
  repo.save = async (...args) => { await new Promise((resolve) => { release = resolve; }); return original(...args); };
  const statuses = [];
  const store = setup({ repository: repo, onStatus: (value) => statuses.push(value) });
  const workspace = await store.load();
  ensureDay(workspace, '2026-12-13').blank = 'A';
  store.capture(workspace);
  const saving = store.flush();
  store.stop();
  const count = statuses.length;
  release();
  assert.equal(await saving, false);
  assert.equal(statuses.length, count);
  assert.ok(store.pending['2026-12-13']);
});
