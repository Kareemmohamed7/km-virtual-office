import * as S from './state.js';

const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let panelEl;
let backdropEl;
let view2dEl;
let toastEl;
let ctx = {};
let open = null; // {kind, id}
let boardFilter = 'all';
let currentTaskDraft = null;

export function initUI(options) {
  ctx = options;
  panelEl = document.getElementById('panel');
  backdropEl = document.getElementById('backdrop');
  view2dEl = document.getElementById('view2d');
  toastEl = document.getElementById('toast');

  panelEl.addEventListener('click', onClick);
  panelEl.addEventListener('submit', onSubmit);
  panelEl.addEventListener('input', onInput);
  backdropEl.addEventListener('click', closePanel);
  view2dEl.addEventListener('click', onClick);

  S.subscribe(() => {
    if (open) renderPanel();
    if (!view2dEl.hidden) render2D();
  });
}

export function isOpen() { return !!open; }
export function currentKind() { return open ? open.kind : null; }

export function openPanel(kind, id = null) {
  if (kind === 'home') { closePanel(); return; }
  open = { kind, id };
  panelEl.hidden = false;
  backdropEl.hidden = false;
  panelEl.classList.toggle('wide', kind === 'board');
  renderPanel();
  setNav(kind);
}

export function closePanel() {
  open = null;
  panelEl.classList.remove('wide');
  panelEl.hidden = true;
  backdropEl.hidden = true;
  setNav('home');
}

function setNav(kind) {
  document.querySelectorAll('.nav button').forEach((b) => {
    b.classList.toggle('active', b.dataset.nav === (kind || 'home'));
  });
}

export function toast(msg, ms = 2200) {
  if (!toastEl) return;
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { toastEl.hidden = true; }, ms);
}

/* ---------- shared bits ---------- */
const deptColor = (id) => (S.deptById(id) || {}).color || '#22d3ee';

function taskRow(t) {
  const owner = S.personById(t.ownerId);
  const d = S.dueInfo(t);
  return `<button class="row" data-act="task:open" data-id="${t.id}">
    <span class="dot" style="background:${S.stateColor(t.state)}"></span>
    <span class="grow">
      <span class="title">${esc(t.title)}</span>
      <span class="meta">
        <span class="pill ${t.state}">${S.stateLabel(t.state)}</span>
        <span>${owner ? esc(owner.name.split(' ')[0]) : 'بدون مسؤول'}</span>
        <span class="${d.tone === 'overdue' ? 'pill overdue' : ''}">${d.label}</span>
        ${t.needsOwner ? '<span class="pill owner">قرارك</span>' : ''}
      </span>
    </span>
  </button>`;
}

function personRow(p) {
  const dept = S.deptById(p.deptId);
  const openCount = S.tasksOf(p.id).filter(S.isOpen).length;
  return `<button class="row" data-act="person:open" data-id="${p.id}">
    <span class="dot" style="background:${dept ? dept.color : '#22d3ee'}"></span>
    <span class="grow">
      <span class="title">${esc(p.name)}${p.owner ? ' <span class="pill owner">المالك</span>' : ''}</span>
      <span class="meta"><span>${esc(p.role)}</span><span>${dept ? esc(dept.name) : ''}</span><span>${openCount} مهمة مفتوحة</span></span>
    </span>
  </button>`;
}

function head(title, sub, extra = '') {
  return `<div class="panel-head">
    <div class="titles"><h2>${title}</h2>${sub ? `<div class="sub">${sub}</div>` : ''}</div>
    ${extra}
    <button class="close" data-act="close" aria-label="إغلاق">✕</button>
  </div>`;
}

function optionList(items, selected, valueKey = 'id', labelKey = 'name') {
  return items.map((i) => `<option value="${i[valueKey]}" ${i[valueKey] === selected ? 'selected' : ''}>${esc(i[labelKey])}</option>`).join('');
}

const toDateInput = (isoStr) => {
  const d = new Date(isoStr);
  const m = `${d.getMonth() + 1}`.padStart(2, '0');
  const day = `${d.getDate()}`.padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
};

/* ---------- panels ---------- */
function renderPanel() {
  if (!open) return;
  const html = build(open.kind, open.id);
  panelEl.innerHTML = html;
  if (open.kind === 'board') wireBoard(panelEl);
  if (open.kind === 'settings') wireSettings();
}

