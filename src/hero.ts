import * as THREE from 'three';

/*
 * You: a blocky guy (our own design) in a navy cap and navy shirt with true-blue hair.
 * The model faces +z; turn it with `face`. All sizes are in world units (you are 2 units tall).
 */

const NAVY = 0x1a2a6c;
const NAVY_DARK = 0x111c4e;
const TRUE_BLUE = 0x0073cf;
const SKIN = 0xf3e2cf;
const PANTS = 0x23262b;

const lam = (color: number) => new THREE.MeshLambertMaterial({ color });

function faceTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  x.fillStyle = '#f3e2cf';
  x.fillRect(0, 0, 128, 128);
  // Blue fringe at the top
  x.fillStyle = '#0073cf';
  x.beginPath();
  x.moveTo(0, 0);
  x.lineTo(128, 0);
  x.lineTo(128, 26);
  for (let i = 0; i <= 6; i++) x.lineTo(128 - i * 21, i % 2 ? 40 : 24);
  x.lineTo(0, 30);
  x.closePath();
  x.fill();
  // Eyes
  x.fillStyle = '#1b1b1b';
  for (const ex of [42, 86]) {
    x.beginPath();
    x.ellipse(ex, 66, 7, 10, 0, 0, Math.PI * 2);
    x.fill();
  }
  x.fillStyle = '#ffffff';
  for (const ex of [44, 88]) {
    x.beginPath();
    x.arc(ex, 62, 3, 0, Math.PI * 2);
    x.fill();
  }
  // Smile
  x.strokeStyle = '#1b1b1b';
  x.lineWidth = 6;
  x.lineCap = 'round';
  x.beginPath();
  x.arc(64, 84, 16, 0.2 * Math.PI, 0.8 * Math.PI);
  x.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  return t;
}

function shirtFront(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 96;
  const x = c.getContext('2d')!;
  x.fillStyle = '#1a2a6c';
  x.fillRect(0, 0, 96, 96);
  // Collar
  x.fillStyle = '#111c4e';
  x.beginPath();
  x.moveTo(30, 0);
  x.lineTo(48, 18);
  x.lineTo(66, 0);
  x.closePath();
  x.fill();
  // A little gold star badge
  x.fillStyle = '#ffca28';
  x.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 ? 4 : 10;
    x.lineTo(66 + Math.cos(a) * r, 34 + Math.sin(a) * r);
  }
  x.closePath();
  x.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  return t;
}

export type HeroPose = 'stand' | 'walk' | 'jump' | 'dash' | 'swing' | 'ready' | 'hurt' | 'lie' | 'defend' | 'cheer';

export class Hero {
  readonly root = new THREE.Group();
  /** Turns to face where you walk. */
  readonly body = new THREE.Group();
  private legL = new THREE.Group();
  private legR = new THREE.Group();
  private armL = new THREE.Group();
  private armR = new THREE.Group();
  private head = new THREE.Group();
  private stick: THREE.Group;
  private sword: THREE.Group;
  private shadow: THREE.Mesh;
  private mats: THREE.MeshLambertMaterial[] = [];
  pos = new THREE.Vector3();
  /** -1 left, 1 right. */
  dir = 1;
  /** 0 = side-on; turning to face the camera or away while walking up/down. */
  depthLook = 0;
  private yaw = Math.PI / 2;
  pose: HeroPose = 'stand';
  /** 0..1 through a swing. */
  swingK = 0;
  hurtT = 0;
  weapon: 'none' | 'stick' | 'sword' = 'none';
  groundY = 0;
  private t = 0;

