// K&M Digital virtual office — API worker (Cloudflare Workers + D1)
// Auth: cookie session, PBKDF2-SHA256 passwords.
// Data: D1 (SQLite). Every mutation returns the fresh bootstrap payload for the caller.

const SESSION_COOKIE = 'km_sess';
const SESSION_DAYS = 30;

/* ------------------------------- utilities ------------------------------- */

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });

const err = (message, status = 400) => json({ error: message }, status);

const bufToHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const hexToBuf = (hex) => new Uint8Array(hex.match(/.{2}/g).map((h) => parseInt(h, 16)));

async function hashPassword(password, saltHex) {
  const salt = saltHex ? hexToBuf(saltHex) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, key, 256);
  return `pbkdf2$100000$${bufToHex(salt)}$${bufToHex(bits)}`;
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let out = 0;
  for (let i = 0; i < a.length; i++) out |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return out === 0;
}

async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 4) return false;
  const [, , salt, digest] = parts;
  const check = await hashPassword(password, salt);
  return safeEqual(check.split('$')[3], digest);
}

const uid = (prefix) => `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
const nowIso = () => new Date().toISOString();
const todayIso = () => new Date().toISOString().slice(0, 10);

function parseCookies(request) {
  const out = {};
  const header = request.headers.get('cookie') || '';
  header.split(';').forEach((pair) => {
    const idx = pair.indexOf('=');
    if (idx > -1) out[pair.slice(0, idx).trim()] = decodeURIComponent(pair.slice(idx + 1).trim());
  });
  return out;
}

const sessionCookie = (token, maxAge) =>
  `${SESSION_COOKIE}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAge}`;

async function currentUser(env, request) {
  const token = parseCookies(request)[SESSION_COOKIE];
  if (!token) return null;
  const row = await env.DB.prepare(
    `SELECT s.token, s.expires_at, u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?1`
  ).bind(token).first();
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await env.DB.prepare('DELETE FROM sessions WHERE token = ?1').bind(token).run();
    return null;
  }
  return row;
}

/* --------------------------------- seeding -------------------------------- */

const DEMO_DEPARTMENTS = [
  { id: 'mgmt', name: 'الإدارة', color: '#8b5cf6', description: 'القرارات، التسعير، ومتابعة كل المشاريع', sort: 1 },
  { id: 'ops', name: 'التشغيل', color: '#22d3ee', description: 'تنظيم الشغل والمواعيد والتسليم', sort: 2 },
  { id: 'prod', name: 'الإنتاج', color: '#f59e0b', description: 'تطوير ومواقع وتصميم', sort: 3 },
  { id: 'sales', name: 'التسويق والمبيعات', color: '#34d399', description: 'العروض، العملاء الجدد، والمحتوى', sort: 4 },
  { id: 'support', name: 'خدمة العملاء', color: '#f472b6', description: 'الرد على العملاء ومتابعة الطلبات', sort: 5 },
];

const DEMO_PEOPLE = [
  { id: 'p-owner', name: 'كريم محمد', title: 'المالك والمدير العام', dept_id: 'mgmt', kind: 'real', color: '#8b5cf6', responsibilities: 'قرارات المشاريع|التسعير والعروض|اعتماد التسليم', last_update: 'بيراجع عرض سعر لمشروع جديد' },
  { id: 'p-mona', name: 'منى عبد الرحمن', title: 'مديرة التشغيل', dept_id: 'ops', kind: 'real', color: '#22d3ee', responsibilities: 'جدول التسليم|متابعة المهام المتأخرة|تنسيق بين الأقسام', last_update: 'رتّبت مواعيد تسليم الأسبوع' },
  { id: 'p-ahmed', name: 'أحمد سامي', title: 'قائد الإنتاج (تطوير)', dept_id: 'prod', kind: 'demo', color: '#f59e0b', responsibilities: 'تطوير المواقع|مراجعة الكود|النشر على السيرفر', last_update: 'خلّص صفحة الهبوط وبيراجع الريسبونس' },
  { id: 'p-sara', name: 'سارة خالد', title: 'مصممة UI/UX', dept_id: 'prod', kind: 'demo', color: '#fb923c', responsibilities: 'تصميم الواجهات|هوية بصرية|مراجعة التصاميم مع العميل', last_update: 'بترسم تصميم مقر الشركة 3D' },
  { id: 'p-youssef', name: 'يوسف حسن', title: 'مسؤول تسويق ومبيعات', dept_id: 'sales', kind: 'demo', color: '#34d399', responsibilities: 'عروض الأسعار|متابعة العملاء المحتملين|محتوى السوشيال', last_update: 'بعته ٣ عروض أسعار امبارح' },
  { id: 'p-nada', name: 'ندى فؤاد', title: 'خدمة العملاء', dept_id: 'support', kind: 'demo', color: '#f472b6', responsibilities: 'الرد على العملاء|متابعة الطلبات|تجميع الملاحظات', last_update: 'قافلة تكتين مفتوحين مع عميل' },
  { id: 'p-ai', name: 'مساعد K&M', title: 'مساعد آلي', dept_id: 'ops', kind: 'ai', color: '#94a3b8', responsibilities: 'تجهيز المسودات|تجميع الملخصات|تنبيهات المواعيد', last_update: 'جهّز مسودة ملخص الأسبوع (مسودة، مش اتبعتت لحد)' },
];

const DEMO_TASKS = [
  ['تسليم صفحة هبوط عميل المطعم', 'review', 'p-ahmed', 'prod', 0, 'عالي', 'الصفحة جاهزة ومحتاجة مراجعة أخيرة قبل التسليم.', 0, 'prj-resto', 1],
  ['عرض سعر مشروع المتجر الجديد', 'review', 'p-owner', 'mgmt', 0, 'عالي', 'محتاج قرارك في السعر النهائي.', 1, null, 0],
  ['تصميم مقر الشركة الافتراضي 3D', 'doing', 'p-sara', 'prod', 1, 'عالي', 'نسخة المقر اللي بتشوفها دلوقتي.', 0, null, 0],
  ['جدول تسليم المشاريع لشهر ديسمبر', 'doing', 'p-mona', 'ops', 1, 'متوسط', '', 0, null, 0],
  ['متابعة ٣ عملاء محتملين', 'doing', 'p-youssef', 'sales', 0, 'متوسط', '', 0, null, 0],
  ['الرد على تكت دعم متأخر', 'new', 'p-nada', 'support', -1, 'عالي', 'عميل مستني رد من امبارح.', 0, 'prj-resto', 1],
  ['مراجعة فاتورة السيرفر الشهري', 'new', 'p-mona', 'ops', -2, 'متوسط', '', 0, null, 0],
  ['كتابة محتوى ٣ بوستات', 'new', 'p-youssef', 'sales', 2, 'منخفض', '', 0, null, 0],
  ['تحديث بيانات العملاء في الشيت', 'new', 'p-nada', 'support', 3, 'منخفض', '', 0, null, 0],
  ['قرار: نجدد عقد الاستضافة ولا ننقل؟', 'new', 'p-owner', 'mgmt', 0, 'عالي', 'محتاج قرارك قبل نهاية الأسبوع.', 1, null, 0],
  ['تسليم هوية بصرية لعميل جديد', 'done', 'p-sara', 'prod', -3, 'متوسط', '', 0, null, 0],
  ['نشر ٥ فيديوهات تيك توك', 'done', 'p-youssef', 'sales', -1, 'متوسط', '', 0, null, 0],
  ['إصلاح مشكلة في تسجيل الدخول', 'done', 'p-ahmed', 'prod', -2, 'عالي', '', 0, 'prj-resto', 1],
  ['تسليم تقرير الشهر للعميل', 'review', 'p-mona', 'ops', 2, 'متوسط', '', 0, 'prj-resto', 1],
];

const DEMO_LEADS = [
  ['مطعم النخيل', 'مطعم النخيل', '+201000000001', 'nakhla@example.com', 'عرض سعر', 'واتساب', 18000, -1, 'يبعت العرض النهائي', 1],
  ['شركة أفق للتأمين', 'أفق', '+201000000002', 'ofoq@example.com', 'اجتماع', 'إحالة', 45000, -3, 'اجتماع تعريفي الأسبوع الجاي', 4],
  ['عيادة د. هالة', 'عيادة هالة', '+201000000003', 'hala@example.com', 'عميل جديد', 'انستجرام', 12000, 0, 'تأكيد الدفعة الأولى', 2],
  ['متجر ريحان', 'ريحان', '+201000000004', 'rehan@example.com', 'متابعة', 'موقع', 9000, -7, 'يفكر، نتابع بعد أسبوع', 8],
];

async function runSetup(env, ownerPassword) {
  const existing = await env.DB.prepare('SELECT count(*) AS c FROM users').first();
  if (existing && existing.c > 0) return { created: false };
  if (!ownerPassword || String(ownerPassword).length < 8) return { created: false, error: 'owner password required' };

  const statements = [];
  const at = nowIso();
  const day = 86400000;
  const isoDay = (offset) => new Date(Date.now() + offset * day).toISOString().slice(0, 10);

  statements.push(env.DB.prepare(`INSERT INTO settings (key, value) VALUES ('company_name', 'K&M Digital'), ('tagline', 'المقر الافتراضي'), ('crm_enabled', '1'), ('seeded_at', ?1)`).bind(at));

  for (const d of DEMO_DEPARTMENTS) {
    statements.push(env.DB.prepare(
      'INSERT INTO departments (id, name, color, description, sort, kind) VALUES (?1, ?2, ?3, ?4, ?5, ?6)'
    ).bind(d.id, d.name, d.color, d.description, d.sort, 'demo'));
  }

  for (const p of DEMO_PEOPLE) {
    statements.push(env.DB.prepare(
      `INSERT INTO people (id, name, title, dept_id, kind, color, responsibilities, last_update, updated_at, active)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 1)`
    ).bind(p.id, p.name, p.title, p.dept_id, p.kind, p.color, p.responsibilities, p.last_update, at));
  }

  statements.push(env.DB.prepare(
    `INSERT INTO projects (id, name, client_user_id, status, created_at) VALUES ('prj-resto', 'موقع مطعم النخيل', NULL, 'شغال', ?1)`
  ).bind(at));

  for (const t of DEMO_TASKS) {
    const [title, status, assignee, dept, dueOffset, priority, description, needsOwner, projectId, clientVisible] = t;
    statements.push(env.DB.prepare(
      `INSERT INTO tasks (id, title, description, dept_id, assignee_id, status, due_date, priority, needs_owner, project_id, client_visible, kind, created_by, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 'demo', 'p-owner', ?12, ?12)`
    ).bind(uid('t'), title, description, dept, assignee, status, isoDay(dueOffset), priority, needsOwner, projectId, clientVisible, at));
  }

  for (const l of DEMO_LEADS) {
    const [name, company, phone, email, stage, source, value, contactOffset, nextAction, nextOffset] = l;
    statements.push(env.DB.prepare(
      `INSERT INTO leads (id, name, company, phone, email, stage, source, value, last_contact_at, next_action, next_action_at, notes, kind, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, '', 'demo', ?12)`
    ).bind(uid('l'), name, company, phone, email, stage, source, value, isoDay(contactOffset), nextAction, isoDay(nextOffset), at));
  }

  // accounts: owner (Kareem), one real member, one client
  const ownerHash = await hashPassword(String(ownerPassword));
  const memberHash = await hashPassword('Demo1234!');
  const clientHash = await hashPassword('Demo1234!');

  statements.push(env.DB.prepare(
    `INSERT INTO users (id, email, name, pass_hash, role, person_id, dept_id, active, created_at)
     VALUES (?1, 'kareemmoohamedd@gmail.com', 'كريم محمد', ?2, 'owner', 'p-owner', 'mgmt', 1, ?3)`
  ).bind(uid('u'), ownerHash, at));
  statements.push(env.DB.prepare(
    `INSERT INTO users (id, email, name, pass_hash, role, person_id, dept_id, active, created_at)
     VALUES (?1, 'mona@kmdigital.demo', 'منى عبد الرحمن', ?2, 'member', 'p-mona', 'ops', 1, ?3)`
  ).bind(uid('u'), memberHash, at));
  statements.push(env.DB.prepare(
    `INSERT INTO users (id, email, name, pass_hash, role, person_id, dept_id, active, created_at)
     VALUES (?1, 'client@kmdigital.demo', 'عميل مطعم النخيل', ?2, 'client', NULL, NULL, 1, ?3)`
  ).bind(uid('u'), clientHash, at));
  statements.push(env.DB.prepare(
    `UPDATE projects SET client_user_id = (SELECT id FROM users WHERE email = 'client@kmdigital.demo') WHERE id = 'prj-resto'`
  ));

  statements.push(env.DB.prepare(
    `INSERT INTO activity (at, actor_id, actor_name, text, status) VALUES (?1, 'p-owner', 'كريم محمد', 'تم تجهيز بيانات الشركة التجريبية', 'done')`
  ).bind(at));

  await env.DB.batch(statements);
  return { created: true };
}

/* -------------------------------- bootstrap ------------------------------- */

function serializeTask(row, people, departments, events) {
  const dept = departments.find((d) => d.id === row.dept_id);
  const assignee = people.find((p) => p.id === row.assignee_id);
  const trail = (events || []).filter((e) => e.task_id === row.id).map((e) => ({
    at: e.at,
    type: e.type,
    actorName: e.actor_name,
    fromDept: e.from_dept,
    toDept: e.to_dept,
    fromAssignee: e.from_assignee,
    toAssignee: e.to_assignee,
    note: e.note,
  }));
  return {
    id: row.id,
    title: row.title,
    desc: row.description || '',
    state: row.status,
    deptId: row.dept_id,
    deptName: dept ? dept.name : '',
    ownerId: row.assignee_id,
    ownerName: assignee ? assignee.name : '',
    due: row.due_date,
    priority: row.priority,
    needsOwner: !!row.needs_owner,
    projectId: row.project_id,
    clientVisible: !!row.client_visible,
    kind: row.kind,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    trail,
  };
}

async function buildBootstrap(env, user) {
  const [deptRes, peopleRes, taskRes, projRes, leadRes, setRes, actRes, eventRes, inviteRes] = await Promise.all([
    env.DB.prepare('SELECT * FROM departments WHERE active = 1 ORDER BY sort').all(),
    env.DB.prepare('SELECT * FROM people WHERE active = 1 ORDER BY kind, name').all(),
    env.DB.prepare('SELECT * FROM tasks ORDER BY updated_at DESC').all(),
    env.DB.prepare('SELECT * FROM projects').all(),
    env.DB.prepare('SELECT * FROM leads ORDER BY next_action_at').all(),
    env.DB.prepare('SELECT * FROM settings').all(),
    env.DB.prepare('SELECT * FROM activity ORDER BY at DESC LIMIT 40').all(),
    env.DB.prepare('SELECT * FROM task_events ORDER BY at').all(),
    env.DB.prepare('SELECT * FROM invites WHERE used_at IS NULL').all(),
  ]);

  const departments = (deptRes.results || []).map((d) => ({
    id: d.id, name: d.name, color: d.color, desc: d.description, kind: d.kind,
  }));
  const people = (peopleRes.results || []).map((p) => ({
    id: p.id, name: p.name, role: p.title, deptId: p.dept_id, kind: p.kind, color: p.color,
    responsibilities: (p.responsibilities || '').split('|').filter(Boolean),
    lastUpdate: p.last_update, updatedAt: p.updated_at, hasLogin: !!p.user_id,
  }));
  const settings = Object.fromEntries((setRes.results || []).map((s) => [s.key, s.value]));

  const allTasks = (taskRes.results || []).map((t) => serializeTask(t, people, departments, eventRes.results || []));

  let tasks = allTasks;
  let leads = [];
  let projects = [];
  let activity = actRes.results || [];

  if (user.role === 'member') {
    tasks = allTasks.filter((t) => t.deptId === user.dept_id || t.ownerId === user.person_id);
    activity = activity.filter((a) => a.actor_id === user.person_id);
  } else if (user.role === 'client') {
    projects = (projRes.results || []).filter((p) => p.client_user_id === user.id)
      .map((p) => ({ id: p.id, name: p.name, status: p.status }));
    const ids = new Set(projects.map((p) => p.id));
    tasks = allTasks.filter((t) => t.clientVisible && ids.has(t.projectId));
    activity = [];
  } else {
    leads = (leadRes.results || []).map((l) => ({
      id: l.id, name: l.name, company: l.company, phone: l.phone, email: l.email, stage: l.stage,
      source: l.source, value: l.value, lastContactAt: l.last_contact_at, nextAction: l.next_action,
      nextActionAt: l.next_action_at, notes: l.notes, kind: l.kind,
    }));
    projects = (projRes.results || []).map((p) => ({ id: p.id, name: p.name, status: p.status }));
  }

  const can = {
    manageSettings: user.role === 'owner',
    managePeople: user.role === 'owner',
    manageDepartments: user.role === 'owner',
    viewCrm: user.role === 'owner' && settings.crm_enabled === '1',
    viewAllTasks: user.role === 'owner',
    createTask: user.role === 'owner' || user.role === 'member',
    comment: true,
  };

  const open = tasks.filter((t) => t.state !== 'done');
  const today = todayIso();
  const todayBoard = {
    late: open.filter((t) => t.due && t.due < today),
    today: open.filter((t) => t.due === today),
    needsOwner: open.filter((t) => t.needsOwner),
  };

  return {
    user: {
      id: user.id, email: user.email, name: user.name, role: user.role,
      personId: user.person_id, deptId: user.dept_id,
    },
    can,
    company: { name: settings.company_name || 'K&M Digital', tagline: settings.tagline || 'المقر الافتراضي' },
    settings: { crmEnabled: settings.crm_enabled === '1' },
    departments,
    people,
    tasks,
    leads,
    projects,
    activity: activity.map((a) => ({ at: a.at, actor: a.actor_name, text: a.text, status: a.status })),
    todayBoard,
    invites: user.role === 'owner' ? (inviteRes.results || []).filter((i) => new Date(i.expires_at).getTime() > Date.now()).map((i) => ({
      token: i.token, personId: i.person_id, email: i.email, role: i.role, mode: i.mode,
      expiresAt: i.expires_at, path: `/?invite=${i.token}`,
    })) : [],
    integrations: INTEGRATIONS,
    serverTime: nowIso(),
  };
}

const INTEGRATIONS = [
  { id: 'whatsapp', name: 'واتساب', description: 'استقبال رسايل العملاء وتحويلها لمهام', connected: false },
  { id: 'gmail', name: 'جيميل', description: 'قراءة إيميلات العملاء وإرسال الردود', connected: false },
  { id: 'drive', name: 'جوجل درايف', description: 'ربط ملفات التسليم بالمشاريع', connected: false },
  { id: 'calendar', name: 'جوجل كالندر', description: 'مواعيد الاجتماعات والتسليم', connected: false },
  { id: 'payments', name: 'المدفوعات', description: 'فواتير ودفعات العملاء', connected: false },
  { id: 'telegram', name: 'تلجرام', description: 'تنبيهات فورية لفريق الشغل', connected: false },
];

/* --------------------------------- helpers -------------------------------- */

async function requireRole(env, request, roles) {
  const user = await currentUser(env, request);
  if (!user) return { error: err('محتاج تسجيل دخول', 401) };
  if (roles && !roles.includes(user.role)) return { error: err('مالكش صلاحية على الحاجة دي', 403) };
  return { user };
}

async function readBody(request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

async function logActivity(env, user, text, status = 'done') {
  await env.DB.prepare('INSERT INTO activity (at, actor_id, actor_name, text, status) VALUES (?1, ?2, ?3, ?4, ?5)')
    .bind(nowIso(), user.person_id || user.id, user.name, text, status).run();
}

/* ---------------------------------- router -------------------------------- */

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    if (!path.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }

    try {
      if (path === '/api/setup' && method === 'POST') {
        const body = await readBody(request);
        const result = await runSetup(env, body.ownerPassword);
        return json(result);
      }

      if (path === '/api/login' && method === 'POST') {
        const { email, password } = await readBody(request);
        if (!email || !password) return err('اكتب الإيميل والباسورد');
        const user = await env.DB.prepare('SELECT * FROM users WHERE lower(email) = lower(?1) AND active = 1').bind(String(email).trim()).first();
        if (!user || !(await verifyPassword(password, user.pass_hash))) return err('الإيميل أو الباسورد غلط', 401);
        const token = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '');
        const expires = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
        await env.DB.prepare('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?1, ?2, ?3, ?4)')
          .bind(token, user.id, nowIso(), expires).run();
        await env.DB.prepare('UPDATE users SET last_login_at = ?1 WHERE id = ?2').bind(nowIso(), user.id).run();
        const payload = await buildBootstrap(env, user);
        return json(payload, 200, { 'set-cookie': sessionCookie(token, SESSION_DAYS * 86400) });
      }

      if (path === '/api/logout' && method === 'POST') {
        const token = parseCookies(request)[SESSION_COOKIE];
        if (token) await env.DB.prepare('DELETE FROM sessions WHERE token = ?1').bind(token).run();
        return json({ ok: true }, 200, { 'set-cookie': sessionCookie('', 0) });
      }

      if (path === '/api/bootstrap' && method === 'GET') {
        const user = await currentUser(env, request);
        if (!user) return json({ user: null }, 200);
        return json(await buildBootstrap(env, user));
      }

      /* ------------------------------ tasks ------------------------------ */

      if (path === '/api/tasks' && method === 'POST') {
        const gate = await requireRole(env, request, ['owner', 'member']);
        if (gate.error) return gate.error;
        const { user } = gate;
        const body = await readBody(request);
        const title = String(body.title || '').trim();
        if (!title) return err('اكتب اسم المهمة');
        const deptId = body.deptId || user.dept_id;
        if (user.role === 'member' && deptId !== user.dept_id) return err('تقدر تضيف مهام لقسمك بس', 403);
        const id = uid('t');
        const at = nowIso();
        await env.DB.prepare(
          `INSERT INTO tasks (id, title, description, dept_id, assignee_id, status, due_date, priority, needs_owner, project_id, client_visible, kind, created_by, created_at, updated_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 'real', ?12, ?13, ?13)`
        ).bind(
          id, title, body.desc || '', deptId, body.assigneeId || null, body.state || 'new',
          body.due || todayIso(), body.priority || 'متوسط', body.needsOwner ? 1 : 0,
          body.projectId || null, body.clientVisible ? 1 : 0, user.person_id || user.id, at
        ).run();
        await env.DB.prepare(
          `INSERT INTO task_events (task_id, at, actor_id, actor_name, type, to_dept, to_assignee, note)
           VALUES (?1, ?2, ?3, ?4, 'created', ?5, ?6, ?7)`
        ).bind(id, at, user.person_id || user.id, user.name, deptId, body.assigneeId || null, 'إنشاء المهمة').run();
        await logActivity(env, user, `أضاف مهمة: ${title}`);
        return json(await buildBootstrap(env, user));
      }

      const taskMatch = path.match(/^\/api\/tasks\/([\w-]+)$/);
      if (taskMatch && (method === 'PATCH' || method === 'DELETE')) {
        const gate = await requireRole(env, request, ['owner', 'member']);
        if (gate.error) return gate.error;
        const { user } = gate;
        const taskId = taskMatch[1];
        const task = await env.DB.prepare('SELECT * FROM tasks WHERE id = ?1').bind(taskId).first();
        if (!task) return err('المهمة مش موجودة', 404);
        if (user.role === 'member' && task.dept_id !== user.dept_id && task.assignee_id !== user.person_id) {
          return err('المهمة دي مش في قسمك', 403);
        }

        if (method === 'DELETE') {
          if (user.role !== 'owner') return err('المالك بس اللي يمسح مهام', 403);
          await env.DB.prepare('DELETE FROM tasks WHERE id = ?1').bind(taskId).run();
          await logActivity(env, user, `مسح مهمة: ${task.title}`);
          return json(await buildBootstrap(env, user));
        }

        const body = await readBody(request);
        const at = nowIso();
        const fields = [];
        const values = [];
        const push = (col, value) => { fields.push(`${col} = ?${values.length + 1}`); values.push(value); };

        if (body.title !== undefined) push('title', String(body.title).trim());
        if (body.desc !== undefined) push('description', body.desc);
        if (body.state !== undefined) push('status', body.state);
        if (body.priority !== undefined) push('priority', body.priority);
        if (body.due !== undefined) push('due_date', body.due);
        if (body.needsOwner !== undefined) push('needs_owner', body.needsOwner ? 1 : 0);
        if (body.clientVisible !== undefined) push('client_visible', body.clientVisible ? 1 : 0);
        if (body.assigneeId !== undefined) push('assignee_id', body.assigneeId || null);
        if (body.projectId !== undefined) push('project_id', body.projectId || null);

        const deptChanged = body.deptId && body.deptId !== task.dept_id;
        if (deptChanged) {
          if (user.role === 'member') return err('تسليم المهمة لقسم تاني للمالك أو مدير القسم', 403);
          push('dept_id', body.deptId);
          if (body.assigneeId === undefined) push('assignee_id', body.handoffTo || null);
        }
        push('updated_at', at);

        await env.DB.prepare(`UPDATE tasks SET ${fields.join(', ')} WHERE id = ?${values.length + 1}`)
          .bind(...values, taskId).run();

        if (deptChanged) {
          await env.DB.prepare(
            `INSERT INTO task_events (task_id, at, actor_id, actor_name, type, from_dept, to_dept, from_assignee, to_assignee, note)
             VALUES (?1, ?2, ?3, ?4, 'handoff', ?5, ?6, ?7, ?8, ?9)`
          ).bind(taskId, at, user.person_id || user.id, user.name, task.dept_id, body.deptId, task.assignee_id, body.handoffTo || null, body.note || '').run();
          await logActivity(env, user, `سلّم مهمة «${task.title}» لقسم تاني`);
        } else if (body.state !== undefined && body.state !== task.status) {
          await env.DB.prepare(
            `INSERT INTO task_events (task_id, at, actor_id, actor_name, type, note) VALUES (?1, ?2, ?3, ?4, 'status', ?5)`
          ).bind(taskId, at, user.person_id || user.id, user.name, `${task.status} → ${body.state}`).run();
          await logActivity(env, user, `حرّك «${task.title}» إلى ${body.state}`);
        }
        return json(await buildBootstrap(env, user));
      }

      const commentMatch = path.match(/^\/api\/tasks\/([\w-]+)\/comment$/);
      if (commentMatch && method === 'POST') {
        const gate = await requireRole(env, request);
        if (gate.error) return gate.error;
        const { user } = gate;
        const task = await env.DB.prepare('SELECT * FROM tasks WHERE id = ?1').bind(commentMatch[1]).first();
        if (!task) return err('المهمة مش موجودة', 404);
        if (user.role === 'client' && (!task.client_visible || !task.project_id)) return err('مش مسموح', 403);
        const { text } = await readBody(request);
        if (!text) return err('اكتب تعليق');
        await env.DB.prepare(
          `INSERT INTO task_events (task_id, at, actor_id, actor_name, type, note) VALUES (?1, ?2, ?3, ?4, 'comment', ?5)`
        ).bind(task.id, nowIso(), user.person_id || user.id, user.name, String(text).slice(0, 500)).run();
        return json(await buildBootstrap(env, user));
      }

      /* ------------------------------ people ----------------------------- */

      if (path === '/api/people' && method === 'POST') {
        const gate = await requireRole(env, request, ['owner']);
        if (gate.error) return gate.error;
        const { user } = gate;
        const body = await readBody(request);
        const name = String(body.name || '').trim();
        if (!name) return err('اكتب اسم الشخص');
        const id = uid('p');
        await env.DB.prepare(
          `INSERT INTO people (id, name, title, dept_id, kind, color, responsibilities, last_update, updated_at, active)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 1)`
        ).bind(id, name, body.role || '', body.deptId || 'ops', 'real', body.color || '#8b5cf6',
          (body.responsibilities || []).join('|'), body.lastUpdate || 'لسه جديد في الفريق', nowIso()).run();
        await logActivity(env, user, `أضاف عضو فريق: ${name}`);
        return json(await buildBootstrap(env, user));
      }

      const personMatch = path.match(/^\/api\/people\/([\w-]+)$/);
      if (personMatch && (method === 'PATCH' || method === 'DELETE')) {
        const gate = await requireRole(env, request, ['owner']);
        if (gate.error) return gate.error;
        const { user } = gate;
        const personId = personMatch[1];
        const person = await env.DB.prepare('SELECT * FROM people WHERE id = ?1').bind(personId).first();
        if (!person) return err('الشخص مش موجود', 404);
        if (method === 'DELETE') {
          await env.DB.prepare('UPDATE people SET active = 0 WHERE id = ?1').bind(personId).run();
          await env.DB.prepare('UPDATE tasks SET assignee_id = NULL WHERE assignee_id = ?1').bind(personId).run();
          await logActivity(env, user, `شال من الفريق: ${person.name}`);
          return json(await buildBootstrap(env, user));
        }
        const body = await readBody(request);
        const fields = [];
        const values = [];
        const push = (col, value) => { fields.push(`${col} = ?${values.length + 1}`); values.push(value); };
        if (body.name !== undefined) push('name', String(body.name).trim());
        if (body.role !== undefined) push('title', body.role);
        if (body.deptId !== undefined) push('dept_id', body.deptId);
        if (body.lastUpdate !== undefined) push('last_update', body.lastUpdate);
        if (body.responsibilities !== undefined) push('responsibilities', (body.responsibilities || []).join('|'));
        push('updated_at', nowIso());
        await env.DB.prepare(`UPDATE people SET ${fields.join(', ')} WHERE id = ?${values.length + 1}`).bind(...values, personId).run();
        return json(await buildBootstrap(env, user));
      }

      /* --------------------------- departments --------------------------- */

      if (path === '/api/departments' && method === 'POST') {
        const gate = await requireRole(env, request, ['owner']);
        if (gate.error) return gate.error;
        const { user } = gate;
        const body = await readBody(request);
        const name = String(body.name || '').trim();
        if (!name) return err('اكتب اسم القسم');
        await env.DB.prepare(
          'INSERT INTO departments (id, name, color, description, sort, kind, active) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1)'
        ).bind(uid('d'), name, body.color || '#8b5cf6', body.desc || '', 99, 'real').run();
        await logActivity(env, user, `أضاف قسم: ${name}`);
        return json(await buildBootstrap(env, user));
      }

      const deptMatch = path.match(/^\/api\/departments\/([\w-]+)$/);
      if (deptMatch && (method === 'PATCH' || method === 'DELETE')) {
        const gate = await requireRole(env, request, ['owner']);
        if (gate.error) return gate.error;
        const { user } = gate;
        if (method === 'DELETE') {
          const used = await env.DB.prepare('SELECT count(*) AS c FROM tasks WHERE dept_id = ?1').bind(deptMatch[1]).first();
          if (used && used.c > 0) return err('القسم فيه مهام، انقلها الأول');
          await env.DB.prepare('UPDATE departments SET active = 0 WHERE id = ?1').bind(deptMatch[1]).run();
          return json(await buildBootstrap(env, user));
        }
        const body = await readBody(request);
        if (body.name !== undefined) {
          await env.DB.prepare('UPDATE departments SET name = ?1 WHERE id = ?2').bind(String(body.name).trim(), deptMatch[1]).run();
        }
        return json(await buildBootstrap(env, user));
      }

      /* ------------------------------- leads ----------------------------- */

      if (path === '/api/leads' && method === 'POST') {
        const gate = await requireRole(env, request, ['owner']);
        if (gate.error) return gate.error;
        const { user } = gate;
        const body = await readBody(request);
        if (!String(body.name || '').trim()) return err('اكتب اسم العميل');
        await env.DB.prepare(
          `INSERT INTO leads (id, name, company, phone, email, stage, source, value, last_contact_at, next_action, next_action_at, notes, kind, created_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, 'real', ?13)`
        ).bind(uid('l'), body.name, body.company || '', body.phone || '', body.email || '',
          body.stage || 'متابعة', body.source || '', Number(body.value) || 0,
          body.lastContactAt || todayIso(), body.nextAction || '', body.nextActionAt || null,
          body.notes || '', nowIso()).run();
        await logActivity(env, user, `أضاف عميل محتمل: ${body.name}`);
        return json(await buildBootstrap(env, user));
      }

      const leadMatch = path.match(/^\/api\/leads\/([\w-]+)$/);
      if (leadMatch && (method === 'PATCH' || method === 'DELETE')) {
        const gate = await requireRole(env, request, ['owner']);
        if (gate.error) return gate.error;
        const { user } = gate;
        if (method === 'DELETE') {
          await env.DB.prepare('DELETE FROM leads WHERE id = ?1').bind(leadMatch[1]).run();
          return json(await buildBootstrap(env, user));
        }
        const body = await readBody(request);
        const fields = [];
        const values = [];
        const push = (col, value) => { fields.push(`${col} = ?${values.length + 1}`); values.push(value); };
        if (body.stage !== undefined) push('stage', body.stage);
        if (body.nextAction !== undefined) push('next_action', body.nextAction);
        if (body.nextActionAt !== undefined) push('next_action_at', body.nextActionAt);
        if (body.lastContactAt !== undefined) push('last_contact_at', body.lastContactAt);
        if (body.notes !== undefined) push('notes', body.notes);
        if (body.value !== undefined) push('value', Number(body.value) || 0);
        if (!fields.length) return json(await buildBootstrap(env, user));
        await env.DB.prepare(`UPDATE leads SET ${fields.join(', ')} WHERE id = ?${values.length + 1}`).bind(...values, leadMatch[1]).run();
        return json(await buildBootstrap(env, user));
      }

      /* ------------------------------ invites ---------------------------- */

      if (path === '/api/invites' && method === 'POST') {
        const gate = await requireRole(env, request, ['owner']);
        if (gate.error) return gate.error;
        const { user } = gate;
        const body = await readBody(request);
        const person = await env.DB.prepare('SELECT * FROM people WHERE id = ?1').bind(body.personId).first();
        if (!person) return err('الشخص مش موجود', 404);
        const mode = body.mode === 'reset' ? 'reset' : 'invite';
        const email = String(body.email || '').trim().toLowerCase();
        if (!email || !email.includes('@')) return err('اكتب إيميل صح');
        const role = ['member', 'client'].includes(body.role) ? body.role : 'member';
        const existingUser = await env.DB.prepare('SELECT * FROM users WHERE person_id = ?1').bind(person.id).first();
        if (mode === 'invite') {
          if (existingUser) return err('الشخص ده عنده حساب بالفعل — استخدم «إعادة تعيين الباسورد»');
          const clash = await env.DB.prepare('SELECT id FROM users WHERE lower(email) = ?1').bind(email).first();
          if (clash) return err('الإيميل ده مستخدم بحساب تاني');
        } else if (!existingUser) {
          return err('الشخص ده مالوش حساب لسه — اعمله دعوة الأول');
        }
        const token = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '').slice(0, 8);
        const expires = new Date(Date.now() + 7 * 86400000).toISOString();
        await env.DB.prepare(
          `INSERT INTO invites (id, token, person_id, user_id, email, role, mode, created_at, expires_at, created_by)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`
        ).bind(uid('inv'), token, person.id, existingUser ? existingUser.id : null, email, role, mode, nowIso(), expires, user.id).run();
        await logActivity(env, user, `${mode === 'reset' ? 'عمل إعادة تعيين باسورد' : 'عمل دعوة دخول'} لـ ${person.name}`);
        const payload = await buildBootstrap(env, user);
        payload.invite = { token, path: `/?invite=${token}`, email, expiresAt: expires, mode, personName: person.name };
        return json(payload);
      }

      const inviteInfo = path.match(/^\/api\/invites\/([\w-]+)$/);
      if (inviteInfo && method === 'GET') {
        const row = await env.DB.prepare(
          'SELECT i.*, p.name AS person_name FROM invites i LEFT JOIN people p ON p.id = i.person_id WHERE i.token = ?1'
        ).bind(inviteInfo[1]).first();
        if (!row) return err('الدعوة مش موجودة', 404);
        if (row.used_at) return json({ valid: false, reason: 'used' });
        if (new Date(row.expires_at).getTime() < Date.now()) return json({ valid: false, reason: 'expired' });
        return json({ valid: true, email: row.email, role: row.role, mode: row.mode, personName: row.person_name || '' });
      }

      if (path === '/api/invite/accept' && method === 'POST') {
        const { token, password } = await readBody(request);
        if (!token || !password || String(password).length < 8) return err('الباسورد لازم 8 حروف على الأقل');
        const row = await env.DB.prepare('SELECT * FROM invites WHERE token = ?1').bind(token).first();
        if (!row) return err('الدعوة مش موجودة', 404);
        if (row.used_at) return err('الدعوة اتستخدمت خلاص', 410);
        if (new Date(row.expires_at).getTime() < Date.now()) return err('الدعوة انتهت', 410);
        const hash = await hashPassword(String(password));
        let userId = row.user_id;
        if (row.mode === 'reset' && userId) {
          await env.DB.prepare('UPDATE users SET pass_hash = ?1, active = 1 WHERE id = ?2').bind(hash, userId).run();
          await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?1').bind(userId).run();
        } else {
          const clash = await env.DB.prepare('SELECT id FROM users WHERE lower(email) = ?1').bind(row.email).first();
          if (clash) return err('الإيميل ده بقى مستخدم، اطلب دعوة جديدة', 409);
          userId = uid('u');
          const person = await env.DB.prepare('SELECT * FROM people WHERE id = ?1').bind(row.person_id).first();
          await env.DB.prepare(
            `INSERT INTO users (id, email, name, pass_hash, role, person_id, dept_id, active, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 1, ?8)`
          ).bind(userId, row.email, person ? person.name : row.email, hash, row.role, row.person_id, person ? person.dept_id : null, nowIso()).run();
          await env.DB.prepare('UPDATE people SET user_id = ?1, kind = ?2 WHERE id = ?3').bind(userId, 'real', row.person_id).run();
        }
        await env.DB.prepare('UPDATE invites SET used_at = ?1 WHERE id = ?2').bind(nowIso(), row.id).run();
        const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?1').bind(userId).first();
        const sessionToken = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '');
        const expires = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
        await env.DB.prepare('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?1, ?2, ?3, ?4)')
          .bind(sessionToken, userId, nowIso(), expires).run();
        const payload = await buildBootstrap(env, user);
        return json(payload, 200, { 'set-cookie': sessionCookie(sessionToken, SESSION_DAYS * 86400) });
      }

      if (path === '/api/password' && method === 'POST') {
        const user = await currentUser(env, request);
        if (!user) return err('محتاج تسجيل دخول', 401);
        const { current, next } = await readBody(request);
        if (!current || !next || String(next).length < 8) return err('الباسورد الجديد لازم 8 حروف على الأقل');
        if (!(await verifyPassword(current, user.pass_hash))) return err('الباسورد الحالي غلط', 401);
        await env.DB.prepare('UPDATE users SET pass_hash = ?1 WHERE id = ?2').bind(await hashPassword(String(next)), user.id).run();
        await logActivity(env, user, 'غيّر الباسورد');
        return json({ ok: true });
      }

      /* ------------------------------ settings --------------------------- */

      if (path === '/api/settings' && method === 'POST') {
        const gate = await requireRole(env, request, ['owner']);
        if (gate.error) return gate.error;
        const { user } = gate;
        const body = await readBody(request);
        const pairs = [];
        if (body.companyName) pairs.push(['company_name', String(body.companyName).trim()]);
        if (body.tagline) pairs.push(['tagline', String(body.tagline).trim()]);
        if (body.crmEnabled !== undefined) pairs.push(['crm_enabled', body.crmEnabled ? '1' : '0']);
        for (const [key, value] of pairs) {
          await env.DB.prepare('INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
            .bind(key, value).run();
        }
        return json(await buildBootstrap(env, user));
      }

      if (path === '/api/settings/wipe-demo' && method === 'POST') {
        const gate = await requireRole(env, request, ['owner']);
        if (gate.error) return gate.error;
        const { user } = gate;
        await env.DB.batch([
          env.DB.prepare("DELETE FROM tasks WHERE kind = 'demo'"),
          env.DB.prepare("DELETE FROM people WHERE kind = 'demo'"),
          env.DB.prepare("DELETE FROM departments WHERE kind = 'demo'"),
          env.DB.prepare("DELETE FROM leads WHERE kind = 'demo'"),
          env.DB.prepare("DELETE FROM task_events WHERE task_id NOT IN (SELECT id FROM tasks)"),
        ]);
        await logActivity(env, user, 'مسح البيانات التجريبية');
        return json(await buildBootstrap(env, user));
      }

      return err('مش موجود', 404);
    } catch (e) {
      return json({ error: 'خطأ في السيرفر', detail: String(e && e.message ? e.message : e) }, 500);
    }
  },
};