function build(kind, id) {
  switch (kind) {
    case 'person': return personPanel(id);
    case 'dept': return deptPanel(id);
    case 'board': return boardPanel();
    case 'today': return todayPanel();
    case 'map': return mapPanel();
    case 'settings': return settingsPanel();
    case 'task': return taskPanel(id);
    case 'personEdit': return personEditPanel(id);
    case 'deptEdit': return deptEditPanel(id);
    case 'meeting': return meetingPanel();
    default: return head('المقر', '', '');
  }
}

function personPanel(id) {
  const p = S.personById(id);
  if (!p) return head('مش موجود', 'الشخص ده اتمسح', '');
  const dept = S.deptById(p.deptId);
  const tasks = S.tasksOf(id);
  const openTasks = tasks.filter(S.isOpen);
  const doneTasks = tasks.filter((t) => t.state === 'done');
  return `${head(esc(p.name), `${esc(p.role)}${dept ? ' · ' + esc(dept.name) : ''}`,
    `<div class="avatar-badge" style="background:${dept ? dept.color : '#22d3ee'}">${esc(S.initials(p.name))}</div>`)}
    <div class="panel-body">
      <div class="section">
        <h3>المسؤوليات</h3>
        <div class="chips">${(p.responsibilities || []).map((r) => `<span class="chip">${esc(r)}</span>`).join('') || '<span class="chip">مفيش مسؤوليات مسجلة</span>'}</div>
      </div>
      <div class="section">
        <h3>المهام الحالية <span class="count">${openTasks.length}</span></h3>
        ${openTasks.length ? openTasks.map(taskRow).join('') : '<div class="empty">مفيش مهام مفتوحة عليه دلوقتي</div>'}
      </div>
      ${doneTasks.length ? `<div class="section"><h3>خلصها <span class="count">${doneTasks.length}</span></h3>${doneTasks.slice(0, 3).map(taskRow).join('')}</div>` : ''}
      <div class="section">
        <h3>آخر تحديث</h3>
        <div class="row static">
          <div class="grow">
            <div class="title">${esc(p.lastUpdate || 'مفيش تحديث مسجل')}</div>
            <div class="meta"><span>${S.fmtAgo(p.updatedAt)}</span>${p.demo ? '<span class="pill demo">بيانات تجريبية</span>' : ''}</div>
          </div>
        </div>
      </div>
    </div>
    <div class="panel-foot">
      <button class="primary" data-act="person:focus" data-id="${p.id}">روح له في المقر</button>
      <button class="ghost" data-act="task:new" data-dept="${p.deptId}" data-owner="${p.id}">إضافة مهمة</button>
      <button class="ghost" data-act="person:edit" data-id="${p.id}">تعديل</button>
    </div>`;
}

function deptPanel(id) {
  const d = S.deptById(id);
  if (!d) return head('مش موجود', '', '');
  const people = S.peopleInDept(id);
  const tasks = S.tasksInDept(id);
  const openT = tasks.filter(S.isOpen);
  const byState = S.STATES.map((st) => ({ st, items: tasks.filter((t) => t.state === st.id) }));
  return `${head(esc(d.name), esc(d.desc || 'قسم'), `<div class="avatar-badge" style="background:${d.color}">${esc(d.name.slice(0, 2))}</div>`)}
    <div class="panel-body">
      <div class="section">
        <h3>الفريق <span class="count">${people.length}</span></h3>
        ${people.length ? people.map(personRow).join('') : '<div class="empty">مفيش حد في القسم ده</div>'}
      </div>
      <div class="section">
        <h3>شغل القسم <span class="count">${openT.length} مفتوحة</span></h3>
        ${byState.filter((g) => g.items.length).map((g) => `
          <div style="margin-bottom:12px">
            <div class="meta" style="font-size:11.5px;color:${g.st.color};font-weight:700;margin-bottom:6px">${g.st.label} · ${g.items.length}</div>
            ${g.items.map(taskRow).join('')}
          </div>`).join('') || '<div class="empty">مفيش مهام على القسم ده</div>'}
      </div>
    </div>
    <div class="panel-foot">
      <button class="primary" data-act="task:new" data-dept="${d.id}">إضافة مهمة</button>
      <button class="ghost" data-act="board:open" data-filter="${d.id}">لوحة القسم</button>
      <button class="ghost" data-act="dept:edit" data-id="${d.id}">تعديل القسم</button>
    </div>`;
}

