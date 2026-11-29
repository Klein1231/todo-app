'use strict';

// Защита от смешанных версий (новый app.js со старой страницей из кэша или наоборот):
// если страница не та, один раз перезагружаемся без кэша.
(function checkVersion() {
  const need = ['layoutBtn', 'sheet', 'tabs', 'subtitle', 'edCol'];
  const ok = need.every(id => document.getElementById(id));
  if (ok) { try { sessionStorage.removeItem('todo.reloaded'); } catch (e) {} return; }
  let tried = false;
  try { tried = sessionStorage.getItem('todo.reloaded') === '1'; sessionStorage.setItem('todo.reloaded', '1'); } catch (e) {}
  if (tried) return;
  const go = () => location.reload();
  if (window.caches) caches.keys().then(ks => Promise.all(ks.map(k => caches.delete(k)))).then(go, go); else go();
  throw new Error('Обновление страницы…');
})();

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
      if (Array.isArray(s.tasks) && Array.isArray(s.lists)) return migrate(s);
    }
  } catch (e) { /* пусто или повреждено */ }
  return migrate({
    tasks: [],
    lists: [
      { id: uid(), name: 'Личное' },
      { id: uid(), name: 'Работа' },
    ],
  });
}
const DEFAULT_COLUMNS = [
  { id: 'imp', name: 'Важно' },
  { id: 'doing', name: 'В процессе' },
  { id: 'later', name: 'Потом' },
];
function migrate(s) {
  if (!Array.isArray(s.columns) || !s.columns.length) s.columns = DEFAULT_COLUMNS.map(c => ({ ...c }));
  for (const x of s.tasks) {
    if (!s.columns.some(c => c.id === x.col)) x.col = (x.prio === 3 && s.columns.some(c => c.id === 'imp')) ? 'imp' : defaultCol(s);
  }
  return s;
}
function defaultCol(s = state) {
  return (s.columns.find(c => c.id === 'later') || s.columns[s.columns.length - 1]).id;
}
let state = load();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { toast('Не удалось сохранить'); }
}

// ---------- Представления ----------
const VIEWS = [
  { id: 'board', name: 'Доска' },
  { id: 'today', name: 'Сегодня' },
  { id: 'all', name: 'Все' },
  { id: 'done', name: 'Выполненные' },
];
const VIEW_KEY = 'todo.view';
let current = 'board';
try { current = localStorage.getItem(VIEW_KEY) || 'board'; } catch (e) {}
function setView(v) { current = v; try { localStorage.setItem(VIEW_KEY, v); } catch (e) {} }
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

function taskHTML(x, { swipe = true, showList = true, move = false } = {}) {
  const t = todayStr();
  const list = state.lists.find(l => l.id === x.list);
  const meta = [];
  if (x.due) meta.push(`<span class="chip ${!x.done && x.due < t ? 'overdue' : ''}">${dueLabel(x.due)}</span>`);
  if (list && showList) meta.push(`<span>${esc(list.name)}</span>`);
  if (x.note) meta.push(`<span>📝</span>`);
  return `<div class="task-wrap">${swipe ? '<div class="swipe-hint">Удалить</div>' : ''}
    <div class="task ${x.done ? 'done' : ''} ${justDone === x.id ? 'pop' : ''} ${justAdded === x.id ? 'enter' : ''}" data-id="${x.id}" data-prio="${x.prio || 0}">
      <button class="check" aria-label="${x.done ? 'Вернуть' : 'Выполнено'}"><svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg></button>
      <div class="task-body"><div class="task-title">${esc(x.title)}</div>${meta.length ? `<div class="task-meta">${meta.join('')}</div>` : ''}</div>
      ${move ? `<button class="move-btn" aria-label="Действия">${ICON_MOVE}</button>` : ''}
    </div></div>`;
}

