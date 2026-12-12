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
    case 'crm': return crmPanel();
    case 'lead': return leadPanel(id);
    case 'integrations': return integrationsPanel();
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
  const kindChip = `<span class="pill ${p.kind === 'real' ? 'live' : p.kind === 'ai' ? 'ai' : 'demo'}">${esc(S.kindLabel(p.kind))}</span>`;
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
            <div class="meta"><span>${S.fmtAgo(p.updatedAt)}</span>${kindChip}${p.kind === 'real' ? (p.hasLogin ? '<span class="pill live">يقدر يدخل بحسابه</span>' : '<span class="pill">من غير حساب دخول</span>') : ''}</div>
          </div>
        </div>
      </div>
    </div>
    ${inviteBlock(p)}
    <div class="panel-foot">
      <button class="primary" data-act="person:focus" data-id="${p.id}">روح له في المقر</button>
      ${S.can('createTask') ? `<button class="ghost" data-act="task:new" data-dept="${p.deptId}" data-owner="${p.id}">إضافة مهمة</button>` : ''}
      ${S.can('managePeople') ? `<button class="ghost" data-act="person:edit" data-id="${p.id}">تعديل</button>` : ''}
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
      ${S.can('createTask') ? `<button class="ghost" style="width:100%;font-size:11.5px;padding:6px" data-act="task:new" data-dept="${boardFilter === 'all' ? (S.getData().departments[0] || {}).id : boardFilter}" data-state="${st.id}">＋ مهمة</button>` : ''}
    </div>`;
  }).join('');

  return `${head('لوحة المهام', `${tasks.length} مهمة${boardFilter === 'all' ? '' : ' في ' + esc((S.deptById(boardFilter) || {}).name || '')}`, '')}
    <div class="panel-body">
      ${filters}
      <div class="board-hint">اسحب الكارت من عمود لعمود (على الموبايل: دوس على المهمة وغيّر الحالة من جوه).</div>
      <div class="board">${cols}</div>
    </div>
    <div class="panel-foot">
      ${S.can('createTask') ? `<button class="primary" data-act="task:new" data-dept="${boardFilter === 'all' ? (S.getData().departments[0] || {}).id : boardFilter}">＋ مهمة جديدة</button>` : ''}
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
      ${S.can('manageSettings') ? `<div class="section">
        <h3>بيانات الشركة</h3>
        <form data-form="settings">
          <div class="field-row">
            <div class="field"><label>الاسم</label><input name="companyName" value="${esc(data.company.name)}" /></div>
            <div class="field"><label>السطر التحتاني</label><input name="tagline" value="${esc(data.company.tagline || '')}" /></div>
          </div>
          <div class="field"><label style="display:flex;align-items:center;gap:8px"><input type="checkbox" name="crmEnabled" style="width:auto" ${data.settings.crmEnabled ? 'checked' : ''} /> فعّل قسم العملاء المحتملين (CRM)</label></div>
          <button class="ghost" type="submit">حفظ الإعدادات</button>
        </form>
      </div>` : ''}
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
        <p style="font-size:11.5px;color:var(--muted);margin:8px 0 0">الشخص اللي بتضيفه من هنا بيتسجل كـ«موظف بحساب». الشخصيات التجريبية مالهاش حساب دخول ومكتوب عليها كده.</p>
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
        <h3>باسورد الحساب</h3>
        <form data-form="password">
          <div class="field"><label>الباسورد الحالي</label><input name="current" type="password" autocomplete="current-password" required /></div>
          <div class="field-row">
            <div class="field"><label>الباسورد الجديد</label><input name="next" type="password" autocomplete="new-password" minlength="8" required /></div>
            <div class="field"><label>تأكيده</label><input name="confirm" type="password" autocomplete="new-password" minlength="8" required /></div>
          </div>
          <button class="ghost" type="submit">غيّر الباسورد</button>
        </form>
      </div>
      <div class="section">
        <h3>البيانات التجريبية</h3>
        <p style="font-size:12.5px;color:var(--muted);line-height:1.8;margin:0 0 10px">
          كل شخص/قسم/مهمة/عميل متسجل كـ«تجريبي» بيتشال من السيرفر مرة واحدة. الفريق الحقيقي والمهام اللي ضفتها بنفسك مش بيتأثروا.
        </p>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="ghost danger" data-act="data:wipe">امسح البيانات التجريبية</button>
        </div>
      </div>
      <div class="section">
        <h3>عن النسخة</h3>
        <p style="font-size:12.5px;color:var(--muted);line-height:1.8;margin:0">
          البيانات دلوقتي محفوظة على سيرفر، فأي جهاز تدخل منه بنفس الحساب هيشوف نفس الشغل. الحساب الحالي: ${esc((S.getUser() || {}).name || '')} — ${esc((S.getUser() || {}).role || '')}.
        </p>
        <button class="ghost" style="margin-top:10px" data-act="logout">تسجيل خروج</button>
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
  const viewer = S.getUser();
  if (t && viewer && viewer.role === 'client') return clientTaskPanel(t);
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
        ${S.can('manageSettings') ? `<div class="field-row">
          <div class="field"><label>المشروع (بيبان في بوابة العميل)</label><select name="projectId"><option value="">بدون مشروع</option>${optionList(data.projects, task.projectId)}</select></div>
          <div class="field"><label style="display:flex;align-items:center;gap:8px;color:var(--muted)"><input type="checkbox" name="clientVisible" style="width:auto" ${task.clientVisible ? 'checked' : ''} /> العميل يشوفها</label></div>
        </div>` : ''}
        <div style="display:flex;gap:8px;margin-top:16px;flex-wrap:wrap">
          <button class="primary" type="submit">حفظ</button>
          ${!isNew ? '<button class="ghost danger" type="button" data-act="task:delete" data-id="' + task.id + '">حذف المهمة</button>' : ''}
          ${!isNew ? '<button class="ghost" type="button" data-act="person:open" data-id="' + task.ownerId + '">ملف المسؤول</button>' : ''}
        </div>
      </form>
      ${!isNew ? handoffBlock(task, data) : ''}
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
      const moving = S.taskById(id);
      if (!S.canEditTask(moving)) { toast('مالكش صلاحية تحريك المهمة دي'); return; }
      S.patchTask(id, { state: col.dataset.state })
        .then(() => toast('المهمة اتنقلت لـ ' + S.stateLabel(col.dataset.state)))
        .catch((e) => toast(e.message || 'مش قادر أنقل المهمة'));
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
    S.deleteTask(id).then(() => { toast('المهمة اتحذفت'); openPanel('board'); })
      .catch((e) => toast(e.message || 'مش قادر أحذف المهمة'));
    return;
  }
  if (act === 'person:delete') {
    if (!confirm('تحذف الشخص ده؟ مهامه هتفضل موجودة بدون مسؤول.')) return;
    S.deletePerson(id).then(() => { toast('الشخص اتحذف'); openPanel('settings'); })
      .catch((e) => toast(e.message || 'مش قادر أحذف الشخص'));
    return;
  }
  if (act === 'dept:delete') {
    if (!confirm('تحذف القسم ده؟')) return;
    S.deleteDept(id).then(() => { toast('القسم اتحذف'); openPanel('settings'); })
      .catch((e) => toast(e.message || 'مش قادر أحذف القسم'));
    return;
  }
  if (act === 'data:wipe') {
    if (!confirm('هتمسح كل الأشخاص والأقسام والمهام التجريبية من السيرفر. الفريق الحقيقي واللي ضفته بنفسك هيفضل. تكمل؟')) return;
    S.wipeDemo().then(() => { toast('اتمسحت البيانات التجريبية'); openPanel('settings'); })
      .catch((e) => toast(e.message || 'مش قادر أمسح البيانات'));
    return;
  }
  if (act === 'invite:copy') {
    const link = location.origin + '/?invite=' + btn.dataset.token;
    if (navigator.clipboard) navigator.clipboard.writeText(link).catch(() => {});
    toast('اللينك اتنسخ');
    return;
  }
  if (act === 'lead:open') { openPanel('lead', id); return; }
  if (act === 'lead:new') { openPanel('lead', null); return; }
  if (act === 'lead:delete') {
    if (!confirm('تحذف العميل ده؟')) return;
    S.deleteLead(id).then(() => { toast('العميل اتحذف'); openPanel('crm'); })
      .catch((e) => toast(e.message || 'مش قادر أحذف العميل'));
    return;
  }
  if (act === 'logout') { S.logout().then(() => window.location.reload()); return; }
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
      projectId: String(fd.get('projectId') || ''),
      clientVisible: fd.get('clientVisible') === 'on',
    };
    const body = {
      title: payload.title, desc: payload.desc, assigneeId: payload.ownerId || null,
      deptId: payload.deptId, state: payload.state, due: payload.due, priority: payload.priority,
      needsOwner: payload.needsOwner, projectId: payload.projectId || null, clientVisible: !!payload.clientVisible,
    };
    const saving = id ? S.patchTask(id, body) : S.createTask(body);
    saving.then(() => { toast(id ? 'المهمة اتحدّثت' : 'المهمة اتضافت'); openPanel('board'); })
      .catch((e) => toast(e.message || 'مش قادر أحفظ المهمة'));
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
    const saving = id ? S.patchPerson(id, payload) : S.createPerson(payload);
    saving.then(() => { toast(id ? 'بيانات الشخص اتحدّثت' : 'الشخص اتضاف للمقر'); openPanel('settings'); })
      .catch((e) => toast(e.message || 'مش قادر أحفظ الشخص'));
    return;
  }

  if (kind === 'dept') {
    const name = String(fd.get('name') || '').trim();
    if (!name) return;
    const payload = { name, desc: String(fd.get('desc') || '').trim(), color: String(fd.get('color') || '#22d3ee') };
    const saving = id ? S.patchDept(id, payload) : S.createDept(payload);
    saving.then(() => { toast('القسم اتحفظ'); openPanel('settings'); })
      .catch((e) => toast(e.message || 'مش قادر أحفظ القسم'));
    return;
  }

  if (kind === 'lead') {
    const name = String(fd.get('name') || '').trim();
    if (!name) return;
    const body = {
      name,
      company: String(fd.get('company') || '').trim(),
      phone: String(fd.get('phone') || '').trim(),
      email: String(fd.get('email') || '').trim(),
      stage: String(fd.get('stage') || 'متابعة'),
      source: String(fd.get('source') || '').trim(),
      value: Number(fd.get('value') || 0),
      nextAction: String(fd.get('nextAction') || '').trim(),
      nextActionAt: String(fd.get('nextActionAt') || '') || null,
      lastContactAt: String(fd.get('lastContactAt') || '') || null,
      notes: String(fd.get('notes') || '').trim(),
    };
    const saving = id ? S.patchLead(id, body) : S.createLead(body);
    saving.then(() => { toast('العميل اتحفظ'); openPanel('crm'); })
      .catch((e) => toast(e.message || 'مش قادر أحفظ العميل'));
    return;
  }

  if (kind === 'invite') {
    const email = String(fd.get('email') || '').trim();
    const role = String(fd.get('role') || 'member');
    const mode = String(fd.get('mode') || 'invite');
    if (!email) return;
    S.createInvite({ personId: id, email, role, mode })
      .then(() => { toast('اللينك جاهز تحت — انسخه وابعتهوله'); renderPanel(); })
      .catch((e) => toast(e.message || 'مش قادر أعمل الدعوة'));
    return;
  }

  if (kind === 'password') {
    const current = String(fd.get('current') || '');
    const next = String(fd.get('next') || '');
    const confirm = String(fd.get('confirm') || '');
    if (next !== confirm) { toast('الباسورد الجديد مش متطابق'); return; }
    if (next.length < 8) { toast('الباسورد الجديد لازم 8 حروف على الأقل'); return; }
    S.changePassword(current, next)
      .then(() => { toast('الباسورد اتغيّر'); renderPanel(); })
      .catch((e) => toast(e.message || 'مش قادر أغيّر الباسورد'));
    return;
  }

  if (kind === 'handoff') {
    const deptId = String(fd.get('deptId') || '');
    if (!deptId) return;
    S.patchTask(id, {
      deptId,
      handoffTo: String(fd.get('handoffTo') || '') || null,
      note: String(fd.get('note') || '').trim(),
    }).then(() => { toast('المهمة اتسلّمت للقسم التاني'); renderPanel(); })
      .catch((e) => toast(e.message || 'مش قادر أسلّم المهمة'));
    return;
  }

  if (kind === 'comment') {
    const text = String(fd.get('text') || '').trim();
    if (!text) return;
    S.commentTask(id, text).then(() => { toast('التعليق اتضاف'); renderPanel(); })
      .catch((e) => toast(e.message || 'مش قادر أضيف التعليق'));
    return;
  }

  if (kind === 'settings') {
    S.saveSettings({
      companyName: String(fd.get('companyName') || '').trim(),
      tagline: String(fd.get('tagline') || '').trim(),
      crmEnabled: fd.get('crmEnabled') === 'on',
    }).then(() => { toast('الإعدادات اتحفظت'); openPanel('settings'); })
      .catch((e) => toast(e.message || 'مش قادر أحفظ الإعدادات'));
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

/* ---------- phase 2: handoff trail, client portal, CRM, integrations ---------- */

function handoffText(e, data) {
  const name = (id) => (data.departments.find((d) => d.id === id) || {}).name || '—';
  if (e.type === 'handoff') return `اتسلّمت من ${name(e.fromDept)} إلى ${name(e.toDept)}${e.note ? ' — ' + e.note : ''}`;
  if (e.type === 'status') return `الحالة اتغيرت: ${e.note}`;
  if (e.type === 'created') return `المهمة اتضافت في ${name(e.toDept)}`;
  if (e.type === 'comment') return `تعليق: ${e.note}`;
  return e.note || e.type;
}

function handoffBlock(task, data) {
  const u = S.getUser();
  const trail = (task.trail || []).slice().reverse();
  const canHandoff = u && u.role === 'owner';
  const deptOptions = data.departments.filter((d) => d.id !== task.deptId);
  return `<div class="section">
    <h3>تسليم المهمة <span class="count">${(task.trail || []).length}</span></h3>
    <div class="row static">
      <div class="grow">
        <div class="title">القسم المسؤول دلوقتي: ${esc(task.deptName || '—')}</div>
        <div class="meta"><span>المسؤول: ${esc(task.ownerName || 'محدش')}</span><span>آخر تحديث ${S.fmtAgo(task.updatedAt)}</span></div>
      </div>
    </div>
    ${trail.length ? trail.map((e) => `<div class="row static">
      <span class="dot" style="background:${e.type === 'handoff' ? '#f59e0b' : '#64748b'}"></span>
      <span class="grow"><span class="title">${esc(handoffText(e, data))}</span>
      <span class="meta"><span>${esc(e.actorName || '')}</span><span>${S.fmtAgo(e.at)}</span></span></span>
    </div>`).join('') : '<div class="empty">مفيش تسليمات لسه</div>'}
    ${canHandoff && deptOptions.length ? `<form data-form="handoff" data-id="${task.id}">
      <div class="field-row">
        <div class="field"><label>سلّمها لقسم</label><select name="deptId">${deptOptions.map((d) => `<option value="${d.id}">${esc(d.name)}</option>`).join('')}</select></div>
        <div class="field"><label>المسؤول الجاي</label><select name="handoffTo"><option value="">يتحدد بعدين</option>${optionList(data.people, '')}</select></div>
      </div>
      <div class="field"><label>إيه اللي بيتسلّم</label><input name="note" placeholder="مثال: التصميم جاهز ومحتاج برمجة" /></div>
      <button class="ghost" type="submit">سلّم المهمة</button>
    </form>` : ''}
  </div>`;
}

function clientTaskPanel(t) {
  const d = S.dueInfo(t);
  const trail = (t.trail || []).filter((e) => e.type === 'status' || e.type === 'comment').reverse();
  return `${head(esc(t.title), 'من شغلك مع K&M Digital', '')}
    <div class="panel-body">
      <div class="section">
        <div class="row static"><div class="grow">
          <div class="title"><span class="pill ${t.state}">${S.stateLabel(t.state)}</span> ${d.label}</div>
          <div class="meta"><span>${esc(t.deptName || '')}</span><span>${esc(t.desc || '')}</span></div>
        </div></div>
      </div>
      <div class="section">
        <h3>التحديثات <span class="count">${trail.length}</span></h3>
        ${trail.length ? trail.map((e) => `<div class="row static"><span class="grow"><span class="title">${esc(e.type === 'comment' ? e.note : 'الحالة اتحدثت')}</span><span class="meta"><span>${S.fmtAgo(e.at)}</span></span></span></div>`).join('') : '<div class="empty">مفيش تحديثات لسه</div>'}
        <form data-form="comment" data-id="${t.id}">
          <div class="field"><label>اكتب ملاحظة للفريق</label><input name="text" placeholder="ملاحظتك" /></div>
          <button class="ghost" type="submit">ابعت الملاحظة</button>
        </form>
      </div>
    </div>`;
}

function crmPanel() {
  const data = S.getData();
  const leads = data.leads;
  const today = new Date().toISOString().slice(0, 10);
  const total = leads.reduce((s, l) => s + (Number(l.value) || 0), 0);
  return `${head('العملاء المحتملين', `${leads.length} عميل · ${total.toLocaleString('ar-EG')} ج.م`, '')}
    <div class="panel-body">
      <div class="board-hint">كل عميل: المرحلة، آخر تواصل، والخطوة الجاية بتاريخها. اللي فات ميعاده بيتعلم أحمر.</div>
      ${leads.map((l) => {
        const late = l.nextActionAt && l.nextActionAt < today;
        return `<div class="row static">
          <span class="dot" style="background:${late ? '#f87171' : '#34d399'}"></span>
          <span class="grow">
            <span class="title">${esc(l.name)}${l.kind === 'demo' ? ' <span class="pill demo">تجريبي</span>' : ''}</span>
            <span class="meta">
              <span class="pill">${esc(l.stage)}</span>
              <span>${esc(l.nextAction || 'مفيش خطوة محددة')}</span>
              <span class="${late ? 'pill overdue' : ''}">${l.nextActionAt ? S.fmtDate(l.nextActionAt) : '—'}</span>
              <span>آخر تواصل ${S.fmtDate(l.lastContactAt)}</span>
            </span>
          </span>
          <button class="ghost" style="padding:5px 10px;font-size:11.5px" data-act="lead:open" data-id="${l.id}">تعديل</button>
        </div>`;
      }).join('') || '<div class="empty">مفيش عملاء لسه</div>'}
      <button class="ghost" style="width:100%;margin-top:8px" data-act="lead:new">＋ عميل جديد</button>
    </div>`;
}

function leadPanel(id) {
  const l = S.leadById(id) || {
    id: '', name: '', company: '', phone: '', email: '', stage: 'متابعة', source: '', value: 0,
    nextAction: '', nextActionAt: '', lastContactAt: '', notes: '',
  };
  const stages = ['عميل جديد', 'متابعة', 'اجتماع', 'عرض سعر', 'اتفقنا', 'خسرناه'];
  return `${head(id ? 'تعديل عميل' : 'عميل جديد', id ? esc(l.name) : 'سجّل بيانات العميل', '')}
    <div class="panel-body">
      <form data-form="lead" data-id="${l.id}">
        <div class="field-row">
          <div class="field"><label>الاسم</label><input name="name" value="${esc(l.name)}" required /></div>
          <div class="field"><label>الشركة</label><input name="company" value="${esc(l.company || '')}" /></div>
        </div>
        <div class="field-row">
          <div class="field"><label>تليفون</label><input name="phone" value="${esc(l.phone || '')}" /></div>
          <div class="field"><label>إيميل</label><input name="email" value="${esc(l.email || '')}" /></div>
        </div>
        <div class="field-row">
          <div class="field"><label>المرحلة</label><select name="stage">${stages.map((s) => `<option ${l.stage === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
          <div class="field"><label>المصدر</label><input name="source" value="${esc(l.source || '')}" placeholder="واتساب، إحالة، انستجرام" /></div>
        </div>
        <div class="field-row">
          <div class="field"><label>القيمة التقديرية</label><input name="value" type="number" value="${Number(l.value) || 0}" /></div>
          <div class="field"><label>آخر تواصل</label><input name="lastContactAt" type="date" value="${l.lastContactAt ? String(l.lastContactAt).slice(0, 10) : ''}" /></div>
        </div>
        <div class="field-row">
          <div class="field"><label>الخطوة الجاية</label><input name="nextAction" value="${esc(l.nextAction || '')}" placeholder="مثال: يبعت العرض النهائي" /></div>
          <div class="field"><label>ميعادها</label><input name="nextActionAt" type="date" value="${l.nextActionAt ? String(l.nextActionAt).slice(0, 10) : ''}" /></div>
        </div>
        <div class="field"><label>ملاحظات</label><textarea name="notes">${esc(l.notes || '')}</textarea></div>
        <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
          <button class="primary" type="submit">حفظ</button>
          ${id ? `<button class="ghost danger" type="button" data-act="lead:delete" data-id="${l.id}">حذف</button>` : ''}
        </div>
      </form>
    </div>`;
}

function integrationsPanel() {
  const data = S.getData();
  return `${head('التكاملات', 'كلها لسه مش متوصلة', '')}
    <div class="panel-body">
      <div class="board-hint">دي الأماكن الجاهزة للتوصيل. كلها مقفولة دلوقتي: مفيش رسالة بتتبعت ولا بيانات بتتغير في أي خدمة تانية من غير موافقتك.</div>
      ${data.integrations.map((i) => `<div class="row static">
        <span class="dot" style="background:${i.connected ? '#34d399' : '#475569'}"></span>
        <span class="grow">
          <span class="title">${esc(i.name)}</span>
          <span class="meta"><span>${esc(i.description)}</span></span>
        </span>
        <button class="ghost" disabled style="opacity:.55;cursor:not-allowed;padding:5px 10px;font-size:11.5px">${i.connected ? 'متوصل' : 'مش متوصل'}</button>
      </div>`).join('')}
      <div class="section">
        <h3>إيه اللي محتاج توصيل</h3>
        <p style="font-size:12.5px;color:var(--muted);line-height:1.8;margin:0">
          واتساب وجيميل وكالندر ومحتاجين ربط حسابك. المدفوعات محتاجة حساب دفع. لحد ما ده يحصل، أي حاجة مكتوب عليها «مسودة» أو «مش متوصل» مش اتبعتت لحد.
        </p>
      </div>
    </div>`;
}


function inviteBlock(p) {
  if (!S.can('managePeople')) return '';
  const pending = (S.getData().invites || []).filter((i) => i.personId === p.id);
  return `<div class="section">
    <h3>${p.hasLogin ? 'حساب الدخول' : 'دعوة دخول'}</h3>
    <p style="font-size:12.5px;color:var(--muted);line-height:1.8;margin:0 0 10px">
      ${p.hasLogin
        ? 'عنده حساب دخول. لو نسي الباسورد، اعملّه لينك يعيّن باسورد جديد.'
        : 'اعمله دعوة، وابعتله اللينك بنفسك (واتساب مثلًا). هو بيفتحه ويعيّن باسورده بنفسه.'}
    </p>
    ${pending.map((i) => `<div class="field">
      <label>لينك ${i.mode === 'reset' ? 'تعيين باسورد' : 'دعوة'} لـ ${esc(i.email)} — صالح لحد ${S.fmtDate(i.expiresAt)}</label>
      <div style="display:flex;gap:8px">
        <input readonly value="${esc(location.origin + '/?invite=' + i.token)}" onclick="this.select()" />
        <button class="ghost" type="button" data-act="invite:copy" data-token="${i.token}">نسخ</button>
      </div>
    </div>`).join('')}
    <form data-form="invite" data-id="${p.id}">
      <div class="field-row">
        <div class="field"><label>إيميله</label><input name="email" type="email" placeholder="name@example.com" required /></div>
        <div class="field"><label>نوع الحساب</label><select name="role"><option value="member">موظف</option><option value="client">عميل</option></select></div>
      </div>
      <input type="hidden" name="mode" value="${p.hasLogin ? 'reset' : 'invite'}" />
      <button class="ghost" type="submit">${p.hasLogin ? 'اعمل لينك باسورد جديد' : 'اعمل دعوة دخول'}</button>
    </form>
  </div>`;
}
