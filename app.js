'use strict';

// ---------- Хранилище ----------
const KEY = 'todo.v1';
const THEME_KEY = 'todo.theme';

function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function todayStr(d = new Date()) {
  const z = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (Array.isArray(s.tasks) && Array.isArray(s.lists)) return s;
    }
  } catch (e) { /* пусто или повреждено */ }
  return {
    tasks: [],
    lists: [
      { id: uid(), name: 'Личное' },
      { id: uid(), name: 'Работа' },
    ],
  };
}
let state = load();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { toast('Не удалось сохранить'); }
}

// ---------- Представления ----------
const VIEWS = [
  { id: 'today', name: 'Сегодня' },
  { id: 'all', name: 'Все' },
  { id: 'done', name: 'Выполненные' },
];
let current = 'today';
let query = '';

function viewName(id) {
  const v = VIEWS.find(v => v.id === id);
  if (v) return v.name;
  const l = state.lists.find(l => l.id === id);
  return l ? l.name : 'Задачи';
}

function sortActive(a, b) {
  if ((b.prio || 0) !== (a.prio || 0)) return (b.prio || 0) - (a.prio || 0);
  const ad = a.due || '9999', bd = b.due || '9999';
  if (ad !== bd) return ad < bd ? -1 : 1;
  return a.created - b.created;
}

function tasksFor(view) {
  const t = todayStr();
  let arr = state.tasks;
  if (query) {
    const q = query.toLowerCase();
    return [{ title: 'Результаты поиска', items: arr.filter(x => (x.title + ' ' + (x.note || '')).toLowerCase().includes(q)).sort((a, b) => a.done - b.done || sortActive(a, b)) }];
  }
  if (view === 'today') {
    const overdue = arr.filter(x => !x.done && x.due && x.due < t).sort(sortActive);
    const today = arr.filter(x => !x.done && x.due === t).sort(sortActive);
    const doneToday = arr.filter(x => x.done && x.doneAt && todayStr(new Date(x.doneAt)) === t);
    return [
      { title: 'Просрочено', items: overdue },
      { title: overdue.length ? 'Сегодня' : '', items: today },
      { title: 'Выполнено сегодня', items: doneToday },
    ];
  }
  if (view === 'all') {
    const active = arr.filter(x => !x.done);
    const groups = [];
    const noList = active.filter(x => !state.lists.some(l => l.id === x.list));
    if (noList.length) groups.push({ title: 'Без списка', items: noList.sort(sortActive) });
    for (const l of state.lists) groups.push({ title: l.name, items: active.filter(x => x.list === l.id).sort(sortActive) });
    return groups;
  }
  if (view === 'done') {
    return [{ title: '', items: arr.filter(x => x.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)) }];
  }
  // пользовательский список
  return [
    { title: '', items: arr.filter(x => x.list === view && !x.done).sort(sortActive) },
    { title: 'Выполнено', items: arr.filter(x => x.list === view && x.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)) },
  ];
}

// ---------- Отрисовка ----------
const $ = id => document.getElementById(id);
const listEl = $('list');

const MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
function dueLabel(due) {
  const t = todayStr();
  const tm = new Date(); tm.setDate(tm.getDate() + 1);
  const ys = new Date(); ys.setDate(ys.getDate() - 1);
  if (due === t) return 'Сегодня';
  if (due === todayStr(tm)) return 'Завтра';
  if (due === todayStr(ys)) return 'Вчера';
  const [y, m, d] = due.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}` + (y !== new Date().getFullYear() ? ` ${y}` : '');
}

function esc(s) { return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

function render() {
  $('viewTitle').textContent = query ? 'Поиск' : viewName(current);
  const groups = tasksFor(current).filter(g => g.items.length);
  const t = todayStr();
  if (!groups.length) {
    const msg = query ? ['Ничего не найдено', 'Попробуйте другое слово']
      : current === 'done' ? ['Пока пусто', 'Выполненные задачи появятся здесь']
      : current === 'today' ? ['На сегодня всё', 'Добавьте задачу внизу экрана']
      : ['Список пуст', 'Добавьте первую задачу внизу экрана'];
    listEl.innerHTML = `<div class="empty"><b>${msg[0]}</b>${msg[1]}</div>`;
  } else {
    listEl.innerHTML = groups.map(g => `
      ${g.title ? `<div class="group-title">${esc(g.title)}</div>` : ''}
      ${g.items.map(x => {
        const list = state.lists.find(l => l.id === x.list);
        const meta = [];
        if (x.due) meta.push(`<span class="chip ${!x.done && x.due < t ? 'overdue' : ''}">${dueLabel(x.due)}</span>`);
        if (list && current !== x.list && current !== 'all') meta.push(`<span>${esc(list.name)}</span>`);
        if (x.note) meta.push(`<span>📝</span>`);
        return `<div class="task-wrap"><div class="swipe-hint">Удалить</div>
          <div class="task ${x.done ? 'done' : ''}" data-id="${x.id}" data-prio="${x.prio || 0}">
            <button class="check" aria-label="${x.done ? 'Вернуть' : 'Выполнено'}"><svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg></button>
            <div class="task-body"><div class="task-title">${esc(x.title)}</div>${meta.length ? `<div class="task-meta">${meta.join('')}</div>` : ''}</div>
          </div></div>`;
      }).join('')}`).join('');
  }
  renderNav();
}

function renderNav() {
  const t = todayStr();
  const counts = {
    today: state.tasks.filter(x => !x.done && x.due && x.due <= t).length,
    all: state.tasks.filter(x => !x.done).length,
    done: state.tasks.filter(x => x.done).length,
  };
  const item = (id, name, count) =>
    `<button class="nav-item ${current === id ? 'active' : ''}" data-view="${id}"><span class="dot"></span>${esc(name)}<span class="count">${count || ''}</span></button>`;
  $('viewsNav').innerHTML = VIEWS.map(v => item(v.id, v.name, counts[v.id])).join('');
  $('listsNav').innerHTML = state.lists.map(l => item(l.id, l.name, state.tasks.filter(x => x.list === l.id && !x.done).length)).join('');
}

// ---------- Действия ----------
function addTask(title) {
  title = title.trim();
  if (!title) return;
  const isList = state.lists.some(l => l.id === current);
  state.tasks.push({
    id: uid(), title, note: '', done: false, prio: 0,
    due: current === 'today' ? todayStr() : '',
    list: isList ? current : '',
    created: Date.now(),
  });
  save(); render();
}

function toggle(id) {
  const x = state.tasks.find(x => x.id === id);
  if (!x) return;
  x.done = !x.done;
  x.doneAt = x.done ? Date.now() : null;
  save(); render();
}

let lastDeleted = null;
function removeTask(id) {
  const i = state.tasks.findIndex(x => x.id === id);
  if (i < 0) return;
  lastDeleted = { task: state.tasks[i], index: i };
  state.tasks.splice(i, 1);
  save(); render();
  toast('Задача удалена', () => {
    if (!lastDeleted) return;
    state.tasks.splice(lastDeleted.index, 0, lastDeleted.task);
    lastDeleted = null; save(); render();
  });
}

let toastTimer;
function toast(text, undo) {
  $('toastText').textContent = text;
  $('toastBtn').hidden = !undo;
  $('toastBtn').onclick = () => { undo && undo(); $('toast').hidden = true; };
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 4000);
}

// ---------- Редактор ----------
let editingId = null;
function openEditor(id) {
  const x = state.tasks.find(x => x.id === id);
  if (!x) return;
  editingId = id;
  $('edTitle').value = x.title;
  $('edNote').value = x.note || '';
  $('edDue').value = x.due || '';
  $('edList').innerHTML = `<option value="">Без списка</option>` + state.lists.map(l => `<option value="${l.id}">${esc(l.name)}</option>`).join('');
  $('edList').value = state.lists.some(l => l.id === x.list) ? x.list : '';
  document.querySelector(`input[name="prio"][value="${x.prio || 0}"]`).checked = true;
  $('editor').showModal();
}
$('editForm').addEventListener('submit', () => {
  const x = state.tasks.find(x => x.id === editingId);
  if (!x) return;
  x.title = $('edTitle').value.trim() || x.title;
  x.note = $('edNote').value.trim();
  x.due = $('edDue').value;
  x.list = $('edList').value;
  x.prio = Number(document.querySelector('input[name="prio"]:checked').value);
  save(); render();
});
$('edCancel').onclick = () => $('editor').close();
$('edDelete').onclick = () => { $('editor').close(); removeTask(editingId); };

// ---------- Списки ----------
let editingList = null;
function openListDialog(id) {
  editingList = id || null;
  const l = state.lists.find(l => l.id === id);
  $('listDialogTitle').textContent = l ? 'Список' : 'Новый список';
  $('listName').value = l ? l.name : '';
  $('listDelete').hidden = !l;
  $('listDialog').showModal();
}
$('listForm').addEventListener('submit', () => {
  const name = $('listName').value.trim();
  if (!name) return;
  if (editingList) {
    state.lists.find(l => l.id === editingList).name = name;
  } else {
    const l = { id: uid(), name };
    state.lists.push(l);
    current = l.id;
    closeDrawer();
  }
  save(); render();
});
$('listCancel').onclick = () => $('listDialog').close();
$('listDelete').onclick = () => {
  const id = editingList;
  const n = state.tasks.filter(x => x.list === id).length;
  if (n && !confirm(`В списке ${n} задач(и). Удалить вместе с ними?`)) return;
  state.tasks = state.tasks.filter(x => x.list !== id);
  state.lists = state.lists.filter(l => l.id !== id);
  if (current === id) current = 'all';
  $('listDialog').close();
  save(); render();
};
$('addListBtn').onclick = () => openListDialog();

// ---------- Меню ----------
function openDrawer() { $('drawer').classList.add('open'); $('scrim').hidden = false; }
function closeDrawer() { $('drawer').classList.remove('open'); $('scrim').hidden = true; }
$('menuBtn').onclick = openDrawer;
$('scrim').onclick = closeDrawer;

let pressTimer = null, longPressed = false;
$('drawer').addEventListener('click', e => {
  const b = e.target.closest('[data-view]');
  if (!b || longPressed) { longPressed = false; return; }
  current = b.dataset.view;
  query = ''; $('searchInput').value = ''; $('searchBar').hidden = true;
  closeDrawer(); render();
});
// Долгое нажатие на свой список — переименовать/удалить
$('listsNav').addEventListener('pointerdown', e => {
  const b = e.target.closest('[data-view]');
  if (!b) return;
  longPressed = false;
  pressTimer = setTimeout(() => { longPressed = true; openListDialog(b.dataset.view); }, 550);
});
['pointerup', 'pointerleave', 'pointercancel'].forEach(ev =>
  $('listsNav').addEventListener(ev, () => clearTimeout(pressTimer)));
$('listsNav').addEventListener('contextmenu', e => {
  const b = e.target.closest('[data-view]');
  if (b) { e.preventDefault(); clearTimeout(pressTimer); longPressed = false; openListDialog(b.dataset.view); }
});

// ---------- Поиск ----------
$('searchBtn').onclick = () => {
  const bar = $('searchBar');
  bar.hidden = !bar.hidden;
  if (!bar.hidden) $('searchInput').focus();
  else { query = ''; $('searchInput').value = ''; render(); }
};
$('searchInput').addEventListener('input', e => { query = e.target.value.trim(); render(); });

// ---------- Добавление ----------
$('addForm').addEventListener('submit', e => {
  e.preventDefault();
  addTask($('addInput').value);
  $('addInput').value = '';
});

// ---------- Клики и свайпы по задачам ----------
listEl.addEventListener('click', e => {
  const task = e.target.closest('.task');
  if (!task || task.dataset.swiped) return;
  if (e.target.closest('.check')) toggle(task.dataset.id);
  else if (e.target.closest('.task-body')) openEditor(task.dataset.id);
});

let sw = null;
listEl.addEventListener('pointerdown', e => {
  const task = e.target.closest('.task');
  if (!task || e.target.closest('.check')) return;
  sw = { el: task, x: e.clientX, y: e.clientY, dx: 0, active: false };
  delete task.dataset.swiped;
});
listEl.addEventListener('pointermove', e => {
  if (!sw) return;
  const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
  if (!sw.active) {
    if (Math.abs(dy) > 10) { sw = null; return; }
    if (dx < -10) { sw.active = true; sw.el.classList.add('dragging'); sw.el.setPointerCapture(e.pointerId); }
    else return;
  }
  sw.dx = Math.min(0, dx);
  sw.el.style.transform = `translateX(${sw.dx}px)`;
});
function endSwipe() {
  if (!sw) return;
  const { el, dx, active } = sw;
  sw = null;
  if (!active) return;
  el.dataset.swiped = '1';
  el.classList.remove('dragging');
  if (dx < -el.offsetWidth * 0.35) {
    el.style.transform = 'translateX(-110%)';
    setTimeout(() => removeTask(el.dataset.id), 180);
  } else {
    el.style.transform = '';
    setTimeout(() => { delete el.dataset.swiped; }, 50);
  }
}
listEl.addEventListener('pointerup', endSwipe);
listEl.addEventListener('pointercancel', endSwipe);

// ---------- Тема ----------
const THEMES = ['auto', 'light', 'dark'];
const THEME_NAMES = { auto: 'авто', light: 'светлая', dark: 'тёмная' };
function applyTheme(t) {
  if (t === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.dataset.theme = t;
  $('themeLabel').textContent = 'Тема: ' + THEME_NAMES[t];
}
let theme = 'auto';
try { theme = localStorage.getItem(THEME_KEY) || 'auto'; } catch (e) {}
applyTheme(theme);
$('themeBtn').onclick = () => {
  theme = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
  try { localStorage.setItem(THEME_KEY, theme); } catch (e) {}
  applyTheme(theme);
};

// ---------- Экспорт / импорт ----------
$('exportBtn').onclick = () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `zadachi-${todayStr()}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  closeDrawer();
};
$('importBtn').onclick = () => $('importFile').click();
$('importFile').addEventListener('change', async e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const s = JSON.parse(await f.text());
    if (!Array.isArray(s.tasks) || !Array.isArray(s.lists)) throw new Error();
    if (!confirm(`Заменить текущие задачи на ${s.tasks.length} задач из файла?`)) return;
    state = s; current = 'all'; save(); closeDrawer(); render();
    toast('Задачи загружены');
  } catch (err) { toast('Это не файл с задачами'); }
});

// ---------- Офлайн ----------
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

// Обновлять «Сегодня» при возвращении в приложение на следующий день
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });

render();
