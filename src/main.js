import * as THREE from 'three';
import * as S from './state.js';
import { createOffice } from './office.js';
import { Rig } from './controls.js';
import { initUI, openPanel, closePanel, show2D, hide2D, toast } from './ui.js';

const sceneHost = document.getElementById('scene');
const nav = document.getElementById('nav');
const burger = document.getElementById('burger');
const modeBtn = document.getElementById('modeToggle');
const welcome = document.getElementById('welcome');
const hint = document.getElementById('hint');
const joystick = document.getElementById('joystick');
const stick = document.getElementById('stick');
const crosshair = document.getElementById('crosshair');
const lookHint = document.getElementById('lookHint');

let renderer;
let scene;
let camera;
let office;
let rig;
let is2D = false;
let entered = false; // past the welcome card

function showLookHint() {
  if (!lookHint || !rig) return;
  if (is2D || !entered || rig.locked || rig.touchOnly) { lookHint.hidden = true; return; }
  lookHint.hidden = false;
}

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch {
    return false;
  }
}

function boot() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x070b14);
  scene.fog = new THREE.Fog(0x0a1220, 26, 60);

  camera = new THREE.PerspectiveCamera(66, sceneHost.clientWidth / Math.max(1, sceneHost.clientHeight), 0.05, 120);
  applyFov(sceneHost.clientWidth, sceneHost.clientHeight);

  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(sceneHost.clientWidth, sceneHost.clientHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  sceneHost.appendChild(renderer.domElement);

  /* lights */
  scene.add(new THREE.AmbientLight(0xc9dcff, 1.15));
  const hemi = new THREE.HemisphereLight(0xd8ecff, 0x16233a, 1.0);
  scene.add(hemi);

  const dir = new THREE.DirectionalLight(0xffffff, 1.7);
  dir.position.set(6, 14, 8);
  scene.add(dir);

  const data = S.getData();
  office = createOffice(scene, data);
  const front = new THREE.PointLight(0x9be8f7, 8, 12, 2);
  front.position.set(0, 2.7, 6.6);
  scene.add(front);
  rig = new Rig(camera, renderer.domElement, office);

  // on a portrait phone, start with a slightly raised view so the room reads at a glance
  if (sceneHost.clientWidth / Math.max(1, sceneHost.clientHeight) < 1) {
    rig.eye = 2.45;
    rig.pitch = -0.34;
    rig.pos.set(0, 0, 5.0);
    rig.apply();
  }

  /* mouse look: click once to capture the pointer, move the mouse to look, Esc to release */
  rig.onLockChange = (on) => {
    if (crosshair) crosshair.hidden = !on;
    if (lookHint) lookHint.hidden = true;
    if (on) hint.classList.add('hide');
    else showLookHint();
  };
  rig.onLockError = (permanent) => {
    // no pointer lock here (some embedded browsers refuse it): drag-look still works
    if (crosshair) crosshair.hidden = true;
    showLookHint();
  };

  /* UI wiring */
  initUI({
    onFocusPerson: (id) => {
      const spot = office.avatarSpot(id);
      const person = S.personById(id);
      if (spot) {
        rig.approach(spot[0], spot[1], 2.1);
        if (person) toast(`رحت عند ${person.name.split(' ')[0]}`);
      } else {
        toast('الشخص ده مش في المقر');
      }
    },
    onGotoDept: (id) => {
      const zone = office.zones[id];
      if (!zone) return;
      const tx = zone.x + 0.2;
      const tz = zone.z + zone.d / 2 + 1.4;
      rig.teleport(tx, Math.min(tz, 8.2));
      rig.lookAt(zone.x, zone.z);
      const dept = S.deptById(id);
      if (dept) toast(`ودّيناك على ${dept.name}`);
    },
    onGotoBoard: () => {
      rig.teleport(0.2, -2.2);
      rig.lookAt(0.2, -6);
    },
    onGotoReception: () => {
      rig.teleport(-3.8, 2.6);
      rig.lookAt(-3.8, 4.9);
    },
    onGotoMeeting: () => {
      rig.teleport(2.8, -4.6);
      rig.lookAt(6.6, -4.6);
    },
  });

  /* nav */
  nav.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-nav]');
    if (!b) return;
    nav.classList.remove('open');
    burger.setAttribute('aria-expanded', 'false');
    const k = b.dataset.nav;
    if (k === 'home') { closePanel(); return; }
    openPanel(k);
  });

  document.querySelectorAll('[data-nav]').forEach(() => {});

  burger.addEventListener('click', () => {
    const open = nav.classList.toggle('open');
    burger.setAttribute('aria-expanded', String(open));
  });

  document.getElementById('btnBoard').addEventListener('click', () => openPanel('board'));
  document.getElementById('btnToday').addEventListener('click', () => openPanel('today'));
  document.getElementById('btnMap').addEventListener('click', () => openPanel('map'));

  modeBtn.addEventListener('click', () => setMode(!is2D));

  document.getElementById('startBtn').addEventListener('click', () => {
    welcome.classList.add('hide');
    setTimeout(() => { welcome.style.display = 'none'; }, 320);
    entered = true;
    hint.classList.remove('hide');
    setTimeout(() => hint.classList.add('hide'), 9000);
    showLookHint();
  });
  document.getElementById('start2dBtn').addEventListener('click', () => {
    welcome.classList.add('hide');
    setTimeout(() => { welcome.style.display = 'none'; }, 320);
    setMode(true);
  });

  /* 2D mode buttons inside the 2D view are handled by ui.js; catch the mode toggle here */
  document.getElementById('view2d').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act="mode:3d"]');
    if (b) setMode(false);
  });

  /* taps on the 3D scene */
  const raycaster = new THREE.Raycaster();
  rig.onTap = (x, y) => {
    const w = renderer.domElement.clientWidth;
    const h = renderer.domElement.clientHeight;
    const ndc = new THREE.Vector2((x / w) * 2 - 1, -(y / h) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(office.hotspots, true);
    if (hits.length) {
      const resolved = hits.map((h) => {
        let obj = h.object;
        while (obj && !obj.userData.hotspot) obj = obj.parent;
        return obj ? obj.userData.hotspot : null;
      }).filter(Boolean);
      // people win over the department zone box that surrounds them
      const hs = resolved.find((x) => x.type === 'person') || resolved[0];
      if (window.__office) window.__office.lastTap = { x, y, hits: resolved.map((h) => h.type + ':' + (h.id || '')) };
      if (hs) {
        rig.unlock();
        if (hs.type === 'person') openPanel('person', hs.id);
        else if (hs.type === 'dept') openPanel('dept', hs.id);
        else if (hs.type === 'board') openPanel('board');
        else if (hs.type === 'meeting') openPanel('meeting');
        return;
      }
    }
    if (window.__office) window.__office.lastTap = { x, y, hits: [] };
    const fh = raycaster.intersectObject(office.floor, false);
    if (fh.length) rig.walkTo(fh[0].point.x, fh[0].point.z);
  };

  /* hover cursor */
  let hoverTick = 0;
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (rig.locked) return;
    const now = performance.now();
    if (now - hoverTick < 90) return;
    hoverTick = now;
    const w = renderer.domElement.clientWidth;
    const h = renderer.domElement.clientHeight;
    const rect = renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / w) * 2 - 1, -((e.clientY - rect.top) / h) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(office.hotspots, true);
    renderer.domElement.style.cursor = hits.length ? 'pointer' : 'grab';
  });

  /* joystick */
  if (window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0) {
    joystick.hidden = false;
    let active = false;
    const R = 38;
    const move = (e) => {
      if (!active) return;
      const rect = joystick.getBoundingClientRect();
      let dx = e.clientX - (rect.left + rect.width / 2);
      let dy = e.clientY - (rect.top + rect.height / 2);
      const len = Math.hypot(dx, dy) || 1;
      if (len > R) { dx = (dx / len) * R; dy = (dy / len) * R; }
      stick.style.transform = `translate(${dx}px, ${dy}px)`;
      rig.setJoystick(dx / R, dy / R);
    };
    joystick.addEventListener('pointerdown', (e) => {
      active = true;
      joystick.setPointerCapture(e.pointerId);
      move(e);
    });
    joystick.addEventListener('pointermove', move);
    const stop = () => {
      active = false;
      stick.style.transform = 'translate(0,0)';
      rig.setJoystick(0, 0);
    };
    joystick.addEventListener('pointerup', stop);
    joystick.addEventListener('pointercancel', stop);
    joystick.addEventListener('pointerleave', stop);
  }

  /* data changes rebuild the scene content */
  S.subscribe(() => {
    office.refreshPeople();
  });

  window.addEventListener('resize', onResize);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closePanel();
  });

  // expose a tiny debug surface for verification
  window.__office = {
    rig, office, scene, camera,
    open: (k, id) => openPanel(k, id),
    data: () => S.getData(),
  };

  animate();
}

