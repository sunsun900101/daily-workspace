import { dateKey, parseDay, shiftDay, shiftMonth, monthDays, formatDay, formatTime, isPastEvent, greeting } from './dates.js';
import { loadWorkspace, emptyDay, ensureDay, updateTask, addBonus, removeEmptyBonus, saveEvent, removeEvent, hasRecord } from './store.js';
import { fitBrandRail } from './brand-rail.js';
import { animateElement } from './motion.js';
import { initializeSignIn } from './sign-in.js';
import { initializeAccount, syncMessages } from './account.js';

const main = document.querySelector('.workspace__main');
const shell = document.querySelector('.workspace');
const navigation = document.querySelector('.navigation');
const announcement = document.querySelector('.announcement');
const signIn = initializeSignIn(document.querySelector('.sign-in'));
let storage;
try { storage = window.localStorage; } catch { storage = null; }
let workspace = loadWorkspace(storage);
const state = {
  today: dateKey(), calendarDay: dateKey(), calendarMonth: dateKey(), reviewDay: shiftDay(dateKey(), -1),
  drafts: {}, removed: null, page: '', transition: false,
};
const account = initializeAccount({
  storage,
  onWorkspace(value, { reset = false } = {}) {
    workspace = value;
    if (reset) {
      state.drafts = {};
      state.removed = null;
    }
    render();
  },
  onChange() {
    updateAccountStatus();
    if (state.page === 'account' || main.querySelector('.cloud-loading')) render();
  },
});
const pages = {
  today: { name: 'Today', subtitle: 'Daily Focus', line: 'Three things that matter today.' },
  calendar: { name: 'Calendar', subtitle: 'To-do List', line: 'Keep your own daylog.' },
  review: { name: 'Review', subtitle: 'Blank & Gratitude', line: 'What mattered today.' },
  account: { name: 'Account', subtitle: 'Set your pace.', line: 'Set your pace.' },
};
const escapeHTML = (value = '') => String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const icon = (name, extraClass = '') => {
  const paths = {
    back: '<path d="m14 5-7 7 7 7"/>', next: '<path d="m10 5 7 7-7 7"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', check: '<path pathLength="1" d="m5 12 4 4L19 6"/>', close: '<path d="m6 6 12 12M6 18 18 6"/>',
    moon: '<path d="M19 15A8 8 0 0 1 9 5a8 8 0 1 0 10 10Z"/>',
    cloud: '<path d="M5 18h13a4 4 0 0 0 0-8 6 6 0 0 0-11-1 4.5 4.5 0 0 0-2 9Z"/><path d="m16 3 1-2m5 6 2-1"/>',
  };
  return `<svg class="icon${extraClass ? ` ${extraClass}` : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.plus}</svg>`;
};

function persist() {
  const saved = account.persist(workspace);
  if (!account.state.user) {
    const notice = document.querySelector('.save-notice');
    notice.textContent = 'Your changes are here for now, but this browser cannot save them. Keep this tab open.';
    notice.hidden = saved;
  }
  return saved ? (account.state.user ? 'local' : true) : false;
}

function updateAccountStatus() {
  const value = account.state;
  for (const button of document.querySelectorAll('[data-google-sign-in]')) button.disabled = !value.enabled || value.initializing || value.busy;
  const note = document.querySelector('.sign-in__note');
  note.textContent = value.message || (value.enabled ? 'Sign in to keep your pages across devices.' : 'Google sign-in is not available yet.');
  const notice = document.querySelector('.save-notice');
  const problem = value.user && ['offline', 'conflict', 'local-error'].includes(value.status);
  notice.hidden = !problem;
  if (problem) notice.innerHTML = `${escapeHTML(syncMessages[value.status])} <a href="#account">Open Account</a>`;
}

function announce(message) { announcement.textContent = message; }
const feedbackTimers = new WeakMap();
function showSaveFeedback(element, saved, delay = 0) {
  if (!element) return;
  const previous = feedbackTimers.get(element);
  window.clearTimeout(previous?.show);
  window.clearTimeout(previous?.hide);
  const timers = {};
  feedbackTimers.set(element, timers);
  timers.show = window.setTimeout(() => {
    if (!element.isConnected) return;
    element.textContent = saved === 'local' ? 'Saved on this device' : saved ? 'Saved' : 'Here for now. Keep this tab open.';
    element.classList.add('save-feedback--visible');
    if (saved) timers.hide = window.setTimeout(() => element.classList.remove('save-feedback--visible'), 1600);
  }, saved ? delay : 0);
}
function day(key) { return workspace.days[key] || emptyDay(); }
function draft() { return state.drafts[state.calendarDay] ??= { id: null, time: '', text: '', kind: 'plan', open: false }; }
function dateStamp(key) {
  return `<p class="date-stamp"><span>Date:</span> <time datetime="${key}">${key} <span aria-hidden="true">|</span> ${formatDay(key, { weekday: 'long' })}</time></p>`;
}