function boardPanel() {
  const data = S.getData();
  const tasks = data.tasks.filter((t) => boardFilter === 'all' || t.deptId === boardFilter);
  const filters = `<div class="chips" style="margin-bottom:12px">
    <button class="chip ${boardFilter === 'all' ? 'on' : ''}" data-act="board:filter" data-filter="all" style="cursor:pointer">كل الأقسام</button>
    ${data.departments.map((d) => `<button class="chip ${boardFilter === d.id ? 'on' : ''}" data-act="board:filter" data-filter="${d.id}" style="cursor:pointer;border-color:${boardFilter === d.id ? d.color : ''}">${esc(d.name)}</button>`).join('')}
  </div>`;
  const cols = S.STATES.map((st) => {
    const items = tasks.filter((t) => t.state === st.id);
    return `<div class="col" data-state="${st.id}">
      <div class="col-head"><span class="bar" style="background:${st.color}"></span>${st.label}<span class="n">${items.length}</span></div>
      ${items.map((t) => {
        const owner = S.personById(t.ownerId);
        const d = S.dueInfo(t);
        return `<div class="task" draggable="true" data-id="${t.id}" data-act="task:open">
          <div class="t-title">${esc(t.title)}</div>
          <div class="t-meta">
            ${owner ? `<span class="who"><i style="background:${deptColor(owner.deptId)}">${esc(S.initials(owner.name))}</i>${esc(owner.name.split(' ')[0])}</span>` : ''}
            ${t.needsOwner ? '<span class="pill owner">قرارك</span>' : ''}
            <span class="due ${d.tone === 'overdue' ? 'pill overdue' : ''}">${d.label}</span>
          </div>
        </div>`;
      }).join('')}
      <button class="ghost" style="width:100%;font-size:11.5px;padding:6px" data-act="task:new" data-dept="${boardFilter === 'all' ? (S.getData().departments[0] || {}).id : boardFilter}" data-state="${st.id}">＋ مهمة</button>
    </div>`;
  }).join('');

  return `${head('لوحة المهام', `${tasks.length} مهمة${boardFilter === 'all' ? '' : ' في ' + esc((S.deptById(boardFilter) || {}).name || '')}`, '')}
    <div class="panel-body">
      ${filters}
      <div class="board-hint">اسحب الكارت من عمود لعمود (على الموبايل: دوس على المهمة وغيّر الحالة من جوه).</div>
      <div class="board">${cols}</div>
    </div>
    <div class="panel-foot">
      <button class="primary" data-act="task:new" data-dept="${boardFilter === 'all' ? (S.getData().departments[0] || {}).id : boardFilter}">＋ مهمة جديدة</button>
      <button class="ghost" data-act="today:open">لوحة اليوم</button>
    </div>`;
}

function todayPanel() {
  const s = S.summary();
  const block = (title, cls, items, emptyText) => `
    <div class="today-card ${cls}">
      <h3>${title} <span class="badge">${items.length}</span></h3>
      ${items.length ? items.map(taskRow).join('') : `<div class="empty">${emptyText}</div>`}
    </div>`;
  return `${head('لوحة اليوم', new Date().toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' }), '')}
    <div class="panel-body">
      <div class="today-grid">
        ${block('متأخر عن ميعاده', 'late', s.late, 'مفيش حاجة متأخرة. تمام.')}
        ${block('مطلوب النهاردة', 'today', s.today, 'مفيش حاجة مستحقة النهاردة')}
        ${block('مستني قرارك', 'owner', s.owner, 'مفيش حاجة مستنية قرارك')}
      </div>
    </div>
    <div class="panel-foot">
      <button class="primary" data-act="board:open">افتح لوحة المهام</button>
    </div>`;
}

