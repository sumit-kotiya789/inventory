'use strict';
// Namami Stock web admin. Plain JS, no build step. Served by the API at <api>/admin/, so it calls the API on the same origin.
// All data goes into the page through textContent (the el() helper), never innerHTML.

const API = new URL('..', location.href).href.replace(/\/$/, '');
const $ = (s) => document.querySelector(s);
const main = $('#main');
const dlg = $('#dlg');

let token = sessionStorage.getItem('bs_token');
let me = null;
let meta = null;

// ---------- helpers ----------
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && k !== 'list') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c instanceof Node ? c : String(c));
  return e;
}

// Line icons (24px grid, drawn with strokes). Each entry is one or more SVG path strings separated by "|".
const ICONS = {
  grid: 'M3 3h7v9H3z|M14 3h7v5h-7z|M14 12h7v9h-7z|M3 16h7v5H3z',
  box: 'M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z|M3.27 6.96 12 12.01l8.73-5.05|M12 22.08V12',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z|M12 6v6l4 2',
  tag: 'M12.59 2.59A2 2 0 0 0 11.17 2H4a2 2 0 0 0-2 2v7.17a2 2 0 0 0 .59 1.42l8.7 8.7a2.43 2.43 0 0 0 3.42 0l6.58-6.58a2.43 2.43 0 0 0 0-3.42z|M7.5 7.5h.01',
  star: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2|M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z|M22 21v-2a4 4 0 0 0-3-3.87|M16 3.13a4 4 0 0 1 0 7.75',
  key: 'M2.59 17.41A2 2 0 0 0 2 18.83V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.17a2 2 0 0 0 1.42-.59l.81-.81a6.5 6.5 0 1 0-4-4z|M16.5 7.5h.01',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4|M16 17l5-5-5-5|M21 12H9',
  plus: 'M12 5v14|M5 12h14',
  minus: 'M5 12h14',
  edit: 'M12 20h9|M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z',
  count: 'M9 2h6a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z|M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2|M9 14l2 2 4-4',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4|M7 10l5 5 5-5|M12 15V3',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z|M21 21l-4.3-4.3',
  refresh: 'M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8|M3 3v5h5|M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16|M16 16h5v5',
  trash: 'M3 6h18|M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6|M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2',
  alert: 'M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z|M12 9v4|M12 17h.01',
  rupee: 'M6 3h12|M6 8h12|M6 13l8.5 8|M6 13h3|M9 13c6.67 0 6.67-10 0-10',
  layers: 'M12 2 2 7l10 5 10-5z|M2 17l10 5 10-5|M2 12l10 5 10-5',
  x: 'M18 6 6 18|M6 6l12 12',
  down: 'M12 5v14|M19 12l-7 7-7-7',
  up: 'M12 19V5|M5 12l7-7 7 7',
  activity: 'M22 12h-4l-3 9L9 3l-3 9H2',
  left: 'M15 18l-6-6 6-6',
  right: 'M9 18l6-6-6-6',
  image: 'M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2z|M8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z|M21 15l-5-5L5 21',
  ban: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z|M4.93 4.93l14.14 14.14',
  check: 'M20 6 9 17l-5-5',
};
const SVGNS = 'http://www.w3.org/2000/svg';
function icon(name) {
  const s = document.createElementNS(SVGNS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('class', 'i');
  s.setAttribute('aria-hidden', 'true');
  for (const d of ICONS[name].split('|')) {
    const p = document.createElementNS(SVGNS, 'path');
    p.setAttribute('d', d);
    s.append(p);
  }
  return s;
}
/** Button with an optional icon. */
const btn = (text, ic, props = {}) => el('button', { type: 'button', ...props }, ic && icon(ic), text);
/** Icon-only button; the title is its tooltip and accessible name. */
const ib = (ic, title, onclick, cls = '', props = {}) => el('button', { type: 'button', class: 'ib ' + cls, title, 'aria-label': title, onclick, ...props }, icon(ic));

const IST = { timeZone: 'Asia/Kolkata' }; // every date in the admin is shop time
const fmt = (n) => Number(n ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 3 });
const money = (n) => '₹' + Number(n ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const label = (code) => String(code).replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const round3 = (n) => Math.round(n * 1000) / 1000;
const uuid = () => crypto.randomUUID ? crypto.randomUUID()
  : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
const reasonLabel = (code) => meta?.reasons.find((r) => r.code === code)?.label_en ?? label(code);
const isOwner = () => me?.role === 'owner';
const initials = (name) => String(name ?? '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const avatar = (name, cls = '') => el('span', { class: 'avatar ' + cls }, initials(name));
const dash = () => el('span', { class: 'unit' }, '—');
const pill = (text, cls = '', ic) => el('span', { class: 'pill ' + cls }, ic && icon(ic), text);
/** A colour swatch when the name is a CSS colour (Red, Gold, Maroon…); nothing for names like "Multi". */
function swatch(name) {
  if (!name || !CSS.supports('color', name)) return null;
  const d = el('span', { class: 'dot' });
  d.style.backgroundColor = name;
  return d;
}
const thumb = (url, name) => url ? el('img', { class: 'thumb', src: url, alt: '', loading: 'lazy' }) : el('div', { class: 'thumb' }, initials(name).slice(0, 1));
const empty = (ic, text) => el('div', { class: 'empty' }, icon(ic), text);
const pageHead = (title, sub, ...actions) => el('header', { class: 'ph' },
  el('div', {}, el('h1', {}, title), sub && el('p', {}, sub)), el('div', { class: 'acts' }, ...actions));

function select(options, value, blank) {
  const s = el('select');
  if (blank !== undefined) s.append(el('option', { value: '' }, blank));
  for (const o of options) {
    const [v, t] = Array.isArray(o) ? o : [o, label(o)];
    s.append(el('option', { value: v, selected: String(v) === String(value ?? '') }, t));
  }
  return s;
}
const field = (text, input, hint) => el('label', { class: 'field' }, text, input, hint && el('small', {}, hint));

let toastTimer;
function toast(msg, bad = false) {
  const t = $('#toast');
  t.replaceChildren(icon(bad ? 'alert' : 'check'), msg);
  t.className = bad ? 'bad' : '';
  t.hidden = true;
  void t.offsetWidth; // restart the pop-in animation
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 3200);
}

async function api(path, { method = 'GET', body, form, raw } = {}) {
  const headers = {};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let res;
  try {
    res = await fetch(API + path, { method, headers, body: form ?? (body !== undefined ? JSON.stringify(body) : undefined) });
  } catch {
    throw new Error('Cannot reach the server. Check the internet connection.');
  }
  if (res.status === 401 && token) {
    logout('Your session ended. Please log in again.');
    throw new Error('Session ended');
  }
  if (raw && res.ok) return res;
  const json = await res.json().catch(() => null);
  if (!json) throw new Error(`Server error (${res.status})`);
  if (!json.ok) throw new Error(json.error?.message || 'Something went wrong');
  return json.data;
}

/** One form dialog. onSubmit throws to show an error and keep the dialog open. */
function openDialog(title, fields, submitText, onSubmit, extraButtons = [], submitClass = '') {
  const err = el('p', { class: 'err' });
  const submit = el('button', { type: 'submit', class: submitClass }, submitText);
  const form = el('form', {
    onsubmit: async (ev) => {
      ev.preventDefault();
      err.textContent = '';
      submit.disabled = true;
      try {
        await onSubmit();
        dlg.close();
      } catch (e) {
        err.textContent = e.message;
      } finally {
        submit.disabled = false;
      }
    },
  },
  el('div', { class: 'dh' }, el('h2', {}, title), ib('x', 'Close', () => dlg.close())),
  el('div', { class: 'db' }, ...fields),
  el('div', { class: 'df' }, err, ...extraButtons, el('span', { class: 'grow' }),
    btn('Cancel', null, { class: 'ghost', onclick: () => dlg.close() }), submit));
  dlg.replaceChildren(form);
  dlg.showModal();
  form.querySelector('.db input:not([type=hidden]):not([type=file]), .db select')?.focus();
}

function pager(page, perPage, total, go) {
  const pages = Math.max(1, Math.ceil(total / perPage));
  return el('div', { class: 'pager' },
    el('span', { class: 'muted' }, `${fmt(total)} total · page ${page} of ${pages}`),
    ib('left', 'Previous page', () => go(page - 1), 'ghost', { disabled: page <= 1 }),
    ib('right', 'Next page', () => go(page + 1), 'ghost', { disabled: page >= pages }));
}

async function downloadCsv(query) {
  try {
    const res = await api('/reports/export.csv?' + query, { raw: true });
    const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '')?.[1] || 'boxstock.csv';
    const url = URL.createObjectURL(await res.blob());
    el('a', { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  } catch (e) {
    toast(e.message, true);
  }
}

/** Shrink a photo to 1000px JPEG in the browser (the API accepts at most 2 MB). */
async function shrink(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1000 / Math.max(bmp.width, bmp.height));
  const c = el('canvas', { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
  const g = c.getContext('2d');
  g.fillStyle = '#FFFFFF'; // a transparent PNG logo would otherwise turn black in the JPEG
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((resolve) => c.toBlob(resolve, 'image/jpeg', 0.8));
}

// ---------- session ----------
document.querySelectorAll('[data-icon]').forEach((e) => e.prepend(icon(e.dataset.icon)));

function showLogin(msg = '') {
  $('#app').hidden = true;
  $('#login').hidden = false;
  $('#lErr').textContent = msg;
  $('#lPin').value = '';
  $('#lPhone').focus();
}

function logout(msg = '') {
  token = null;
  me = null;
  sessionStorage.removeItem('bs_token');
  if (dlg.open) dlg.close();
  showLogin(msg);
}

$('#loginForm').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const b = $('#lBtn');
  b.disabled = true;
  $('#lErr').textContent = '';
  try {
    const d = await api('/auth/login', { method: 'POST', body: { phone: $('#lPhone').value.trim(), pin: $('#lPin').value.trim() } });
    token = d.token;
    sessionStorage.setItem('bs_token', token);
    me = null;
    await render();
  } catch (e) {
    $('#lErr').textContent = e.message;
  } finally {
    b.disabled = false;
  }
});
$('#outBtn').addEventListener('click', () => logout());
$('#pinBtn').addEventListener('click', () => {
  const oldPin = el('input', { type: 'password', inputmode: 'numeric', maxlength: 6, required: true, autocomplete: 'current-password' });
  const newPin = el('input', { type: 'password', inputmode: 'numeric', maxlength: 6, required: true, autocomplete: 'new-password' });
  const again = el('input', { type: 'password', inputmode: 'numeric', maxlength: 6, required: true, autocomplete: 'new-password' });
  openDialog('Change PIN', [field('Current PIN', oldPin), field('New PIN (4-6 digits)', newPin), field('New PIN again', again)], 'Save PIN', async () => {
    if (newPin.value !== again.value) throw new Error('The new PINs do not match');
    const d = await api('/auth/pin', { method: 'PUT', body: { old_pin: oldPin.value, new_pin: newPin.value } });
    token = d.token;
    sessionStorage.setItem('bs_token', token);
    toast('PIN changed');
  });
});

// ---------- router ----------
const pages = { dashboard: pageDashboard, items: pageItems, history: pageHistory, tree: pageTree, categories: pageCategories, users: pageUsers };

async function render() {
  if (!token) return showLogin();
  if (!me) {
    try {
      me = await api('/auth/me');
      meta = await api('/meta');
    } catch (e) {
      if (token) logout(e.message);
      return;
    }
    if (me.role === 'staff') return logout('The admin panel is for the owner and managers. Staff use the phone app.');
    $('#meName').textContent = me.name;
    $('#meRole').textContent = label(me.role);
    $('#meAvatar').textContent = initials(me.name);
    document.querySelectorAll('[data-owner]').forEach((a) => (a.hidden = !isOwner()));
  }
  $('#login').hidden = true;
  $('#app').hidden = false;
  let route = location.hash.slice(1) || 'dashboard';
  if (!pages[route] || (route === 'users' && !isOwner())) route = 'dashboard';
  document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('on', a.dataset.route === route));
  main.replaceChildren(el('p', { class: 'loading' }, 'Loading…'));
  try {
    await pages[route]();
  } catch (e) {
    if (token) main.replaceChildren(el('div', { class: 'card stack' }, el('p', { class: 'err' }, e.message), el('div', {}, btn('Try again', 'refresh', { onclick: render }))));
  }
}
window.addEventListener('hashchange', render);

