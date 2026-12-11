import * as THREE from 'three';

// First-person rig: pointer-drag look, WASD/arrows, click-to-walk, joystick.
export class Rig {
  constructor(camera, dom, office) {
    this.camera = camera;
    this.dom = dom;
    this.office = office;
    this.pos = new THREE.Vector3(0, 0, 4.4);
    this.yaw = 0;
    this.pitch = -0.1;
    this.eye = 1.62;
    this.speed = 3.2;
    this.keys = new Set();
    this.joy = { x: 0, y: 0 };
    this.walkTarget = null;
    this.bobPhase = 0;
    this.enabled = true;

    this._dragging = false;
    this._moved = 0;
    this._last = { x: 0, y: 0 };
    this._downAt = 0;
    this._downPos = { x: 0, y: 0 };
    this.onTap = null;

    this._bind();
    this.apply();
  }

  _bind() {
    const dom = this.dom;

    dom.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      this._dragging = true;
      this._moved = 0;
      this._downAt = performance.now();
      this._downPos = { x: e.clientX, y: e.clientY };
      this._last = { x: e.clientX, y: e.clientY };
      dom.setPointerCapture(e.pointerId);
    });

    dom.addEventListener('pointermove', (e) => {
      if (!this._dragging || !this.enabled) return;
      const dx = e.clientX - this._last.x;
      const dy = e.clientY - this._last.y;
      this._last = { x: e.clientX, y: e.clientY };
      this._moved += Math.abs(dx) + Math.abs(dy);
      this.yaw -= dx * 0.0035;
      this.pitch -= dy * 0.0028;
      this.pitch = Math.max(-1.05, Math.min(0.95, this.pitch));
      this.walkTarget = null;
    });

    const end = (e) => {
      if (!this._dragging) return;
      this._dragging = false;
      const dist = Math.hypot(e.clientX - this._downPos.x, e.clientY - this._downPos.y);
      const dt = performance.now() - this._downAt;
      if (dist < 7 && dt < 600 && this.onTap) {
        const rect = dom.getBoundingClientRect();
        this.onTap(e.clientX - rect.left, e.clientY - rect.top);
      }
    };
    dom.addEventListener('pointerup', end);
    dom.addEventListener('pointercancel', () => { this._dragging = false; });

    window.addEventListener('keydown', (e) => {
      if (e.target && /input|textarea|select/i.test(e.target.tagName)) return;
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)) {
        this.keys.add(k);
        if (k.startsWith('arrow')) e.preventDefault();
        this.walkTarget = null;
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
  }

  setJoystick(x, y) { this.joy.x = x; this.joy.y = y; if (x || y) this.walkTarget = null; }

  walkTo(x, z) {
    if (this.blocked(x, z)) return;
    this.walkTarget = new THREE.Vector3(x, 0, z);
  }

  teleport(x, z, yaw) {
    this.pos.set(x, 0, z);
    if (typeof yaw === 'number') this.yaw = yaw;
    this.walkTarget = null;
    this.apply();
  }

  lookAt(x, z) {
    const dx = x - this.pos.x;
    const dz = z - this.pos.z;
    this.yaw = Math.atan2(-dx, -dz);
  }

  approach(x, z, dist = 2.2) {
    const dx = this.pos.x - x;
    const dz = this.pos.z - z;
    const len = Math.hypot(dx, dz) || 1;
    let tx = x + (dx / len) * dist;
    let tz = z + (dz / len) * dist;
    if (this.blocked(tx, tz)) { tx = this.pos.x; tz = this.pos.z; }
    this.pos.set(tx, 0, tz);
    this.lookAt(x, z);
    this.walkTarget = null;
    this.apply();
  }

  blocked(x, z) {
    const b = this.office.bounds;
    if (x < b.x1 || x > b.x2 || z < b.z1 || z > b.z2) return true;
    const cols = this.office.colliders;
    for (let i = 0; i < cols.length; i += 1) {
      const c = cols[i];
      if (x > c.x1 - 0.32 && x < c.x2 + 0.32 && z > c.z1 - 0.32 && z < c.z2 + 0.32) return true;
    }
    return false;
  }

  _move(dx, dz) {
    if (dx) {
      const nx = this.pos.x + dx;
      if (!this.blocked(nx, this.pos.z)) this.pos.x = nx;
    }
    if (dz) {
      const nz = this.pos.z + dz;
      if (!this.blocked(this.pos.x, nz)) this.pos.z = nz;
    }
  }

  update(dt) {
    if (!this.enabled) return;
    let fwd = 0;
    let strafe = 0;
    const k = this.keys;
    if (k.has('w') || k.has('arrowup')) fwd += 1;
    if (k.has('s') || k.has('arrowdown')) fwd -= 1;
    if (k.has('a') || k.has('arrowleft')) strafe -= 1;
    if (k.has('d') || k.has('arrowright')) strafe += 1;
    fwd += -this.joy.y;
    strafe += this.joy.x;

    const len = Math.hypot(fwd, strafe);
    let moving = len > 0.08;

    if (moving) {
      const run = k.has('shift') ? 1.7 : 1;
      const s = (this.speed * run * dt) / Math.max(1, len);
      const sin = Math.sin(this.yaw);
      const cos = Math.cos(this.yaw);
      // forward is -z rotated by yaw
      const dx = (strafe * cos - fwd * sin) * s;
      const dz = (-strafe * sin - fwd * cos) * s;
      this._move(dx, dz);
      this.bobPhase += dt * 9;
    } else if (this.walkTarget) {
      const dx = this.walkTarget.x - this.pos.x;
      const dz = this.walkTarget.z - this.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.18) {
        this.walkTarget = null;
      } else {
        const step = Math.min(dist, this.speed * dt);
        this._move((dx / dist) * step, (dz / dist) * step);
        this.bobPhase += dt * 9;
        moving = true;
      }
    }

    const bob = moving ? Math.sin(this.bobPhase) * 0.022 : 0;
    this.camera.position.set(this.pos.x, this.eye + bob, this.pos.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  apply() {
    this.camera.position.set(this.pos.x, this.eye, this.pos.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }
}