function pageLayout(name, content) {
  const page = pages[name];
  const key = name === 'calendar' ? state.calendarDay : state.today;
  return `<div class="page page--${name}">
    <div class="page__topline"><a class="page__back" href="#home" aria-label="Back to home">${icon('back')}<span>Home</span></a>${name !== 'account' ? dateStamp(key) : '<span class="page__quiet-note">A space of your own.</span>'}</div>
    <div class="page__layout">
      <header class="page-heading"><h1 class="page-heading__title" tabindex="-1">[ ${page.name} ]</h1><p class="page-heading__subtitle">${page.subtitle}</p></header>
      <div class="page__content">${content}</div>
    </div>
    <footer class="page__footer"><span>Daily Workspace</span><span>A little room for your day.</span></footer>
  </div>`;
}

function welcomeView() {
  const hello = greeting();
  const mark = hello === 'Morning' ? '<img class="welcome__weather" src="./images/sun.svg" alt="" width="17" height="17" />' : icon(hello === 'Evening' ? 'moon' : 'cloud', 'welcome__weather');
  return `<section class="welcome" aria-labelledby="welcome-title">
    <p class="welcome__edition">ISSUE 02 <span>—</span> A daily practice</p>
    <div class="welcome__content">
      <img class="welcome__flower" src="./images/flower.svg" alt="" width="126" height="121" />
      <header class="welcome__intro">
        <h1 class="welcome__title" id="welcome-title" tabindex="-1">${hello}${mark}</h1>
        <p class="welcome__date"><time datetime="${state.today}">${formatDay(state.today, { weekday: 'short', month: 'short', day: '2-digit', year: 'numeric' })}</time></p>
      </header>
      <p class="welcome__description">A quiet space to plan,<br />focus, and reflect.</p>
      <button class="button welcome__button" type="button" data-action="open-sign-in" aria-haspopup="dialog" aria-controls="sign-in-dialog">set up today</button>
    </div>
    <p class="welcome__footnote">Less to do. More room to be.</p>
  </section>`;
}

function homeView() {
  const date = parseDay(state.today);
  return `<section class="home" aria-labelledby="home-title">
    <header class="home__header"><h1 class="home__heading" id="home-title" tabindex="-1">Your daily workspace.</h1>
      <div class="home__date"><span class="home__date-label">Date:</span><time datetime="${state.today}"><span class="home__year">${date.getFullYear()}</span><span class="home__day">${state.today.slice(5)}</span></time></div>
    </header>
    <nav class="home-menu" aria-label="Choose your space">${Object.entries(pages).map(([key, page], index) => `
      <a class="home-menu__item" href="#${key}" data-home-link="${key}"><span class="home-menu__number">0${index + 1}</span><span class="home-menu__content"><span class="home-menu__title">[ ${page.name} ]</span><span class="home-menu__description">— ${page.line}</span></span></a>`).join('')}
    </nav>
  </section>`;
}

function taskRow(task, index, group, readonly = false) {
  const number = String(index + (group === 'bonus' ? 4 : 1)).padStart(2, '0');
  const name = group === 'focus' ? 'Priority' : 'Bonus';
  return `<li class="task-row${group === 'bonus' ? ' task-row--bonus' : ''}${task.done ? ' task-row--done' : ''}">
    ${readonly ? '' : `<label class="task-row__check"><input class="task-row__checkbox" type="checkbox" data-task-check="${group}" data-index="${index}" aria-label="Mark ${name.toLowerCase()} ${index + 1} complete" ${task.done ? 'checked' : ''} ${!task.text.trim() ? 'disabled' : ''}/><span class="task-row__checkmark">${icon('check')}</span></label>`}
    ${readonly ? `<span class="task-row__number">${number}<span aria-hidden="true"> /</span></span>` : `<label class="task-row__number" for="${group}-${index}">${number}<span aria-hidden="true"> /</span></label>`}
    ${readonly ? `<p class="task-row__reading">${escapeHTML(task.text) || '<span class="visually-hidden">Left open</span>'}</p>` : `<input class="task-row__input" id="${group}-${index}" type="text" maxlength="240" autocomplete="off" data-task="${group}" data-index="${index}" value="${escapeHTML(task.text)}" aria-label="${name} ${index + 1}" />`}
    ${!readonly && group === 'bonus' ? `<button class="task-row__remove" type="button" data-action="remove-empty-bonus" data-index="${index}" aria-label="Remove empty bonus ${index + 1}" ${task.text.trim() ? 'disabled' : ''}>${icon('close')}</button>` : ''}
  </li>`;
}