function setMode(twoD) {
  is2D = twoD;
  const sceneActions = document.querySelector('.scene-actions');
  if (twoD) {
    show2D();
    sceneHost.style.display = 'none';
    joystick.hidden = true;
    // the floating 3D shortcuts would sit on top of the 2D heading
    if (sceneActions) sceneActions.style.display = 'none';
    modeBtn.textContent = 'عرض 3D';
    if (rig) { rig.unlock(); rig.enabled = false; }
    if (crosshair) crosshair.hidden = true;
    if (lookHint) lookHint.hidden = true;
  } else {
    hide2D();
    sceneHost.style.display = '';
    if (sceneActions) sceneActions.style.display = '';
    if (window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0) joystick.hidden = false;
    modeBtn.textContent = 'عرض 2D';
    if (rig) { rig.enabled = true; rig.apply(); }
    onResize();
    showLookHint();
  }
  closePanel();
}

function applyFov(w, h) {
  const aspect = w / Math.max(1, h);
  // portrait phones need a wider vertical field of view or the room feels zoomed in
  camera.fov = aspect < 1 ? 84 : aspect < 1.4 ? 74 : 66;
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
}

function onResize() {
  if (!renderer) return;
  const w = sceneHost.clientWidth;
  const h = sceneHost.clientHeight;
  if (!w || !h) return;
  applyFov(w, h);
  renderer.setSize(w, h);
}

