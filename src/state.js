// Demo data + tiny store with localStorage persistence.
export const STATES = [
  { id: 'new', label: 'جديدة', color: '#60a5fa' },
  { id: 'doing', label: 'قيد التنفيذ', color: '#f59e0b' },
  { id: 'review', label: 'بانتظار المراجعة', color: '#a78bfa' },
  { id: 'done', label: 'مكتملة', color: '#34d399' },
];

export const stateLabel = (id) => (STATES.find((s) => s.id === id) || STATES[0]).label;
export const stateColor = (id) => (STATES.find((s) => s.id === id) || STATES[0]).color;

const KEY = 'km-virtual-office-v1';
let counter = 0;
export const uid = (p = 'id') => `${p}-${Date.now().toString(36)}-${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const day = 86400000;
const iso = (offsetDays) => {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  return new Date(d.getTime() + offsetDays * day).toISOString();
};
const minsAgo = (m) => new Date(Date.now() - m * 60000).toISOString();

function makeDemo() {
  const departments = [
    { id: 'mgmt', name: 'الإدارة', color: '#8b5cf6', desc: 'القرارات، التسعير، ومتابعة كل المشاريع', demo: true },
    { id: 'ops', name: 'التشغيل', color: '#22d3ee', desc: 'تنظيم الشغل والمواعيد والتسليم', demo: true },
    { id: 'prod', name: 'الإنتاج', color: '#f59e0b', desc: 'تطوير ومواقع وتصميم', demo: true },
    { id: 'sales', name: 'التسويق والمبيعات', color: '#34d399', desc: 'العروض، العملاء الجدد، والمحتوى', demo: true },
    { id: 'support', name: 'خدمة العملاء', color: '#f472b6', desc: 'الرد على العملاء ومتابعة الطلبات', demo: true },
  ];

  const people = [
    {
      id: 'p-owner', name: 'كريم (أنت)', role: 'المالك والمدير العام', deptId: 'mgmt',
      responsibilities: ['قرارات المشاريع', 'التسعير والعروض', 'اعتماد التسليم'],
      lastUpdate: 'بيراجع عرض سعر لمشروع جديد',
      updatedAt: minsAgo(35), owner: true, demo: true, color: '#8b5cf6',
    },
    {
      id: 'p-mona', name: 'منى عبد الرحمن', role: 'مديرة التشغيل', deptId: 'ops',
      responsibilities: ['جدول التسليم', 'متابعة المهام المتأخرة', 'تنسيق بين الأقسام'],
      lastUpdate: 'رتّبت مواعيد تسليم الأسبوع', updatedAt: minsAgo(120), demo: true, color: '#22d3ee',
    },
    {
      id: 'p-ahmed', name: 'أحمد سامي', role: 'قائد الإنتاج (تطوير)', deptId: 'prod',
      responsibilities: ['تطوير المواقع', 'مراجعة الكود', 'النشر على السيرفر'],
      lastUpdate: 'خلّص صفحة الهبوط وبيراجع الريسبونس', updatedAt: minsAgo(25), demo: true, color: '#f59e0b',
    },
    {
      id: 'p-sara', name: 'سارة خالد', role: 'مصممة UI/UX', deptId: 'prod',
      responsibilities: ['تصميم الواجهات', 'هوية بصرية', 'مراجعة التصاميم مع العميل'],
      lastUpdate: 'بترسم تصميم مقر الشركة 3D', updatedAt: minsAgo(12), demo: true, color: '#fb923c',
    },
    {
      id: 'p-youssef', name: 'يوسف حسن', role: 'مسؤول تسويق ومبيعات', deptId: 'sales',
      responsibilities: ['عروض الأسعار', 'متابعة العملاء المحتملين', 'محتوى السوشيال'],
      lastUpdate: 'بعته ٣ عروض أسعار امبارح', updatedAt: minsAgo(210), demo: true, color: '#34d399',
    },
    {
      id: 'p-nada', name: 'ندى فؤاد', role: 'خدمة العملاء', deptId: 'support',
      responsibilities: ['الرد على العملاء', 'متابعة الطلبات', 'تجميع الملاحظات'],
      lastUpdate: 'قافلة تكتين مفتوحين مع عميل', updatedAt: minsAgo(65), demo: true, color: '#f472b6',
    },
  ];

  const t = (title, state, ownerId, deptId, due, priority, extra = {}) => ({
    id: uid('t'), title, state, ownerId, deptId, due, priority,
    desc: extra.desc || '', needsOwner: !!extra.needsOwner, demo: true,
    updatedAt: minsAgo(extra.mins || 60), createdAt: minsAgo(600),
  });

  const tasks = [
    t('تسليم صفحة هبوط عميل المطعم', 'review', 'p-ahmed', 'prod', iso(0), 'عالي', { desc: 'الصفحة جاهزة ومحتاجة مراجعة أخيرة قبل التسليم.' }),
    t('عرض سعر مشروع المتجر الجديد', 'review', 'p-owner', 'mgmt', iso(0), 'عالي', { needsOwner: true, desc: 'محتاج قرارك في السعر النهائي.' }),
    t('تصميم مقر الشركة الافتراضي 3D', 'doing', 'p-sara', 'prod', iso(1), 'عالي', { desc: 'نسخة التصميم اللي بتشوفها دلوقتي.' }),
    t('جدول تسليم المشاريع لشهر ديسمبر', 'doing', 'p-mona', 'ops', iso(1), 'متوسط'),
    t('متابعة ٣ عملاء محتملين', 'doing', 'p-youssef', 'sales', iso(0), 'متوسط'),
    t('الرد على تكت دعم متأخر', 'new', 'p-nada', 'support', iso(-1), 'عالي', { desc: 'عميل مستني رد من امبارح.' }),
    t('مراجعة فاتورة السيرفر الشهري', 'new', 'p-mona', 'ops', iso(-2), 'متوسط'),
    t('كتابة محتوى ٣ بوستات', 'new', 'p-youssef', 'sales', iso(2), 'منخفض'),
    t('تحديث بيانات العملاء في الشيت', 'new', 'p-nada', 'support', iso(3), 'منخفض'),
    t('قرار: نجدد عقد الاستضافة ولا ننقل؟', 'new', 'p-owner', 'mgmt', iso(0), 'عالي', { needsOwner: true, desc: 'محتاج قرارك قبل نهاية الأسبوع.' }),
    t('تسليم هوية بصرية لعميل جديد', 'done', 'p-sara', 'prod', iso(-3), 'متوسط'),
    t('نشر ٥ فيديوهات تيك توك', 'done', 'p-youssef', 'sales', iso(-1), 'متوسط'),
    t('إصلاح مشكلة في تسجيل الدخول', 'done', 'p-ahmed', 'prod', iso(-2), 'عالي'),
    t('تسليم تقرير الشهر للعميل', 'review', 'p-mona', 'ops', iso(2), 'متوسط'),
  ];

  return {
    company: { name: 'K&M Digital', tagline: 'المقر الافتراضي' },
    departments,
    people,
    tasks,
    updatedAt: Date.now(),
    version: 1,
  };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return makeDemo();
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.people) || !Array.isArray(parsed.tasks)) return makeDemo();
    return parsed;
  } catch {
    return makeDemo();
  }
}

let data = load();
const subs = new Set();

export function getData() { return data; }
export function subscribe(fn) { subs.add(fn); return () => subs.delete(fn); }
function emit() { subs.forEach((fn) => { try { fn(data); } catch (e) { console.error(e); } }); }

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* storage full or blocked */ }
}

export function update(fn) {
  fn(data);
  data.updatedAt = Date.now();
  save();
  emit();
}

export function resetDemo() {
  data = makeDemo();
  save();
  emit();
}

/* ---------- helpers ---------- */
export const personById = (id) => data.people.find((p) => p.id === id);
export const deptById = (id) => data.departments.find((d) => d.id === id);
export const taskById = (id) => data.tasks.find((t) => t.id === id);
export const tasksOf = (personId) => data.tasks.filter((t) => t.ownerId === personId);
export const tasksInDept = (deptId) => data.tasks.filter((t) => t.deptId === deptId);
export const peopleInDept = (deptId) => data.people.filter((p) => p.deptId === deptId);

export const isOpen = (t) => t.state !== 'done';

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
