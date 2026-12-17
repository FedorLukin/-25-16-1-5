import { $, icon, escape, dateChoices, sorts, statusIcon } from './views.js';
import { formatDay } from './model.js';

export const modal = $('#modal');
export const popup = $('#popup');

export function dialog(title, content, form = '', submit = 'Сохранить', danger = false) {
  popup.hidden = true;
  modal.innerHTML = `<div class="dialog-title">
    <h2 id="modal-heading">${escape(title)}</h2><button class="icon-btn" data-action="close" title="Закрыть">${icon('x')}</button>
    </div>${
      form
        ? `<form id="${form}" novalidate>${content}<p role="alert" id="error"></p>
    <footer><button type="button" class="outline" data-action="close">Отмена</button>
    <button class="primary ${danger ? 'destructive' : ''}">${submit}</button></footer></form>`
        : content
    }`;
  modal.showModal();
  modal.querySelector('[autofocus]')?.focus();
}

function options(items, current) {
  return items
    .map((value) => `<option ${value === current ? 'selected' : ''}>${escape(value)}</option>`)
    .join('');
}

function field(title, name, input) {
  return `<label>${title}${input}<small class="error" data-error="${name}"></small></label>`;
}

export function editor(state, task, day = '', copy = false) {
  const subject = task?.subject ?? state.filters.subject;
  dialog(
    copy ? 'Копия задачи' : task ? 'Редактировать задачу' : 'Новая задача',
    `
    ${field('Название', 'title', `<input required autofocus name="title" maxlength="160" placeholder="Что нужно сделать?" value="${escape(task?.title || '')}">`)}
    ${field(
      'Предмет',
      'subject',
      `<input required list="choices" autocomplete="off" name="subject" maxlength="60" placeholder="Выберите или введите предмет" value="${escape(subject)}">
      <datalist id="choices">${options(state.subjects)}</datalist>`,
    )}
    <div class="pair">
      ${field('Срок выполнения', 'due', `<input required type="date" name="due" min="0001-01-01" max="9999-12-31" value="${task?.due || day}">`)}
      ${field('Приоритет', 'priority', `<select required name="priority"><option value="">Выберите</option>${options(state.priorities, task?.priority)}</select>`)}
    </div>
    ${field('Описание · необязательно', 'description', `<textarea name="description" rows="3" maxlength="4000" placeholder="Подробности задания">${escape(task?.description || '')}</textarea>`)}
    <div class="info">Статус <strong>${copy ? state.initial : task?.status || state.initial}</strong></div>`,
    'editor',
  );
}

export function filters(state) {
  const current = state.filters;
  const select = (name, title, values) =>
    field(
      title,
      name,
      `<select name="${name}"><option value="">Все</option>${options(values, current[name])}</select>`,
    );
  dialog(
    'Фильтры',
    `${select('subject', 'Предмет', state.subjects)}
    ${select('status', 'Статус', state.statuses)}
    ${select('priority', 'Приоритет', state.priorities)}
    <label>Срок<select name="date"><option value="">Любой</option>
    ${Object.entries(dateChoices)
      .map(
        ([key, value]) =>
          `<option value="${key}" ${current.date === key ? 'selected' : ''}>${value}</option>`,
      )
      .join('')}</select></label>
    <button type="button" data-action="clear-filters" class="link">Сбросить фильтры</button>`,
    'filters',
    'Применить',
  );
}

export function preferences(profile) {
  dialog(
    'Настройки',
    `<label>Имя в профиле<input name="name" value="${escape(profile.name)}" maxlength="32"></label>
    <label>Фокус-таймер, минут<input name="minutes" type="number" value="${profile.minutes}" min="1" max="120" required></label>
    <label>Тема<select name="theme"><option value="light">Светлая</option>
    <option value="dark" ${profile.theme === 'dark' ? 'selected' : ''}>Тёмная</option></select></label>
    <a class="link" href="/api/export" download>${icon('download', 16)}Скачать все задачи в CSV</a>`,
    'settings',
  );
}

function menu(button, html) {
  if (!popup.hidden && popup.anchor === button) {
    popup.hidden = true;
    return;
  }
  popup.anchor = button;
  popup.innerHTML = html;
  popup.hidden = false;
  const rect = button.getBoundingClientRect();
  popup.style.left = Math.max(8, rect.right - popup.offsetWidth) + 'px';
  const below = rect.bottom + 5;
  const above = rect.top - popup.offsetHeight - 5;
  popup.style.top = (below + popup.offsetHeight < innerHeight ? below : Math.max(8, above)) + 'px';
  popup.querySelector('button')?.focus({ preventScroll: true });
}

export function sortMenu(button, state) {
  menu(
    button,
    `<strong>Сортировка</strong><button data-sort="">По умолчанию ${!state.sort ? icon('check', 15) : ''}</button>
    ${Object.entries(sorts)
      .map(
        ([key, label]) => `<button data-sort="${key}">${label}
      ${state.sort === key ? icon(state.direction > 0 ? 'arrow-up' : 'arrow-down', 16) : ''}</button>`,
      )
      .join('')}`,
  );
}

export function statusMenu(button, state, task) {
  menu(
    button,
    state.statuses
      .map(
        (status, index) => `<button data-status="${index}" class="status-${index}">
    ${statusIcon(index)}${status}${task.status === status ? icon('check', 15) : ''}</button>`,
      )
      .join(''),
  );
}

export function taskMenu(button) {
  menu(
    button,
    `<button data-action="edit">${icon('pencil', 16)}Редактировать</button>
    <button data-action="copy">${icon('copy', 16)}Дублировать</button>
    <button class="danger" data-action="delete">${icon('trash-2', 16)}Удалить</button>`,
  );
}

export function dayDialog(day, state) {
  const tasks = state.tasks.filter((task) => task.due === day);
  dialog(
    formatDay(day, { dateStyle: 'long' }),
    `<div class="day-tasks">
    ${
      tasks
        .map(
          (task) => `<button data-id="${task.id}" data-action="edit">
      ${escape(task.title)}<small>${escape(task.subject)} · ${task.status}</small></button>`,
        )
        .join('') || '<p>Задач на этот день нет</p>'
    }
    </div><button class="primary" data-action="create" data-due="${day}">${icon('plus')}Новая задача</button>`,
  );
}

export function notifications(state) {
  const items = state.tasks
    .filter((task) => task.status !== state.completed && task.due <= state.today)
    .sort((a, b) => a.due.localeCompare(b.due));
  dialog(
    'Напоминания',
    `<div class="day-tasks">
    ${
      items
        .map(
          (task) => `<button data-id="${task.id}" data-action="edit">${escape(task.title)}
      <small class="${task.due < state.today ? 'danger' : ''}">${task.due === state.today ? 'Сегодня' : formatDay(task.due, { dateStyle: 'long' })} · ${escape(task.subject)}</small></button>`,
        )
        .join('') || '<p>На сегодня и за прошлые дни всё сделано</p>'
    }
    </div><button class="outline" data-page="deadlines">Контроль сроков ${icon('arrow-right', 16)}</button>`,
  );
}