// ---------- dashboard ----------
async function pageDashboard() {
  const s = await api('/reports/summary');
  const kpi = (ic, title, value, warn) => el('div', { class: 'card kpi' + (warn ? ' warn' : '') },
    el('div', { class: 'ic' }, icon(ic)), el('div', {}, el('div', { class: 'lbl' }, title), el('div', { class: 'val' }, value)));
  const mini = (ic, title, value, cls) => el('div', { class: cls }, icon(ic), el('div', {}, el('div', { class: 'lbl' }, title), el('div', { class: 'val' }, value)));
  const bars = (rows, key) => {
    const max = Math.max(1, ...rows.map((r) => r.units));
    return el('div', { class: 'bars' }, rows.length ? rows.map((r) => {
      const fill = el('div', { class: 'fill' });
      fill.style.width = (100 * r.units / max) + '%';
      const name = r[key] ?? 'Not set';
      return el('div', { class: 'bar' + (r[key] == null ? ' unset' : ''), title: `${name}: ${fmt(r.units)} pieces` },
        el('span', {}, name), el('div', { class: 'track' }, fill), el('span', { class: 'v' }, fmt(r.units)));
    }) : el('p', { class: 'muted' }, 'No items yet'));
  };
  const date = new Date().toLocaleDateString('en-IN', { ...IST, weekday: 'long', day: 'numeric', month: 'long' });
  main.replaceChildren(
    pageHead('Dashboard', `${date} · Namaste, ${me.name}`, btn('Refresh', 'refresh', { class: 'ghost', onclick: render })),
    el('div', { class: 'kpis' },
      kpi('layers', 'Pieces in stock', fmt(s.total_units)),
      kpi('box', 'Items', fmt(s.item_count)),
      kpi('alert', 'Running low', fmt(s.low_stock_count), s.low_stock_count > 0),
      kpi('rupee', 'Stock value', money(s.stock_value))),
    el('div', { class: 'cols' },
      el('div', { class: 'card' }, el('h2', {}, 'Today'), el('p', { class: 'hint' }, 'Stock entries since midnight'),
        el('div', { class: 'today' },
          mini('activity', 'Entries', fmt(s.today.entries), ''),
          mini('down', 'In', '+' + fmt(s.today.in), 'plus'),
          mini('up', 'Out', '−' + fmt(s.today.out), 'minus'))),
      el('div', { class: 'card' }, el('h2', {}, 'Running low'), el('p', { class: 'hint' }, 'At or below the alert level'),
        s.low_stock.length ? el('div', { class: 'lowlist', style: 'margin-top:8px' }, s.low_stock.map((i) => el('div', { class: 'lowrow' },
          thumb(i.thumb_url, i.name),
          el('div', { class: 'grow' }, el('div', { class: 'nm' }, i.name), el('div', { class: 'sub' }, [i.type, i.color, i.size].filter(Boolean).join(' · '))),
          el('div', { style: 'text-align:right' }, el('div', { class: 'qty low' }, fmt(i.qty)), el('div', { class: 'unit' }, 'alert at ' + fmt(i.min_qty))),
          ib('plus', 'Stock in', () => openMoveById(i.id, 'in'), 'in'))))
          : empty('check', 'Nothing is running low.'))),
    el('div', { class: 'cols' },
      el('div', { class: 'card' }, el('h2', {}, 'Pieces by type'), bars(s.by_type, 'type')),
      el('div', { class: 'card' }, el('h2', {}, 'Pieces by colour'), bars(s.by_color, 'color'))));
}

