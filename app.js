import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});

// El usuario elige un nombre de usuario; por dentro Supabase necesita un mail, así que armamos uno interno.
const EMAIL_DOMAIN = 'usuarios.saldo.app';
const toEmail = (u) => `${u.trim().toLowerCase()}@${EMAIL_DOMAIN}`;
const USERNAME_RE = /^[a-z0-9._-]{3,24}$/;

const CATEGORIES = [
  { id: 'super', name: 'Súper', e: '🛒' },
  { id: 'comida', name: 'Comida', e: '🍔' },
  { id: 'transporte', name: 'Transporte', e: '🚗' },
  { id: 'casa', name: 'Casa', e: '🏠' },
  { id: 'servicios', name: 'Servicios', e: '💡' },
  { id: 'salud', name: 'Salud', e: '💊' },
  { id: 'salidas', name: 'Salidas', e: '🎉' },
  { id: 'ropa', name: 'Ropa', e: '👕' },
  { id: 'educacion', name: 'Estudio', e: '📚' },
  { id: 'mascotas', name: 'Mascotas', e: '🐾' },
  { id: 'regalos', name: 'Regalos', e: '🎁' },
  { id: 'otros', name: 'Otros', e: '📦' },
];
const cat = (id) => CATEGORIES.find((c) => c.id === id) || CATEGORIES[CATEGORIES.length - 1];

// ---------- utilidades ----------
const $app = document.getElementById('app');
const $sheet = document.getElementById('sheet');
const $backdrop = document.getElementById('sheet-backdrop');
const $toast = document.getElementById('toast');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => {
  const v = Number(n) || 0;
  return new Intl.NumberFormat('es-AR', {
    style: 'currency', currency: 'ARS',
    minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2,
  }).format(v);
};
// Acepta "1.500", "1500,50", "1500.5"
const parseAmount = (s) => {
  s = String(s || '').replace(/[^\d.,]/g, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if ((s.match(/\./g) || []).length > 1 || /\.\d{3}$/.test(s)) s = s.replace(/\./g, '');
  return Number(s);
};
const today = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const fmtDate = (iso) => {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const t = today();
  if (iso === t) return 'Hoy';
  const yest = new Date(); yest.setDate(yest.getDate() - 1);
  if (date.toDateString() === yest.toDateString()) return 'Ayer';
  return date.toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: y !== new Date().getFullYear() ? 'numeric' : undefined });
};
const monthLabel = (y, m) => new Date(y, m, 1).toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });

function toast(msg) {
  $toast.textContent = msg;
  $toast.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => ($toast.hidden = true), 2200);
}

function openSheet(html, onMount) {
  $sheet.innerHTML = `<div class="grabber"></div>${html}`;
  $sheet.hidden = false;
  $backdrop.hidden = false;
  onMount?.($sheet);
}
function closeSheet() {
  $sheet.hidden = true;
  $backdrop.hidden = true;
  $sheet.innerHTML = '';
}
$backdrop.addEventListener('click', closeSheet);

const authErr = (e) => {
  const m = e?.message || String(e);
  if (/Invalid login/i.test(m)) return 'Usuario o contraseña incorrectos.';
  if (/already registered|already exists/i.test(m)) return 'Ese usuario ya existe. Probá con otro.';
  if (/at least|weak|short/i.test(m)) return 'La contraseña es muy corta (mínimo 6 caracteres).';
  if (/Email not confirmed/i.test(m)) return 'La cuenta todavía no está activada.';
  if (/rate limit/i.test(m)) return 'Demasiados intentos. Esperá un minuto.';
  if (/fetch|network/i.test(m)) return 'Sin conexión. Revisá tu internet.';
  return m;
};

// ---------- estado ----------
const state = {
  user: null,
  tab: 'inicio',
  expenses: [],
  debts: [],
  month: { y: new Date().getFullYear(), m: new Date().getMonth() },
  debtView: 'me_deben',
};
const username = () => state.user?.user_metadata?.username || state.user?.email?.split('@')[0] || '';

