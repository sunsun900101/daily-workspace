import test from 'node:test';
import assert from 'node:assert/strict';
import { dateKey, parseDay, shiftDay, shiftMonth, monthDays, greeting, formatTime, isPastEvent } from '../scripts/dates.js';
import { STORAGE_KEY, emptyWorkspace, ensureDay, updateTask, addBonus, removeEmptyBonus, saveEvent, removeEvent, normalizeWorkspace, loadWorkspace, saveWorkspace } from '../scripts/store.js';

test('local dates preserve calendar days across year and leap-day boundaries', () => {
  assert.equal(shiftDay('2026-12-31', 1), '2027-01-01');
  assert.equal(shiftDay('2028-02-28', 1), '2028-02-29');
  assert.equal(shiftDay('2028-03-01', -1), '2028-02-29');
  assert.equal(shiftMonth('2026-12-31', 1), '2027-01-01');
  assert.equal(shiftMonth('2027-01-31', -1), '2026-12-01');
  assert.equal(dateKey(new Date(2026, 11, 13, 0, 1)), '2026-12-13');
  assert.equal(parseDay('2026-02-29'), null);
  assert.equal(parseDay('2026-13-01'), null);
});

test('month grid covers every date once and always starts on Sunday', () => {
  for (const key of ['2026-12-13', '2028-02-15', '2026-02-01', '2027-01-01']) {
    const grid = monthDays(key);
    assert.equal(grid.length % 7, 0);
    assert.equal(parseDay(grid[0].key).getDay(), 0);
    assert.equal(new Set(grid.map((entry) => entry.key)).size, grid.length);
    const date = parseDay(key);
    assert.equal(grid.filter((entry) => entry.inMonth).length, new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate());
  }
});

test('greetings and 24-hour event times handle noon and midnight', () => {
  assert.equal(greeting(4), 'Evening');
  assert.equal(greeting(5), 'Morning');
  assert.equal(greeting(12), 'Afternoon');
  assert.equal(greeting(18), 'Evening');
  assert.equal(formatTime('00:00'), '00:00');
  assert.equal(formatTime('12:00'), '12:00');
  assert.equal(formatTime('18:45'), '18:45');
  assert.equal(formatTime('23:59'), '23:59');
  assert.equal(isPastEvent('2026-12-13', '08:00', new Date(2026, 11, 13, 9)), true);
  assert.equal(isPastEvent('2026-12-14', '08:00', new Date(2026, 11, 13, 9)), false);
});

test('clearing a priority preserves its position and does not promote a bonus', () => {
  const workspace = emptyWorkspace();
  updateTask(workspace, '2026-12-13', 'focus', 0, { text: 'Read a chapter', done: true });
  updateTask(workspace, '2026-12-13', 'focus', 1, { text: 'Take a walk' });
  addBonus(workspace, '2026-12-13');
  updateTask(workspace, '2026-12-13', 'bonus', 0, { text: 'Make tea', done: true });
  updateTask(workspace, '2026-12-13', 'focus', 0, { text: '' });
  const day = ensureDay(workspace, '2026-12-13');
  assert.deepEqual(day.focus[0], { text: '', done: false });
  assert.equal(day.focus[1].text, 'Take a walk');
  assert.equal(day.focus.length, 3);
  assert.deepEqual(day.bonus[0], { text: 'Make tea', done: true });
  assert.equal(addBonus(workspace, '2026-12-13'), true);
  assert.equal(day.bonus.length, 2);
});

test('bonus starts closed, keeps explicitly added rows, and migrates legacy blanks without losing written tasks', () => {
  const workspace = emptyWorkspace();
  const day = ensureDay(workspace, '2026-12-13');
  assert.deepEqual(day.bonus, []);
  assert.equal(day.focus.length, 3);
  addBonus(workspace, '2026-12-13');
  assert.deepEqual(normalizeWorkspace(workspace).days['2026-12-13'].bonus, [{ text: '', done: false }]);
  const migrated = normalizeWorkspace({ version: 1, days: {
    '2026-12-12': { bonus: [{ text: '', done: false }, { text: '', done: false }] },
    '2026-12-13': { bonus: [{ text: '', done: false }, { text: 'Make tea', done: true }, { text: '', done: false }] },
  } });
  assert.equal(migrated.version, 2);
  assert.deepEqual(migrated.days['2026-12-12'].bonus, []);
  assert.deepEqual(migrated.days['2026-12-13'].bonus, [{ text: '', done: false }, { text: 'Make tea', done: true }]);
});