function mapPanel() {
  const data = S.getData();
  const cells = data.departments.map((d) => {
    const people = S.peopleInDept(d.id);
    const openT = S.tasksInDept(d.id).filter(S.isOpen).length;
    return `<button class="map-cell" data-act="goto:dept" data-id="${d.id}" style="--c:${d.color}">
      <div>
        <div class="m-name">${esc(d.name)}</div>
        <div class="m-sub">${people.length} أشخاص · ${openT} مهمة مفتوحة</div>
      </div>
      <div class="people">${people.map((p) => `<i style="background:${d.color}">${esc(S.initials(p.name))}</i>`).join('')}</div>
    </button>`;
  }).join('');

  return `${head('الخريطة والتنقل السريع', 'دوس على أي مكان عشان تروح له', '')}
    <div class="panel-body">
      <div class="section">
        <h3>الأقسام</h3>
        <div class="map-grid">${cells}</div>
      </div>
      <div class="section">
        <h3>أماكن تانية</h3>
        <button class="row" data-act="goto:board"><span class="dot" style="background:#22d3ee"></span><span class="grow"><span class="title">لوحة المهام على الحيطة</span><span class="meta"><span>افتح اللوحة كاملة</span></span></span></button>
        <button class="row" data-act="goto:reception"><span class="dot" style="background:#8b5cf6"></span><span class="grow"><span class="title">الاستقبال</span><span class="meta"><span>مدخل المقر</span></span></span></button>
        <button class="row" data-act="goto:meeting"><span class="dot" style="background:#f59e0b"></span><span class="grow"><span class="title">غرفة الاجتماعات</span><span class="meta"><span>مساحة اجتماعات الفريق</span></span></span></button>
      </div>
      <div class="section">
        <h3>الأشخاص <span class="count">${data.people.length}</span></h3>
        ${data.people.map((p) => {
          const d = S.deptById(p.deptId);
          return `<button class="row" data-act="goto:person" data-id="${p.id}">
            <span class="dot" style="background:${d ? d.color : '#22d3ee'}"></span>
            <span class="grow"><span class="title">${esc(p.name)}</span><span class="meta"><span>${esc(p.role)}</span></span></span>
          </button>`;
        }).join('')}
      </div>
    </div>`;
}

function settingsPanel() {
  const data = S.getData();
  return `${head('الإعدادات', 'الفريق والأقسام والبيانات', '')}
    <div class="panel-body">
      <div class="section">
        <h3>الأشخاص <span class="count">${data.people.length}</span></h3>
        ${data.people.map((p) => {
          const d = S.deptById(p.deptId);
          return `<div class="row static">
            <span class="dot" style="background:${d ? d.color : '#22d3ee'}"></span>
            <span class="grow"><span class="title">${esc(p.name)}</span><span class="meta"><span>${esc(p.role)}</span><span>${d ? esc(d.name) : ''}</span></span></span>
            <button class="ghost" style="padding:5px 10px;font-size:11.5px" data-act="person:edit" data-id="${p.id}">تعديل</button>
          </div>`;
        }).join('')}
        <button class="ghost" style="width:100%;margin-top:6px" data-act="person:new">＋ إضافة شخص</button>
      </div>
      <div class="section">
        <h3>الأقسام <span class="count">${data.departments.length}</span></h3>
        ${data.departments.map((d) => `<div class="row static">
          <span class="dot" style="background:${d.color}"></span>
          <span class="grow"><span class="title">${esc(d.name)}</span><span class="meta"><span>${esc(d.desc || '')}</span></span></span>
          <button class="ghost" style="padding:5px 10px;font-size:11.5px" data-act="dept:edit" data-id="${d.id}">تعديل</button>
        </div>`).join('')}
        <button class="ghost" style="width:100%;margin-top:6px" data-act="dept:new">＋ إضافة قسم</button>
      </div>
      <div class="section">
        <h3>البيانات التجريبية</h3>
        <p style="font-size:12.5px;color:var(--muted);line-height:1.8;margin:0 0 10px">
          كل الأسماء والأقسام والمهام اللي في المقر ده تجريبية. تقدر تعدّلها زي ما تحب، أو تمسحها وتبدأ بفريقك الحقيقي.
        </p>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="ghost" data-act="data:demo">رجّع البيانات التجريبية</button>
          <button class="ghost danger" data-act="data:clear">امسح كل البيانات</button>
        </div>
      </div>
      <div class="section">
        <h3>عن النسخة</h3>
        <p style="font-size:12.5px;color:var(--muted);line-height:1.8;margin:0">
          دي نسخة تصميم أولية للمقر الافتراضي. البيانات بتتحفظ على الجهاز ده بس (مفيش سيرفر لسه).
        </p>
      </div>
    </div>`;
}