async function openMoveById(id, mode) {
  try {
    moveDialog(await api('/items/' + id), mode, render);
  } catch (e) {
    toast(e.message, true);
  }
}

// ---------- items ----------
const itemsState = { q: '', type: '', color: '', low: false, active: '1', page: 1 };

async function pageItems() {
  const st = itemsState;
  const tableBox = el('div');
  let timer;
  const reload = async () => {
    try {
      tableBox.replaceChildren(await itemsTable());
    } catch (e) {
      tableBox.replaceChildren(el('p', { class: 'err' }, e.message));
    }
  };
  const q = el('input', { type: 'search', placeholder: 'Search name, size, colour…', value: st.q, 'aria-label': 'Search items',
    oninput: () => { clearTimeout(timer); timer = setTimeout(() => { st.q = q.value.trim(); st.page = 1; reload(); }, 300); } });
  const type = select(meta.types, st.type, 'All types');
  const color = select(meta.colors, st.color, 'All colours');
  const active = select([['1', 'Active items'], ['0', 'Removed items'], ['all', 'All items']], st.active);
  const low = el('input', { type: 'checkbox', checked: st.low });
  for (const [input, key] of [[type, 'type'], [color, 'color'], [active, 'active']]) {
    input.addEventListener('change', () => { st[key] = input.value; st.page = 1; reload(); });
  }
  low.addEventListener('change', () => { st.low = low.checked; st.page = 1; reload(); });

  itemsState.reload = reload;
  main.replaceChildren(
    pageHead('Items', 'Every box, sweet and ingredient you keep in stock',
      isOwner() && btn('Export CSV', 'download', { class: 'ghost', onclick: () => downloadCsv('what=items') }),
      btn('Add item', 'plus', { onclick: () => itemDialog(null) })),
    el('div', { class: 'toolbar' }, el('div', { class: 'search' }, icon('search'), q), type, color, active, el('label', { class: 'check' }, low, 'Running low only')),
    tableBox);
  await reload();
}

async function itemsTable() {
  const st = itemsState;
  const qs = new URLSearchParams({ page: st.page, per_page: 50, active: st.active });
  if (st.q) qs.set('q', st.q);
  if (st.type) qs.set('type', st.type);
  if (st.color) qs.set('color', st.color);
  if (st.low) qs.set('low', '1');
  const d = await api('/items?' + qs);
  if (!d.items.length) return el('div', { class: 'tablewrap' }, empty('search', 'No items match these filters.'));
  const showCost = d.items.some((i) => 'cost' in i);
  const paths = new Map(treeRows().map((r) => [r.c.id, r.path]));
  return el('div', { class: 'stack' },
    el('div', { class: 'tablewrap' }, el('table', {},
      el('thead', {}, el('tr', {}, el('th', {}, 'Item'), el('th', {}, 'Type'), el('th', {}, 'Colour'),
        el('th', { class: 'num' }, 'Stock'), el('th', { class: 'num' }, 'Alert at'), showCost && el('th', { class: 'num' }, 'Cost'), el('th', {}, ''))),
      el('tbody', {}, d.items.map((i) => el('tr', {},
        el('td', {}, el('div', { class: 'itemcell' }, thumb(i.thumb_url, i.name), el('div', {},
          el('div', { class: 'nm' }, i.name, !i.active && el('span', { style: 'margin-left:8px' }, pill('Removed'))),
          el('div', { class: 'sub' }, [paths.get(i.category_id), i.size, i.kind, ...meta.fields.map((cf) => i.extra?.[cf.id] && `${cf.name}: ${i.extra[cf.id]}`)].filter(Boolean).join(' · '))))),
        el('td', {}, i.type ?? dash()),
        el('td', {}, i.color ? el('span', { class: 'clr' }, swatch(i.color), i.color) : dash()),
        el('td', { class: 'num' }, el('span', { class: 'qty' + (i.low ? ' low' : '') }, fmt(i.qty)), el('span', { class: 'unit' }, ' ' + i.unit), i.low && pill('Low', 'low', 'alert')),
        el('td', { class: 'num muted' }, fmt(i.min_qty)),
        showCost && el('td', { class: 'num' }, i.cost == null ? dash() : money(i.cost)),
        el('td', { class: 'acts' }, el('div', { class: 'ibs' },
          i.active && [
            ib('plus', 'Stock in', () => moveDialog(i, 'in', st.reload), 'in'),
            ib('minus', 'Stock out', () => moveDialog(i, 'out', st.reload), 'out'),
            ib('count', 'Count stock', () => moveDialog(i, 'count', st.reload))],
          ib('edit', 'Edit item', () => itemDialog(i))))))))),
    pager(d.page, d.per_page, d.total, (p) => { st.page = p; st.reload(); }));
}

