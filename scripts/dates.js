/** Local calendar dates: never convert a day through UTC. */
export function dateKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function parseDay(key) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
  const [year, month, day] = key.split('-').map(Number);
  const date = new Date(year, month - 1, day, 12);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
}

export function shiftDay(key, amount) {
  const date = parseDay(key);
  if (!date) throw new TypeError('Invalid date');
  date.setDate(date.getDate() + amount);
  return dateKey(date);
}

export function shiftMonth(key, amount) {
  const date = parseDay(key);
  return dateKey(new Date(date.getFullYear(), date.getMonth() + amount, 1, 12));
}

export function monthDays(key) {
  const date = parseDay(key);
  const first = new Date(date.getFullYear(), date.getMonth(), 1, 12);
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0, 12);
  const count = Math.ceil((first.getDay() + last.getDate()) / 7) * 7;
  const start = shiftDay(dateKey(first), -first.getDay());
  return Array.from({ length: count }, (_, index) => {
    const value = shiftDay(start, index);
    const day = parseDay(value);
    return { key: value, number: day.getDate(), inMonth: day.getMonth() === date.getMonth(), weekend: [0, 6].includes(day.getDay()) };
  });
}

export function formatDay(key, options) {
  return new Intl.DateTimeFormat('en-US', options).format(parseDay(key));
}

export function formatTime(time) {
  const [hours, minutes] = time.split(':');
  return `${hours.padStart(2, '0')}:${minutes.padStart(2, '0')}`;
}

export function isPastEvent(day, time, now = new Date()) {
  const today = dateKey(now);
  return day < today || (day === today && time < `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`);
}

export function greeting(hour = new Date().getHours()) {
  return hour >= 5 && hour < 12 ? 'Morning' : hour >= 12 && hour < 18 ? 'Afternoon' : 'Evening';
}
