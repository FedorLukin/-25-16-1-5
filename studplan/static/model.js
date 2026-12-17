// Все сроки — календарные даты. UTC используется для арифметики без переходов на летнее время.
export function localDay(now = new Date()) {
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

export function shift(day, offset) {
  const value = new Date(day);
  value.setUTCDate(value.getUTCDate() + offset);
  return value.toISOString().slice(0, 10);
}

export function formatDay(day, options = { day: 'numeric', month: 'short' }) {
  return new Date(day).toLocaleDateString('ru-RU', { ...options, timeZone: 'UTC' }).replace(/\.$/, '');
}

export function deadline(task, today, done) {
  if (task.status === done) return 'done';
  if (task.due < today) return 'late';
  if (task.due <= shift(today, 7)) return 'soon';
  return 'later';
}

export const blankFilters = () => ({ subject: '', status: '', priority: '', date: '' });

export function selectTasks(tasks, state) {
  const { tab, query, filters, today, statuses, priorities, sort, direction } = state;
  const done = state.completed;
  const text = query.trim().toLowerCase();
  const matches = tasks.filter((task) => {
    if (!task.title.toLowerCase().includes(text)) return false;
    if (tab === 'open' && task.status === done) return false;
    if (tab === 'done' && task.status !== done) return false;
    for (const key of ['subject', 'status', 'priority']) {
      if (filters[key] && filters[key] !== task[key]) return false;
    }
    const date = filters.date;
    if (!date) return true;
    if (date === 'today') return task.due === today;
    if (date === 'tomorrow') return task.due === shift(today, 1);
    return deadline(task, today, done) === date;
  });

  function compare(a, b) {
    if (sort === 'status') return statuses.indexOf(a.status) - statuses.indexOf(b.status);
    if (sort === 'priority') return priorities.indexOf(a.priority) - priorities.indexOf(b.priority);
    return a[sort].localeCompare(b[sort], 'ru');
  }
  return matches.sort((a, b) => {
    // Без явной сортировки завершённые задания уходят в конец списка.
    if (!sort) {
      const completed = Number(a.status === done) - Number(b.status === done);
      return completed || a.due.localeCompare(b.due) || b.id - a.id;
    }
    return direction * compare(a, b) || a.id - b.id;
  });
}

export async function request(path, method = 'GET', body) {
  const response = await fetch('/api/' + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-StudPlan': '1' },
    body: JSON.stringify(body),
  });
  if (response.status === 204) return;
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.message || 'Ошибка при обращении к серверу');
    error.fields = data.fields;
    throw error;
  }
  return data;
}