function meetingPanel() {
  return `${head('غرفة الاجتماعات', 'مساحة اجتماعات الفريق', '')}
    <div class="panel-body">
      <div class="empty" style="text-align:start;line-height:1.9">
        الغرفة موجودة في التصميم كمساحة، لكن جدولة الاجتماعات نفسها <b>لسه مش مبنية</b>.
        <br>في النسخة الكاملة: هتعمل اجتماع، تحدد مين فيه، وكل واحد يشوفه في ملفه.
      </div>
      <div class="section" style="margin-top:16px">
        <h3>اللي شغال دلوقتي</h3>
        <div class="chips"><span class="chip">الدخول والحركة في المقر</span><span class="chip">ملفات الأشخاص</span><span class="chip">لوحة المهام</span><span class="chip">لوحة اليوم</span></div>
      </div>
    </div>
    <div class="panel-foot"><button class="primary" data-act="board:open">لوحة المهام</button></div>`;
}

function taskPanel(id) {
  const t = S.taskById(id);
  const data = S.getData();
  const isNew = !t;
  const task = t || {
    id: '', title: '', desc: '', ownerId: (currentTaskDraft && currentTaskDraft.owner) || (data.people[0] || {}).id,
    deptId: (currentTaskDraft && currentTaskDraft.dept) || (data.departments[0] || {}).id,
    state: (currentTaskDraft && currentTaskDraft.state) || 'new',
    due: new Date().toISOString(), priority: 'متوسط', needsOwner: false,
  };
  return `${head(isNew ? 'مهمة جديدة' : 'تعديل المهمة', isNew ? 'املأ التفاصيل واحفظ' : esc(task.title), '')}
    <div class="panel-body">
      <form data-form="task" data-id="${task.id}">
        <div class="field"><label>عنوان المهمة</label><input name="title" value="${esc(task.title)}" required placeholder="مثال: تسليم صفحة الهبوط" /></div>
        <div class="field"><label>تفاصيل</label><textarea name="desc" placeholder="إيه المطلوب بالظبط">${esc(task.desc || '')}</textarea></div>
        <div class="field-row">
          <div class="field"><label>المسؤول</label><select name="ownerId">${optionList(data.people, task.ownerId)}</select></div>
          <div class="field"><label>القسم</label><select name="deptId">${optionList(data.departments, task.deptId)}</select></div>
        </div>
        <div class="field-row">
          <div class="field"><label>تاريخ التسليم</label><input type="date" name="due" value="${toDateInput(task.due)}" /></div>
          <div class="field"><label>الأولوية</label><select name="priority">
            ${['عالي', 'متوسط', 'منخفض'].map((p) => `<option ${task.priority === p ? 'selected' : ''}>${p}</option>`).join('')}
          </select></div>
        </div>
        <div class="field"><label>الحالة</label>
          <input type="hidden" name="state" value="${task.state}" />
          <div class="state-picker">
            ${S.STATES.map((st) => `<button type="button" class="${task.state === st.id ? 'on' : ''}" data-act="task:state" data-state="${st.id}" style="color:${st.color}"><span class="dot" style="background:${st.color}"></span>${st.label}</button>`).join('')}
          </div>
        </div>
        <div class="field"><label style="display:flex;align-items:center;gap:8px;color:var(--gold)">
          <input type="checkbox" name="needsOwner" style="width:auto" ${task.needsOwner ? 'checked' : ''} /> محتاجة قرار المالك
        </label></div>
        <div style="display:flex;gap:8px;margin-top:16px;flex-wrap:wrap">
          <button class="primary" type="submit">حفظ</button>
          ${!isNew ? '<button class="ghost danger" type="button" data-act="task:delete" data-id="' + task.id + '">حذف المهمة</button>' : ''}
          ${!isNew ? '<button class="ghost" type="button" data-act="person:open" data-id="' + task.ownerId + '">ملف المسؤول</button>' : ''}
        </div>
      </form>
    </div>`;
}

function personEditPanel(id) {
  const p = id ? S.personById(id) : null;
  const data = S.getData();
  const person = p || { id: '', name: '', role: '', deptId: (data.departments[0] || {}).id, responsibilities: [], lastUpdate: '' };
  return `${head(p ? 'تعديل شخص' : 'شخص جديد', p ? esc(p.name) : 'ضيف حد للفريق', '')}
    <div class="panel-body">
      <form data-form="person" data-id="${person.id}">
        <div class="field"><label>الاسم</label><input name="name" value="${esc(person.name)}" required placeholder="اسم الشخص" /></div>
        <div class="field"><label>المسمى</label><input name="role" value="${esc(person.role)}" placeholder="مثال: مدير التشغيل" /></div>
        <div class="field"><label>القسم</label><select name="deptId">${optionList(data.departments, person.deptId)}</select></div>
        <div class="field"><label>المسؤوليات (بفاصلة بين كل واحدة)</label><input name="responsibilities" value="${esc((person.responsibilities || []).join('، '))}" placeholder="متابعة التسليم، مراجعة الكود" /></div>
        <div class="field"><label>آخر تحديث</label><input name="lastUpdate" value="${esc(person.lastUpdate || '')}" placeholder="بيشتغل على إيه دلوقتي" /></div>
        <div style="display:flex;gap:8px;margin-top:16px;flex-wrap:wrap">
          <button class="primary" type="submit">حفظ</button>
          ${p ? `<button class="ghost danger" type="button" data-act="person:delete" data-id="${p.id}">حذف</button>` : ''}
        </div>
      </form>
    </div>`;
}

