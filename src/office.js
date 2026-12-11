import * as THREE from 'three';
import { STATES, stateColor, tasksInDept, peopleInDept, summary } from './state.js';

const FONT = '"Tajawal", "Segoe UI", system-ui, sans-serif';

/* ---------- canvas text helpers ---------- */
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function makeLabelSprite(text, opts = {}) {
  const {
    fontSize = 56, color = '#eaf4ff', bg = 'rgba(9,15,27,.82)',
    border = 'rgba(120,170,220,.35)', height = 0.42, weight = 700, padX = 30,
  } = opts;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const font = `${weight} ${fontSize}px ${FONT}`;
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + padX * 2;
  const h = Math.ceil(fontSize * 1.7);
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext('2d');
  c.direction = 'rtl';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = bg;
  roundRect(c, 2, 2, w - 4, h - 4, h / 2.6);
  c.fill();
  if (border) {
    c.strokeStyle = border;
    c.lineWidth = 3;
    c.stroke();
  }
  c.fillStyle = color;
  c.font = font;
  c.fillText(text, w / 2, h / 2 + 2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sprite.scale.set((w / h) * height, height, 1);
  return sprite;
}

/* ---------- board wall texture ---------- */
function drawBoard(canvas, data) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  ctx.fillStyle = '#0a1322';
  roundRect(ctx, 0, 0, W, H, 34);
  ctx.fill();
  ctx.strokeStyle = '#28486e';
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#dcebff';
  ctx.font = `800 44px ${FONT}`;
  ctx.fillText('لوحة المهام', W - 46, 66);
  ctx.fillStyle = '#7f96ba';
  ctx.font = `500 26px ${FONT}`;
  const s = summary();
  ctx.fillText(`مفتوحة ${s.open.length} · متأخرة ${s.late.length} · النهاردة ${s.today.length} · تنتظر قرارك ${s.owner.length}`, W - 46, 104);

  const cols = STATES;
  const pad = 34;
  const gap = 18;
  const top = 130;
  const colW = (W - pad * 2 - gap * (cols.length - 1)) / cols.length;
  const colH = H - top - pad;

  cols.forEach((st, i) => {
    const x = W - pad - colW - i * (colW + gap);
    ctx.fillStyle = 'rgba(255,255,255,.035)';
    roundRect(ctx, x, top, colW, colH, 20);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,170,220,.16)';
    ctx.lineWidth = 2;
    ctx.stroke();

    const color = st.color;
    ctx.fillStyle = color;
    roundRect(ctx, x + colW - 12, top + 18, 6, 34, 3);
    ctx.fill();

    ctx.textAlign = 'right';
    ctx.fillStyle = color;
    ctx.font = `700 25px ${FONT}`;
    ctx.fillText(st.label, x + colW - 28, top + 44);

    const items = data.tasks.filter((t) => t.state === st.id);
    ctx.fillStyle = '#8fa6c8';
    ctx.font = `700 22px ${FONT}`;
    ctx.fillText(String(items.length), x + 24, top + 44);

    const max = 3;
    items.slice(0, max).forEach((t, k) => {
      const ny = top + 66 + k * 74;
      ctx.fillStyle = 'rgba(255,255,255,.07)';
      roundRect(ctx, x + 14, ny, colW - 28, 62, 12);
      ctx.fill();
      ctx.fillStyle = '#e6f0ff';
      ctx.font = `600 20px ${FONT}`;
      const title = t.title.length > 30 ? t.title.slice(0, 29) + '…' : t.title;
      ctx.fillText(title, x + colW - 26, ny + 26);
      const owner = data.people.find((p) => p.id === t.ownerId);
      ctx.fillStyle = '#8fa6c8';
      ctx.font = `500 18px ${FONT}`;
      ctx.fillText(owner ? owner.name.split(' ')[0] : 'بدون مسؤول', x + colW - 26, ny + 50);
    });
    if (items.length > max) {
      ctx.fillStyle = '#7f96ba';
      ctx.font = `600 19px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(`+${items.length - max}`, x + colW / 2, top + colH - 18);
    }
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = '#5d7a9e';
  ctx.font = `600 22px ${FONT}`;
  ctx.fillText('دوس على اللوحة عشان تفتحها كاملة', W / 2, H - 12);
}

/* ---------- materials ---------- */
const MAT = {};
function mats() {
  if (MAT.floor) return MAT;
  MAT.floor = new THREE.MeshStandardMaterial({ color: 0x20354b, roughness: 0.5, metalness: 0.28 });
  MAT.wall = new THREE.MeshStandardMaterial({ color: 0x2b4059, roughness: 0.9, metalness: 0.05 });
  MAT.desk = new THREE.MeshStandardMaterial({ color: 0x2e4560, roughness: 0.6, metalness: 0.25 });
  MAT.deskTop = new THREE.MeshStandardMaterial({ color: 0x44688c, roughness: 0.4, metalness: 0.4 });
  MAT.dark = new THREE.MeshStandardMaterial({ color: 0x1b2a3e, roughness: 0.8 });
  MAT.glass = new THREE.MeshPhysicalMaterial({
    color: 0x8fd8ef, transparent: true, opacity: 0.16, roughness: 0.08,
    metalness: 0, side: THREE.DoubleSide, transmission: 0,
  });
  MAT.skin = new THREE.MeshStandardMaterial({ color: 0xf0c9a8, roughness: 0.8 });
  MAT.hair = new THREE.MeshStandardMaterial({ color: 0x1a1a22, roughness: 0.9 });
  return MAT;
}

function box(w, h, d, mat, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
}

function deskGroup(x, z, rotY = 0) {
  const M = mats();
  const g = new THREE.Group();
  g.add(box(1.7, 0.06, 0.8, M.deskTop, 0, 0.74, 0));
  g.add(box(1.6, 0.7, 0.7, M.desk, 0, 0.37, 0));
  const monitor = box(0.62, 0.38, 0.04, M.dark, 0, 0.98, -0.16);
  g.add(monitor);
  const screen = box(0.56, 0.32, 0.01, new THREE.MeshStandardMaterial({ color: 0x0e3b4d, emissive: 0x0d5d72, emissiveIntensity: 0.6 }), 0, 0.98, -0.14);
  g.add(screen);
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  return g;
}

function chair(x, z, rotY = 0) {
  const M = mats();
  const g = new THREE.Group();
  g.add(box(0.42, 0.08, 0.42, M.dark, 0, 0.45, 0));
  g.add(box(0.42, 0.42, 0.07, M.dark, 0, 0.68, -0.18));
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.45, 8), M.dark);
  pole.position.y = 0.22;
  g.add(pole);
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  return g;
}

function plant(x, z) {
  const M = mats();
  const g = new THREE.Group();
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.36, 12), new THREE.MeshStandardMaterial({ color: 0x2c3d52, roughness: 0.9 }));
  pot.position.y = 0.18;
  g.add(pot);
  const leaves = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.34, 0),
    new THREE.MeshStandardMaterial({ color: 0x1f6b4f, roughness: 0.9, flatShading: true })
  );
  leaves.position.y = 0.66;
  g.add(leaves);
  g.position.set(x, 0, z);
  return g;
}

/* ---------- avatar ---------- */
function makeAvatar(person, dept) {
  const M = mats();
  const g = new THREE.Group();
  const color = new THREE.Color(dept ? dept.color : '#22d3ee');

  const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.72, 10), new THREE.MeshStandardMaterial({ color: 0x1e2b3f, roughness: 0.85 }));
  legs.position.y = 0.36;
  g.add(legs);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 0.6, 12), new THREE.MeshStandardMaterial({ color, roughness: 0.65 }));
  torso.position.y = 1.02;
  g.add(torso);

  const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), new THREE.MeshStandardMaterial({ color, roughness: 0.65 }));
  shoulders.position.y = 1.3;
  shoulders.scale.set(1, 0.6, 1);
  g.add(shoulders);

  const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.52, 8), new THREE.MeshStandardMaterial({ color, roughness: 0.7 }));
  armL.position.set(0.24, 1.06, 0);
  armL.rotation.z = -0.12;
  g.add(armL);
  const armR = armL.clone();
  armR.position.x = -0.24;
  armR.rotation.z = 0.12;
  g.add(armR);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.08, 8), M.skin);
  neck.position.y = 1.36;
  g.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.155, 18, 14), M.skin);
  head.position.y = 1.5;
  g.add(head);

  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.158, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), M.hair);
  hair.position.y = 1.512;
  g.add(hair);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.42, 0.022, 8, 40),
    new THREE.MeshStandardMaterial({ color: person.owner ? '#f5c26b' : dept ? dept.color : '#22d3ee', emissive: person.owner ? '#f5c26b' : dept ? dept.color : '#22d3ee', emissiveIntensity: 0.8 })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.015;
  g.add(ring);

  const label = makeLabelSprite(person.owner ? `${person.name} · المالك` : person.name, {
    fontSize: 44, height: 0.24,
    bg: person.owner ? 'rgba(48,34,10,.88)' : 'rgba(9,15,27,.86)',
    border: person.owner ? 'rgba(245,194,107,.6)' : 'rgba(120,170,220,.4)',
    color: person.owner ? '#ffe0a6' : '#eaf4ff',
  });
  label.position.y = 1.86;
  g.add(label);

  g.userData.hotspot = { type: 'person', id: person.id };
  g.userData.bob = Math.random() * Math.PI * 2;
  g.userData.label = label;
  g.userData.ring = ring;
  return g;
}

/* ---------- main builder ---------- */
export function createOffice(scene, data) {
  const M = mats();
  const root = new THREE.Group();
  scene.add(root);

  const hotspots = [];
  const colliders = []; // {x1,z1,x2,z2}
  const peopleNodes = new Map();
  let boardMesh = null;
  let boardCanvas = null;
  let boardTexture = null;

  const W = 20, D = 12;
  const halfW = W / 2, halfD = D / 2;

  /* floor */
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), M.floor);
  floor.rotation.x = -Math.PI / 2;
  floor.userData.floor = true;
  root.add(floor);

  /* grid lines on the floor for a bit of texture */
  const grid = new THREE.GridHelper(W, 20, 0x1d3450, 0x16263c);
  grid.position.y = 0.012;
  grid.material.transparent = true;
  grid.material.opacity = 0.55;
  root.add(grid);

  /* walls */
  const wallH = 3.3;
  const north = box(W, wallH, 0.2, M.wall, 0, wallH / 2, -halfD);
  const south1 = box(W / 2 - 1.4, wallH, 0.2, M.wall, -(halfW / 2 + 0.7), wallH / 2, halfD);
  const south2 = box(W / 2 - 1.4, wallH, 0.2, M.wall, halfW / 2 + 0.7, wallH / 2, halfD);
  const west = box(0.2, wallH, D, M.wall, -halfW, wallH / 2, 0);
  const east = box(0.2, wallH, D, M.wall, halfW, wallH / 2, 0);
  root.add(north, south1, south2, west, east);

  /* window panels on the west wall for depth and light */
  const winMat = new THREE.MeshStandardMaterial({ color: 0x9fe3f7, emissive: 0x3f93b4, emissiveIntensity: 0.32, roughness: 0.2 });
  [-3.4, 0, 3.4].forEach((z) => {
    root.add(box(0.06, 1.3, 2.0, winMat, -halfW + 0.12, 1.7, z));
  });
  const winLight = new THREE.PointLight(0xa9e6ff, 14, 13, 2);
  winLight.position.set(-halfW + 1.4, 2.2, 0);
  root.add(winLight);

  /* entrance glass + frame */
  const doorGlass = box(2.8, 2.4, 0.06, M.glass, 0, 1.2, halfD);
  root.add(doorGlass);
  const doorFrame = box(3.0, 0.12, 0.14, M.deskTop, 0, 2.44, halfD);
  root.add(doorFrame);

  /* ceiling */
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(W, D),
    new THREE.MeshStandardMaterial({ color: 0x22344c, roughness: 1, side: THREE.DoubleSide })
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = 3.34;
  root.add(ceiling);

  /* ceiling light bars (emissive, no geometry cost) */
  const panelMat = new THREE.MeshStandardMaterial({ color: 0xb9d3e6, emissive: 0x8fbdd8, emissiveIntensity: 0.4 });
  [[-4.6, -2.6], [0.2, -2.6], [4.6, -2.6], [-4.6, 2.2], [0.2, 2.2], [4.6, 2.2]].forEach(([x, z]) => {
    root.add(box(1.9, 0.04, 0.85, panelMat, x, 3.27, z));
  });

  /* reception */
  const rec = new THREE.Group();
  rec.add(box(3.4, 0.1, 0.9, M.deskTop, 0, 1.02, 0));
  rec.add(box(3.2, 1.0, 0.8, M.desk, 0, 0.5, 0));
  rec.position.set(-3.8, 0, 4.9);
  root.add(rec);
  colliders.push({ x1: -5.6, z1: 4.4, x2: -2.0, z2: 5.4 });
  const recLabel = makeLabelSprite('الاستقبال', { fontSize: 36, height: 0.24, bg: 'rgba(9,15,27,.86)' });
  recLabel.position.set(-3.8, 2.1, 4.9);
  root.add(recLabel);

  /* wall sign above entrance */
  const sign = makeLabelSprite('K&M DIGITAL', { fontSize: 54, height: 0.5, bg: 'rgba(6,14,26,.9)', border: 'rgba(34,211,238,.5)', color: '#bff0fb' });
  sign.position.set(0, 2.6, halfD - 0.16);
  root.add(sign);

  /* ---------- task board ---------- */
  boardCanvas = document.createElement('canvas');
  boardCanvas.width = 1400;
  boardCanvas.height = 700;
  drawBoard(boardCanvas, data);
  boardTexture = new THREE.CanvasTexture(boardCanvas);
  boardTexture.colorSpace = THREE.SRGBColorSpace;
  boardTexture.anisotropy = 4;
  boardMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(6.8, 3.5),
    new THREE.MeshBasicMaterial({ map: boardTexture })
  );
  boardMesh.position.set(0.2, 1.85, -halfD + 0.12);
  boardMesh.userData.hotspot = { type: 'board' };
  root.add(boardMesh);
  hotspots.push(boardMesh);

  const northSign = makeLabelSprite('K&M DIGITAL · مقر الشركة', { fontSize: 40, height: 0.3, bg: 'rgba(6,14,26,.9)', border: 'rgba(34,211,238,.45)', color: '#bff0fb' });
  northSign.position.set(0.2, 2.86, -halfD + 0.16);
  root.add(northSign);

  /* ---------- meeting room ---------- */
  const mr = new THREE.Group();
  const mw = 5.4, md = 3.6;
  const cx = 6.6, cz = -4.6;
  const glassH = 2.3;
  mr.add(box(mw, 0.06, md, new THREE.MeshStandardMaterial({ color: 0x142236, roughness: 0.7 }), cx, 0.03, cz));
  mr.add(box(mw, glassH, 0.05, M.glass, cx, glassH / 2, cz - md / 2));
  mr.add(box(0.05, glassH, md, M.glass, cx - mw / 2, glassH / 2, cz));
  mr.add(box(0.05, glassH, md, M.glass, cx + mw / 2, glassH / 2, cz));
  mr.add(box(mw, 0.05, 0.08, M.deskTop, cx, glassH, cz - md / 2));
  mr.add(box(0.08, 0.05, md, M.deskTop, cx - mw / 2, glassH, cz));
  mr.add(box(0.08, 0.05, md, M.deskTop, cx + mw / 2, glassH, cz));
  const table = box(2.8, 0.08, 1.2, M.deskTop, cx, 0.75, cz);
  mr.add(table);
  mr.add(box(0.3, 0.72, 0.3, M.desk, cx, 0.37, cz));
  for (let i = 0; i < 6; i += 1) {
    const side = i < 3 ? -1 : 1;
    const idx = i % 3;
    const ch = chair(cx - 0.9 + idx * 0.9, cz + side * 1.0, side === 1 ? Math.PI : 0);
    mr.add(ch);
  }
  const mrLabel = makeLabelSprite('غرفة الاجتماعات', { fontSize: 40, height: 0.32, bg: 'rgba(9,15,27,.86)' });
  mrLabel.position.set(cx, glassH + 0.35, cz - md / 2);
  mr.add(mrLabel);
  const mrHit = box(mw, glassH, md, new THREE.MeshBasicMaterial({ visible: false }), cx, glassH / 2, cz);
  mrHit.userData.hotspot = { type: 'meeting' };
  mr.add(mrHit);
  hotspots.push(mrHit);
  colliders.push({ x1: cx - mw / 2 - 0.2, z1: cz - md / 2 - 0.2, x2: cx + mw / 2 + 0.2, z2: cz + md / 2 + 0.2 });
  root.add(mr);

  /* ---------- department zones ---------- */
  const ZONES = {
    mgmt: { x: -7.4, z: -4.2, w: 4.2, d: 3.0 },
    ops: { x: -7.4, z: -0.9, w: 4.2, d: 3.0 },
    prod: { x: -7.4, z: 2.9, w: 4.2, d: 3.2 },
    sales: { x: 7.2, z: -0.9, w: 4.2, d: 3.0 },
    support: { x: 7.2, z: 2.9, w: 4.2, d: 3.2 },
  };

  data.departments.forEach((dept) => {
    const zone = ZONES[dept.id];
    if (!zone) return;
    const g = new THREE.Group();

    const rug = new THREE.Mesh(
      new THREE.PlaneGeometry(zone.w, zone.d),
      new THREE.MeshStandardMaterial({ color: new THREE.Color(dept.color), transparent: true, opacity: 0.09, roughness: 1 })
    );
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(zone.x, 0.02, zone.z);
    g.add(rug);

    const framePts = [
      new THREE.Vector3(zone.x - zone.w / 2, 0.03, zone.z - zone.d / 2),
      new THREE.Vector3(zone.x + zone.w / 2, 0.03, zone.z - zone.d / 2),
      new THREE.Vector3(zone.x + zone.w / 2, 0.03, zone.z + zone.d / 2),
      new THREE.Vector3(zone.x - zone.w / 2, 0.03, zone.z + zone.d / 2),
      new THREE.Vector3(zone.x - zone.w / 2, 0.03, zone.z - zone.d / 2),
    ];
    const frame = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(framePts),
      new THREE.LineBasicMaterial({ color: new THREE.Color(dept.color), transparent: true, opacity: 0.55 })
    );
    g.add(frame);

    // desks per people count in the zone
    const count = Math.max(1, peopleInDept(dept.id).length);
    for (let i = 0; i < count; i += 1) {
      const dx = zone.x + (i === 0 ? -0.95 : 0.95);
      const dz = zone.z + (count > 1 ? 0.1 : 0);
      const dk = deskGroup(dx, dz, 0);
      g.add(dk);
      g.add(chair(dx, dz + 0.85, Math.PI));
      colliders.push({ x1: dx - 0.95, z1: dz - 0.55, x2: dx + 0.95, z2: dz + 0.55 });
    }

    const label = makeLabelSprite(dept.name, {
      fontSize: 42, height: 0.28,
      bg: 'rgba(8,14,25,.9)', border: `${dept.color}88`, color: '#eef6ff',
    });
    label.position.set(zone.x, 2.62, zone.z);
    g.add(label);

    const hit = box(zone.w, 2.6, zone.d, new THREE.MeshBasicMaterial({ visible: false }), zone.x, 1.3, zone.z);
    hit.userData.hotspot = { type: 'dept', id: dept.id };
    g.add(hit);
    hotspots.push(hit);

    root.add(g);
  });

  /* free corner: lounge */
  const lounge = new THREE.Group();
  lounge.add(plant(-9.3, 4.4));
  lounge.add(plant(9.0, 4.4));
  lounge.add(plant(3.4, 2.2));
  lounge.add(plant(-2.0, -2.4));
  root.add(lounge);

  /* zone lights */
  Object.values(ZONES).forEach((zone) => {
    const dept = data.departments.find((d) => ZONES[d.id] === zone);
    const pl = new THREE.PointLight(new THREE.Color(dept ? dept.color : '#22d3ee'), 11, 9, 2);
    pl.position.set(zone.x, 2.75, zone.z);
    root.add(pl);
  });
  const recLight = new THREE.PointLight(0x9be8f7, 10, 10, 2);
  recLight.position.set(4.8, 2.7, 5.4);
  root.add(recLight);

  /* ---------- avatars ---------- */
  const AVATAR_SPOTS = {
    'p-owner': [-6.6, -3.4],
    'p-mona': [-6.6, -0.1],
    'p-ahmed': [-8.4, 2.0],
    'p-sara': [-6.6, 2.0],
    'p-youssef': [6.4, -0.1],
    'p-nada': [6.4, 3.4],
  };

  function buildPeople() {
    peopleNodes.forEach((node) => root.remove(node));
    peopleNodes.clear();
    for (let i = hotspots.length - 1; i >= 0; i -= 1) {
      if (hotspots[i].userData.hotspot && hotspots[i].userData.hotspot.type === 'person') hotspots.splice(i, 1);
    }
    data.people.forEach((person, idx) => {
      const dept = data.departments.find((d) => d.id === person.deptId);
      const spot = AVATAR_SPOTS[person.id] || [-1.6 + (idx % 4) * 1.7, -2.6 + Math.floor(idx / 4) * 1.7];
      const node = makeAvatar(person, dept);
      node.position.set(spot[0], 0, spot[1]);
      node.rotation.y = Math.PI;
      root.add(node);
      peopleNodes.set(person.id, node);
      hotspots.push(node);
    });
  }
  buildPeople();

  function updateBoard() {
    if (!boardCanvas) return;
    drawBoard(boardCanvas, data);
    boardTexture.needsUpdate = true;
  }

  function refreshPeople() {
    buildPeople();
    updateBoard();
  }

  function animate(t) {
    peopleNodes.forEach((node) => {
      const bob = Math.sin(t * 0.0016 + node.userData.bob) * 0.014;
      node.position.y = bob;
      if (node.userData.label) node.userData.label.position.y = 1.86 + bob;
    });
  }

  function setHover(target) {
    peopleNodes.forEach((node) => {
      const on = target && target.userData && target.userData.hotspot && target.userData.hotspot.type === 'person' && target.userData.hotspot.id === node.userData.hotspot.id;
      if (node.userData.ring) node.userData.ring.scale.setScalar(on ? 1.25 : 1);
      if (node.userData.label) node.userData.label.scale.multiplyScalar(1);
    });
  }

  return {
    root, hotspots, colliders, peopleNodes, floor, zones: ZONES,
    bounds: { x1: -halfW + 0.7, z1: -halfD + 0.7, x2: halfW - 0.7, z2: halfD - 0.7 },
    updateBoard, refreshPeople, animate, setHover,
    avatarSpot: (id) => AVATAR_SPOTS[id] || null,
  };
}
