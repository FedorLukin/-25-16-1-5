import { blankFilters, localDay, request, selectTasks, shift } from './model.js';
import { $, icon, render } from './views.js';
import {
  modal,
  popup,
  dialog,
  editor,
  filters,
  preferences,
  sortMenu,
  statusMenu,
  taskMenu,
  dayDialog,
  notifications,
} from './dialogs.js';

const state = {
  page: 'tasks',
  tab: 'all',
  query: '',
  filters: blankFilters(),
  sort: '',
  direction: 1,
  tasks: [],
  subjects: [],
  today: localDay(),
  month: localDay().slice(0, 7) + '-01',
};
const profile = JSON.parse(localStorage.getItem('profile') || 'null') || {
  name: 'Студент',
  minutes: 25,
  theme: 'light',
};
let selected = null;
let busy = false;
let noticeTimeout;
const search = $('#query');

function notify(message) {
  const box = $('#notice');
  box.textContent = message;
  box.hidden = false;
  clearTimeout(noticeTimeout);
  noticeTimeout = setTimeout(() => (box.hidden = true), 3600);
}

function showProfile() {
  document.documentElement.dataset.theme = profile.theme;
  $('#name').textContent = profile.name;
  $('#avatar').textContent = profile.name
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0])
    .join('')
    .toUpperCase();
  $('#theme').innerHTML = icon(profile.theme === 'light' ? 'moon' : 'sun', 20);
  localStorage.setItem('profile', JSON.stringify(profile));
}

// Считаем от конечного момента, чтобы сворачивание окна не замедляло таймер.
let until = null;
let seconds = profile.minutes * 60;
function drawTimer() {
  if (until) {
    seconds = Math.max(0, Math.ceil((until - Date.now()) / 1000));
    if (seconds === 0) {
      until = null;
      notify('Время вышло. Сделайте перерыв!');
      seconds = profile.minutes * 60;
    }
  }
  const pad = (n) => String(n).padStart(2, '0');
  $('#time').textContent = pad(Math.floor(seconds / 60)) + ':' + pad(seconds % 60);
  $('#start').title = until ? 'Пауза' : 'Запустить таймер';
  $('#start').innerHTML = icon(until ? 'pause' : 'play', 15);
}

function resetTimer() {
  until = null;
  seconds = profile.minutes * 60;
  drawTimer();
}

function refresh() {
  search.value = state.query;
  $('.search button').hidden = !state.query;
  $('kbd').hidden = !!state.query;
  render(state);
}

// Переход в другой раздел открывает его целиком. Внутри списка поиск и фильтры независимы.
function navigate(page, subject = '') {
  state.page = page;
  state.tab = 'all';
  state.filters = { ...blankFilters(), subject };
  state.query = '';
  modal.close();
  document.body.classList.remove('show-side');
  window.scrollTo(0, 0);
}

function showError(error) {
  const message =
    error instanceof TypeError ? 'Ошибка связи. Обновите список перед повтором.' : error.message;
  const target = $('#error');
  if (modal.open && target) {
    target.textContent = message;
    for (const [field, text] of Object.entries(error.fields || {})) {
      const label = modal.querySelector('[data-error="' + CSS.escape(field) + '"]');
      if (label) label.textContent = text;
    }
  } else notify(message);
}

// Не меняем локальную задачу до получения подтверждения от сервера.
async function save(path, method, data, message) {
  if (busy) return;
  busy = true;
  modal.querySelectorAll('button').forEach((button) => (button.disabled = true));
  try {
    const saved = await request(path, method, data);
    if (method === 'POST' && saved) state.tasks.push(saved);
    else if (method === 'DELETE') state.tasks = state.tasks.filter((t) => t.id !== selected.id);
    else if (saved) state.tasks = state.tasks.map((t) => (t.id === saved.id ? saved : t));
    else state.tasks = await request('tasks');
    modal.close();
    if (state.filters.subject && !state.tasks.some((t) => t.subject === state.filters.subject))
      state.filters.subject = '';
    if (method === 'POST' && saved && (state.page !== 'tasks' || !selectTasks([saved], state).length)) {
      if (state.page !== 'calendar') navigate('tasks');
      else state.month = saved.due.slice(0, 7) + '-01';
    }
    refresh();
    notify(message);
  } catch (error) {
    showError(error);
  } finally {
    busy = false;
    modal.querySelectorAll('button').forEach((button) => (button.disabled = false));
  }
}

function changeStatus(status) {
  if (status !== selected.status) {
    save(
      'tasks/' + selected.id + '/status',
      'PATCH',
      { status, version: selected.version },
      'Статус обновлён',
    );
  }
}

modal.addEventListener('close', () => {
  if (!modal.open) modal.replaceChildren();
});
modal.addEventListener('cancel', (event) => {
  if (busy) event.preventDefault();
});
modal.addEventListener('submit', (event) => {
  event.preventDefault();
  if (busy) return;
  const form = event.target;
  const data = Object.fromEntries(new FormData(form));
  modal.querySelectorAll('.error, #error').forEach((el) => (el.textContent = ''));
  switch (form.id) {
    case 'editor':
      if (selected) {
        save('tasks/' + selected.id, 'PUT', { ...data, version: selected.version }, 'Изменения сохранены');
      } else save('tasks', 'POST', data, 'Задача создана');
      return;
    case 'delete':
      save(`tasks/${selected.id}?version=${selected.version}`, 'DELETE', undefined, 'Задача удалена');
      return;
    case 'filters':
      state.filters = data;
      break;
    case 'settings':
      if (!form.reportValidity()) return;
      profile.name = data.name.trim() || 'Студент';
      profile.theme = data.theme;
      if (profile.minutes !== Number(data.minutes)) {
        profile.minutes = Number(data.minutes);
        resetTimer();
      }
      showProfile();
      break;
  }
  modal.close();
  refresh();
});