  constructor() {
    const box = (w: number, h: number, d: number, m: THREE.Material | THREE.Material[]) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      mesh.castShadow = true;
      return mesh;
    };
    const m = (c: number) => {
      const mat = lam(c);
      this.mats.push(mat);
      return mat;
    };
    // Legs (pivot at the hip)
    for (const [g, x] of [
      [this.legL, 0.19],
      [this.legR, -0.19],
    ] as [THREE.Group, number][]) {
      g.position.set(x, 0.82, 0);
      const leg = box(0.34, 0.7, 0.36, m(PANTS));
      leg.position.y = -0.35;
      const shoe = box(0.36, 0.14, 0.42, m(0xeeeeee));
      shoe.position.set(0, -0.75, 0.03);
      const stripe = box(0.37, 0.05, 0.43, m(0x212121));
      stripe.position.set(0, -0.7, 0.03);
      g.add(leg, shoe, stripe);
      this.body.add(g);
    }
    // Torso
    const front = shirtFront();
    const tMat = m(NAVY);
    const tFront = new THREE.MeshLambertMaterial({ map: front });
    this.mats.push(tFront);
    const torso = box(0.78, 0.72, 0.42, [tMat, tMat, tMat, tMat, tFront, tMat]);
    torso.position.y = 1.18;
    const belt = box(0.8, 0.08, 0.44, m(0x3e2723));
    belt.position.y = 0.84;
    this.body.add(torso, belt);
    // Arms (pivot at the shoulder): short navy sleeves, then the arm.
    for (const [g, x] of [
      [this.armL, 0.52],
      [this.armR, -0.52],
    ] as [THREE.Group, number][]) {
      g.position.set(x, 1.48, 0);
      const sleeve = box(0.27, 0.3, 0.32, m(NAVY_DARK));
      sleeve.position.y = -0.12;
      const arm = box(0.24, 0.48, 0.26, m(SKIN));
      arm.position.y = -0.48;
      g.add(sleeve, arm);
      this.body.add(g);
    }
    // Head with the face, the hair and the cap
    this.head.position.y = 1.54;
    const skin = m(SKIN);
    const faceMat = new THREE.MeshLambertMaterial({ map: faceTexture() });
    this.mats.push(faceMat);
    const head = box(0.56, 0.52, 0.52, [skin, skin, skin, skin, faceMat, skin]);
    head.position.y = 0.28;
    this.head.add(head);
    const hair = m(TRUE_BLUE);
    // Hair sticking out at the sides and the back, and spikes on top
    for (const [x, y, z, w, h, d] of [
      [0.3, 0.4, -0.02, 0.08, 0.26, 0.5],
      [-0.3, 0.4, -0.02, 0.08, 0.26, 0.5],
      [0, 0.36, -0.29, 0.6, 0.34, 0.08],
      [0.18, 0.12, -0.27, 0.12, 0.14, 0.06],
      [-0.18, 0.12, -0.27, 0.12, 0.14, 0.06],
    ])
    {
      const b = box(w, h, d, hair);
      b.position.set(x, y, z);
      this.head.add(b);
    }
    for (const [x, z, r] of [
      [0.2, -0.22, 0.3],
      [-0.2, -0.22, -0.3],
      [0, -0.3, 0],
    ]) {
      const spike = box(0.16, 0.22, 0.16, hair);
      spike.position.set(x, 0.62, z);
      spike.rotation.set(-0.5, 0, r);
      this.head.add(spike);
    }
    // Navy cap: the crown and a brim at the front
    const cap = m(NAVY);
    const crown = box(0.6, 0.2, 0.56, cap);
    crown.position.y = 0.62;
    const brim = box(0.58, 0.06, 0.3, m(NAVY_DARK));
    brim.position.set(0, 0.54, 0.38);
    const logo = box(0.14, 0.12, 0.02, m(0xffca28));
    logo.position.set(0, 0.63, 0.285);
    this.head.add(crown, brim, logo);
    this.body.add(this.head);
    // Weapons in the right hand
    this.stick = new THREE.Group();
    const wood = m(0x8d5524);
    const s1 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.0, 8), wood);
    s1.castShadow = true;
    s1.position.y = 0.4;
    const twig = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.25, 6), wood);
    twig.position.set(0.08, 0.55, 0);
    twig.rotation.z = -0.8;
    this.stick.add(s1, twig);
    this.sword = new THREE.Group();
    const blade = box(0.09, 0.95, 0.2, m(0xd7b98e));
    blade.position.y = 0.62;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.2, 4), m(0xd7b98e));
    tip.scale.set(0.45, 1, 1);
    tip.rotation.y = Math.PI / 4;
    tip.position.y = 1.19;
    const guard = box(0.14, 0.08, 0.5, m(0x8d6e63));
    guard.position.y = 0.12;
    const grip = box(0.1, 0.3, 0.1, m(0x5d4037));
    grip.position.y = -0.03;
    this.sword.add(blade, tip, guard, grip);
    for (const w of [this.stick, this.sword]) {
      w.position.set(0, -0.68, 0.06);
      w.rotation.x = Math.PI / 2 - 0.25;
      this.armR.add(w);
    }
    this.body.rotation.order = 'YXZ';
    this.root.add(this.body);
    // A soft round shadow
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.5, 24), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.25, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.root.add(this.shadow);
  }

  face(dir: number) {
    this.dir = dir;
  }

  update(dt: number) {
    this.t += dt;
    this.hurtT = Math.max(0, this.hurtT - dt);
    this.root.position.copy(this.pos);
    this.shadow.position.y = this.groundY - this.pos.y + 0.03;
    const sh = Math.max(0.4, 1 - (this.pos.y - this.groundY) * 0.3);
    this.shadow.scale.setScalar(sh);
    // Turn smoothly
    const want =
      this.pose === 'lie' ? 0 : this.depthLook > 0 ? this.dir * 0.35 : this.depthLook < 0 ? this.dir * (Math.PI - 0.5) : this.dir * (this.pose === 'walk' || this.pose === 'dash' || this.pose === 'swing' ? Math.PI / 2 : 1.05);
    this.yaw += (want - this.yaw) * Math.min(1, dt * 14);
    this.body.rotation.set(0, this.yaw, 0);
    this.body.position.set(0, 0, 0);
    this.stick.visible = this.weapon === 'stick';
    this.sword.visible = this.weapon === 'sword';
    const p = this.pose;
    const t = this.t;
    let legA = 0;
    let armLA = 0;
    let armRA = this.weapon !== 'none' ? -0.35 : 0;
    let lean = 0;
    let bob = Math.sin(t * 2) * 0.01;
    if (p === 'walk') {
      const s = Math.sin(t * 11);
      legA = s * 0.7;
      armLA = -s * 0.6;
      armRA += s * 0.5;
      bob = Math.abs(Math.cos(t * 11)) * 0.05;
    } else if (p === 'jump') {
      legA = 0.5;
      armLA = -2.6;
      armRA = -2.4;
    } else if (p === 'dash') {
      legA = 0.9;
      armLA = 1.1;
      armRA = 1.1;
      lean = 0.45;
    } else if (p === 'swing') {
      armRA = -2.9 + this.swingK * 2.7;
      armLA = 0.4;
      lean = 0.1 + this.swingK * 0.15;
    } else if (p === 'ready') {
      armRA = -2.7 + Math.sin(t * 8) * 0.05;
      armLA = 0.3;
      lean = -0.05;
    } else if (p === 'defend') {
      armRA = -1.4;
      armLA = -1.4;
      lean = -0.1;
    } else if (p === 'cheer') {
      armRA = -2.9;
      armLA = -2.9;
      bob = Math.abs(Math.sin(t * 8)) * 0.15;
    } else if (p === 'hurt') {
      lean = -0.35;
      armLA = 0.6;
      armRA = 0.6;
    }
    this.legL.rotation.x = legA;
    this.legR.rotation.x = p === 'dash' ? -0.6 : -legA;
    this.armL.rotation.x = armLA;
    this.armR.rotation.x = armRA;
    this.armL.rotation.z = p === 'cheer' ? 0.3 : 0;
    this.armR.rotation.z = p === 'cheer' ? -0.3 : 0;
    // Lean forward (around the hips)
    this.body.rotation.x = lean;
    this.body.position.y = bob;
    if (p === 'lie') {
      // Lying on your back in bed
      this.body.rotation.set(0, 0, 0);
      this.root.rotation.set(0, 0, Math.PI / 2);
      this.legL.rotation.x = this.legR.rotation.x = this.armL.rotation.x = this.armR.rotation.x = 0;
    } else this.root.rotation.set(0, 0, 0);
    // Red flash when you get hit
    const red = this.hurtT > 0 && Math.floor(this.hurtT * 20) % 2 === 0;
    for (const mt of this.mats) mt.emissive.setHex(red ? 0x880000 : 0x000000);
  }
}