function todayView() {
  const record = day(state.today);
  return pageLayout('today', `<section class="focus" aria-labelledby="focus-label">
    <h2 class="section-caption" id="focus-label">— Three things that matter today.</h2>
    <ol class="task-list task-list--focus">${record.focus.map((task, i) => taskRow(task, i, 'focus')).join('')}</ol>
    <p class="save-feedback focus__saved" role="status"></p>
  </section><section class="bonus" aria-labelledby="bonus-label">
    <h2 class="section-caption" id="bonus-label">— Bonus.</h2>
    <ol class="task-list task-list--bonus" start="4" ${record.bonus.length ? '' : 'hidden'}>${record.bonus.map((task, i) => taskRow(task, i, 'bonus')).join('')}</ol>
    <div class="bonus__actions"><button class="text-button bonus__add" type="button" data-action="add-bonus" ${record.bonus.length >= 50 ? 'disabled' : ''}>${icon('plus')}Add something else</button></div>
  </section>`);
}

function calendarMarkup() {
  return `<section class="calendar" aria-label="Choose a date">
    <header class="calendar__header">
      <h2 class="calendar__title" aria-live="polite">${formatDay(state.calendarMonth, { month: 'long' })}<span class="calendar__year">${formatDay(state.calendarMonth, { year: 'numeric' })}</span></h2>
      <div class="calendar__navigation" role="group" aria-label="Change month"><button class="icon-button" type="button" data-action="previous-month" aria-label="Previous month">${icon('back')}</button><button class="icon-button" type="button" data-action="next-month" aria-label="Next month">${icon('next')}</button></div>
    </header>
    <div class="calendar__weekdays" aria-hidden="true">${['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((label, index) => `<span class="calendar__weekday${[0, 6].includes(index) ? ' calendar__weekday--weekend' : ''}">${label}</span>`).join('')}</div>
    <div class="calendar__days">${monthDays(state.calendarMonth).map((entry) => {
      const today = entry.key === state.today;
      const selected = entry.key === state.calendarDay;
      const hasEvents = Boolean(workspace.days[entry.key]?.events.length);
      return `<button class="calendar__day${!entry.inMonth ? ' calendar__day--outside' : ''}${entry.weekend ? ' calendar__day--weekend' : ''}${today ? ' calendar__day--today' : ''}${selected ? ' calendar__day--selected' : ''}" type="button" data-date="${entry.key}" aria-pressed="${selected}" ${today ? 'aria-current="date"' : ''} aria-label="${formatDay(entry.key, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}${hasEvents ? ', has plans' : ''}">${entry.number}</button>`;
    }).join('')}</div>
    <footer class="calendar__footer"><span class="calendar__legend"><span aria-hidden="true"></span> Today</span><button class="text-button" type="button" data-action="calendar-today">Back to today</button></footer>
  </section>`;
}

function timelineMarkup() {
  const events = [...day(state.calendarDay).events].sort((a, b) => a.time.localeCompare(b.time));
  return `<section class="daylog" aria-labelledby="daylog-title"><h2 class="section-caption" id="daylog-title">— Keep your own daylog.</h2>
    <p class="daylog__date">${formatDay(state.calendarDay, { weekday: 'long', month: 'short', day: 'numeric' })}</p>
    ${events.length ? `<ol class="timeline">${events.map((event) => `<li class="timeline__item${isPastEvent(state.calendarDay, event.time) ? ' timeline__item--past' : ''}${event.kind === 'room' ? ' timeline__item--room' : ''}"><button class="timeline__event" type="button" data-edit-event="${event.id}" aria-label="Edit ${escapeHTML(event.text)}, ${formatTime(event.time)}"><span class="timeline__dot" aria-hidden="true"></span><time class="timeline__time" datetime="${state.calendarDay}T${event.time}">${formatTime(event.time)}</time><span class="timeline__text">${escapeHTML(event.text)}${event.kind === 'room' ? '<span class="timeline__kind">a little room</span>' : ''}</span></button></li>`).join('')}</ol>` : '<div class="daylog__empty"><span class="daylog__empty-line" aria-hidden="true"></span><p>Nothing planned.<br />A little room in your day.</p></div>'}
    ${state.removed?.day === state.calendarDay ? '<p class="daylog__undo">Plan removed. <button class="text-button" type="button" data-action="undo-event">Undo</button></p>' : ''}
  </section>`;
}