const LAYOUT_KEY = 'todo.layout', COLLAPSE_KEY = 'todo.collapsed';
let layout = 'stack';
let collapsed = ['__done'];
try { layout = localStorage.getItem(LAYOUT_KEY) || 'stack'; } catch (e) {}
try { collapsed = JSON.parse(localStorage.getItem(COLLAPSE_KEY)) || ['__done']; } catch (e) {}
function setLayout(l) { layout = l; try { localStorage.setItem(LAYOUT_KEY, l); } catch (e) {} render(); }
function toggleCollapse(id) {
  collapsed = collapsed.includes(id) ? collapsed.filter(c => c !== id) : [...collapsed, id];
  try { localStorage.setItem(COLLAPSE_KEY, JSON.stringify(collapsed)); } catch (e) {}
  render();
}
const ICON_STACK = '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="5" rx="1.5"/><rect x="4" y="11" width="16" height="4" rx="1.5"/><rect x="4" y="17" width="16" height="3" rx="1.5"/></svg>';
const ICON_COLS = '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="11" rx="1.5"/><rect x="17" y="4" width="4" height="7" rx="1.5"/></svg>';
const ICON_MOVE = '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>';
const ICON_CHEV = '<svg viewBox="0 0 24 24" class="chev"><path d="M6 9l6 6 6-6"/></svg>';
let addingCol = null; // колонка, в которой открыто поле «+ Добавить»

const byOrder = (a, b) => (a.order ?? a.created) - (b.order ?? b.created);
let boardCol = 0; // индекс видимой колонки
function renderBoard() {
  const old = $('board');
  const prevScroll = old ? [old.scrollLeft, old.scrollTop] : null;
  const stack = layout === 'stack';
  const head = (id, name, n, editable) => `<div class="col-head" ${stack ? `data-collapse="${id}"` : ''}>
      <span class="col-dot"></span><span class="col-name">${esc(name)}</span><span class="col-count">${n}</span>
      ${editable ? `<button class="col-menu" data-edit-col="${id}" aria-label="Настроить колонку">${ICON_MOVE}</button>` : ''}
      ${stack ? ICON_CHEV : ''}</div>`;
  const cols = state.columns.map((c, i) => {
    const items = state.tasks.filter(x => !x.done && x.col === c.id).sort(byOrder);
    const isC = stack && collapsed.includes(c.id);
    return `<section class="col ${isC ? 'collapsed' : ''}" data-col="${c.id}" style="--c:var(--c${i % 6})">
      ${head(c.id, c.name, items.length, true)}
      <div class="col-body">${items.map(x => taskHTML(x, { swipe: false, move: true })).join('')}
        ${addingCol === c.id
          ? `<form class="col-new" data-add-col="${c.id}"><input placeholder="Что нужно сделать?" maxlength="300" enterkeyhint="done"><button aria-label="Добавить"><svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg></button></form>`
          : `<button class="col-add-task" data-open-add="${c.id}">+ Добавить задачу</button>`}
      </div>
    </section>`;
  });
  const done = state.tasks.filter(x => x.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  cols.push(`<section class="col col-done ${stack && collapsed.includes('__done') ? 'collapsed' : ''}" data-col="__done" style="--c:var(--done)">
      ${head('__done', 'Готово', done.length, false)}
      <div class="col-body">${done.map(x => taskHTML(x, { swipe: false, move: true })).join('') || '<div class="col-empty">Перетащите сюда выполненное</div>'}</div>
    </section>`);
  cols.push(`<button class="col-add" id="addColBtn">+ Колонка</button>`);
  listEl.innerHTML = `<div class="board ${stack ? 'stack' : ''}" id="board">${cols.join('')}</div>`;
  const b = $('board');
  if (prevScroll) { b.scrollLeft = prevScroll[0]; b.scrollTop = prevScroll[1]; }
  const inp = b.querySelector('.col-new input');
  if (inp) inp.focus({ preventScroll: true });
  $('layoutBtn').innerHTML = stack ? ICON_COLS : ICON_STACK;
  $('layoutBtn').setAttribute('aria-label', stack ? 'Показать колонками' : 'Показать списком');
  b.addEventListener('scroll', updateBoardCol, { passive: true });
  const tabCols = [...state.columns.map((c, i) => ({ id: c.id, name: c.name, c: `var(--c${i % 6})`, n: state.tasks.filter(x => !x.done && x.col === c.id).length })),
    { id: '__done', name: 'Готово', c: 'var(--done)', n: done.length }];
  $('tabs').innerHTML = tabCols.map((c, i) => `<button class="tab" data-tab="${i}" style="--c:${c.c}"><span class="col-dot"></span>${esc(c.name)}<span class="tab-n">${c.n}</span></button>`).join('');
  $('addColBtn').onclick = () => openListDialog(null, 'col');
  updateBoardCol();
}
function updateBoardCol() {
  const b = $('board');
  if (!b) return;
  if (layout === 'stack') { $('addInput').placeholder = `Новая задача в «${state.columns[0].name}»…`; boardCol = 0; return; }
  const cols = [...b.querySelectorAll('.col')];
  const mid = b.scrollLeft + b.clientWidth / 2;
  let best = 0, bd = Infinity;
  cols.forEach((c, i) => { const d = Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid); if (d < bd) { bd = d; best = i; } });
  boardCol = Math.min(best, state.columns.length - 1);
  $('tabs').querySelectorAll('.tab').forEach((t, i) => {
    const on = i === Math.min(best, state.columns.length);
    if (on && !t.classList.contains('active')) t.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    t.classList.toggle('active', on);
  });
  $('addInput').placeholder = `Новая задача в «${state.columns[boardCol].name}»…`;
}