const actions = {
  create(button) {
    selected = null;
    editor(state, null, button.dataset.due);
  },
  edit() {
    editor(state, selected);
  },
  copy() {
    const original = selected;
    selected = null;
    editor(state, original, '', true);
  },
  delete() {
    dialog('Удалить задачу?', '<p id="delete-title"></p>', 'delete', 'Удалить', true);
    $('#delete-title').textContent = '«' + selected.title + '»';
  },
  complete() {
    changeStatus(selected.status === state.completed ? state.initial : state.completed);
  },
  more: taskMenu,
  status(button) {
    statusMenu(button, state, selected);
  },
  examples() {
    save('examples?today=' + state.today, 'POST', undefined, 'Примеры добавлены');
  },
  filters() {
    filters(state);
  },
  'clear-filters'() {
    modal.close();
    state.filters = blankFilters();
    refresh();
  },
  'clear-search'() {
    state.query = '';
    refresh();
    search.focus();
  },
  sort(button) {
    sortMenu(button, state);
  },
  notifications() {
    notifications(state);
  },
  close() {
    modal.close();
  },
  settings() {
    document.body.classList.remove('show-side');
    preferences(profile);
  },
  theme() {
    profile.theme = profile.theme === 'light' ? 'dark' : 'light';
    showProfile();
  },
  sidebar() {
    document.body.classList.toggle('show-side');
  },
  subjects(button) {
    const list = $('#subjects');
    list.hidden = !list.hidden;
    button.setAttribute('aria-expanded', String(!list.hidden));
  },
  timer() {
    until = until ? null : Date.now() + seconds * 1000;
    drawTimer();
  },
  reset: resetTimer,
  reload() {
    location.reload();
  },
};

document.addEventListener('click', (event) => {
  const button = event.target.closest('button, [data-action], [data-page]');
  if (button !== popup.anchor) popup.hidden = true;
  if (!button) return;
  if (button.type === 'submit' && button.form) return;
  event.preventDefault();
  if (busy || (!state.statuses && button.dataset.action !== 'reload')) return;
  const record = button.closest('[data-id]');
  if (record) selected = state.tasks.find((t) => t.id === Number(record.dataset.id));
  const data = button.dataset;
  if (data.action) return actions[data.action](button);
  if (data.day) return dayDialog(data.day, state);
  if (data.status != null) return changeStatus(state.statuses[data.status]);
  if (data.page) navigate(data.page);
  if (data.subject != null) navigate('tasks', state.subjects[data.subject]);
  if (data.tab) {
    state.tab = data.tab;
  }
  if (data.remove) state.filters[data.remove] = '';
  if (data.sort != null) {
    state.direction = state.sort === data.sort ? -state.direction : 1;
    state.sort = data.sort;
  }
  if (data.month) {
    if (data.month === '0') state.month = state.today.slice(0, 7) + '-01';
    else state.month = shift(state.month, data.month === '1' ? 32 : -1).slice(0, 7) + '-01';
  }
  refresh();
});

search.addEventListener('input', () => {
  if (!state.statuses) return;
  const value = search.value;
  if (state.page !== 'tasks') navigate('tasks');
  state.query = value;
  refresh();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    if (!popup.hidden) popup.anchor?.focus();
    popup.hidden = true;
    document.body.classList.remove('show-side');
    if (document.activeElement === search) actions['clear-search']();
  }
  if (modal.open || !state.statuses || busy) return;
  if ((event.ctrlKey || event.metaKey) && event.code === 'KeyK') {
    event.preventDefault();
    search.focus();
    search.select();
  }
  if (event.key === 'F5' || (event.ctrlKey && event.code === 'KeyR')) {
    event.preventDefault();
    location.reload();
  }
  if (event.code === 'KeyN' && !event.ctrlKey && !event.metaKey && event.target !== search) {
    event.preventDefault();
    actions.create(event.target);
  }
});
window.addEventListener('resize', () => (popup.hidden = true));
window.addEventListener('scroll', () => (popup.hidden = true));

document.querySelectorAll('[data-icon]').forEach((node) => (node.outerHTML = icon(node.dataset.icon, 19)));
showProfile();
drawTimer();
setInterval(() => {
  if (until) drawTimer();
  const day = localDay();
  if (day !== state.today && state.statuses) {
    state.today = day;
    refresh();
  }
}, 1000);
try {
  const [options, tasks] = await Promise.all([request('options'), request('tasks')]);
  Object.assign(state, options, { tasks });
  refresh();
} catch (error) {
  $('#content').innerHTML =
    '<div class="empty">Ошибка загрузки задач<button class="outline" data-action="reload">Повторить</button></div>';
  showError(error);
}
