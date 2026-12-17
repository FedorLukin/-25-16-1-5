import { deadline, formatDay, selectTasks, shift } from './model.js';

export const $ = (selector) => document.querySelector(selector);
export const escape = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char],
  );

export function icon(name, size = 18) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" class="icon"><use href="/icons.svg#${name}"/></svg>`;
}

const pages = {
  tasks: ['list-todo', 'Мои задачи'],
  calendar: ['calendar-days', 'Календарь'],
  deadlines: ['calendar-clock', 'Контроль сроков'],
  stats: ['chart-pie', 'Статистика'],
};
export const sorts = { due: 'Срок', subject: 'Предмет', priority: 'Приоритет', status: 'Статус' };
export const dateChoices = {
  today: 'Сегодня',
  tomorrow: 'Завтра',
  late: 'Просроченные',
  soon: 'Ближайшие 7 дней и сегодня',
  later: 'Позже 7 дней',
};
export const newButton = `<button class="primary" data-action="create">${icon('plus', 19)}Новая задача</button>`;

function subjectDot(index) {
  return `<span class="dot color-${index % 7}"></span>`;
}

function renderSide(state) {
  const { tasks, subjects, page, filters } = state;
  const open = tasks.filter((task) => task.status !== state.completed);
  const late = open.filter((task) => task.due < state.today).length;
  $('#nav').innerHTML = Object.entries(pages)
    .map(([key, [symbol, label]]) => {
      const active = page === key && (key !== 'tasks' || !filters.subject);
      const count = key === 'tasks' ? open.length : key === 'deadlines' ? late : 0;
      return `<button data-page="${key}" class="nav-link ${active ? 'active' : ''}">
      ${icon(symbol, 20)}${label}${count ? `<small class="${key === 'deadlines' ? 'danger' : ''}">${count}</small>` : ''}</button>`;
    })
    .join('');
  $('#subjects').innerHTML =
    subjects
      .map((subject, index) => {
        const selected = page === 'tasks' && filters.subject === subject;
        const count = open.filter((task) => task.subject === subject).length;
        return `<button class="nav-link ${selected ? 'active' : ''}" data-subject="${index}" title="${escape(subject)}">
      ${subjectDot(index)}<span class="truncate">${escape(subject)}</span><small>${count}</small></button>`;
      })
      .join('') || '<p>Здесь появятся предметы из ваших задач</p>';
  $('#bell').classList.toggle(
    'has-alert',
    open.some((task) => task.due <= state.today),
  );
}

function renderBanner(state) {
  const { tasks, page, today } = state;
  const done = tasks.filter((task) => task.status === state.completed).length;
  const progress = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
  const day = formatDay(today, { weekday: 'long', month: 'long', day: 'numeric' });
  $('#banner').innerHTML =
    `<div class="date">${icon('calendar-days', 16)}${day[0].toUpperCase() + day.slice(1)}</div>
    <h1>${pages[page][1]}</h1>
    <div class="progress-label">Выполнено ${done} из ${tasks.length}<strong>${progress}%</strong></div>
    <progress max="100" value="${progress}" aria-label="Общий прогресс"></progress>`;
}

function dueLabel(day, today) {
  if (day === today) return 'Сегодня';
  if (day === shift(today, 1)) return 'Завтра';
  if (day === shift(today, -1)) return 'Вчера';
  return formatDay(day, {
    day: 'numeric',
    month: 'short',
    year: day.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric',
  });
}

export function statusIcon(index) {
  return index === 1
    ? '<span class="half"></span>'
    : icon(index === 0 ? 'circle-dashed' : 'circle-check', 16);
}

function row(task, state) {
  const { subjects, statuses, priorities, today } = state;
  const subject = subjects.indexOf(task.subject);
  const level = priorities.indexOf(task.priority);
  const status = statuses.indexOf(task.status);
  const title = escape(task.title);
  const type = deadline(task, today, state.completed);
  return `<article class="row ${type}" data-id="${task.id}">
    <div class="task">
      <button class="tick" data-action="complete" aria-label="${type === 'done' ? 'Вернуть' : 'Завершить'} задачу «${title}»">${icon('check', 14)}</button>
      <button class="task-title" data-action="edit" title="${title}">${title}</button>
    </div>
    <span class="subject color-${subject % 7}">${subjectDot(subject)}<span class="truncate" title="${escape(task.subject)}">${escape(task.subject)}</span></span>
    <span class="due" title="${formatDay(task.due, { dateStyle: 'long' })}">${icon('calendar', 15)}${dueLabel(task.due, today)}</span>
    <span class="priority level-${level}" title="${task.priority}"><span class="bars"><b></b><b></b><b></b></span>${task.priority}</span>
    <button class="status status-${status}" data-action="status" title="Изменить статус">${statusIcon(status)}${task.status}${icon('chevron-down', 13)}</button>
    <button class="more icon-btn" data-action="more" title="Действия с задачей">${icon('ellipsis', 20)}</button>
  </article>`;
}

export function table(tasks, state, sortable = false) {
  const labels = ['title', 'subject', 'due', 'priority', 'status']
    .map((key) => {
      const label = sorts[key] || 'Задача';
      if (!sortable || key === 'title') return `<span>${label}</span>`;
      const arrow = state.sort === key ? icon(state.direction > 0 ? 'arrow-up' : 'arrow-down', 13) : '';
      return `<button data-sort="${key}">${label}${arrow}</button>`;
    })
    .join('');
  return `<div class="table"><div class="row headings">${labels}</div>${tasks.map((task) => row(task, state)).join('')}</div>`;
}

function empty(symbol, message, actions = '') {
  return `<div class="empty"><div class="empty-icon">${icon(symbol, 32)}</div><h2>${message}</h2>${actions}</div>`;
}