async function loadData() {
  const [e, d] = await Promise.all([
    sb.from('expenses').select('*').order('spent_on', { ascending: false }).order('created_at', { ascending: false }),
    sb.from('debts').select('*').order('settled').order('created_at', { ascending: false }),
  ]);
  if (e.error || d.error) { toast('No se pudieron cargar los datos'); return; }
  state.expenses = e.data;
  state.debts = d.data;
}

// ---------- pantallas de acceso ----------
function renderAuth(mode = 'login') {
  const isLogin = mode === 'login';
  $app.innerHTML = `
    <div class="auth">
      <div class="logo">✓</div>
      <h1>${isLogin ? 'Saldo' : 'Crear cuenta'}</h1>
      <p>${isLogin ? 'Tus gastos y deudas, ordenados.' : 'Elegí un usuario y una contraseña.'}</p>
      <form id="f">
        <div class="field"><label>Usuario</label>
          <input name="u" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required placeholder="ej: steven" /></div>
        <div class="field"><label>Contraseña</label>
          <input name="p" type="password" autocomplete="${isLogin ? 'current-password' : 'new-password'}" required minlength="6" /></div>
        ${isLogin ? '' : `<div class="field"><label>Repetir contraseña</label>
          <input name="p2" type="password" autocomplete="new-password" required minlength="6" /></div>`}
        <div class="err" id="err"></div>
        <button class="btn" type="submit">${isLogin ? 'Entrar' : 'Crear cuenta'}</button>
      </form>
      <button class="btn secondary" id="switch">${isLogin ? 'Crear una cuenta nueva' : 'Ya tengo cuenta'}</button>
      ${installTip()}
    </div>`;
  $app.querySelector('#switch').onclick = () => renderAuth(isLogin ? 'signup' : 'login');
  $app.querySelector('#f').onsubmit = async (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const u = String(f.get('u')).trim().toLowerCase();
    const p = String(f.get('p'));
    const $err = $app.querySelector('#err');
    const $btn = ev.target.querySelector('button[type=submit]');
    $err.textContent = '';
    if (!USERNAME_RE.test(u)) { $err.textContent = 'El usuario debe tener 3 a 24 letras o números, sin espacios.'; return; }
    if (!isLogin && p !== f.get('p2')) { $err.textContent = 'Las contraseñas no coinciden.'; return; }
    $btn.disabled = true;
    try {
      if (isLogin) {
        const { error } = await sb.auth.signInWithPassword({ email: toEmail(u), password: p });
        if (error) throw error;
      } else {
        // Registro directo (sin mail de confirmación) y entrada automática
        const reg = await sb.rpc('register_user', { p_username: u, p_password: p });
        if (reg.error) throw new Error(/existe/i.test(reg.error.message) ? 'already exists' : reg.error.message);
        const { error } = await sb.auth.signInWithPassword({ email: toEmail(u), password: p });
        if (error) throw error;
      }
    } catch (e) {
      $err.textContent = authErr(e);
      $btn.disabled = false;
    }
  };
}

function installTip() {
  const standalone = window.navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  if (standalone) return '';
  return `<div class="install-tip">📲 Para tenerla como app: en Safari tocá <b>Compartir</b> y después <b>Agregar a inicio</b>.</div>`;
}

// ---------- app principal ----------
function render() {
  const screens = { inicio: renderHome, gastos: renderExpenses, deudas: renderDebts, ajustes: renderSettings };
  $app.innerHTML = `<div class="screen">${screens[state.tab]()}</div>${tabbar()}`;
  bind();
}

function tabbar() {
  const t = (id, icon, label) => `<button class="tab ${state.tab === id ? 'on' : ''}" data-tab="${id}"><span class="ti">${icon}</span>${label}</button>`;
  return `<nav class="tabbar">
    ${t('inicio', '🏠', 'Inicio')}
    ${t('gastos', '📊', 'Gastos')}
    <button class="fab" data-act="add-expense" aria-label="Agregar gasto">+</button>
    ${t('deudas', '🤝', 'Deudas')}
    ${t('ajustes', '⚙️', 'Ajustes')}
  </nav>`;
}

const monthExpenses = (y, m) => state.expenses.filter((e) => {
  const [ey, em] = e.spent_on.split('-').map(Number);
  return ey === y && em - 1 === m;
});
const sum = (arr) => arr.reduce((a, x) => a + Number(x.amount), 0);
const openDebts = (dir) => state.debts.filter((d) => d.direction === dir && !d.settled);