function itemDialog(item) {
  const isNew = !item;
  const it = item ?? { unit: 'pcs', min_qty: 0 };
  // Category pickers come from the lists on the Categories page; an old value that is no longer listed is kept as an option.
  const pick = (list, value) => select([...new Set([...list, ...(value ? [value] : [])])].map((v) => [v, v]), value, '— None —');
  // Items sit in a last-level category of the tree. The item's own category stays listed even if it was turned off.
  const leaves = treeRows().filter((r) => (r.open && r.leaf) || r.c.id === it.category_id);
  const f = {
    name: el('input', { value: it.name ?? '', required: true, maxlength: 120, placeholder: 'e.g. Kaju Katli Box 500g' }),
    category_id: select(leaves.map((r) => [r.c.id, r.path]), it.category_id, '— None —'),
    kind: pick(meta.kinds, it.kind),
    type: pick(meta.types, it.type),
    color: pick(meta.colors, it.color),
    size: pick(meta.sizes, it.size),
    unit: select(meta.units, it.unit),
    min_qty: el('input', { type: 'number', min: 0, step: 'any', value: it.min_qty ?? 0 }),
    cost: el('input', { type: 'number', min: 0, step: '0.01', value: it.cost ?? '', placeholder: 'Optional' }),
    capacity_ml: el('input', { value: it.capacity_ml ?? '', maxlength: 15, placeholder: 'e.g. 250 or 500-750' }),
  };
  // A new item starts with its category's unit and a name ("Basic Box 250g"); both can still be changed.
  let nameTouched = !isNew;
  f.name.addEventListener('input', () => { nameTouched = !!f.name.value.trim(); }); // cleared: the category fills it again
  const capField = field('Capacity (ml)', f.capacity_ml, 'For containers and jars');
  const showCap = () => { capField.hidden = !f.capacity_ml.value.trim() && !wantsCapacity(Number(f.category_id.value)); };
  showCap();
  f.category_id.addEventListener('change', () => {
    showCap();
    const c = meta.categories.find((x) => x.id === Number(f.category_id.value));
    if (!isNew || !c) return;
    f.unit.value = c.default_unit;
    if (!nameTouched) f.name.value = autoName(c.id);
  });
  const custom = meta.fields.map((cf) => [cf, pick(cf.options, it.extra?.[cf.id])]); // the owner's own categories
  const opening = el('input', { type: 'number', min: 0, step: 'any', value: 0 });
  const strip = el('div', { class: 'previews' }, el('div', { class: 'preview' }, icon('image')));
  const files = el('input', { type: 'file', multiple: true, accept: 'image/jpeg,image/png,image/webp',
    onchange: () => {
      if (files.files.length > 7) toast('An item can have 7 photos. The first 7 are used.', true);
      strip.replaceChildren(...[...files.files].slice(0, 7).map((file) => el('img', { class: 'preview', src: URL.createObjectURL(file), alt: '' })));
    } });
  const active = el('input', { type: 'checkbox', checked: it.active !== false });

  const fields = [
    isNew
      ? el('label', { class: 'drop' }, strip, files,
        el('div', {}, el('div', { class: 'nm' }, 'Add photos'), el('div', { class: 'note' }, 'Up to 7. The first one is the main photo. JPG, PNG or WebP.')))
      : photoManager(it),
    field('Category', f.category_id, 'Last level of the category tree. It fills in the name.'),
    field('Name *', f.name),
    el('div', { class: 'grid2' }, field('Unit', f.unit), field('Cost per unit (₹)', f.cost),
      field('Alert when stock is at or below', f.min_qty), isNew && field('Opening stock', opening, 'Saved as an "Opening stock" entry'),
      capField),
    // Kind, type, colour and size are rarely needed (the category already says 250g): folded away unless the item uses them.
    el('details', { class: 'more', open: [it.kind, it.type, it.color, it.size, ...Object.values(it.extra ?? {})].some(Boolean) },
      el('summary', {}, 'More details (kind, type, colour, size)'),
      el('div', { class: 'grid2' }, field('Kind', f.kind), field('Type', f.type), field('Colour', f.color), field('Size', f.size),
        ...custom.map(([cf, input]) => field(cf.name, input))),
      el('p', { class: 'note' }, 'Every one is optional. Add or change the lists on the Categories page.')),
    !isNew && el('label', { class: 'check' }, active, 'Active (shown in the app)'),
  ];
  const removeBtn = !isNew && it.active && btn('Remove', 'trash', { class: 'danger', onclick: async () => {
    if (!confirm(`Remove "${it.name}"? Its history is kept, and you can bring it back from "Removed items".`)) return;
    try {
      await api('/items/' + it.id, { method: 'DELETE' });
      dlg.close();
      toast('Item removed');
      itemsState.reload?.();
    } catch (e) {
      toast(e.message, true);
    }
  } });

  openDialog(isNew ? 'Add item' : 'Edit item', fields, isNew ? 'Add item' : 'Save changes', async () => {
    const body = Object.fromEntries(Object.entries(f).map(([k, input]) => [k, input.value.trim()]));
    body.extra = Object.fromEntries(custom.filter(([, input]) => input.value).map(([cf, input]) => [cf.id, input.value]));
    if (isNew) body.opening_qty = opening.value;
    else body.active = active.checked;
    const saved = isNew
      ? await api('/items', { method: 'POST', body: { ...body, client_uuid: uuid() } })
      : await api('/items/' + it.id, { method: 'PUT', body });
    itemOptions = null; // History's item list reloads with the new name
    if (isNew) {
      for (const [n, file] of [...files.files].slice(0, 7).entries()) {
        const fd = new FormData();
        fd.append('photo', await shrink(file), 'photo.jpg');
        try {
          await api(`/items/${saved.id}/photos`, { method: 'POST', form: fd });
        } catch (e) {
          toast(`Item added, but photo ${n + 1} failed: ${e.message}`, true);
          itemsState.reload?.();
          return;
        }
      }
    }
    toast(isNew ? 'Item added' : 'Item saved');
    itemsState.reload?.();
  }, [removeBtn]);
}