function render() {
  $('viewTitle').textContent = query ? 'Поиск' : viewName(current);
  const isBoard = current === 'board' && !query;
  listEl.classList.toggle('is-board', isBoard);
  $('tabs').hidden = !isBoard || layout === 'stack';
  $('layoutBtn').hidden = !isBoard;
  if (isBoard) { renderBoard(); renderNav(); return; }
  $('addInput').placeholder = 'Новая задача…';
  const groups = tasksFor(current).filter(g => g.items.length);
  const t = todayStr();
  if (!groups.length) {
    const msg = query ? ['Ничего не найдено', 'Попробуйте другое слово']
      : current === 'done' ? ['Пока пусто', 'Выполненные задачи появятся здесь']
      : current === 'today' ? ['На сегодня всё', 'Добавьте задачу внизу экрана']
      : ['Список пуст', 'Добавьте первую задачу внизу экрана'];
    const ico = query ? '🔍' : current === 'done' ? '🏆' : current === 'today' ? '☀️' : '📝';
    listEl.innerHTML = `<div class="empty"><div class="empty-ico">${ico}</div><b>${msg[0]}</b>${msg[1]}</div>`;
  } else {
    listEl.innerHTML = groups.map(g => `
      ${g.title ? `<div class="group-title">${esc(g.title)}</div>` : ''}
      ${g.items.map(x => taskHTML(x, { showList: current !== x.list && current !== 'all' })).join('')}`).join('');
  }
  renderNav();
}

const svg = p => `<svg viewBox="0 0 24 24">${p}</svg>`;
const NAV_ICONS = {
  board: svg('<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="11" rx="1.5"/><rect x="17" y="4" width="4" height="7" rx="1.5"/>'),
  today: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  all: svg('<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>'),
  done: svg('<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>'),
  list: svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
};
const DAYS = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];
const MONTHS_FULL = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
function renderHeader() {
  const d = new Date();
  const t = todayStr();
  const todayTasks = state.tasks.filter(x => (x.due && x.due <= t && !x.done) || (x.done && x.doneAt && todayStr(new Date(x.doneAt)) === t));
  const doneToday = todayTasks.filter(x => x.done).length;
  const active = state.tasks.filter(x => !x.done).length;
  let sub = `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS_FULL[d.getMonth()]}`;
  if (todayTasks.length) sub += ` · сегодня ${doneToday} из ${todayTasks.length}`;
  else if (active) sub += ` · ${active} ${plural(active, 'задача', 'задачи', 'задач')}`;
  $('subtitle').textContent = sub;
  const pct = todayTasks.length ? doneToday / todayTasks.length : 0;
  $('progressBar').style.width = (pct * 100) + '%';
  $('progress').hidden = !todayTasks.length;
}
function plural(n, a, b, c) {
  const m10 = n % 10, m100 = n % 100;
  return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20) ? b : c;
}

function renderNav() {
  renderHeader();
  const t = todayStr();
  const counts = {
    board: state.tasks.filter(x => !x.done).length,
    today: state.tasks.filter(x => !x.done && x.due && x.due <= t).length,
    all: state.tasks.filter(x => !x.done).length,
    done: state.tasks.filter(x => x.done).length,
  };
  const item = (id, name, count) =>
    `<button class="nav-item ${current === id ? 'active' : ''}" data-view="${id}">${NAV_ICONS[id] || NAV_ICONS.list}${esc(name)}<span class="count">${count || ''}</span></button>`;
  $('viewsNav').innerHTML = VIEWS.map(v => item(v.id, v.name, counts[v.id])).join('');
  $('listsNav').innerHTML = state.lists.map(l => item(l.id, l.name, state.tasks.filter(x => x.list === l.id && !x.done).length)).join('');
}

