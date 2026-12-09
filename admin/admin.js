// Panel de administración de GL Minds (admin.glminds.com).
// Este archivo es público y solo trae la llave publicable de Supabase.
// Quién puede ver y cambiar datos lo decide la base: cada función one_admin_* comprueba
// en el servidor que la cuenta esté en public.one_platform_admins. Cualquier otra cuenta
// recibe "permiso denegado" aunque logre abrir esta página.
'use strict';

const SUPABASE_URL = 'https://xjbftujdwucruhhxzljb.supabase.co';
const SUPABASE_KEY = 'sb_publishable_029UfR-Fz-Yck0luPYicRA_aM9VQ0WU';
const STORE = 'glm-admin-session';
const TZ = 'America/Mexico_City';
const PLANS = ['', 'Esencial', 'Profesional', 'Clínica'];
const PRICES = [0, 899, 1399, 2199];
const SECTORS = {dental: 'Dental', medica: 'Médico', spa: 'Fisioterapia y masaje', estetica: 'Estética', optica: 'Óptica'};
const DAY = 86400000;

const $ = (id) => document.getElementById(id);
const state = {session: null, clients: [], events: [], showDemos: false};

// ---------- utilidades ----------
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const money = (n) => new Intl.NumberFormat('es-MX', {style: 'currency', currency: 'MXN', maximumFractionDigits: 0}).format(Number(n) || 0);
const date = (d) => d ? new Date(d).toLocaleDateString('es-MX', {timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric'}) : '—';
const dateTime = (d) => d ? new Date(d).toLocaleString('es-MX', {timeZone: TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'}) : '—';
const daysUntil = (d) => Math.ceil((new Date(d).getTime() - Date.now()) / DAY);
const ago = (d) => {
  if (!d) return 'sin actividad';
  const days = Math.floor((Date.now() - new Date(d).getTime()) / DAY);
  return days <= 0 ? 'hoy' : days === 1 ? 'ayer' : `hace ${days} días`;
};
function notice(text, bad = false) {
  const n = $('notice');
  n.textContent = text; n.hidden = !text; n.classList.toggle('bad', bad);
  if (text && !bad) setTimeout(() => { if (n.textContent === text) n.hidden = true; }, 6000);
}

// ---------- sesión (Supabase Auth por REST) ----------
async function auth(path, body, token) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/${path}`, {
    method: 'POST',
    headers: {apikey: SUPABASE_KEY, 'Content-Type': 'application/json', ...(token ? {Authorization: `Bearer ${token}`} : {})},
    body: JSON.stringify(body || {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error_description || data.msg || 'auth'), {status: res.status});
  return data;
}
function saveSession(s) {
  state.session = s ? {access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at || Math.floor(Date.now() / 1000) + (s.expires_in || 3600), email: s.user?.email || state.session?.email} : null;
  if (state.session) sessionStorage.setItem(STORE, JSON.stringify(state.session)); else sessionStorage.removeItem(STORE);
}
async function token() {
  const s = state.session;
  if (!s) throw Object.assign(new Error('sin sesión'), {status: 401});
  if (s.expires_at - 60 < Date.now() / 1000) saveSession(await auth('token?grant_type=refresh_token', {refresh_token: s.refresh_token}));
  return state.session.access_token;
}

// ---------- API ----------
async function api(path, {method = 'GET', body} = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: {apikey: SUPABASE_KEY, Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json'},
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw Object.assign(new Error(data?.message || 'Error'), {status: res.status, code: data?.code});
  return data;
}
const rpc = (fn, args) => api(`rpc/${fn}`, {method: 'POST', body: args || {}});

function explain(err) {
  if (err.status === 401 || err.code === 'PGRST301' || err.code === 'PGRST303') return 'Tu sesión venció. Vuelve a entrar.';
  if (err.code === '42501' || err.status === 403) return 'Esta cuenta no tiene permiso de administrador.';
  if (err.code === 'PGRST202') return 'Falta correr la migración del panel en Supabase (supabase/migrations/20261209_panel_admin.sql).';
  if (err instanceof TypeError) return 'No hay conexión con Supabase. Si el proyecto está pausado, reactívalo desde el panel de Supabase.';
  return err.message || 'Algo salió mal.';
}

// ---------- estado de cada cliente ----------
function standing(c) {
  if (c.status === 'suspended') return {cls: 'bad', label: 'Suspendido', detail: 'Sin acceso'};
  if (c.status === 'cancelled') return {cls: 'off', label: 'Cancelado', detail: 'Sin acceso'};
  if (c.status === 'past_due') return {cls: 'bad', label: 'Pago pendiente', detail: 'Sin acceso'};
  if (c.status === 'trial') {
    const left = c.trial_ends_at ? daysUntil(c.trial_ends_at) : -1;
    if (left < 0) return {cls: 'bad', label: 'Prueba vencida', detail: `Terminó el ${date(c.trial_ends_at)}`, due: true};
    return {cls: left <= 7 ? 'warn' : 'trial', label: 'En prueba', detail: `Quedan ${left} día${left === 1 ? '' : 's'} · hasta ${date(c.trial_ends_at)}`, soon: left <= 7};
  }
  if (!c.access_until) return {cls: 'ok', label: 'Activo', detail: 'Sin fecha de corte'};
  const left = daysUntil(c.access_until);
  if (left < 0) return {cls: 'bad', label: 'Pago vencido', detail: `Pagado hasta ${date(c.access_until)}`, due: true};
  return {cls: left <= 7 ? 'warn' : 'ok', label: 'Activo', detail: `Pagado hasta ${date(c.access_until)}${left <= 7 ? ` · vence en ${left} día${left === 1 ? '' : 's'}` : ''}`, soon: left <= 7};
}

// ---------- pintar ----------
function renderTiles() {
  const real = state.clients.filter((c) => !c.is_demo);
  const st = real.map(standing);
  const monthStart = new Date(new Date().toLocaleString('en-US', {timeZone: TZ}));
  monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
  const realIds = new Set(real.map((c) => c.id));
  const month = state.events.filter((e) => e.kind === 'payment' && realIds.has(e.business_id) && new Date(e.created_at) >= monthStart).reduce((a, e) => a + Number(e.amount), 0);
  const tiles = [
    ['Clientes con acceso', real.filter((c) => c.has_access).length, ''],
    ['En prueba', real.filter((c) => c.status === 'trial' && c.has_access).length, ''],
    ['Vencen en 7 días', st.filter((s) => s.soon).length, st.some((s) => s.soon) ? 'warn' : ''],
    ['Vencidos o suspendidos', st.filter((s) => s.due || s.cls === 'bad').length, st.some((s) => s.due || s.cls === 'bad') ? 'bad' : ''],
    ['Cobrado este mes', money(month), ''],
  ];
  $('tiles').innerHTML = tiles.map(([label, value, cls]) => `<div class="tile ${cls}"><strong>${esc(value)}</strong><span>${esc(label)}</span></div>`).join('');
}

function renderClients() {
  const list = state.clients.filter((c) => state.showDemos || !c.is_demo);
  if (!list.length) { $('clients').innerHTML = '<p class="empty">Todavía no hay clientes.</p>'; return; }
  $('clients').innerHTML = list.map((c) => {
    const s = standing(c);
    const people = c.members.length ? c.members.map((m) => esc(m.email)).join(', ') : (c.pending_emails.length ? `Invitación pendiente: ${c.pending_emails.map(esc).join(', ')}` : 'Sin usuarios todavía');
    const pay = c.last_payment_at ? `Último pago ${money(c.last_payment_amount)} el ${date(c.last_payment_at)}` : 'Sin pagos registrados';
    const suspended = c.status === 'suspended' || c.status === 'cancelled' || c.status === 'past_due';
    return `<article class="client${c.is_demo ? ' demo' : ''}">
      <div><h3>${esc(c.name)}</h3><div class="meta">${esc(SECTORS[c.sector] || c.sector)} · Plan ${esc(PLANS[c.plan] || c.plan)}${c.is_demo ? ' · demo' : ''}</div><div class="meta">${people}</div></div>
      <div><span class="badge ${s.cls}">${esc(s.label)}</span><div class="meta">${esc(s.detail)}</div></div>
      <div class="meta">${esc(pay)}<br>${c.patients} pacientes · ${c.appointments_30d} citas en 30 días<br>Actividad: ${esc(ago(c.last_activity))}</div>
      <div class="actions">
        <button class="btn small" data-act="extend" data-id="${c.id}" type="button">+7 días</button>
        <button class="btn small primary" data-act="open" data-id="${c.id}" type="button">Administrar</button>
        ${suspended ? `<button class="btn small" data-act="reactivate" data-id="${c.id}" type="button">Reactivar</button>` : `<button class="btn small danger" data-act="suspend" data-id="${c.id}" type="button">Suspender</button>`}
      </div>
    </article>`;
  }).join('');
}

function renderDetail(c) {
  const s = standing(c);
  const history = state.events.filter((e) => e.business_id === c.id);
  const kindLabel = {payment: 'Pago', extension: 'Extensión', status: 'Estado', plan: 'Plan', note: 'Nota'};
  const line = (e) => e.kind === 'payment' ? `${money(e.amount)} por ${e.months} mes${e.months === 1 ? '' : 'es'}${e.detail ? ` · ${e.detail}` : ''}`
    : e.kind === 'extension' ? `+${e.days} días${e.detail ? ` · ${e.detail}` : ''}` : e.detail;
  const people = c.members.map((m) => `<li><span>${esc(m.email)} (${esc(m.role)})</span><time>Último acceso: ${esc(m.last_sign_in_at ? dateTime(m.last_sign_in_at) : 'nunca')}</time></li>`).join('')
    + c.pending_emails.map((e) => `<li><span>${esc(e)}</span><time>Invitación sin aceptar</time></li>`).join('');
  $('detail-body').innerHTML = `
    <div><p class="eyebrow">${esc(SECTORS[c.sector] || c.sector)} · ${esc(c.slug)}</p><h2>${esc(c.name)}</h2></div>
    <dl class="facts">
      <div><dt>Estado</dt><dd><span class="badge ${s.cls}">${esc(s.label)}</span></dd></div>
      <div><dt>Plan</dt><dd>${esc(PLANS[c.plan])} · ${money(PRICES[c.plan])}/mes</dd></div>
      <div><dt>Fin de prueba</dt><dd>${date(c.trial_ends_at)}</dd></div>
      <div><dt>Pagado hasta</dt><dd>${date(c.access_until)}</dd></div>
      <div><dt>Total cobrado</dt><dd>${money(c.paid_total)}</dd></div>
      <div><dt>Cliente desde</dt><dd>${date(c.created_at)}</dd></div>
    </dl>
    <p id="detail-error" class="error" role="alert" hidden></p>

    <form class="box" data-form="payment"><h3>Registrar pago</h3>
      <p class="muted small">Activa la cuenta y suma los meses pagados al final de la prueba o del último periodo pagado.</p>
      <div class="row">
        <label>Monto (MXN)<input name="amount" type="number" min="1" step="0.01" required value="${PRICES[c.plan] || ''}"></label>
        <label>Meses<input name="months" type="number" min="1" max="24" required value="1"></label>
        <label>Nota<input name="detail" maxlength="200" placeholder="Transferencia, efectivo…"></label>
        <button class="btn primary">Registrar</button>
      </div></form>

    <form class="box" data-form="extend"><h3>Extender acceso</h3>
      <p class="muted small">${c.status === 'trial' ? 'Alarga el periodo de prueba.' : 'Alarga la fecha de “pagado hasta” sin registrar pago.'}</p>
      <div class="row">
        <label>Días<input name="days" type="number" min="1" max="365" required value="7"></label>
        <label>Motivo<input name="detail" maxlength="200" placeholder="Opcional"></label>
        <button class="btn">Extender</button>
      </div></form>

    <div class="box"><h3>Estado y plan</h3>
      <div class="row">
        ${c.status !== 'active' ? '<button class="btn" data-status="active" type="button">Activar</button>' : ''}
        ${c.status !== 'trial' ? '<button class="btn" data-status="trial" type="button">Regresar a prueba</button>' : ''}
        ${c.status !== 'suspended' ? '<button class="btn danger" data-status="suspended" type="button">Suspender por falta de pago</button>' : ''}
        ${c.status !== 'cancelled' ? '<button class="btn danger" data-status="cancelled" type="button">Cancelar cuenta</button>' : ''}
      </div>
      <form class="row" data-form="plan">
        <label>Plan<select name="plan">${[1, 2, 3].map((p) => `<option value="${p}"${p === c.plan ? ' selected' : ''}>${PLANS[p]} · ${money(PRICES[p])}</option>`).join('')}</select></label>
        <button class="btn">Cambiar plan</button>
      </form>
      <p class="muted small">Suspender o cancelar corta el acceso del consultorio de inmediato. Sus datos se conservan.</p>
    </div>

    <form class="box" data-form="note"><h3>Nota</h3>
      <div class="row"><label>Texto<input name="detail" maxlength="500" required placeholder="Ej. prometió pagar el viernes"></label><button class="btn">Guardar nota</button></div></form>

    <div class="box"><h3>Usuarios</h3><ul class="history">${people || '<li>Sin usuarios todavía.</li>'}</ul></div>
    <div class="box"><h3>Historial</h3><ul class="history">${history.length ? history.map((e) => `<li><span><b>${esc(kindLabel[e.kind])}</b> · ${esc(line(e))}</span><time>${esc(dateTime(e.created_at))}</time></li>`).join('') : '<li>Sin movimientos todavía.</li>'}</ul></div>`;
  $('detail').dataset.id = c.id;
}

// ---------- acciones ----------
async function load() {
  const [clients, events] = await Promise.all([
    rpc('one_admin_overview'),
    api('one_billing_events?select=*&order=created_at.desc&limit=500'),
  ]);
  state.clients = clients; state.events = events;
  renderTiles(); renderClients();
  const open = $('detail').open && state.clients.find((c) => c.id === $('detail').dataset.id);
  if (open) renderDetail(open);
}

async function act(fn, args, done) {
  const buttons = document.querySelectorAll('button');
  buttons.forEach((b) => { b.disabled = true; });
  try {
    await rpc(fn, args);
    await load();
    notice(done);
    return true;
  } catch (err) {
    const msg = explain(err);
    const box = $('detail').open && $('detail-error');
    if (box) { box.textContent = msg; box.hidden = false; } else notice(msg, true);
    if (err.status === 401) showLogin(msg);
    return false;
  } finally { buttons.forEach((b) => { b.disabled = false; }); }
}

const byId = (id) => state.clients.find((c) => c.id === id);

$('clients').addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const c = byId(btn.dataset.id);
  if (!c) return;
  if (btn.dataset.act === 'open') { renderDetail(c); $('detail').showModal(); }
  if (btn.dataset.act === 'extend') await act('one_admin_extend', {p_business: c.id, p_days: 7, p_detail: ''}, `${c.name}: 7 días más de acceso.`);
  if (btn.dataset.act === 'suspend' && confirm(`¿Suspender a ${c.name}? Perderá el acceso de inmediato; sus datos se conservan.`))
    await act('one_admin_set_status', {p_business: c.id, p_status: 'suspended', p_detail: ''}, `${c.name} quedó suspendido.`);
  if (btn.dataset.act === 'reactivate') {
    const to = c.trial_ends_at && daysUntil(c.trial_ends_at) > 0 && !c.last_payment_at ? 'trial' : 'active';
    await act('one_admin_set_status', {p_business: c.id, p_status: to, p_detail: 'Reactivado'}, `${c.name} reactivado.`);
  }
});

$('detail').addEventListener('submit', async (e) => {
  const form = e.target.closest('form[data-form]');
  if (!form) return;
  e.preventDefault();
  const c = byId($('detail').dataset.id);
  const f = Object.fromEntries(new FormData(form));
  if (form.dataset.form === 'payment') await act('one_admin_record_payment', {p_business: c.id, p_amount: Number(f.amount), p_months: Number(f.months), p_detail: f.detail}, `Pago de ${money(f.amount)} registrado para ${c.name}.`);
  if (form.dataset.form === 'extend') await act('one_admin_extend', {p_business: c.id, p_days: Number(f.days), p_detail: f.detail}, `${c.name}: ${f.days} días más de acceso.`);
  if (form.dataset.form === 'plan') await act('one_admin_set_plan', {p_business: c.id, p_plan: Number(f.plan), p_detail: ''}, `${c.name} ahora tiene plan ${PLANS[f.plan]}.`);
  if (form.dataset.form === 'note' && await act('one_admin_note', {p_business: c.id, p_detail: f.detail}, 'Nota guardada.')) form.reset();
});

$('detail').addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-status]');
  if (!btn) return;
  const c = byId($('detail').dataset.id);
  const to = btn.dataset.status;
  const words = {active: 'activar', trial: 'regresar a prueba', suspended: 'suspender', cancelled: 'cancelar'};
  if ((to === 'suspended' || to === 'cancelled') && !confirm(`¿Seguro que quieres ${words[to]} a ${c.name}? Perderá el acceso de inmediato.`)) return;
  await act('one_admin_set_status', {p_business: c.id, p_status: to, p_detail: ''}, `${c.name}: estado actualizado.`);
});

// ---------- entrar / salir ----------
function showLogin(msg) {
  saveSession(null);
  $('app').hidden = true; $('login').hidden = false;
  if ($('detail').open) $('detail').close();
  const el = $('login-error'); el.textContent = msg || ''; el.hidden = !msg;
}
async function showApp() {
  $('login').hidden = true; $('app').hidden = false;
  $('who').textContent = state.session.email || '';
  try { await load(); } catch (err) {
    if (err.status === 401 || err.code === '42501' || err.status === 403) showLogin(explain(err));
    else notice(explain(err), true);
  }
}

$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('login-button').disabled = true; $('login-error').hidden = true;
  try {
    saveSession(await auth('token?grant_type=password', {email: $('login-email').value.trim(), password: $('login-password').value}));
    $('login-password').value = '';
    // Si la cuenta no es administradora, el servidor lo rechaza aquí y se cierra la sesión.
    await rpc('one_admin_overview');
    await showApp();
  } catch (err) {
    const msg = err.status === 400 ? 'Correo o contraseña incorrectos.' : explain(err);
    if (state.session) await auth('logout', {}, state.session.access_token).catch(() => {});
    showLogin(msg);
  } finally { $('login-button').disabled = false; }
});

$('logout').addEventListener('click', async () => {
  if (state.session) await auth('logout', {}, state.session.access_token).catch(() => {});
  showLogin('');
});
$('refresh').addEventListener('click', async () => { try { await load(); notice('Datos actualizados.'); } catch (err) { notice(explain(err), true); } });
$('show-demos').addEventListener('change', (e) => { state.showDemos = e.target.checked; renderClients(); });

// Arranque: reanuda la sesión de esta pestaña, si la hay.
try { state.session = JSON.parse(sessionStorage.getItem(STORE) || 'null'); } catch { state.session = null; }
if (state.session) showApp(); else showLogin('');