/** Photos of a saved item: add (several at once), choose the main one, move, delete. Each change is saved at once. */
function photoManager(item) {
  const box = el('div', { class: 'field' });
  const draw = (it) => {
    const photos = it.photos ?? [];
    const save = async (request, msg) => {
      try {
        draw(await request);
        toast(msg);
        itemsState.reload?.();
      } catch (e) {
        toast(e.message, true);
      }
    };
    // The main photo always shows first, so only the others move.
    const move = (i, dir) => {
      const ids = photos.map((p) => p.id);
      [ids[i], ids[i + dir]] = [ids[i + dir], ids[i]];
      save(api(`/items/${it.id}/photos`, { method: 'PUT', body: { order: ids } }), 'Order saved');
    };
    const add = el('input', { type: 'file', multiple: true, accept: 'image/jpeg,image/png,image/webp', hidden: true, onchange: async () => {
      const list = [...add.files].slice(0, 7 - photos.length);
      let last = it;
      try {
        for (const file of list) {
          const fd = new FormData();
          fd.append('photo', await shrink(file), 'photo.jpg');
          last = await api(`/items/${it.id}/photos`, { method: 'POST', form: fd });
        }
        toast(list.length === 1 ? 'Photo added' : `${list.length} photos added`);
      } catch (e) {
        toast(e.message, true);
      }
      draw(last);
      itemsState.reload?.();
    } });
    box.replaceChildren(`Photos · ${photos.length} of 7`,
      el('div', { class: 'photos' },
        photos.map((p, i) => el('div', { class: 'ptile' + (p.is_primary ? ' primary' : '') },
          el('img', { src: p.thumb_url, alt: '' }),
          p.is_primary
            ? el('span', { class: 'tag' }, 'Main')
            : el('div', { class: 'tools' },
              ib('star', 'Make it the main photo', () => save(api(`/items/${it.id}/photos`, { method: 'PUT', body: { primary_id: p.id } }), 'Main photo changed')),
              ib('left', 'Move earlier', () => move(i, -1), '', { disabled: i <= 1 }),
              ib('right', 'Move later', () => move(i, 1), '', { disabled: i === photos.length - 1 })),
          ib('trash', 'Delete photo', () => confirm('Delete this photo?') && save(api(`/items/${it.id}/photos/${p.id}`, { method: 'DELETE' }), 'Photo deleted'), 'del'))),
        photos.length < 7 && el('button', { type: 'button', class: 'ptile addph', onclick: () => add.click() }, icon('plus'), 'Add')),
      add,
      el('small', {}, 'Saved at once. The main photo shows first in the app.'));
  };
  draw(item);
  return box;
}

function moveDialog(item, mode, after) {
  const reasons = meta.reasons.filter((r) => mode === 'count' ? r.code === 'adjust' : r.code !== 'opening' && r.sign === (mode === 'in' ? 1 : -1));
  const reason = select(reasons.map((r) => [r.code, r.label_en]));
  const pcs = item.unit === 'pcs';
  const qty = el('input', { type: 'number', min: 0, step: pcs ? 1 : 'any', required: true, value: mode === 'count' ? item.qty : '', placeholder: '0' });
  const note = el('input', { maxlength: 255, required: mode === 'count', placeholder: mode === 'count' ? 'Why is the count different?' : 'Optional' });
  const title = { in: 'Stock in', out: 'Stock out', count: 'Count stock' }[mode];
  const fields = [
    el('div', { class: 'itemhead' }, thumb(item.thumb_url, item.name),
      el('div', {}, el('div', { class: 'nm' }, item.name), el('div', { class: 'sub' }, `Now in stock: ${fmt(item.qty)} ${item.unit}`))),
    el('div', { class: 'grid2' },
      field(mode === 'count' ? `Counted stock (${item.unit})` : `Quantity (${item.unit})`, qty),
      mode !== 'count' && field('Reason', reason)),
    field(mode === 'count' ? 'Note *' : 'Note', note),
  ];
  openDialog(title, fields, title, async () => {
    const n = Number(qty.value);
    if (!(n >= 0) || (pcs && !Number.isInteger(n))) throw new Error(pcs ? 'Enter a whole number' : 'Enter a valid quantity');
    let delta;
    if (mode === 'count') {
      delta = round3(n - item.qty);
      if (delta === 0) throw new Error('The count matches the stock. Nothing to change.');
    } else {
      if (n <= 0) throw new Error('Enter a quantity above 0');
      delta = mode === 'in' ? n : -n;
    }
    const d = await api('/stock/move', { method: 'POST', body: {
      client_uuid: uuid(), item_id: item.id, reason: mode === 'count' ? 'adjust' : reason.value, qty_delta: delta, note: note.value.trim() || undefined,
    } });
    toast(`${item.name}: ${delta > 0 ? '+' : '−'}${fmt(Math.abs(delta))} · now ${fmt(d.item.qty)}`);
    after?.();
  }, [], { in: 'in', out: 'out', count: '' }[mode]);
}

// ---------- history ----------
const histState = { from: '', to: '', reason: '', item_id: '', user_id: '', quick: null, page: 1 };
let itemOptions = null;
let userOptions = null;

async function pageHistory() {
  const st = histState;
  if (!itemOptions) {
    const d = await api('/items?active=all&per_page=500');
    itemOptions = d.items.map((i) => [i.id, i.name]).sort((a, b) => a[1].localeCompare(b[1]));
  }
  if (isOwner() && !userOptions) userOptions = (await api('/users')).map((u) => [u.id, u.name + ' · ' + u.phone]);

  const box = el('div');
  const reload = async () => {
    try {
      box.replaceChildren(await historyTable());
    } catch (e) {
      box.replaceChildren(el('p', { class: 'err' }, e.message));
    }
  };
  const from = el('input', { type: 'date', value: st.from });
  const to = el('input', { type: 'date', value: st.to });
  const reason = select(meta.reasons.map((r) => [r.code, r.label_en]), st.reason, 'All reasons');
  const item = select(itemOptions, st.item_id, 'All items');
  const user = isOwner() && select(userOptions, st.user_id, 'Everyone');
  const quickBtns = [];
  const markQuick = () => quickBtns.forEach((b) => b.classList.toggle('on', b.dataset.days === String(st.quick)));
  const inputs = { from, to, reason, item_id: item, ...(user ? { user_id: user } : {}) };
  for (const [key, input] of Object.entries(inputs)) {
    input.addEventListener('change', () => {
      st[key] = input.value;
      if (key === 'from' || key === 'to') { st.quick = null; markQuick(); }
      st.page = 1;
      reload();
    });
  }
  const today = new Date().toLocaleDateString('en-CA', IST);
  for (const [text, days] of [['Today', 0], ['7 days', 6], ['30 days', 29], ['All time', 'all']]) {
    quickBtns.push(el('button', { type: 'button', 'data-days': String(days), onclick: () => {
      const d = new Date();
      if (days !== 'all') d.setDate(d.getDate() - days);
      st.from = from.value = days === 'all' ? '' : d.toLocaleDateString('en-CA', IST);
      st.to = to.value = days === 'all' ? '' : today;
      st.quick = days;
      st.page = 1;
      markQuick();
      reload();
    } }, text));
  }
  markQuick();
  histState.reload = reload;

  main.replaceChildren(
    pageHead('History', 'Every stock entry, newest first',
      isOwner() && btn('Export CSV', 'download', { class: 'ghost', onclick: () => downloadCsv(new URLSearchParams({ what: 'movements', ...(st.from && { from: st.from }), ...(st.to && { to: st.to }) })) })),
    el('div', { class: 'toolbar' }, el('div', { class: 'seg' }, quickBtns), field('From', from), field('To', to), field('Reason', reason), field('Item', item), user && field('Person', user)),
    box);
  await reload();
}