function deptEditPanel(id) {
  const d = id ? S.deptById(id) : null;
  const dept = d || { id: '', name: '', color: '#22d3ee', desc: '' };
  return `${head(d ? 'تعديل قسم' : 'قسم جديد', d ? esc(d.name) : 'ضيف قسم للمقر', '')}
    <div class="panel-body">
      <form data-form="dept" data-id="${dept.id}">
        <div class="field"><label>اسم القسم</label><input name="name" value="${esc(dept.name)}" required /></div>
        <div class="field"><label>وصف قصير</label><input name="desc" value="${esc(dept.desc || '')}" /></div>
        <div class="field"><label>اللون</label><input type="color" name="color" value="${dept.color}" style="height:44px;padding:4px" /></div>
        <div style="display:flex;gap:8px;margin-top:16px;flex-wrap:wrap">
          <button class="primary" type="submit">حفظ</button>
          ${d ? `<button class="ghost danger" type="button" data-act="dept:delete" data-id="${d.id}">حذف</button>` : ''}
        </div>
      </form>
    </div>`;
}

/* ---------- board drag & drop ---------- */
function wireBoard(root) {
  root.querySelectorAll('.task').forEach((el) => {
    el.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('text/plain', el.dataset.id);
      el.classList.add('dragging');
    });
    el.addEventListener('dragend', () => el.classList.remove('dragging'));
  });
  root.querySelectorAll('.col').forEach((col) => {
    col.addEventListener('dragover', (e) => { e.preventDefault(); col.classList.add('drag-over'); });
    col.addEventListener('dragleave', () => col.classList.remove('drag-over'));
    col.addEventListener('drop', (e) => {
      e.preventDefault();
      col.classList.remove('drag-over');
      const id = e.dataTransfer.getData('text/plain');
      if (!id) return;
      S.update((d) => {
        const t = d.tasks.find((x) => x.id === id);
        if (t) { t.state = col.dataset.state; t.updatedAt = new Date().toISOString(); }
      });
      toast('المهمة اتنقلت لـ ' + S.stateLabel(col.dataset.state));
    });
  });
}

function wireSettings() {
  // nothing extra for now
}