// ---------- Действия ----------
function addTask(title, toCol) {
  title = title.trim();
  if (!title) return;
  const isList = state.lists.some(l => l.id === current);
  const col = toCol || (current === 'board' && !query ? state.columns[boardCol].id : defaultCol());
  const orders = state.tasks.filter(x => x.col === col).map(x => x.order ?? x.created);
  state.tasks.push({
    id: uid(), title, note: '', done: false, prio: col === 'imp' ? 3 : 0,
    due: current === 'today' ? todayStr() : '',
    list: isList ? current : '',
    col, created: Date.now(),
    order: orders.length ? Math.max(...orders) + 1 : Date.now(),
  });
  justAdded = state.tasks[state.tasks.length - 1].id;
  save(); render();
  justAdded = null;
}

function toggle(id) {
  const x = state.tasks.find(x => x.id === id);
  if (!x) return;
  x.done = !x.done;
  x.doneAt = x.done ? Date.now() : null;
  if (x.done && navigator.vibrate) navigator.vibrate(10);
  justDone = x.done ? id : null;
  save(); render();
  justDone = null;
}

let lastDeleted = null, justDone = null, justAdded = null;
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
  $('edCol').innerHTML = state.columns.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  $('edCol').value = x.col;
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
  if (x.col !== $('edCol').value) { x.col = $('edCol').value; x.order = Date.now(); }
  x.prio = Number(document.querySelector('input[name="prio"]:checked').value);
  save(); render();
});
$('edCancel').onclick = () => $('editor').close();
$('edDelete').onclick = () => { $('editor').close(); removeTask(editingId); };

// ---------- Списки ----------
let editingList = null, dialogMode = 'list';
function openListDialog(id, mode = 'list') {
  dialogMode = mode;
  editingList = id || null;
  const arr = mode === 'col' ? state.columns : state.lists;
  const l = arr.find(l => l.id === id);
  $('listDialogTitle').textContent = mode === 'col' ? (l ? 'Колонка' : 'Новая колонка') : (l ? 'Список' : 'Новый список');
  $('listName').value = l ? l.name : '';
  $('listDelete').textContent = mode === 'col' ? 'Удалить колонку' : 'Удалить список';
  $('listDelete').hidden = !l || (mode === 'col' && state.columns.length < 2);
  $('listDialog').showModal();
}
$('listForm').addEventListener('submit', () => {
  const name = $('listName').value.trim();
  if (!name) return;
  if (dialogMode === 'col') {
    if (editingList) state.columns.find(c => c.id === editingList).name = name;
    else {
      state.columns.push({ id: uid(), name });
      save(); render();
      const b = $('board'); if (b) b.scrollTo({ left: b.scrollWidth, behavior: 'smooth' });
      return;
    }
  } else if (editingList) {
    state.lists.find(l => l.id === editingList).name = name;
  } else {
    const l = { id: uid(), name };
    state.lists.push(l);
    setView(l.id);
    closeDrawer();
  }
  save(); render();
});
$('listCancel').onclick = () => $('listDialog').close();
$('listDelete').onclick = () => {
  const id = editingList;
  if (dialogMode === 'col') {
    const rest = state.columns.filter(c => c.id !== id);
    const n = state.tasks.filter(x => x.col === id && !x.done).length;
    if (n && !confirm(`Задачи из этой колонки (${n}) перейдут в «${rest[0].name}». Удалить колонку?`)) return;
    state.tasks.forEach(x => { if (x.col === id) x.col = rest[0].id; });
    state.columns = rest;
    $('listDialog').close(); save(); render();
    return;
  }
  const n = state.tasks.filter(x => x.list === id).length;
  if (n && !confirm(`В списке ${n} задач(и). Удалить вместе с ними?`)) return;
  state.tasks = state.tasks.filter(x => x.list !== id);
  state.lists = state.lists.filter(l => l.id !== id);
  if (current === id) setView('all');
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
  setView(b.dataset.view);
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
  const head = e.target.closest('[data-edit-col]');
  if (head) { openListDialog(head.dataset.editCol, 'col'); return; }
  const openAdd = e.target.closest('[data-open-add]');
  if (openAdd) { addingCol = openAdd.dataset.openAdd; render(); return; }
  const coll = e.target.closest('[data-collapse]');
  if (coll) { toggleCollapse(coll.dataset.collapse); return; }
  const task = e.target.closest('.task');
  if (!task || task.dataset.swiped) return;
  if (e.target.closest('.move-btn')) { openSheet(task.dataset.id); return; }
  if (e.target.closest('.check')) toggle(task.dataset.id);
  else if (e.target.closest('.task-body')) openEditor(task.dataset.id);
});

