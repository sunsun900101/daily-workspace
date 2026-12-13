import { parseDay } from './dates.js';

export const STORAGE_KEY = 'daily-workspace.v1';
const emptyTask = () => ({ text: '', done: false });
export const emptyDay = () => ({ focus: Array.from({ length: 3 }, emptyTask), bonus: [], events: [], blank: '', gratitude: '' });
export const emptyWorkspace = () => ({ version: 2, profile: { name: '' }, days: {} });
const text = (value, max) => typeof value === 'string' ? value.slice(0, max) : '';
const task = (value) => {
  const content = text(value?.text, 240);
  return { text: content, done: Boolean(value?.done && content.trim()) };
};

export function normalizeWorkspace(value) {
  const workspace = emptyWorkspace();
  if (!value || ![1, 2].includes(value.version) || typeof value.days !== 'object' || value.days === null) return workspace;
  workspace.profile.name = text(value.profile?.name, 60);
  for (const [key, source] of Object.entries(value.days)) {
    if (!parseDay(key) || !source || typeof source !== 'object') continue;
    const day = emptyDay();
    day.focus = Array.from({ length: 3 }, (_, index) => task(source.focus?.[index]));
    day.bonus = Array.isArray(source.bonus) ? source.bonus.slice(0, 50).map(task) : day.bonus;
    // Older workspaces included blank bonus rows before the user pressed Add.
    // Remove only trailing legacy blanks; keep all written tasks and their positions.
    if (value.version === 1) {
      while (day.bonus.length && !day.bonus.at(-1).text.trim()) day.bonus.pop();
    }
    const ids = new Set();
    day.events = Array.isArray(source.events) ? source.events.filter((event) => {
      if (!event || typeof event.id !== 'string' || !/^[\w-]{1,100}$/.test(event.id) || ids.has(event.id) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(event.time) || typeof event.text !== 'string' || !event.text.trim()) return false;
      ids.add(event.id);
      return true;
    }).map((event) => ({ id: event.id, time: event.time, text: text(event.text, 240), kind: event.kind === 'room' ? 'room' : 'plan' })) : [];
    day.blank = text(source.blank, 4000);
    day.gratitude = text(source.gratitude, 4000);
    workspace.days[key] = day;
  }
  return workspace;
}

export function loadWorkspace(storage) {
  try { return normalizeWorkspace(JSON.parse(storage.getItem(STORAGE_KEY))); }
  catch { return emptyWorkspace(); }
}

export function saveWorkspace(storage, workspace) {
  try { storage.setItem(STORAGE_KEY, JSON.stringify(workspace)); return true; }
  catch { return false; }
}

export function ensureDay(workspace, key) {
  if (!parseDay(key)) throw new TypeError('Invalid date');
  workspace.days[key] ??= emptyDay();
  return workspace.days[key];
}

export function updateTask(workspace, key, group, index, change) {
  const day = ensureDay(workspace, key);
  if (!['focus', 'bonus'].includes(group) || !day[group][index]) return;
  day[group][index] = task({ ...day[group][index], ...change });
}

export function addBonus(workspace, key) {
  const day = ensureDay(workspace, key);
  if (day.bonus.length >= 50) return false;
  day.bonus.push(emptyTask());
  return true;
}

export function removeEmptyBonus(workspace, key, index) {
  const tasks = workspace.days[key]?.bonus;
  if (!Number.isInteger(index) || !tasks?.[index] || tasks[index].text.trim()) return false;
  tasks.splice(index, 1);
  return true;
}

export function saveEvent(workspace, key, event) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(event.time) || !event.text?.trim()) return false;
  const day = ensureDay(workspace, key);
  const record = { id: event.id, time: event.time, text: event.text.trim().slice(0, 240), kind: event.kind === 'room' ? 'room' : 'plan' };
  const index = day.events.findIndex((entry) => entry.id === record.id);
  if (index === -1) day.events.push(record);
  else day.events[index] = record;
  day.events.sort((a, b) => a.time.localeCompare(b.time));
  return true;
}

export function removeEvent(workspace, key, id) {
  const day = ensureDay(workspace, key);
  day.events = day.events.filter((event) => event.id !== id);
}

export function hasRecord(day) {
  return Boolean(day && (day.focus.some((task) => task.text.trim()) || day.bonus.some((task) => task.text.trim()) || day.blank.trim() || day.gratitude.trim() || day.events.length));
}