/* ---------- events ---------- */
function onClick(e) {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const act = btn.dataset.act;
  const id = btn.dataset.id;

  if (act === 'close') { closePanel(); return; }
  if (act === 'person:open') { openPanel('person', id); return; }
  if (act === 'dept:open') { openPanel('dept', id); return; }
  if (act === 'board:open') { boardFilter = btn.dataset.filter || 'all'; openPanel('board'); return; }
  if (act === 'today:open') { openPanel('today'); return; }
  if (act === 'board:filter') { boardFilter = btn.dataset.filter; renderPanel(); return; }
  if (act === 'person:edit') { openPanel('personEdit', id); return; }
  if (act === 'person:new') { openPanel('personEdit', null); return; }
  if (act === 'dept:edit') { openPanel('deptEdit', id); return; }
  if (act === 'dept:new') { openPanel('deptEdit', null); return; }
  if (act === 'person:focus') { if (ctx.onFocusPerson) ctx.onFocusPerson(id); return; }
  if (act === 'goto:person') { if (ctx.onFocusPerson) ctx.onFocusPerson(id); openPanel('person', id); return; }
  if (act === 'goto:dept') { if (ctx.onGotoDept) ctx.onGotoDept(id); openPanel('dept', id); return; }
  if (act === 'goto:board') { if (ctx.onGotoBoard) ctx.onGotoBoard(); openPanel('board'); return; }
  if (act === 'goto:reception') { if (ctx.onGotoReception) ctx.onGotoReception(); closePanel(); return; }
  if (act === 'goto:meeting') { if (ctx.onGotoMeeting) ctx.onGotoMeeting(); openPanel('meeting'); return; }
  if (act === 'task:new') {
    currentTaskDraft = { dept: btn.dataset.dept, state: btn.dataset.state || 'new', owner: btn.dataset.owner };
    openPanel('task', null);
    return;
  }
  if (act === 'task:open') { openPanel('task', id); return; }
  if (act === 'task:state') {
    const form = btn.closest('form');
    const hidden = form.querySelector('input[name="state"]');
    hidden.value = btn.dataset.state;
    form.querySelectorAll('.state-picker button').forEach((b) => b.classList.toggle('on', b === btn));
    return;
  }
  if (act === 'task:delete') {
    if (!confirm('تحذف المهمة دي؟')) return;
    S.update((d) => { d.tasks = d.tasks.filter((t) => t.id !== id); });
    toast('المهمة اتحذفت');
    openPanel('board');
    return;
  }
  if (act === 'person:delete') {
    if (!confirm('تحذف الشخص ده؟ مهامه هتفضل موجودة بدون مسؤول.')) return;
    S.update((d) => {
      d.people = d.people.filter((p) => p.id !== id);
      d.tasks.forEach((t) => { if (t.ownerId === id) t.ownerId = ''; });
    });
    toast('الشخص اتحذف');
    openPanel('settings');
    return;
  }
  if (act === 'dept:delete') {
    if (!confirm('تحذف القسم ده؟')) return;
    S.update((d) => {
      d.departments = d.departments.filter((x) => x.id !== id);
      d.people.forEach((p) => { if (p.deptId === id) p.deptId = (d.departments[0] || {}).id || ''; });
      d.tasks = d.tasks.filter((t) => t.deptId !== id);
    });
    toast('القسم اتحذف');
    openPanel('settings');
    return;
  }
  if (act === 'data:demo') {
    if (!confirm('هترجّع البيانات التجريبية وتلغي أي تعديلات عملتها. تكمل؟')) return;
    S.resetDemo();
    toast('رجعت البيانات التجريبية');
    return;
  }
  if (act === 'data:clear') {
    if (!confirm('هتمسح كل الأشخاص والأقسام والمهام. تكمل؟')) return;
    S.update((d) => { d.people = []; d.tasks = []; });
    toast('اتمسحت البيانات. ضيف فريقك من «إضافة شخص».');
    openPanel('settings');
  }
}

function onSubmit(e) {
  const form = e.target.closest('form[data-form]');
  if (!form) return;
  e.preventDefault();
  const fd = new FormData(form);
  const kind = form.dataset.form;
  const id = form.dataset.id;

  if (kind === 'task') {
    const title = String(fd.get('title') || '').trim();
    if (!title) return;
    const dueRaw = String(fd.get('due') || '');
    const due = dueRaw ? new Date(dueRaw + 'T12:00:00').toISOString() : new Date().toISOString();
    const payload = {
      title,
      desc: String(fd.get('desc') || '').trim(),
      ownerId: String(fd.get('ownerId') || ''),
      deptId: String(fd.get('deptId') || ''),
      state: String(fd.get('state') || 'new'),
      due,
      priority: String(fd.get('priority') || 'متوسط'),
      needsOwner: fd.get('needsOwner') === 'on',
      updatedAt: new Date().toISOString(),
    };
    S.update((d) => {
      if (id) {
        const t = d.tasks.find((x) => x.id === id);
        if (t) Object.assign(t, payload);
      } else {
        d.tasks.unshift({ id: S.uid('t'), createdAt: new Date().toISOString(), demo: false, ...payload });
      }
    });
    toast(id ? 'المهمة اتحدّثت' : 'المهمة اتضافت');
    openPanel('board');
    return;
  }

  if (kind === 'person') {
    const name = String(fd.get('name') || '').trim();
    if (!name) return;
    const responsibilities = String(fd.get('responsibilities') || '')
      .split(/[،,]/).map((s) => s.trim()).filter(Boolean);
    const payload = {
      name,
      role: String(fd.get('role') || '').trim(),
      deptId: String(fd.get('deptId') || ''),
      responsibilities,
      lastUpdate: String(fd.get('lastUpdate') || '').trim(),
      updatedAt: new Date().toISOString(),
    };
    S.update((d) => {
      if (id) {
        const p = d.people.find((x) => x.id === id);
        if (p) Object.assign(p, payload);
      } else {
        d.people.push({ id: S.uid('p'), color: '#22d3ee', demo: false, ...payload });
      }
    });
    toast(id ? 'بيانات الشخص اتحدّثت' : 'الشخص اتضاف للمقر');
    openPanel('settings');
    return;
  }

  if (kind === 'dept') {
    const name = String(fd.get('name') || '').trim();
    if (!name) return;
    const payload = { name, desc: String(fd.get('desc') || '').trim(), color: String(fd.get('color') || '#22d3ee') };
    S.update((d) => {
      if (id) {
        const x = d.departments.find((y) => y.id === id);
        if (x) Object.assign(x, payload);
      } else {
        d.departments.push({ id: S.uid('d'), demo: false, ...payload });
      }
    });
    toast('القسم اتحفظ');
    openPanel('settings');
  }
}