function byCategory(list) {
  const map = {};
  list.forEach((e) => (map[e.category] = (map[e.category] || 0) + Number(e.amount)));
  return Object.entries(map).sort((a, b) => b[1] - a[1]);
}

function categoryBars(list) {
  const rows = byCategory(list);
  if (!rows.length) return `<div class="list"><div class="empty">Todavía no hay gastos este mes.</div></div>`;
  const max = rows[0][1];
  return `<div class="list">${rows.map(([id, v]) => {
    const c = cat(id);
    return `<div class="bar-row"><div class="bar-top"><span>${c.e} ${c.name}</span><span>${fmt(v)}</span></div>
      <div class="bar"><div style="width:${Math.max(4, (v / max) * 100)}%"></div></div></div>`;
  }).join('')}</div>`;
}

function expenseRow(e) {
  const c = cat(e.category);
  return `<button class="row" data-act="edit-expense" data-id="${e.id}">
    <div class="icon">${c.e}</div>
    <div class="main"><div class="name">${esc(e.note || c.name)}</div><div class="meta">${c.name} · ${fmtDate(e.spent_on)}</div></div>
    <div class="amount">${fmt(e.amount)}</div></button>`;
}

function debtRow(d) {
  const owe = d.direction === 'debo';
  return `<button class="row ${d.settled ? 'done' : ''}" data-act="open-debt" data-id="${d.id}">
    <div class="icon" style="background:${owe ? 'var(--red-soft)' : 'var(--green-soft)'}">${owe ? '📤' : '📥'}</div>
    <div class="main"><div class="name">${esc(d.person)}</div>
      <div class="meta">${d.settled ? (owe ? 'Pagado' : 'Cobrado') : esc(d.note || (d.due_on ? 'Vence ' + fmtDate(d.due_on) : (owe ? 'Le debo' : 'Me debe')))}</div></div>
    <div class="amount ${d.settled ? '' : owe ? 'neg' : 'pos'}">${fmt(d.amount)}</div></button>`;
}

function renderHome() {
  const now = new Date();
  const list = monthExpenses(now.getFullYear(), now.getMonth());
  const total = sum(list);
  const owe = sum(openDebts('debo'));
  const owed = sum(openDebts('me_deben'));
  const recent = state.expenses.slice(0, 5);
  const hello = now.getHours() < 12 ? 'Buen día' : now.getHours() < 20 ? 'Buenas tardes' : 'Buenas noches';
  return `
    <h1 class="title">${hello}, ${esc(username())}</h1>
    <p class="subtitle">Así vienen tus cuentas.</p>
    <div class="hero">
      <div class="label">Gastaste en ${now.toLocaleDateString('es-AR', { month: 'long' })}</div>
      <div class="big">${fmt(total)}</div>
      <div class="sub">${list.length} ${list.length === 1 ? 'gasto' : 'gastos'}</div>
    </div>
    <div class="grid2">
      <button class="card stat" data-act="go-debts" data-dir="me_deben"><div class="label">Me deben</div><div class="value pos">${fmt(owed)}</div></button>
      <button class="card stat" data-act="go-debts" data-dir="debo"><div class="label">Debo</div><div class="value neg">${fmt(owe)}</div></button>
    </div>
    <div class="section-title">En qué gastás este mes</div>
    ${categoryBars(list).replace(/<div class="bar-row">/g, '<div class="bar-row">')}
    <div class="section-title">Últimos gastos</div>
    <div class="list">${recent.length ? recent.map(expenseRow).join('') : '<div class="empty">Tocá <b>+</b> para cargar tu primer gasto.</div>'}</div>`;
}

function renderExpenses() {
  const { y, m } = state.month;
  const list = monthExpenses(y, m);
  return `
    <h1 class="title">Gastos</h1>
    <div class="month-nav">
      <button data-act="prev-month">‹</button>
      <div class="m">${monthLabel(y, m)}</div>
      <button data-act="next-month">›</button>
    </div>
    <div class="card stat"><div class="label">Total del mes</div><div class="value">${fmt(sum(list))}</div></div>
    <div class="section-title">Por categoría</div>
    ${categoryBars(list)}
    <div class="section-title">Detalle</div>
    <div class="list">${list.length ? list.map(expenseRow).join('') : '<div class="empty">Sin gastos en este mes.</div>'}</div>`;
}