function taskPage(state) {
  const { tasks, tab, filters, query } = state;
  const completed = tasks.filter((task) => task.status === state.completed).length;
  const visible = selectTasks(tasks, state);
  const tabs = [
    ['all', 'Все', tasks.length],
    ['open', 'Активные', tasks.length - completed],
    ['done', 'Выполненные', completed],
  ];
  const chips = Object.entries(filters)
    .filter(([, value]) => value)
    .map(
      ([key, value]) =>
        `<button class="chip" data-remove="${key}">${escape(key === 'date' ? dateChoices[value] : value)}${icon('x', 14)}</button>`,
    );
  const tools = `<div class="toolbar">
    <div class="tabs">${tabs.map(([key, title, count]) => `<button data-tab="${key}" class="${tab === key ? 'selected' : ''}">${title}<small>${count}</small></button>`).join('')}</div>
    <div class="actions">
      <button class="outline ${chips.length ? 'tinted' : ''}" data-action="filters" title="Фильтры">${icon('sliders-horizontal', 16)}<span>Фильтры</span></button>
      <button class="outline square ${state.sort ? 'tinted' : ''}" data-action="sort" title="Сортировка">${icon('arrow-up-down', 17)}</button>
      ${newButton}
    </div></div>
    ${chips.length ? `<div class="chips">${chips.join('')}<button class="link" data-action="clear-filters">Сбросить</button></div>` : ''}`;
  if (visible.length) return tools + table(visible, state, true);
  if (!tasks.length && !query && !chips.length && tab === 'all') {
    return (
      tools +
      empty(
        'clipboard-list',
        'Задач пока нет',
        `<p>Создайте первую задачу или начните с готового примера.</p>
       <button class="outline" data-action="examples">${icon('layers', 16)}Загрузить 12 примеров</button>`,
      )
    );
  }
  return (
    tools +
    empty('search', 'Задач не найдено', '<button class="link" data-page="tasks">Показать все задачи</button>')
  );
}

function deadlines(state) {
  const { tasks, today } = state;
  const groups = [
    ['late', 'Просроченные'],
    ['soon', 'Сегодня и следующие 7 дней'],
  ];
  const lists = groups
    .map(([key, title]) => {
      const group = tasks
        .filter((task) => deadline(task, today, state.completed) === key)
        .sort((a, b) => a.due.localeCompare(b.due));
      if (!group.length) return '';
      return `<section><h2 class="group ${key}">${title} <small>${group.length}</small></h2>${table(group, state)}</section>`;
    })
    .join('');
  return lists || empty('calendar-check-2', 'Нет просроченных и ближайших задач', newButton);
}

function calendar(state) {
  const { month, today, tasks, subjects } = state;
  const from = (new Date(month).getUTCDay() + 6) % 7;
  const name = formatDay(month, { month: 'long', year: 'numeric' }).replace(' г', '');
  let cells = '';
  for (let i = -from; i < 42 - from; i++) {
    const day = shift(month, i);
    if (i + from >= 35 && day.slice(0, 7) !== month.slice(0, 7)) break;
    const items = tasks.filter((task) => task.due === day);
    const first = items
      .slice(0, 2)
      .map((task) => {
        const index = subjects.indexOf(task.subject);
        return `<span class="event color-${index % 7} ${deadline(task, today, state.completed)}">${escape(task.title)}</span>`;
      })
      .join('');
    cells += `<button data-day="${day}" class="day ${day === today ? 'current' : ''} ${day.slice(0, 7) === month.slice(0, 7) ? '' : 'outside'}">
      <strong>${Number(day.slice(-2))}</strong>${first}${items.length > 2 ? `<small>+${items.length - 2}</small>` : ''}</button>`;
  }
  return `<div class="toolbar calendar-tools"><div class="actions">
    <h2>${name}</h2><button class="icon-btn" data-month="-1" title="Назад">${icon('chevron-left')}</button>
    <button class="icon-btn" data-month="1" title="Вперёд">${icon('chevron-right')}</button>
    <button class="link" data-month="0">Сегодня</button></div>${newButton}</div>
    <div class="calendar">${['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((d) => `<b>${d}</b>`).join('')}${cells}</div>`;
}

function stats(state) {
  const { subjects, statuses, tasks } = state;
  if (!tasks.length) return empty('chart-pie', 'Задач пока нет', newButton);
  const counts = statuses.map((s) => tasks.filter((task) => task.status === s).length);
  const angle = (n) => (360 * n) / tasks.length;
  return `<div class="reports"><section><h2>Статусы задач</h2>
    <div class="donut" style="--first:${angle(counts[0])}deg;--second:${angle(counts[0] + counts[1])}deg"><strong>${tasks.length}</strong></div>
    ${statuses.map((status, i) => `<div class="metric status-${i}">${statusIcon(i)}${status}<b>${counts[i]}</b></div>`).join('')}</section>
    <section><h2>Выполнено по предметам</h2>${subjects
      .map((s, i) => {
        const group = tasks.filter((t) => t.subject === s);
        const n = group.filter((t) => t.status === state.completed).length;
        return `<button data-subject="${i}" class="metric">${subjectDot(i)}<span class="truncate">${escape(s)}</span><b>${n} / ${group.length}</b></button>
        <progress class="color-${i % 7}" value="${n}" max="${group.length}"></progress>`;
      })
      .join('')}</section></div>`;
}

export function render(state) {
  state.subjects = [...new Set(state.tasks.map((task) => task.subject))];
  renderSide(state);
  renderBanner(state);
  const views = { tasks: taskPage, calendar, deadlines, stats };
  $('#content').innerHTML = views[state.page](state);
}
