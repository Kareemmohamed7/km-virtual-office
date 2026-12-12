// Server-backed store. All data comes from /api/bootstrap (D1 behind a Worker),
// so two devices logged into the same company see the same rows.
import { call } from './api.js';

export const STATES = [
  { id: 'new', label: 'جديدة', color: '#60a5fa' },
  { id: 'doing', label: 'قيد التنفيذ', color: '#f59e0b' },
  { id: 'review', label: 'بانتظار المراجعة', color: '#a78bfa' },
  { id: 'done', label: 'مكتملة', color: '#34d399' },
];

export const stateLabel = (id) => (STATES.find((s) => s.id === id) || STATES[0]).label;
export const stateColor = (id) => (STATES.find((s) => s.id === id) || STATES[0]).color;

const KIND_LABEL = { real: 'موظف بحساب', demo: 'شخصية تجريبية', ai: 'مساعد آلي' };
export const kindLabel = (k) => KIND_LABEL[k] || 'شخصية تجريبية';

const day = 86400000;
export const uid = (p = 'id') => `${p}-${Math.random().toString(36).slice(2, 10)}`;

const empty = {
  user: null,
  can: {},
  company: { name: 'K&M Digital', tagline: 'المقر الافتراضي' },
  settings: { crmEnabled: true },
  departments: [],
  people: [],
  tasks: [],
  leads: [],
  projects: [],
  activity: [],
  todayBoard: { late: [], today: [], needsOwner: [] },
  integrations: [],
  invites: [],
};

let data = { ...empty };
const subs = new Set();

export const getData = () => data;
export const getUser = () => data.user;
export const can = (key) => !!(data.can && data.can[key]);
export const subscribe = (fn) => { subs.add(fn); return () => subs.delete(fn); };
const emit = () => subs.forEach((fn) => { try { fn(data); } catch (e) { console.error(e); } });

function apply(payload) {
  if (!payload || !payload.user) {
    data = { ...empty, user: null };
  } else {
    data = { ...empty, ...payload };
  }
  emit();
  return data;
}

/** Load the session + data. Returns the logged-in user or null. */
export async function init() {
  const payload = await call('/api/bootstrap');
  apply(payload);
  return data.user;
}

async function mutate(path, body, method = 'POST') {
  const payload = await call(path, { method, body });
  apply(payload);
  return payload;
}

/* ------------------------------- mutations ------------------------------- */

export const login = (email, password) => mutate('/api/login', { email, password });
export const logout = async () => { await call('/api/logout', { method: 'POST' }); data = { ...empty }; };

export const createTask = (body) => mutate('/api/tasks', body);
export const patchTask = (id, body) => mutate(`/api/tasks/${id}`, body, 'PATCH');
export const deleteTask = (id) => mutate(`/api/tasks/${id}`, null, 'DELETE');
export const commentTask = (id, text) => mutate(`/api/tasks/${id}/comment`, { text });

export const createPerson = (body) => mutate('/api/people', body);
export const patchPerson = (id, body) => mutate(`/api/people/${id}`, body, 'PATCH');
export const deletePerson = (id) => mutate(`/api/people/${id}`, null, 'DELETE');

export const createDept = (body) => mutate('/api/departments', body);
export const patchDept = (id, body) => mutate(`/api/departments/${id}`, body, 'PATCH');
export const deleteDept = (id) => mutate(`/api/departments/${id}`, null, 'DELETE');

export const createLead = (body) => mutate('/api/leads', body);
export const patchLead = (id, body) => mutate(`/api/leads/${id}`, body, 'PATCH');
export const deleteLead = (id) => mutate(`/api/leads/${id}`, null, 'DELETE');

export const saveSettings = (body) => mutate('/api/settings', body);
export const createInvite = (body) => mutate('/api/invites', body);
export const getInvite = (token) => call(`/api/invites/${token}`);
export const acceptInvite = (token, password) => mutate('/api/invite/accept', { token, password });
export const changePassword = (current, next) => call('/api/password', { method: 'POST', body: { current, next } });
export const wipeDemo = () => mutate('/api/settings/wipe-demo', {});

/* -------------------------------- helpers -------------------------------- */

export const personById = (id) => data.people.find((p) => p.id === id);
export const deptById = (id) => data.departments.find((d) => d.id === id);
export const taskById = (id) => data.tasks.find((t) => t.id === id);
export const leadById = (id) => data.leads.find((l) => l.id === id);
export const tasksOf = (personId) => data.tasks.filter((t) => t.ownerId === personId);
export const tasksInDept = (deptId) => data.tasks.filter((t) => t.deptId === deptId);
export const peopleInDept = (deptId) => data.people.filter((p) => p.deptId === deptId);
export const isOpen = (t) => t.state !== 'done';

/** Can the signed-in user move this task? Mirrors the server rules. */
export function canEditTask(t) {
  const u = data.user;
  if (!u || !t) return false;
  if (u.role === 'owner') return true;
  if (u.role === 'member') return t.deptId === u.deptId || t.ownerId === u.personId;
  return false;
}

export function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function dueInfo(t) {
  const due = new Date(t.due);
  due.setHours(0, 0, 0, 0);
  const diff = Math.round((due.getTime() - startOfToday()) / day);
  if (t.state === 'done') return { label: 'خلصت', tone: 'done', diff };
  if (diff < 0) return { label: `متأخرة ${Math.abs(diff)} يوم`, tone: 'overdue', diff };
  if (diff === 0) return { label: 'النهاردة', tone: 'today', diff };
  if (diff === 1) return { label: 'بكرة', tone: 'soon', diff };
  return { label: `بعد ${diff} يوم`, tone: 'later', diff };
}

export const fmtDate = (isoStr) => {
  if (!isoStr) return '—';
  const d = new Date(isoStr);
  return d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' });
};

export function fmtAgo(isoStr) {
  if (!isoStr) return '—';
  const diff = Date.now() - new Date(isoStr).getTime();
  const m = Math.round(diff / 60000);
  if (m < 1) return 'دلوقتي';
  if (m < 60) return `قبل ${m} دقيقة`;
  const h = Math.round(m / 60);
  if (h < 24) return `قبل ${h} ساعة`;
  const dd = Math.round(h / 24);
  return `قبل ${dd} يوم`;
}

export const initials = (name = '') => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('');

export function summary() {
  const open = data.tasks.filter(isOpen);
  const late = open.filter((t) => dueInfo(t).diff < 0);
  const today = open.filter((t) => dueInfo(t).diff === 0);
  const owner = open.filter((t) => t.needsOwner);
  return { open, late, today, owner };
}