function eventFormMarkup() {
  const value = draft();
  const [hour = '', minute = ''] = value.time.split(':');
  const timeOptions = (count, selected, placeholder) => `<option value="">${placeholder}</option>${Array.from({ length: count }, (_, index) => {
    const option = String(index).padStart(2, '0');
    return `<option value="${option}" ${option === selected ? 'selected' : ''}>${option}</option>`;
  }).join('')}`;
  return `<div class="event-entry"><button class="text-button event-entry__toggle" type="button" data-action="open-event" aria-expanded="${value.open}" aria-controls="event-form">${icon('plus')}Add something else</button>
    <form class="event-form" id="event-form" ${value.open ? '' : 'hidden'}>
      <div class="event-form__fields">
        <fieldset class="time-picker"><legend class="visually-hidden">Time (24-hour)</legend>
          <label class="time-picker__field"><span class="visually-hidden">Hour (00–23)</span><select class="time-picker__select" name="hour" required>${timeOptions(24, hour, 'HH')}</select></label>
          <span class="time-picker__separator" aria-hidden="true">:</span>
          <label class="time-picker__field"><span class="visually-hidden">Minute (00–59)</span><select class="time-picker__select" name="minute" required>${timeOptions(60, minute, 'MM')}</select></label>
        </fieldset>
        <label class="event-form__text-label"><span class="visually-hidden">What would you like to do?</span><input class="event-form__text" name="text" type="text" value="${escapeHTML(value.text)}" placeholder="A small intention…" maxlength="240" autocomplete="off" required /></label><button class="button event-form__submit" type="submit">${value.id ? 'Save' : 'Add'}</button>
      </div>
      ${value.id ? '<div class="event-form__actions"><button class="text-button" type="button" data-action="remove-event">Remove this plan</button><button class="text-button" type="button" data-action="cancel-event">Cancel</button></div>' : ''}
    </form><p class="save-feedback event-entry__saved" role="status"></p></div>`;
}

function calendarView() {
  return pageLayout('calendar', `<div class="planner">${timelineMarkup()}<div class="planner__calendar">${calendarMarkup()}${eventFormMarkup()}</div></div>`);
}

function dateSelector() {
  const latest = state.today;
  return `<div class="review-selector" role="group" aria-label="Choose a review date">
    <label class="review-selector__label" for="review-date">Revisit a day</label>
    <div class="review-selector__controls">
      <button class="icon-button" type="button" data-action="previous-review" aria-label="Previous day">${icon('back')}</button>
      <input class="review-selector__input" id="review-date" type="date" value="${state.reviewDay}" max="${latest}" aria-describedby="review-date-hint" data-review-date />
      <button class="icon-button" type="button" data-action="next-review" aria-label="Next day" ${state.reviewDay >= latest ? 'disabled' : ''}>${icon('next')}</button>
    </div>
    <p class="review-selector__hint" id="review-date-hint">Choose a date to revisit your tasks and reflections.</p>
  </div>`;
}

function journalReadingMarkup(value) {
  return value.trim() ? escapeHTML(value) : '<span class="journal__empty">Left open.</span>';
}