let last = performance.now();
function animate() {
  requestAnimationFrame(animate);
  const now = performance.now();
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!is2D) {
    rig.update(dt);
    office.animate(now);
    renderer.render(scene, camera);
  }
}

/* ---------- start ---------- */
function fillUserChip() {
  const u = S.getUser();
  const chip = document.getElementById('userChip');
  if (!u || !chip) return;
  const roleLabel = u.role === 'owner' ? 'المالك' : u.role === 'member' ? 'فريق' : 'عميل';
  chip.textContent = `${u.name} · ${roleLabel}`;
  chip.hidden = false;
}

function applyRoleUI() {
  const u = S.getUser();
  if (!u) return;
  fillUserChip();
  document.querySelectorAll('.nav [data-nav]').forEach((b) => {
    const k = b.dataset.nav;
    if (k === 'settings') b.hidden = !S.can('manageSettings');
    if (k === 'crm') b.hidden = !S.can('viewCrm');
  });
  if (u.role === 'client') {
    const h1 = document.querySelector('.welcome-card h1');
    const p = document.querySelector('.welcome-card p');
    if (h1) h1.textContent = 'بوابة عميل K&M Digital';
    if (p) p.textContent = 'هنا تشوف شغلك معنا: المهام اللي في مشروعك وحالتها. مفيش تفاصيل داخلية للفريق.';
    document.querySelectorAll('.nav [data-nav="settings"], .nav [data-nav="crm"]').forEach((b) => { b.hidden = true; });
  }
}