function renderDebts() {
  const dir = state.debtView;
  const open = openDebts(dir);
  const settled = state.debts.filter((d) => d.direction === dir && d.settled).slice(0, 20);
  return `
    <h1 class="title">Deudas</h1>
    <div class="segmented">
      <button class="${dir === 'me_deben' ? 'on' : ''}" data-act="debt-view" data-dir="me_deben">Me deben</button>
      <button class="${dir === 'debo' ? 'on' : ''}" data-act="debt-view" data-dir="debo">Debo</button>
    </div>
    <div class="card stat"><div class="label">${dir === 'debo' ? 'Total que debo' : 'Total que me deben'}</div>
      <div class="value ${dir === 'debo' ? 'neg' : 'pos'}">${fmt(sum(open))}</div></div>
    <button class="btn" data-act="add-debt">${dir === 'debo' ? '+ Anotar algo que debo' : '+ Anotar quién me debe'}</button>
    <div class="section-title">Pendientes</div>
    <div class="list">${open.length ? open.map(debtRow).join('') : `<div class="empty">${dir === 'debo' ? 'No debés nada. 🎉' : 'Nadie te debe nada.'}</div>`}</div>
    ${settled.length ? `<div class="section-title">${dir === 'debo' ? 'Pagadas' : 'Cobradas'}</div><div class="list">${settled.map(debtRow).join('')}</div>` : ''}`;
}

function renderSettings() {
  return `
    <h1 class="title">Ajustes</h1>
    <div class="list">
      <div class="row"><div class="icon">👤</div><div class="main"><div class="name">${esc(username())}</div><div class="meta">Tu usuario</div></div></div>
    </div>
    <div class="section-title">Seguridad</div>
    <div class="list">
      <button class="row" data-act="change-password"><div class="icon">🔒</div><div class="main"><div class="name">Cambiar contraseña</div></div><div class="amount">›</div></button>
    </div>
    <button class="btn danger" data-act="logout">Cerrar sesión</button>
    ${installTip()}
    <p class="subtitle" style="text-align:center;margin-top:24px;font-size:13px">Saldo · v1</p>`;
}

function bind() {
  $app.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { state.tab = b.dataset.tab; render(); scrollTo(0, 0); }));
  $app.querySelectorAll('[data-act]').forEach((b) => (b.onclick = () => actions[b.dataset.act]?.(b.dataset)));
}

const actions = {
  'add-expense': () => expenseSheet(),
  'edit-expense': ({ id }) => expenseSheet(state.expenses.find((e) => e.id === id)),
  'go-debts': ({ dir }) => { state.tab = 'deudas'; state.debtView = dir; render(); },
  'debt-view': ({ dir }) => { state.debtView = dir; render(); },
  'add-debt': () => debtSheet(null, state.debtView),
  'open-debt': ({ id }) => debtSheet(state.debts.find((d) => d.id === id)),
  'prev-month': () => { let { y, m } = state.month; m--; if (m < 0) { m = 11; y--; } state.month = { y, m }; render(); },
  'next-month': () => { let { y, m } = state.month; m++; if (m > 11) { m = 0; y++; } state.month = { y, m }; render(); },
  'change-password': () => passwordSheet(),
  logout: async () => { await sb.auth.signOut(); },
};