function journalMarkup(key, context) {
  const record = day(key);
  const isToday = context === 'today';
  const label = isToday ? "Today's reflections" : `Reflections for ${formatDay(key, { month: 'long', day: 'numeric', year: 'numeric' })}`;
  return `<section class="journal journal--${context}" aria-label="${label}">
    ${[['blank', 'A moment you left open.'], ['gratitude', 'Something small, worth keeping.']].map(([field, prompt]) => {
      const name = isToday ? `Today's ${field}` : field === 'blank' ? 'Blank' : 'Gratitude';
      const id = `journal-${context}-${field}`;
      if (!isToday) return `<div class="journal__field"><h3 class="journal__label" id="${id}-label">— ${name}.</h3><p class="journal__reading" id="${id}" data-journal-reading="${field}" data-journal-date="${key}" aria-labelledby="${id}-label">${journalReadingMarkup(record[field])}</p></div>`;
      return `<label class="journal__field" for="${id}"><span class="journal__label">${name}.</span><span class="journal__prompt">${prompt}</span><textarea class="journal__input" id="${id}" data-journal="${field}" data-journal-date="${key}" rows="4" maxlength="4000" spellcheck="true">${escapeHTML(record[field])}</textarea></label>`;
    }).join('')}
    ${isToday ? '<p class="journal__saved save-feedback" role="status"></p>' : ''}
  </section>`;
}

function reviewHistoryMarkup() {
  const record = day(state.reviewDay);
  return `${dateSelector()}<div class="reflection">
    <section class="reflection__tasks" aria-labelledby="review-focus"><h2 class="section-caption" id="review-focus">— ${state.reviewDay === state.today ? 'Three things that matter today.' : 'The things that mattered.'}</h2><ol class="task-list task-list--readonly">${record.focus.map((task, i) => taskRow(task, i, 'focus', true)).join('')}</ol><h3 class="section-caption reflection__bonus-title">— Bonus.</h3><ol class="task-list task-list--readonly" start="4">${record.bonus.map((task, i) => taskRow(task, i, 'bonus', true)).join('')}</ol><p class="reflection__empty" ${hasRecord(record) ? 'hidden' : ''}>This day is still a blank page.</p></section>
    ${journalMarkup(state.reviewDay, 'selected')}
  </div>`;
}

function reviewView() {
  return pageLayout('review', `<section class="review-today" aria-labelledby="review-today-title">
    <header class="review-intro"><h2 class="section-caption" id="review-today-title">— What mattered today.</h2></header>
    ${journalMarkup(state.today, 'today')}
  </section><section class="review-history" aria-label="Daily summaries">${reviewHistoryMarkup()}</section>`);
}

function refreshReview(focusSelector, previousDay) {
  main.querySelector('.review-history').innerHTML = reviewHistoryMarkup();
  if (previousDay !== state.reviewDay) {
    const direction = state.reviewDay > previousDay ? 1 : -1;
    animateElement(main.querySelector('.reflection'), [
      { opacity: 0, transform: `translateX(${direction * 10}px)` },
      { opacity: 1, transform: 'translateX(0)' },
    ]);
  }
  main.querySelector(focusSelector)?.focus({ preventScroll: true });
  announce(`Showing ${formatDay(state.reviewDay, { month: 'long', day: 'numeric', year: 'numeric' })}.`);
}

function accountView() {
  const { user, enabled, initializing, loading, busy, status, message } = account.state;
  const unavailable = !enabled || initializing || busy;
  const name = user?.user_metadata?.full_name || user?.user_metadata?.name || 'Your workspace';
  return pageLayout('account', `<section class="account" aria-labelledby="account-title">
    <div class="account__avatar"><img src="./images/flower.svg" alt="" width="76" height="73" /></div>
    <h2 class="account__title" id="account-title">${user ? escapeHTML(name) : 'Daily Workspace'}</h2>
    <p class="account__status">${user ? 'Signed in with Google' : 'Guest mode'}</p>
    ${user ? `<p class="account__email">${escapeHTML(user.email)}</p>
    <p class="account__privacy">A private space, wherever you are.<br />Your pages sync across your devices.</p>
    <p class="account__sync" role="status">${escapeHTML(message || syncMessages[status] || '')}</p>
    <div class="account__actions">
      <button class="text-button" type="button" data-account-action="retry-cloud" ${busy ? 'disabled' : ''}>${loading ? 'Retry' : 'Sync now'}</button>
      <button class="text-button" type="button" data-account-action="download-pages" ${loading ? 'disabled' : ''}>Download a copy</button>
      ${status === 'conflict' ? '<button class="text-button" type="button" data-account-action="use-cloud-copy">Load cloud copy</button>' : ''}
    </div>
    ${account.guestCount() ? `<div class="account__import"><p>You have guest pages in this browser. Importing adds days that aren't already in your account.</p><button class="button" type="button" data-account-action="import-guest" ${busy || loading ? 'disabled' : ''}>Import guest pages</button></div>` : ''}
    <button class="text-button account__sign-out" type="button" data-account-action="sign-out" ${busy ? 'disabled' : ''}>Sign out</button>` : `
    <p class="account__privacy">Your pages stay in this browser.<br />They aren't synced across devices.</p>
    <div class="account__connection">
      <button class="button button--pill account__google" type="button" data-google-sign-in aria-describedby="account-sign-in-note" ${unavailable ? 'disabled' : ''}><span class="account__google-mark" aria-hidden="true">G</span>Sign in with Google</button>
      <p class="account__connection-note" id="account-sign-in-note">${escapeHTML(message || (enabled ? 'Sign in to keep your pages across devices.' : 'Google sign-in is not available yet.'))}</p>
    </div>`}
    <a class="text-button account__home" href="#home">— Back to your workspace —</a>
  </section>`);
}