function showLogin() {
  const login = document.getElementById('login');
  const main = document.getElementById('main');
  const topbar = document.querySelector('.topbar');
  if (!login) return;
  login.hidden = false;
  if (main) main.style.display = 'none';
  if (topbar) topbar.style.display = 'none';
  const form = document.getElementById('loginForm');
  const errBox = document.getElementById('loginErr');
  const submit = async (email, password) => {
    errBox.hidden = true;
    try {
      await S.login(email, password);
      window.location.reload();
    } catch (e) {
      errBox.textContent = e.message || 'مش قادر أدخل';
      errBox.hidden = false;
    }
  };
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    submit(String(fd.get('email') || '').trim(), String(fd.get('password') || ''));
  });
  const demo = {
    member: ['mona@kmdigital.demo', 'Demo1234!'],
    client: ['client@kmdigital.demo', 'Demo1234!'],
  };
  login.querySelectorAll('[data-demo]').forEach((b) => {
    b.addEventListener('click', () => {
      const pair = demo[b.dataset.demo];
      if (!pair) return;
      form.querySelector('[name=email]').value = pair[0];
      form.querySelector('[name=password]').value = pair[1];
      submit(pair[0], pair[1]);
    });
  });
}

function bootApp() {
  if (!webglAvailable()) {
    document.getElementById('scene').innerHTML = '<div style="display:grid;place-items:center;height:100%;color:#93a4c4;font-size:14px;padding:24px;text-align:center">جهازك مش بيدعم 3D هنا، بس كل الشغل موجود في عرض 2D.</div>';
    initUI({});
    show2D();
    is2D = true;
    modeBtn.textContent = 'عرض 3D';
    welcome.classList.add('hide');
    setTimeout(() => { welcome.style.display = 'none'; }, 10);
    return;
  }
  // wait for a real layout before starting the renderer (guards a zero-size first paint)
  let tries = 0;
  const startWhenSized = () => {
    if ((sceneHost.clientWidth > 0 && sceneHost.clientHeight > 0) || tries > 120) {
      boot();
      return;
    }
    tries += 1;
    requestAnimationFrame(startWhenSized);
  };
  startWhenSized();
}

async function startInvite(token) {
  const invite = document.getElementById('invite');
  const login = document.getElementById('login');
  const main = document.getElementById('main');
  const topbar = document.querySelector('.topbar');
  if (!invite) return;
  if (login) login.hidden = true;
  if (main) main.style.display = 'none';
  if (topbar) topbar.style.display = 'none';
  invite.hidden = false;
  const title = document.getElementById('inviteTitle');
  const sub = document.getElementById('inviteSub');
  const errBox = document.getElementById('inviteErr');
  const form = document.getElementById('inviteForm');
  try {
    const info = await S.getInvite(token);
    if (!info.valid) {
      sub.textContent = info.reason === 'used' ? 'اللينك ده اتستخدم خلاص.' : 'اللينك ده انتهت صلاحيته.';
      form.hidden = true;
      return;
    }
    title.textContent = info.mode === 'reset' ? 'تعيين باسورد جديد' : `أهلاً ${info.personName || ''}`;
    sub.textContent = `الحساب: ${info.email} — اختار باسوردك وادخل.`;
  } catch (e) {
    sub.textContent = e.message || 'اللينك مش صحيح';
    form.hidden = true;
    return;
  }
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const fd = new FormData(form);
    const password = String(fd.get('password') || '');
    const confirm = String(fd.get('confirm') || '');
    errBox.hidden = true;
    if (password !== confirm) { errBox.textContent = 'الباسوردين مش متطابقين'; errBox.hidden = false; return; }
    if (password.length < 8) { errBox.textContent = 'الباسورد لازم 8 حروف على الأقل'; errBox.hidden = false; return; }
    try {
      await S.acceptInvite(token, password);
      window.location.replace('/');
    } catch (e) {
      errBox.textContent = e.message || 'مش قادر أحفظ الباسورد';
      errBox.hidden = false;
    }
  });
}

async function start() {
  const inviteToken = new URLSearchParams(location.search).get('invite');
  if (inviteToken) { await startInvite(inviteToken); return; }
  let user = null;
  try {
    user = await S.init();
  } catch (e) {
    console.error('bootstrap failed', e);
  }
  if (!user) {
    showLogin();
    return;
  }
  applyRoleUI();
  bootApp();
}

start();