// ---------- formularios ----------
function expenseSheet(exp) {
  let selected = exp?.category || 'super';
  openSheet(`
    <div class="sheet-head"><button class="link" data-x>Cancelar</button><h2>${exp ? 'Editar gasto' : 'Nuevo gasto'}</h2><span style="width:64px"></span></div>
    <form id="ef">
      <div class="amount-input"><span>$</span><input name="amount" inputmode="decimal" placeholder="0" value="${exp ? String(exp.amount).replace('.', ',') : ''}" autocomplete="off" /></div>
      <div class="cats">${CATEGORIES.map((c) => `<button type="button" class="cat ${c.id === selected ? 'on' : ''}" data-c="${c.id}"><span class="e">${c.e}</span>${c.name}</button>`).join('')}</div>
      <div class="field"><label>Detalle (opcional)</label><input name="note" maxlength="80" placeholder="ej: Coto, nafta, alquiler" value="${esc(exp?.note || '')}" /></div>
      <div class="field"><label>Fecha</label><input name="date" type="date" value="${exp?.spent_on || today()}" required /></div>
      <div class="err" id="err"></div>
      <button class="btn" type="submit">${exp ? 'Guardar cambios' : 'Agregar gasto'}</button>
      ${exp ? '<button class="btn danger" type="button" data-del>Borrar gasto</button>' : ''}
    </form>`, (el) => {
    el.querySelector('[data-x]').onclick = closeSheet;
    const $amt = el.querySelector('[name=amount]');
    if (!exp) setTimeout(() => $amt.focus(), 250);
    el.querySelectorAll('.cat').forEach((b) => (b.onclick = () => {
      selected = b.dataset.c;
      el.querySelectorAll('.cat').forEach((x) => x.classList.toggle('on', x === b));
    }));
    el.querySelector('#ef').onsubmit = async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      const amount = parseAmount(f.get('amount'));
      if (!(amount > 0)) { el.querySelector('#err').textContent = 'Poné un monto.'; return; }
      const row = { amount, category: selected, note: String(f.get('note')).trim() || null, spent_on: f.get('date') };
      ev.target.querySelector('button[type=submit]').disabled = true;
      const { error } = exp ? await sb.from('expenses').update(row).eq('id', exp.id) : await sb.from('expenses').insert(row);
      if (error) { el.querySelector('#err').textContent = 'No se pudo guardar. Probá de nuevo.'; ev.target.querySelector('button[type=submit]').disabled = false; return; }
      closeSheet(); toast(exp ? 'Gasto actualizado' : 'Gasto agregado');
      await loadData(); render();
    };
    el.querySelector('[data-del]')?.addEventListener('click', async () => {
      if (!confirmInline(el.querySelector('[data-del]'))) return;
      await sb.from('expenses').delete().eq('id', exp.id);
      closeSheet(); toast('Gasto borrado'); await loadData(); render();
    });
  });
}

// Doble toque para confirmar borrado (sin ventanas emergentes)
function confirmInline(btn) {
  if (btn.dataset.sure) return true;
  btn.dataset.sure = '1';
  btn.textContent = 'Tocá de nuevo para confirmar';
  setTimeout(() => { delete btn.dataset.sure; btn.textContent = btn.textContent.replace('Tocá de nuevo para confirmar', 'Borrar'); }, 3000);
  return false;
}