test('removing an empty bonus preserves written tasks, completion and other dates', () => {
  const workspace = emptyWorkspace();
  const key = '2026-12-13';
  for (let index = 0; index < 3; index += 1) addBonus(workspace, key);
  updateTask(workspace, key, 'bonus', 1, { text: 'Keep this', done: true });
  updateTask(workspace, key, 'bonus', 2, { text: '   ' });
  updateTask(workspace, key, 'focus', 0, { text: 'Priority stays first' });
  addBonus(workspace, '2026-12-12');
  assert.equal(removeEmptyBonus(workspace, key, 1), false);
  assert.equal(removeEmptyBonus(workspace, key, -1), false);
  assert.equal(removeEmptyBonus(workspace, key, .5), false);
  assert.equal(removeEmptyBonus(workspace, '2026-12-11', 0), false);
  assert.equal(removeEmptyBonus(workspace, key, 0), true);
  assert.equal(removeEmptyBonus(workspace, key, 1), true);
  assert.deepEqual(workspace.days[key].bonus, [{ text: 'Keep this', done: true }]);
  assert.equal(workspace.days[key].focus[0].text, 'Priority stays first');
  assert.equal(workspace.days['2026-12-12'].bonus.length, 1);
  assert.deepEqual(normalizeWorkspace(workspace).days[key].bonus, workspace.days[key].bonus);
  updateTask(workspace, key, 'bonus', 0, { text: '' });
  assert.equal(removeEmptyBonus(workspace, key, 0), true);
  assert.deepEqual(workspace.days[key].bonus, []);
});

test('plans sort by time, can be edited and removed, and stay on their own date', () => {
  const workspace = emptyWorkspace();
  assert.equal(saveEvent(workspace, '2026-12-13', { id: 'a', time: '17:00', text: 'Walk by the river', kind: 'room' }), true);
  assert.equal(saveEvent(workspace, '2026-12-13', { id: 'b', time: '09:00', text: 'Read', kind: 'plan' }), true);
  assert.deepEqual(workspace.days['2026-12-13'].events.map((entry) => entry.id), ['b', 'a']);
  saveEvent(workspace, '2026-12-13', { id: 'a', time: '08:00', text: 'Morning walk', kind: 'room' });
  assert.equal(workspace.days['2026-12-13'].events[0].text, 'Morning walk');
  assert.equal(workspace.days['2026-12-13'].events.length, 2);
  assert.equal(saveEvent(workspace, '2026-12-13', { id: 'c', time: '25:00', text: 'Invalid' }), false);
  assert.equal(saveEvent(workspace, '2026-12-13', { id: 'c', time: '20:00', text: '   ' }), false);
  assert.equal(ensureDay(workspace, '2026-12-14').events.length, 0);
  removeEvent(workspace, '2026-12-13', 'b');
  assert.equal(workspace.days['2026-12-13'].events.length, 1);
});

test('storage round-trip retains reflections and tolerates malformed or unavailable storage', () => {
  const values = new Map();
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const workspace = emptyWorkspace();
  ensureDay(workspace, '2026-12-13').gratitude = 'A good conversation.';
  assert.equal(saveWorkspace(storage, workspace), true);
  assert.equal(loadWorkspace(storage).days['2026-12-13'].gratitude, 'A good conversation.');
  values.set(STORAGE_KEY, '{broken json');
  assert.deepEqual(loadWorkspace(storage), emptyWorkspace());
  assert.deepEqual(loadWorkspace(null), emptyWorkspace());
  assert.equal(saveWorkspace(null, workspace), false);
  const malformed = normalizeWorkspace({ version: 1, days: { '2026-12-13': { focus: [{ text: 42, done: true }], bonus: [], events: [{ id: 'a', time: '99:99', text: 'bad' }] } } });
  assert.deepEqual(malformed.days['2026-12-13'].focus[0], { text: '', done: false });
  assert.equal(malformed.days['2026-12-13'].bonus.length, 0);
  assert.equal(malformed.days['2026-12-13'].events.length, 0);
});