function render({ focus = false } = {}) {
  const hash = window.location.hash.slice(1);
  const page = ['welcome', 'home', ...Object.keys(pages)].includes(hash) ? hash : 'welcome';
  if (page === 'review' && state.page !== 'review') state.reviewDay = shiftDay(state.today, -1);
  state.page = page;
  state.transition = false;
  shell.dataset.page = page;
  navigation.hidden = !(page in pages);
  for (const link of navigation.querySelectorAll('a')) {
    if (link.hash === `#${page}`) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  const loading = (account.state.initializing || account.state.loading) && ['today', 'calendar', 'review'].includes(page);
  main.innerHTML = loading ? pageLayout(page, `<section class="cloud-loading" aria-live="polite"><p>${escapeHTML(account.state.message || 'Opening your pages…')}</p><div class="cloud-loading__actions"><a class="text-button" href="#account">Open Account</a></div></section>`) : ({ welcome: welcomeView, home: homeView, today: todayView, calendar: calendarView, review: reviewView, account: accountView })[page]();
  updateAccountStatus();
  document.title = `${page in pages ? `${pages[page].name} — ` : ''}Daily Workspace`;
  if (focus) main.querySelector('h1')?.focus({ preventScroll: true });
}

function refreshCalendar(focusSelector, { dayChanged = false, monthChanged = false, eventsChanged = false, formChanged = false, highlightId = null } = {}) {
  if (dayChanged) main.querySelector('.date-stamp').outerHTML = dateStamp(state.calendarDay);
  if (dayChanged || eventsChanged) main.querySelector('.daylog').outerHTML = timelineMarkup();
  if (monthChanged) main.querySelector('.calendar').outerHTML = calendarMarkup();
  else {
    for (const button of main.querySelectorAll('[data-date]')) {
      const selected = button.dataset.date === state.calendarDay;
      button.classList.toggle('calendar__day--selected', selected);
      const hasEvents = Boolean(workspace.days[button.dataset.date]?.events.length);
      button.setAttribute('aria-label', `${formatDay(button.dataset.date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}${hasEvents ? ', has plans' : ''}`);
      button.setAttribute('aria-pressed', String(selected));
    }
  }
  if (dayChanged || formChanged) main.querySelector('.event-entry').outerHTML = eventFormMarkup();
  if (dayChanged) animateElement(main.querySelector('.daylog'), [{ opacity: 0 }, { opacity: 1 }]);
  if (highlightId) {
    const item = main.querySelector(`[data-edit-event="${highlightId}"]`)?.closest('.timeline__item');
    animateElement(item, [
      { backgroundColor: 'rgb(90 74 9 / 12%)', offset: 0 },
      { backgroundColor: 'rgb(90 74 9 / 12%)', offset: .35 },
      { backgroundColor: 'transparent', offset: 1 },
    ], { duration: 1200, easing: 'ease-out' });
  }
  if (focusSelector) main.querySelector(focusSelector)?.focus({ preventScroll: true });
}

function selectCalendarDay(key) {
  const dayChanged = state.calendarDay !== key;
  const monthChanged = state.calendarMonth.slice(0, 7) !== key.slice(0, 7);
  state.calendarDay = state.calendarMonth = key;
  refreshCalendar(`[data-date="${key}"]`, { dayChanged, monthChanged });
}

function reindexBonusRows() {
  for (const [index, row] of [...main.querySelectorAll('.task-list--bonus .task-row:not(.task-row--removing)')].entries()) {
    const input = row.querySelector('[data-task]');
    const checkbox = row.querySelector('[data-task-check]');
    const number = row.querySelector('.task-row__number');
    const remove = row.querySelector('.task-row__remove');
    input.id = `bonus-${index}`;
    input.dataset.index = checkbox.dataset.index = remove.dataset.index = index;
    input.setAttribute('aria-label', `Bonus ${index + 1}`);
    checkbox.setAttribute('aria-label', `Mark bonus ${index + 1} complete`);
    remove.setAttribute('aria-label', `Remove empty bonus ${index + 1}`);
    number.htmlFor = input.id;
    number.innerHTML = `${String(index + 4).padStart(2, '0')}<span aria-hidden="true"> /</span>`;
  }
  main.querySelector('[data-action="add-bonus"]').disabled = day(state.today).bonus.length >= 50;
}

main.addEventListener('click', async (event) => {
  const homeLink = event.target.closest('[data-home-link]');
  if (homeLink && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    if (state.transition) return;
    state.transition = true;
    homeLink.classList.add('home-menu__item--chosen');
    main.querySelector('.home-menu').classList.add('home-menu--leaving');
    const delay = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 190;
    window.setTimeout(() => { window.location.hash = homeLink.hash; }, delay);
    return;
  }
  const dateButton = event.target.closest('[data-date]');
  if (dateButton) {
    selectCalendarDay(dateButton.dataset.date);
    return;
  }
  const edit = event.target.closest('[data-edit-event]');
  if (edit) {
    const record = day(state.calendarDay).events.find((entry) => entry.id === edit.dataset.editEvent);
    if (record) state.drafts[state.calendarDay] = { ...record, open: true };
    refreshCalendar('.event-form__text', { formChanged: true });
    return;
  }
  const action = event.target.closest('[data-action]')?.dataset.action;
  switch (action) {
    case 'open-sign-in':
      if (account.state.user) window.location.hash = 'home';
      else signIn.open();
      break;
    case 'add-bonus': {
      if (!addBonus(workspace, state.today)) return;
      persist();
      const list = main.querySelector('.task-list--bonus');
      const first = list.hidden;
      const index = day(state.today).bonus.length - 1;
      const trigger = document.activeElement;
      list.insertAdjacentHTML('beforeend', taskRow(day(state.today).bonus[index], index, 'bonus'));
      list.hidden = false;
      const row = list.lastElementChild;
      const target = first ? list : row;
      const height = target.getBoundingClientRect().height;
      reindexBonusRows();
      announce('Another line, if you need it.');
      await animateElement(target, [
        { height: '0px', minHeight: '0px', opacity: 0, overflow: 'hidden', ...(first ? { marginTop: '0px' } : {}) },
        { height: `${height}px`, minHeight: '0px', opacity: 1, overflow: 'hidden', ...(first ? { marginTop: '20px' } : {}) },
      ]);
      if (row.isConnected && row === list.lastElementChild && document.activeElement === trigger) row.querySelector('input[data-task]').focus();
      break;
    }
    case 'remove-empty-bonus': {
      const button = event.target.closest('[data-action]');
      const index = Number(button.dataset.index);
      if (!removeEmptyBonus(workspace, state.today, index)) return;
      const row = button.closest('.task-row');
      const list = row.parentElement;
      const height = row.getBoundingClientRect().height;
      const number = row.querySelector('.task-row__input').id;
      const needsFocus = row.contains(document.activeElement);
      row.classList.add('task-row--removing');
      row.inert = true;
      // Release IDs before remaining rows receive their new positions.
      row.querySelector('.task-row__input').removeAttribute('id');
      row.querySelector(`label[for="${number}"]`).removeAttribute('for');
      reindexBonusRows();
      if (needsFocus) main.querySelector('[data-action="add-bonus"]').focus({ preventScroll: true });
      persist();
      announce('Empty bonus line removed.');
      if (!day(state.today).bonus.length) animateElement(list, [{ marginTop: '20px' }, { marginTop: '0px' }]);
      await animateElement(row, [
        { height: `${height}px`, minHeight: '0px', opacity: 1, overflow: 'hidden' },
        { height: '0px', minHeight: '0px', opacity: 0, overflow: 'hidden' },
      ]);
      row.remove();
      if (!list.children.length) list.hidden = true;
      break;
    }
    case 'previous-month': case 'next-month':
      state.calendarMonth = shiftMonth(state.calendarMonth, action === 'previous-month' ? -1 : 1);
      refreshCalendar(`[data-action="${action}"]`, { monthChanged: true });
      break;
    case 'calendar-today':
      selectCalendarDay(state.today);
      break;
    case 'open-event':
      if (draft().id) state.drafts[state.calendarDay] = { id: null, time: '', text: '', kind: 'plan', open: true };
      else draft().open = !draft().open;
      refreshCalendar(draft().open ? '[name="hour"]' : '[data-action="open-event"]', { formChanged: true });
      break;
    case 'cancel-event':
      state.drafts[state.calendarDay] = { id: null, time: '', text: '', kind: 'plan', open: false };
      refreshCalendar('[data-action="open-event"]', { formChanged: true });
      break;
    case 'remove-event': {
      const record = day(state.calendarDay).events.find((entry) => entry.id === draft().id);
      if (!record) return;
      state.removed = { day: state.calendarDay, record: { ...record } };
      removeEvent(workspace, state.calendarDay, record.id);
      delete state.drafts[state.calendarDay];
      const saved = persist();
      refreshCalendar('[data-action="undo-event"]', { eventsChanged: true, formChanged: true });
      showSaveFeedback(main.querySelector('.event-entry__saved'), saved);
      announce('Plan removed. You can undo this.');
      break;
    }
    case 'undo-event': {
      if (!state.removed) return;
      const highlightId = state.removed.record.id;
      saveEvent(workspace, state.removed.day, state.removed.record);
      state.removed = null;
      const saved = persist();
      refreshCalendar('[data-action="open-event"]', { eventsChanged: true, highlightId });
      showSaveFeedback(main.querySelector('.event-entry__saved'), saved);
      announce('Plan restored.');
      break;
    }
    case 'previous-review': case 'next-review': {
      const key = shiftDay(state.reviewDay, action === 'previous-review' ? -1 : 1);
      if (key > state.today) return;
      const previousDay = state.reviewDay;
      state.reviewDay = key;
      refreshReview(action === 'next-review' && key === state.today ? '[data-review-date]' : `[data-action="${action}"]`, previousDay);
      break;
    }
  }
});

main.addEventListener('input', (event) => {
  const field = event.target;
  if (field.matches('[data-task]')) {
    updateTask(workspace, state.today, field.dataset.task, Number(field.dataset.index), { text: field.value });
    const row = field.closest('.task-row');
    const value = day(state.today)[field.dataset.task][Number(field.dataset.index)];
    row.classList.toggle('task-row--done', value.done);
    row.querySelector('.task-row__checkbox').disabled = !value.text.trim();
    row.querySelector('.task-row__checkbox').checked = value.done;
    const remove = row.querySelector('.task-row__remove');
    if (remove) remove.disabled = Boolean(value.text.trim());
    showSaveFeedback(row.closest('section').querySelector('.save-feedback'), persist(), 400);
  } else if (field.matches('[data-journal]')) {
    if (!field.closest('.journal--today') || field.dataset.journalDate !== state.today) return;
    ensureDay(workspace, field.dataset.journalDate)[field.dataset.journal] = field.value;
    const saved = persist();
    // The selected summary displays today's changes without becoming editable.
    for (const reading of main.querySelectorAll('[data-journal-reading]')) {
      if (reading.dataset.journalDate !== field.dataset.journalDate || reading.dataset.journalReading !== field.dataset.journal) continue;
      reading.innerHTML = journalReadingMarkup(field.value);
    }
    showSaveFeedback(field.closest('.journal').querySelector('.journal__saved'), saved, 400);
    main.querySelector('.reflection__empty').hidden = hasRecord(day(state.reviewDay));
  } else if (field.closest('#event-form')) {
    if (['hour', 'minute'].includes(field.name)) {
      draft().time = `${field.form.elements.hour.value}:${field.form.elements.minute.value}`;
    } else if (field.name === 'text') {
      draft().text = field.value;
      field.setCustomValidity('');
    }
  }
});

main.addEventListener('change', (event) => {
  const field = event.target;
  if (field.matches('[data-task-check]')) {
    updateTask(workspace, state.today, field.dataset.taskCheck, Number(field.dataset.index), { done: field.checked });
    field.closest('.task-row').classList.toggle('task-row--done', field.checked);
    showSaveFeedback(field.closest('section').querySelector('.save-feedback'), persist());
  } else if (field.matches('[data-review-date]')) {
    if (parseDay(field.value) && field.value <= state.today) {
      const previousDay = state.reviewDay;
      state.reviewDay = field.value;
      refreshReview('[data-review-date]', previousDay);
    } else {
      field.value = state.reviewDay;
      announce('Choose today or an earlier day.');
    }
  }
});

main.addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.target;
  if (form.id === 'event-form') {
    const fields = new FormData(form);
    const text = String(fields.get('text')).trim();
    if (!text) {
      form.elements.text.setCustomValidity('Add a few words for this plan.');
      form.elements.text.reportValidity();
      return;
    }
    const editing = Boolean(draft().id);
    const time = `${fields.get('hour')}:${fields.get('minute')}`;
    const record = { id: draft().id || crypto.randomUUID(), time, text, kind: draft().kind };
    if (!saveEvent(workspace, state.calendarDay, record)) return;
    state.drafts[state.calendarDay] = { id: null, time: '', text: '', kind: 'plan', open: true };
    state.removed = null;
    const saved = persist();
    refreshCalendar(editing ? `[data-edit-event="${record.id}"]` : '[name="hour"]', { eventsChanged: true, formChanged: true, highlightId: record.id });
    showSaveFeedback(main.querySelector('.event-entry__saved'), saved);
    announce(editing ? 'Your plan has been updated.' : 'A little space, set aside.');
  }
});

document.querySelector('.skip-link').addEventListener('click', (event) => {
  event.preventDefault();
  main.focus();
});
window.addEventListener('hashchange', () => { render({ focus: true }); window.scrollTo(0, 0); });
function syncDate() {
  const current = dateKey();
  if (!document.hidden && current !== state.today) {
    if (state.calendarDay === state.today) state.calendarDay = state.calendarMonth = current;
    if (state.reviewDay === shiftDay(state.today, -1) || state.reviewDay >= current) state.reviewDay = shiftDay(current, -1);
    state.today = current;
    render();
  }
}
document.addEventListener('visibilitychange', syncDate);
window.setInterval(syncDate, 60_000);
fitBrandRail(document.querySelector('.brand-rail'));
render();
account.start();