let sw = null;
listEl.addEventListener('pointerdown', e => {
  const task = e.target.closest('.task');
  if (!task || e.target.closest('.check') || listEl.classList.contains('is-board')) return;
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

$('tabs').addEventListener('click', e => {
  const t = e.target.closest('[data-tab]');
  const b = $('board');
  if (!t || !b) return;
  const col = b.querySelectorAll('.col')[t.dataset.tab];
  if (col) b.scrollTo({ left: col.offsetLeft - 16, behavior: 'smooth' });
});

// Поле добавления внутри колонки
listEl.addEventListener('submit', e => {
  const f = e.target.closest('[data-add-col]');
  if (!f) return;
  e.preventDefault();
  const v = f.querySelector('input').value;
  if (v.trim()) addTask(v, f.dataset.addCol); // поле остаётся открытым для следующей задачи
  else { addingCol = null; render(); }
});
listEl.addEventListener('focusout', e => {
  const f = e.target.closest && e.target.closest('[data-add-col]');
  if (!f) return;
  setTimeout(() => {
    if (addingCol && !f.contains(document.activeElement) && !f.querySelector('input').value.trim()) { addingCol = null; render(); }
  }, 150);
});
$('layoutBtn').onclick = () => setLayout(layout === 'stack' ? 'cols' : 'stack');

// ---------- Быстрые действия ----------
let sheetId = null;
function openSheet(id) {
  const x = state.tasks.find(t => t.id === id);
  if (!x) return;
  sheetId = id;
  $('sheetTitle').textContent = x.title;
  const cur = x.done ? '__done' : x.col;
  $('sheetCols').innerHTML = [...state.columns.map((c, i) => ({ id: c.id, name: c.name, c: `var(--c${i % 6})` })), { id: '__done', name: 'Готово', c: 'var(--done)' }]
    .map(c => `<button class="sheet-col ${c.id === cur ? 'current' : ''}" data-to="${c.id}" style="--c:${c.c}"><span class="col-dot"></span>${esc(c.name)}</button>`).join('');
  $('sheet').showModal();
}
$('sheetCols').addEventListener('click', e => {
  const b = e.target.closest('[data-to]');
  if (!b) return;
  const x = state.tasks.find(t => t.id === sheetId);
  if (x) {
    if (b.dataset.to === '__done') { if (!x.done) { x.done = true; x.doneAt = Date.now(); justDone = x.id; } }
    else {
      if (x.done) { x.done = false; x.doneAt = null; }
      if (x.col !== b.dataset.to) { x.col = b.dataset.to; x.order = Date.now(); }
    }
    save();
  }
  $('sheet').close();
  render(); justDone = null;
  if (x) toast(`Перемещено в «${b.textContent.trim()}»`);
});
$('sheetEdit').onclick = () => { $('sheet').close(); openEditor(sheetId); };
$('sheetDelete').onclick = () => { $('sheet').close(); removeTask(sheetId); };
$('sheet').addEventListener('click', e => { if (e.target === $('sheet')) $('sheet').close(); });

// ---------- Перетаскивание на доске ----------
let drag = null;
listEl.addEventListener('pointerdown', e => {
  if (!listEl.classList.contains('is-board') || e.button > 0) return;
  const task = e.target.closest('.task');
  if (!task || e.target.closest('.check') || e.target.closest('.move-btn')) return;
  const d = { el: task, id: task.dataset.id, x: e.clientX, y: e.clientY, started: false, pid: e.pointerId, mouse: e.pointerType === 'mouse' };
  d.timer = setTimeout(() => startDrag(d, d.x, d.y), 300);
  drag = d;
});
function startDrag(d, x, y) {
  if (drag !== d || d.started) return;
  d.started = true;
  const r = d.el.getBoundingClientRect();
  d.offX = d.x - r.left; d.offY = d.y - r.top;
  d.ghost = d.el.cloneNode(true);
  d.ghost.classList.add('ghost');
  d.ghost.style.width = r.width + 'px';
  document.body.appendChild(d.ghost);
  d.el.classList.add('lifted');
  document.body.classList.add('dragging-task');
  if (navigator.vibrate) navigator.vibrate(15);
  moveGhost(x, y);
  d.raf = requestAnimationFrame(autoScroll);
}
function moveGhost(x, y) {
  const d = drag;
  d.cx = x; d.cy = y;
  d.ghost.style.transform = `translate(${x - d.offX}px, ${y - d.offY}px) rotate(2deg)`;
  const under = document.elementFromPoint(x, y);
  const col = under && under.closest('.col');
  document.querySelectorAll('.col.drop').forEach(c => c !== col && c.classList.remove('drop'));
  if (col) col.classList.add('drop');
  d.col = col;
}
function autoScroll() {
  const d = drag;
  if (!d || !d.started) return;
  const b = $('board');
  if (b) {
    const edge = 40;
    if (layout === 'stack') {
      const r = b.getBoundingClientRect();
      if (d.cy < r.top + 50) b.scrollTop -= 10;
      else if (d.cy > r.bottom - 50) b.scrollTop += 10;
    } else if (d.cx < edge) b.scrollLeft -= 10;
    else if (d.cx > window.innerWidth - edge) b.scrollLeft += 10;
    const body = d.col && d.col.querySelector('.col-body');
    if (body) {
      const r = body.getBoundingClientRect();
      if (d.cy < r.top + 30) body.scrollTop -= 8;
      else if (d.cy > r.bottom - 30) body.scrollTop += 8;
    }
  }
  d.raf = requestAnimationFrame(autoScroll);
}
document.addEventListener('pointermove', e => {
  const d = drag;
  if (!d || e.pointerId !== d.pid) return;
  if (!d.started) {
    const dist = Math.hypot(e.clientX - d.x, e.clientY - d.y);
    if (dist > 8) {
      if (d.mouse) startDrag(d, e.clientX, e.clientY);
      else { clearTimeout(d.timer); drag = null; return; } // это прокрутка
    }
    return;
  }
  e.preventDefault();
  moveGhost(e.clientX, e.clientY);
});
document.addEventListener('touchmove', e => { if (drag && drag.started) e.preventDefault(); }, { passive: false });
function endDrag(e) {
  const d = drag;
  if (!d || (e && e.pointerId !== d.pid)) return;
  clearTimeout(d.timer);
  drag = null;
  if (!d.started) return;
  cancelAnimationFrame(d.raf);
  d.ghost.remove();
  document.body.classList.remove('dragging-task');
  document.querySelectorAll('.col.drop').forEach(c => c.classList.remove('drop'));
  d.el.dataset.swiped = '1';
  setTimeout(() => { d.el.classList.remove('lifted'); delete d.el.dataset.swiped; }, 50);
  if (d.col && e && e.type === 'pointerup') dropTask(d.id, d.col, d.cy);
}
document.addEventListener('pointerup', endDrag);
document.addEventListener('pointercancel', endDrag);
listEl.addEventListener('contextmenu', e => { if (listEl.classList.contains('is-board') && e.target.closest('.task')) e.preventDefault(); });

function dropTask(id, colEl, y) {
  const x = state.tasks.find(t => t.id === id);
  if (!x) return;
  const colId = colEl.dataset.col;
  if (colId === '__done') {
    if (!x.done) { x.done = true; x.doneAt = Date.now(); }
    save(); render(); return;
  }
  if (x.done) { x.done = false; x.doneAt = null; }
  x.col = colId;
  // порядок: куда отпустили внутри колонки
  const ids = [...colEl.querySelectorAll('.task')].filter(t => t.dataset.id !== id)
    .filter(t => !t.classList.contains('done'));
  let idx = ids.findIndex(t => { const r = t.getBoundingClientRect(); return y < r.top + r.height / 2; });
  if (idx < 0) idx = ids.length;
  const order = ids.map(t => t.dataset.id);
  order.splice(idx, 0, id);
  order.forEach((tid, i) => { const t = state.tasks.find(t => t.id === tid); if (t) t.order = i; });
  save(); render();
}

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
    state = migrate(s); setView('board'); save(); closeDrawer(); render();
    toast('Задачи загружены');
  } catch (err) { toast('Это не файл с задачами'); }
});

// ---------- Офлайн ----------
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
    .then(r => r.update()).catch(() => {}));
}

// Обновлять «Сегодня» при возвращении в приложение на следующий день
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });

render();