async function historyTable() {
  const st = histState;
  const qs = new URLSearchParams({ page: st.page, per_page: 100 });
  for (const k of ['from', 'to', 'reason', 'item_id', 'user_id']) if (st[k]) qs.set(k, st[k]);
  const d = await api('/stock/history?' + qs);
  if (!d.movements.length) return el('div', { class: 'tablewrap' }, empty('clock', 'No entries for these filters.'));
  return el('div', { class: 'stack' },
    el('div', { class: 'tablewrap' }, el('table', {},
      el('thead', {}, el('tr', {}, el('th', {}, 'When'), el('th', {}, 'Item'), el('th', {}, 'Reason'), el('th', { class: 'num' }, 'Qty'), el('th', {}, 'By'), el('th', {}, 'Note'))),
      el('tbody', {}, d.movements.map((m) => {
        const t = new Date(m.created_at);
        return el('tr', {},
          el('td', { title: m.created_at !== m.recorded_at ? 'Synced ' + new Date(m.recorded_at).toLocaleString('en-IN', IST) + ' IST' : null, style: 'white-space:nowrap' },
            el('div', { class: 'nm' }, t.toLocaleDateString('en-IN', { ...IST, day: 'numeric', month: 'short', year: 'numeric' })),
            el('div', { class: 'sub' }, t.toLocaleTimeString('en-IN', { ...IST, hour: 'numeric', minute: '2-digit' }) + ' IST')),
          el('td', { class: 'nm' }, m.item_name),
          el('td', {}, pill(reasonLabel(m.reason), m.qty_delta > 0 ? 'in' : 'out')),
          el('td', { class: 'num' }, el('span', { class: m.qty_delta > 0 ? 'plus' : 'minus' }, (m.qty_delta > 0 ? '+' : '−') + fmt(Math.abs(m.qty_delta)))),
          el('td', {}, el('span', { class: 'person' }, avatar(m.user_name, 'sm'), m.user_name)),
          el('td', { class: 'muted' }, m.note ?? ''));
      })))),
    pager(d.page, d.per_page, d.total, (p) => { st.page = p; st.reload(); }));
}

// ---------- category tree (manager+) ----------
/** The tree depth-first, siblings in their order: [{c, depth, path, open (it and its parents are on), leaf (no active sub-categories)}]. */
// The category whose name leads a new item's name: its category's parent when that parent holds only last-level categories
// (Basic Box › 250g, 500g…), else the category itself. Same rule as the app (app/src/lib/data.ts groupOf).
function groupOf(id) {
  const cats = meta.categories ?? [];
  const leaf = cats.find((c) => c.id === id);
  const parent = leaf && cats.find((c) => c.id === leaf.parent_id);
  if (!parent) return leaf;
  return cats.every((c) => c.parent_id !== parent.id || !cats.some((k) => k.parent_id === c.id)) ? parent : leaf;
}

// A name to start a new item with: "Basic Box 250g" for a size, the category's own name otherwise ("Dry Fruit Jars").
function autoName(id) {
  const leaf = (meta.categories ?? []).find((c) => c.id === id);
  const g = groupOf(id);
  if (!leaf || !g) return '';
  const words = (s) => s.toLowerCase().match(/[a-z]{3,}/g) ?? [];
  const named = words(leaf.name_en).some((w) => words(g.name_en).includes(w)); // "Dry Fruit Jars", "Gift Hamper": a whole name already
  return g === leaf || named ? leaf.name_en : `${g.name_en} ${leaf.name_en}`;
}

// Capacity (ml) is asked only for containers and jars (matched by the top-level name, as in the app).
function wantsCapacity(id) {
  const cats = meta.categories ?? [];
  let c = cats.find((x) => x.id === id);
  for (let k = 0; c?.parent_id != null && k < 10; k++) c = cats.find((x) => x.id === c.parent_id);
  return !!c && /container|jar/i.test(c.name_en);
}

function treeRows() {
  const cats = meta.categories ?? [];
  const out = [];
  const walk = (parentId, depth, open, path) => cats.filter((c) => c.parent_id === parentId).forEach((c) => {
    const row = { c, depth, open: open && c.is_active, path: path ? `${path} › ${c.name_en}` : c.name_en, leaf: !cats.some((k) => k.parent_id === c.id && k.is_active) };
    out.push(row);
    walk(c.id, depth + 1, row.open, row.path);
  });
  walk(null, 0, true, '');
  return out;
}

async function pageTree() {
  meta = await api('/meta');
  const siblings = (c) => meta.categories.filter((x) => x.parent_id === c.parent_id);
  const move = async (c, dir) => {
    const order = siblings(c);
    const i = order.indexOf(c);
    [order[i], order[i + dir]] = [order[i + dir], order[i]];
    try {
      // Number the siblings 10, 20, 30… in the new order (only the ones that change are sent).
      await Promise.all(order.map((x, k) => (k + 1) * 10 !== x.sort_order && api(`/categories/${x.id}`, { method: 'PUT', body: { sort_order: (k + 1) * 10 } })));
    } catch (e) {
      toast(e.message, true);
    }
    pageTree();
  };
  const rows = treeRows();
  main.replaceChildren(
    pageHead('Category tree', 'Where each item belongs. An item sits in the last level.',
      btn('New top-level category', 'plus', { onclick: () => categoryDialog(null) })),
    el('p', { class: 'note', style: 'margin-top:-8px' }, 'A category that holds items cannot get sub-categories. Turning a category off hides it from the item forms; its items keep it. Kind, Type, Colour and Size are still on the Categories page.'),
    el('div', { class: 'card tree' }, rows.length ? rows.map(({ c, depth, leaf }) => {
      const sib = siblings(c);
      const i = sib.indexOf(c);
      const node = el('div', { class: 'node' + (c.is_active ? '' : ' off') },
        el('div', { class: 'grow' }, el('span', { class: 'nm' }, c.name_en), c.name_hi && el('span', { class: 'hi' }, c.name_hi)),
        leaf && c.item_count > 0 && el('span', { class: 'unit' }, `${c.item_count} item${c.item_count === 1 ? '' : 's'}`),
        !c.is_active && pill('Off'),
        pill(c.default_unit),
        el('div', { class: 'ibs' },
          ib('up', 'Move up', () => move(c, -1), '', { disabled: i === 0 }),
          ib('down', 'Move down', () => move(c, 1), '', { disabled: i === sib.length - 1 }),
          ib('plus', c.item_count ? 'It holds items, so it cannot get sub-categories' : 'Add a sub-category', () => categoryDialog(null, c), '', { disabled: c.item_count > 0 || !c.is_active }),
          ib('edit', 'Edit', () => categoryDialog(c))));
      node.style.paddingLeft = 10 + depth * 28 + 'px';
      return node;
    }) : empty('layers', 'No categories yet.')));
}