function debtSheet(debt, dir = debt?.direction || 'me_deben') {
  const owe = dir === 'debo';
  openSheet(`
    <div class="sheet-head"><button class="link" data-x>Cancelar</button><h2>${debt ? (owe ? 'Lo que debo' : 'Me deben') : (owe ? 'Nueva deuda' : 'Alguien me debe')}</h2><span style="width:64px"></span></div>
    <form id="df">
      <div class="amount-input"><span>$</span><input name="amount" inputmode="decimal" placeholder="0" value="${debt ? String(debt.amount).replace('.', ',') : ''}" autocomplete="off" /></div>
      <div class="field"><label>${owe ? '¿A quién le debés?' : '¿Quién te debe?'}</label><input name="person" maxlength="60" required placeholder="${owe ? 'ej: Banco, Juan, tarjeta' : 'ej: Juan'}" value="${esc(debt?.person || '')}" /></div>
      <div class="field"><label>Detalle (opcional)</label><input name="note" maxlength="80" placeholder="ej: préstamo, cena, cuota" value="${esc(debt?.note || '')}" /></div>
      <div class="field"><label>Vence (opcional)</label><input name="due" type="date" value="${debt?.due_on || ''}" /></div>
      <div class="err" id="err"></div>
      ${debt && !debt.settled ? `<button class="btn green" type="button" data-settle>${owe ? '✓ Marcar como pagado' : '✓ Marcar como cobrado'}</button>` : ''}
      ${debt && debt.settled ? `<button class="btn secondary" type="button" data-unsettle>Volver a pendiente</button>` : ''}
      <button class="btn ${debt ? 'secondary' : ''}" type="submit">${debt ? 'Guardar cambios' : 'Guardar'}</button>
      ${debt ? '<button class="btn danger" type="button" data-del>Borrar</button>' : ''}
    </form>`, (el) => {
    el.querySelector('[data-x]').onclick = closeSheet;
    if (!debt) setTimeout(() => el.querySelector('[name=amount]').focus(), 250);
    const done = async (msg) => { closeSheet(); toast(msg); await loadData(); render(); };
    el.querySelector('#df').onsubmit = async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      const amount = parseAmount(f.get('amount'));
      if (!(amount > 0)) { el.querySelector('#err').textContent = 'Poné un monto.'; return; }
      const row = { direction: dir, amount, person: String(f.get('person')).trim(), note: String(f.get('note')).trim() || null, due_on: f.get('due') || null };
      const { error } = debt ? await sb.from('debts').update(row).eq('id', debt.id) : await sb.from('debts').insert(row);
      if (error) { el.querySelector('#err').textContent = 'No se pudo guardar. Probá de nuevo.'; return; }
      done(debt ? 'Cambios guardados' : 'Anotado');
    };
    el.querySelector('[data-settle]')?.addEventListener('click', async () => {
      await sb.from('debts').update({ settled: true, settled_at: new Date().toISOString() }).eq('id', debt.id);
      done(owe ? '¡Pagado! 🎉' : '¡Cobrado! 🎉');
    });
    el.querySelector('[data-unsettle]')?.addEventListener('click', async () => {
      await sb.from('debts').update({ settled: false, settled_at: null }).eq('id', debt.id);
      done('Vuelve a pendiente');
    });
    el.querySelector('[data-del]')?.addEventListener('click', async () => {
      if (!confirmInline(el.querySelector('[data-del]'))) return;
      await sb.from('debts').delete().eq('id', debt.id);
      done('Borrado');
    });
  });
}

function passwordSheet() {
  openSheet(`
    <div class="sheet-head"><button class="link" data-x>Cancelar</button><h2>Cambiar contraseña</h2><span style="width:64px"></span></div>
    <form id="pf">
      <div class="field"><label>Contraseña actual</label><input name="cur" type="password" autocomplete="current-password" required /></div>
      <div class="field"><label>Contraseña nueva</label><input name="p" type="password" autocomplete="new-password" required minlength="6" /></div>
      <div class="field"><label>Repetir contraseña nueva</label><input name="p2" type="password" autocomplete="new-password" required minlength="6" /></div>
      <div class="err" id="err"></div>
      <button class="btn" type="submit">Cambiar contraseña</button>
    </form>`, (el) => {
    el.querySelector('[data-x]').onclick = closeSheet;
    el.querySelector('#pf').onsubmit = async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      const $err = el.querySelector('#err');
      const p = String(f.get('p'));
      if (p.length < 6) { $err.textContent = 'Mínimo 6 caracteres.'; return; }
      if (p !== f.get('p2')) { $err.textContent = 'Las contraseñas nuevas no coinciden.'; return; }
      const btn = ev.target.querySelector('button[type=submit]');
      btn.disabled = true;
      // Verificamos la contraseña actual antes de cambiarla
      const check = await sb.auth.signInWithPassword({ email: state.user.email, password: String(f.get('cur')) });
      if (check.error) { $err.textContent = 'La contraseña actual no es correcta.'; btn.disabled = false; return; }
      const { error } = await sb.auth.updateUser({ password: p });
      if (error) { $err.textContent = authErr(error); btn.disabled = false; return; }
      closeSheet(); toast('Contraseña cambiada ✓');
    };
  });
}

// ---------- arranque ----------
let booted = false;
sb.auth.onAuthStateChange(async (event, session) => {
  if (event === 'TOKEN_REFRESHED' || (event === 'SIGNED_IN' && booted && state.user?.id === session?.user?.id)) {
    state.user = session?.user || null;
    return;
  }
  booted = true;
  state.user = session?.user || null;
  if (!state.user) { state.expenses = []; state.debts = []; state.tab = 'inicio'; renderAuth(); return; }
  await loadData();
  render();
});

// Al volver a la app, refrescar datos
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState === 'visible' && state.user) { await loadData(); if ($sheet.hidden) render(); }
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
