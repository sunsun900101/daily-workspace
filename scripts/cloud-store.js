import { emptyWorkspace, normalizeWorkspace, hasRecord } from './store.js';

const copy = (value) => JSON.parse(JSON.stringify(value));
const equal = (a, b) => {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => Object.hasOwn(b, key) && equal(a[key], b[key]));
};
export const isConflict = (error) => error?.code === '40001';

// Each signed-in account has a separate durable outbox. Guest storage is untouched.
export class CloudStore {
  constructor({ repository, storage, key, onStatus = () => {}, makeId = () => crypto.randomUUID() }) {
    Object.assign(this, { repository, storage, key, onStatus, makeId });
    this.workspace = emptyWorkspace();
    this.confirmed = {};
    this.pending = {};
    this.loaded = false;
    this.stopped = false;
    this.running = null;
    this.timer = null;
    this.status = 'loading';
    try {
      const cached = JSON.parse(storage.getItem(key));
      if (cached?.version === 1) {
        this.confirmed = cached.confirmed || {};
        this.pending = cached.pending || {};
      }
    } catch { /* A missing cache does not prevent a cloud read. */ }
  }

  report(status) {
    if (this.stopped) return;
    this.status = status;
    this.onStatus(status);
  }

  cache() {
    try {
      this.storage.setItem(this.key, JSON.stringify({ version: 1, confirmed: this.confirmed, pending: this.pending }));
      return true;
    } catch { return false; }
  }

  async load() {
    const rows = await this.repository.list();
    if (this.stopped) return null;
    this.confirmed = Object.fromEntries(rows.map((row) => [row.day, { data: row.content, revision: row.revision }]));
    const days = Object.fromEntries(rows.map((row) => [row.day, row.content]));
    for (const [key, entry] of Object.entries(this.pending)) days[key] = entry.desired;
    this.workspace = normalizeWorkspace({ version: 2, days });
    this.loaded = true;
    this.cache();
    this.report(Object.keys(this.pending).length ? 'pending' : 'saved');
    return this.workspace;
  }

  capture(workspace) {
    if (!this.loaded || this.stopped) return false;
    this.workspace = workspace;
    for (const [key, value] of Object.entries(workspace.days)) {
      const pending = this.pending[key];
      if (pending) {
        pending.desired = copy(value);
      } else if (!equal(value, this.confirmed[key]?.data)) {
        this.pending[key] = { desired: copy(value), baseRevision: this.confirmed[key]?.revision ?? null, attempt: null };
      }
    }
    const savedLocally = this.cache();
    this.report(savedLocally ? 'pending' : 'local-error');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 650);
    return savedLocally;
  }

  flush() {
    clearTimeout(this.timer);
    if (this.stopped || !this.loaded) return Promise.resolve(false);
    if (this.running) return this.running;
    this.running = this.drain().finally(() => { this.running = null; });
    return this.running;
  }

  async drain() {
    if (!Object.keys(this.pending).length) { this.report('saved'); return true; }
    this.report('syncing');
    try {
      while (Object.keys(this.pending).length && !this.stopped) {
        const key = Object.keys(this.pending)[0];
        while (this.pending[key] && !this.stopped) {
          const entry = this.pending[key];
          // Keep an in-flight write unchanged across retries, including a browser reload.
          entry.attempt ??= { data: copy(entry.desired), expected: entry.baseRevision, revision: this.makeId() };
          this.cache();
          const attempt = entry.attempt;
          const row = await this.repository.save(key, attempt);
          if (this.stopped) return false;
          this.confirmed[key] = { data: row.content, revision: row.revision };
          if (equal(entry.desired, attempt.data)) delete this.pending[key];
          else {
            entry.baseRevision = row.revision;
            entry.attempt = null;
          }
          this.cache();
        }
      }
      this.report('saved');
      return true;
    } catch (error) {
      this.report(isConflict(error) ? 'conflict' : 'offline');
      return false;
    }
  }

  async importGuest(guest) {
    // INSERT-only import: a cloud day is never replaced, even if another device just added it.
    const entries = Object.entries(guest.days).filter(([, value]) => hasRecord(value));
    await this.repository.import(entries.map(([day, content]) => ({ day, content })));
    if (this.stopped) return null;
    return this.load();
  }

  async useCloudCopy() {
    // Fetch first, so a network error cannot discard the user's unsynced copy.
    const rows = await this.repository.list();
    if (this.stopped) return null;
    this.pending = {};
    this.confirmed = Object.fromEntries(rows.map((row) => [row.day, { data: row.content, revision: row.revision }]));
    this.workspace = normalizeWorkspace({ version: 2, days: Object.fromEntries(rows.map((row) => [row.day, row.content])) });
    this.cache();
    this.report('saved');
    return this.workspace;
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
  }
}