/** New category (c = null) under parent (null = top level), or edit one: names, default unit, on/off. */
function categoryDialog(c, parent = null) {
  const name = el('input', { value: c?.name_en ?? '', required: true, maxlength: 60, placeholder: 'e.g. Basic Box' });
  const hi = el('input', { value: c?.name_hi ?? '', maxlength: 60, placeholder: 'Optional' });
  const unit = select(meta.units, c?.default_unit ?? parent?.default_unit ?? 'pcs');
  const active = el('input', { type: 'checkbox', checked: c?.is_active !== false });
  const title = c ? `Edit "${c.name_en}"` : parent ? `New under "${parent.name_en}"` : 'New top-level category';
  openDialog(title, [
    field('Name *', name),
    field('Name in Hindi', hi, 'Shown in the app when it is set to Hindi.'),
    field('Default unit', unit, 'New items here start with this unit. Each item can change it.'),
    c && el('label', { class: 'check' }, active, 'On (shown in the item forms)'),
  ], c ? 'Save' : 'Add', async () => {
    const body = { name_en: name.value.trim(), name_hi: hi.value.trim(), default_unit: unit.value };
    if (c) body.is_active = active.checked;
    else if (parent) body.parent_id = parent.id;
    await api(c ? `/categories/${c.id}` : '/categories', { method: c ? 'PUT' : 'POST', body });
    toast(c ? 'Saved' : `Added "${body.name_en}"`);
    pageTree();
  });
}

// ---------- categories (manager+) ----------
const CATEGORY_LISTS = [
  ['kinds', 'Kind', 'What the item is: box, hamper, raw material…', 40],
  ['types', 'Type', 'Box style: window, drawer, square…', 40],
  ['colors', 'Colour', 'Box or wrapper colour', 30],
  ['sizes', 'Size', 'e.g. 250 g, 500 g, Large', 30],
];

/** Save the custom categories list (fields) and redraw. */
async function saveFields(fields, msg) {
  try {
    meta = await api('/meta', { method: 'PUT', body: { fields } });
    toast(msg);
    pageCategories();
  } catch (e) {
    toast(e.message, true);
    throw e;
  }
}

async function pageCategories() {
  meta = await api('/meta');
  const builtIn = CATEGORY_LISTS.map(([key, title, hint, max]) => categoryCard({
    title, hint, max, list: meta[key], renameKey: key, ic: 'tag',
    saveList: (next) => api('/meta', { method: 'PUT', body: { [key]: next } }),
  }));
  const custom = meta.fields.map((f) => categoryCard({
    title: f.name, hint: 'Your own category', max: 40, list: f.options, renameKey: 'field:' + f.id, ic: 'star',
    saveList: (next) => api('/meta', { method: 'PUT', body: { fields: meta.fields.map((x) => (x.id === f.id ? { ...x, options: next } : x)) } }),
    headButtons: [
      ib('edit', 'Rename category', () => fieldNameDialog(f)),
      ib('trash', 'Delete category', () => {
        if (confirm(`Delete the category "${f.name}"? It disappears from the item form, and the values saved on items are no longer shown.`)) {
          saveFields(meta.fields.filter((x) => x.id !== f.id), `Deleted "${f.name}"`).catch(() => {});
        }
      }, 'danger'),
    ],
  }));
  main.replaceChildren(
    pageHead('Categories', 'The choices in the item form, in the app and here. All are optional on an item.',
      btn('New category', 'plus', { onclick: () => fieldNameDialog(null) })),
    el('p', { class: 'note', style: 'margin-top:-8px' }, 'Click an option to give it a logo, or to rename, move or delete it. Renaming also updates every item that uses it. Make your own categories too, like Flavour or Occasion.'),
    el('div', { class: 'catgrid' }, builtIn, custom));
}

/** New custom category (f = null) or rename one. */
function fieldNameDialog(f) {
  const name = el('input', { value: f?.name ?? '', required: true, maxlength: 30, placeholder: 'e.g. Flavour' });
  openDialog(f ? 'Rename category' : 'New category', [field('Category name', name, f ? 'Items keep their values.' : 'Add its options after saving.')], f ? 'Rename' : 'Create', async () => {
    const n = name.value.trim();
    if (f && n === f.name) return;
    const fields = f ? meta.fields.map((x) => (x.id === f.id ? { ...x, name: n } : x)) : [...meta.fields, { name: n, options: [] }];
    await saveFields(fields, f ? `Renamed to "${n}"` : `Added "${n}"`);
  });
}

function categoryCard({ title, hint, max, list, renameKey, saveList, ic, headButtons = [] }) {
  const save = async (next, msg) => {
    try {
      await saveList(next);
      toast(msg);
      pageCategories();
    } catch (e) {
      toast(e.message, true);
    }
  };
  const input = el('input', { placeholder: `Add to ${title}…`, maxlength: max, 'aria-label': `New option for ${title}` });
  const add = el('form', { class: 'addopt', onsubmit: (ev) => {
    ev.preventDefault();
    const name = input.value.trim();
    if (!name) return;
    if (list.some((v) => v.toLowerCase() === name.toLowerCase())) return toast(`"${name}" is already in the list`, true);
    save([...list, name], `Added "${name}"`);
  } }, input, el('button', { type: 'submit', title: 'Add option', 'aria-label': 'Add option' }, icon('plus')));

  const logos = meta.logos?.[renameKey] ?? {};
  const chips = list.map((name, i) => el('button', { type: 'button', class: 'chip', onclick: () => optionDialog({ title, name, i, list, max, renameKey, save }) },
    logos[name] && el('img', { src: logos[name], alt: '' }), name));

  return el('div', { class: 'card catcard' },
    el('div', { class: 'cathead' }, el('div', { class: 'ic' }, icon(ic)),
      el('div', { class: 'grow' }, el('h2', {}, title, ' ', el('span', { class: 'unit' }, `· ${list.length}`)), el('div', { class: 'hint' }, hint)),
      ...headButtons),
    chips.length ? el('div', { class: 'chips' }, chips) : el('p', { class: 'note' }, 'No options yet. Add the first one below.'),
    add);
}