function onInput(e) {
  // keep form state reactive where needed (none currently)
  void e;
}

/* ---------- 2D view ---------- */
export function render2D() {
  const data = S.getData();
  const s = S.summary();
  const deptCards = data.departments.map((d) => {
    const people = S.peopleInDept(d.id);
    const tasks = S.tasksInDept(d.id).filter(S.isOpen);
    return `<button class="map-cell" data-act="goto:dept" data-id="${d.id}" style="--c:${d.color};min-height:92px">
      <div>
        <div class="m-name">${esc(d.name)}</div>
        <div class="m-sub">${people.length} أشخاص · ${tasks.length} مهمة مفتوحة</div>
      </div>
      <div class="people">${people.map((p) => `<i style="background:${d.color}">${esc(S.initials(p.name))}</i>`).join('')}</div>
    </button>`;
  }).join('');

  const col = (st) => {
    const items = data.tasks.filter((t) => t.state === st.id);
    return `<div class="col" data-state="${st.id}" style="min-height:auto">
      <div class="col-head"><span class="bar" style="background:${st.color}"></span>${st.label}<span class="n">${items.length}</span></div>
      ${items.slice(0, 6).map((t) => `<div class="task" data-act="task:open" data-id="${t.id}" style="cursor:pointer">
        <div class="t-title">${esc(t.title)}</div>
        <div class="t-meta"><span class="due">${S.dueInfo(t).label}</span></div>
      </div>`).join('')}
    </div>`;
  };

  view2dEl.innerHTML = `<div class="v2-wrap">
    <div class="v2-hero">
      <h2>K&amp;M Digital — عرض 2D</h2>
      <p>نفس الشغل بس من غير 3D، أخف وأسرع على الموبايل. دوس على أي قسم أو مهمة عشان تفتحها.</p>
      <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
        <button class="primary" data-act="board:open">لوحة المهام</button>
        <button class="ghost" data-act="today:open">لوحة اليوم (${s.late.length + s.today.length})</button>
        <button class="ghost" data-act="mode:3d">رجّع 3D</button>
      </div>
    </div>
    <div class="v2-cols">
      <div>
        <div class="v2-card">
          <h3>الأقسام <span class="count">${data.departments.length}</span></h3>
          <div class="map-grid">${deptCards}</div>
        </div>
        <div class="v2-card">
          <h3>لوحة المهام</h3>
          <div class="board">${S.STATES.map(col).join('')}</div>
        </div>
      </div>
      <div>
        <div class="v2-card">
          <h3 style="color:var(--danger)">متأخر <span class="count">${s.late.length}</span></h3>
          ${s.late.map(taskRow).join('') || '<div class="empty">مفيش حاجة متأخرة</div>'}
        </div>
        <div class="v2-card">
          <h3 style="color:var(--doing)">مطلوب النهاردة <span class="count">${s.today.length}</span></h3>
          ${s.today.map(taskRow).join('') || '<div class="empty">مفيش حاجة النهاردة</div>'}
        </div>
        <div class="v2-card">
          <h3 style="color:var(--gold)">مستني قرارك <span class="count">${s.owner.length}</span></h3>
          ${s.owner.map(taskRow).join('') || '<div class="empty">مفيش حاجة مستنية قرارك</div>'}
        </div>
        <div class="v2-card">
          <h3>الفريق <span class="count">${data.people.length}</span></h3>
          ${data.people.map(personRow).join('') || '<div class="empty">ضيف فريقك من الإعدادات</div>'}
        </div>
      </div>
    </div>
  </div>`;
}

export function show2D() { view2dEl.hidden = false; render2D(); }
export function hide2D() { view2dEl.hidden = true; }