/** Rename, reorder or delete one option of a category. */
function optionDialog({ title, name, i, list, max, renameKey, save }) {
  const to = el('input', { value: name, required: true, maxlength: max });
  const move = (dir) => {
    const next = [...list];
    [next[i], next[i + dir]] = [next[i + dir], next[i]];
    dlg.close();
    save(next, 'Order saved');
  };
  // Logo: shown on this option's tile in the app's item form. Saved at once, apart from the Rename button.
  const logoUrl = meta.logos?.[renameKey]?.[name];
  const logoDone = (d, msg) => { meta = d; toast(msg); dlg.close(); pageCategories(); };
  const file = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true, onchange: async () => {
    if (!file.files[0]) return;
    try {
      const fd = new FormData();
      fd.append('list', renameKey);
      fd.append('option', name);
      fd.append('photo', await shrink(file.files[0]), 'logo.jpg');
      logoDone(await api('/meta/logo', { method: 'POST', form: fd }), `Logo saved for "${name}"`);
    } catch (e) {
      toast(e.message, true);
    }
  } });
  const logoRow = el('div', { class: 'field' }, 'Logo',
    el('div', { class: 'logobox' },
      logoUrl ? el('img', { src: logoUrl, alt: '' }) : el('div', { class: 'none' }, 'No logo'),
      el('div', { class: 'stack', style: 'gap:8px' },
        el('div', { class: 'row' },
          btn(logoUrl ? 'Change logo' : 'Upload logo', 'image', { class: 'ghost sm', onclick: () => file.click() }),
          logoUrl && btn('Remove', 'trash', { class: 'ghost sm', onclick: async () => {
            try {
              logoDone(await api('/meta/logo?' + new URLSearchParams({ list: renameKey, option: name }), { method: 'DELETE' }), `Logo removed from "${name}"`);
            } catch (e) {
              toast(e.message, true);
            }
          } })),
        el('small', {}, 'Square PNG, JPG or WebP works best. It shows as a tile in the app.'))),
    file);
  openDialog(`${title}: ${name}`, [
    logoRow,
    field('Name', to, `Renaming changes every item with "${name}" too.`),
    el('div', { class: 'row' }, el('span', { class: 'field', style: 'flex-direction:row;align-items:center;margin-right:4px' }, 'Position'),
      btn('Earlier', 'left', { class: 'ghost sm', disabled: i === 0, onclick: () => move(-1) }),
      el('button', { type: 'button', class: 'ghost sm', disabled: i === list.length - 1, onclick: () => move(1) }, 'Later', icon('right'))),
  ], 'Rename', async () => {
    const n = to.value.trim();
    if (n === name) return;
    const d = await api('/meta/rename', { method: 'POST', body: { list: renameKey, from: name, to: n } });
    toast(`Renamed to "${n}" · ${d.items_updated} item${d.items_updated === 1 ? '' : 's'} updated`);
    itemOptions = null;
    pageCategories();
  }, [btn('Delete', 'trash', { class: 'danger', onclick: () => {
    if (!confirm(`Remove "${name}" from ${title}? Items that use it keep it.`)) return;
    dlg.close();
    save(list.filter((v) => v !== name), `Removed "${name}"`);
  } })]);
}

// ---------- users (owner) ----------
async function pageUsers() {
  const users = await api('/users');
  userOptions = users.map((u) => [u.id, u.name + ' · ' + u.phone]);
  main.replaceChildren(
    pageHead('Users', 'Who can log in to the app and this panel', btn('Add user', 'plus', { onclick: () => userDialog(null) })),
    el('div', { class: 'tablewrap' }, el('table', {},
      el('thead', {}, el('tr', {}, el('th', {}, 'Name'), el('th', {}, 'Phone'), el('th', {}, 'Role'), el('th', {}, 'Status'), el('th', {}, 'Added'), el('th', {}, ''))),
      el('tbody', {}, users.map((u) => el('tr', {},
        el('td', {}, el('span', { class: 'person' }, avatar(u.name), el('span', { class: 'nm' }, u.name), u.id === me.id && el('span', { class: 'unit' }, '(you)'))),
        el('td', { style: 'font-variant-numeric:tabular-nums' }, u.phone),
        el('td', {}, pill(label(u.role), u.role === 'owner' ? 'gold' : '')),
        el('td', {}, el('span', { class: 'status' + (u.active ? '' : ' off') }, u.active ? 'Active' : 'Blocked')),
        el('td', { class: 'muted' }, new Date(u.created_at).toLocaleDateString('en-IN', { ...IST, day: 'numeric', month: 'short', year: 'numeric' })),
        el('td', { class: 'acts' }, el('div', { class: 'ibs' },
          ib('edit', 'Edit user', () => userDialog(u)),
          u.id !== me.id && (u.active
            ? ib('ban', 'Block', () => setActive(u, false), 'danger')
            : ib('check', 'Unblock', () => setActive(u, true), 'in'))))))))));
}

async function setActive(u, active) {
  if (!active && !confirm(`Block ${u.name}? They are logged out and cannot log in until unblocked.`)) return;
  try {
    await api('/users/' + u.id, { method: 'PUT', body: { active } });
    toast(active ? `${u.name} unblocked` : `${u.name} blocked`);
    render();
  } catch (e) {
    toast(e.message, true);
  }
}

function userDialog(u) {
  const isNew = !u;
  const name = el('input', { value: u?.name ?? '', required: true, maxlength: 80 });
  const phone = el('input', { value: u?.phone ?? '', required: true, inputmode: 'numeric', maxlength: 15 });
  const role = select(meta.roles, u?.role ?? 'staff');
  const pin = el('input', { type: 'password', inputmode: 'numeric', maxlength: 6, required: isNew, autocomplete: 'new-password' });
  const fields = [
    el('div', { class: 'grid2' }, field('Name', name), field('Phone number', phone)),
    field('Role', role, 'Staff: stock in/out only. Manager: also items, counts, reports. Owner: everything, including users.'),
    field(isNew ? 'PIN (4-6 digits)' : 'New PIN', pin, isNew ? null : 'Leave empty to keep the current PIN. Setting one logs them out.'),
  ];
  const deleteBtn = !isNew && u.id !== me.id && btn('Delete', 'trash', { class: 'danger', onclick: async () => {
    if (!confirm(`Delete ${u.name}? This only works for users with no stock entries; otherwise block them.`)) return;
    try {
      await api('/users/' + u.id, { method: 'DELETE' });
      dlg.close();
      toast('User deleted');
      render();
    } catch (e) {
      toast(e.message, true);
    }
  } });

  openDialog(isNew ? 'Add user' : 'Edit user', fields, isNew ? 'Add user' : 'Save changes', async () => {
    if (isNew) {
      await api('/users', { method: 'POST', body: { name: name.value.trim(), phone: phone.value.trim(), pin: pin.value.trim(), role: role.value } });
    } else {
      const body = {};
      if (name.value.trim() !== u.name) body.name = name.value.trim();
      if (phone.value.trim() !== u.phone) body.phone = phone.value.trim();
      if (role.value !== u.role) body.role = role.value;
      if (pin.value.trim()) body.pin = pin.value.trim();
      if (!Object.keys(body).length) return;
      await api('/users/' + u.id, { method: 'PUT', body });
      if (u.id === me.id) me = null; // reload own name/role
    }
    toast(isNew ? 'User added' : 'User saved');
    render();
  }, [deleteBtn]);
}

render();
