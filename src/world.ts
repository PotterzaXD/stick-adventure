import * as THREE from 'three';
import { woodenSword, type Ctx } from './paper';

/*
 * The places in the world, built from paper-coloured blocks. x goes right, y goes up, z comes toward the screen.
 * The camera looks from the front (side-on), so you walk left and right, and up/down moves you away from or
 * toward the screen.
 */

export type AreaId = 'room' | 'yard' | 'path' | 'town' | 'hq' | 'hq2';

export interface Wall {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  on: () => boolean;
}

export interface Area {
  id: AreaId;
  group: THREE.Group;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  outside: boolean;
  sky: number;
  ground: (x: number, z: number) => number;
  walls: Wall[];
  /** Things the story moves, breaks or hides. */
  things: Record<string, THREE.Object3D>;
  /** Things that move by themselves (clouds, the flag). */
  tick?: (t: number) => void;
}

const lamCache = new Map<string, THREE.MeshLambertMaterial>();
const mat = (color: number) => {
  const k = color.toString(16);
  let m = lamCache.get(k);
  if (!m) lamCache.set(k, (m = new THREE.MeshLambertMaterial({ color })));
  return m;
};

function box(g: THREE.Object3D, w: number, h: number, d: number, color: number | THREE.Material, x: number, y: number, z: number, shadow = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof color === 'number' ? mat(color) : color);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  m.receiveShadow = true;
  g.add(m);
  return m;
}

/** A box sitting on y = y0 (easier to place). */
const block = (g: THREE.Object3D, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: number | THREE.Material, shadow = true) =>
  box(g, x1 - x0, y1 - y0, z1 - z0, color, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, shadow);

function canvasTex(w: number, h: number, draw: (c: Ctx) => void, nearest = false) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (nearest) t.magFilter = THREE.NearestFilter;
  t.anisotropy = 4;
  return t;
}

/** A flat paper picture facing the camera (signs, posters, windows). */
function picture(g: THREE.Object3D, w: number, h: number, x: number, y: number, z: number, px: number, draw: (c: Ctx, W: number, H: number) => void) {
  const W = Math.round(w * px);
  const H = Math.round(h * px);
  const tex = canvasTex(W, H, (c) => draw(c, W, H));
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: tex, transparent: true, alphaTest: 0.05 }));
  m.position.set(x, y, z);
  g.add(m);
  return m;
}

function paperSign(c: Ctx, W: number, H: number, bg: string, lines: [string, number, string][]) {
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, W, H);
  c.fillStyle = bg;
  c.fillRect(8, 8, W - 16, H - 16);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const total = lines.reduce((s, l) => s + l[1] * 1.15, 0);
  let y = H / 2 - total / 2;
  for (const [text, size, color] of lines) {
    c.font = `900 ${size}px "Baloo 2", system-ui, sans-serif`;
    c.fillStyle = color;
    c.fillText(text, W / 2, y + size * 0.6);
    y += size * 1.15;
  }
}

/** Repeating floor or wall pattern. */
function pattern(w: number, h: number, draw: (c: Ctx) => void, repX: number, repY: number) {
  const t = canvasTex(w, h, draw);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repX, repY);
  return new THREE.MeshLambertMaterial({ map: t });
}

const woodFloor = (rx: number, ry: number) =>
  pattern(
    128,
    128,
    (c) => {
      c.fillStyle = '#8d6e63';
      c.fillRect(0, 0, 128, 128);
      c.strokeStyle = 'rgba(62,39,35,0.45)';
      c.lineWidth = 4;
      for (let y = 0; y < 128; y += 32) {
        c.beginPath();
        c.moveTo(0, y);
        c.lineTo(128, y);
        c.stroke();
        const off = (y / 32) % 2 ? 40 : 90;
        c.beginPath();
        c.moveTo(off, y);
        c.lineTo(off, y + 32);
        c.stroke();
      }
    },
    rx,
    ry,
  );

const tileFloor = (rx: number, ry: number, a = '#b0bec5', b = '#cfd8dc') =>
  pattern(
    64,
    64,
    (c) => {
      c.fillStyle = a;
      c.fillRect(0, 0, 64, 64);
      c.fillStyle = b;
      c.fillRect(0, 0, 32, 32);
      c.fillRect(32, 32, 32, 32);
    },
    rx,
    ry,
  );

const grass = (rx: number, ry: number) =>
  pattern(
    64,
    64,
    (c) => {
      c.fillStyle = '#7cb342';
      c.fillRect(0, 0, 64, 64);
      c.fillStyle = '#8bc34a';
      for (let i = 0; i < 18; i++) c.fillRect((i * 37) % 64, (i * 23) % 64, 4, 8);
    },
    rx,
    ry,
  );

const stripes = (rx: number, ry: number, a: string, b: string) =>
  pattern(
    64,
    64,
    (c) => {
      c.fillStyle = a;
      c.fillRect(0, 0, 64, 64);
      c.fillStyle = b;
      c.fillRect(0, 0, 26, 64);
    },
    rx,
    ry,
  );

const brick = (rx: number, ry: number, a: string, b: string) =>
  pattern(
    128,
    64,
    (c) => {
      c.fillStyle = a;
      c.fillRect(0, 0, 128, 64);
      c.strokeStyle = b;
      c.lineWidth = 3;
      for (let y = 0; y <= 64; y += 16) {
        c.beginPath();
        c.moveTo(0, y);
        c.lineTo(128, y);
        c.stroke();
        for (let x = (y / 16) % 2 ? 0 : 32; x < 128; x += 64) {
          c.beginPath();
          c.moveTo(x, y);
          c.lineTo(x, y + 16);
          c.stroke();
        }
      }
    },
    rx,
    ry,
  );

function tree(g: THREE.Object3D, x: number, z: number, s = 1) {
  block(g, x - 0.18 * s, x + 0.18 * s, 0, 2 * s, z - 0.18 * s, z + 0.18 * s, 0x6d4c41);
  for (const [dx, dy, r] of [
    [0, 2.6, 1.1],
    [-0.6, 2.2, 0.75],
    [0.6, 2.3, 0.8],
  ]) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r * s, 0), mat(0x43a047));
    m.position.set(x + dx * s, dy * s, z);
    m.castShadow = true;
    g.add(m);
  }
}

function bush(g: THREE.Object3D, x: number, z: number, s = 1, color = 0x388e3c) {
  const grp = new THREE.Group();
  for (const [dx, dy, r] of [
    [0, 0.5, 0.75],
    [-0.65, 0.35, 0.55],
    [0.65, 0.38, 0.58],
    [0.1, 0.95, 0.5],
  ]) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r * s, 1), mat(color));
    m.position.set(dx * s, dy * s, 0);
    m.castShadow = true;
    grp.add(m);
  }
  grp.position.set(x, 0, z);
  g.add(grp);
  return grp;
}

function rock(g: THREE.Object3D, x: number, y: number, z: number, r: number) {
  const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), mat(0x9e9e9e));
  m.position.set(x, y + r * 0.6, z);
  m.rotation.set(x, z, y);
  m.castShadow = true;
  g.add(m);
  return m;
}

function clouds(g: THREE.Object3D, x0: number, x1: number) {
  const list: THREE.Group[] = [];
  for (let x = x0; x < x1; x += 9) {
    const c = new THREE.Group();
    for (const [dx, dy, r] of [
      [0, 0, 0.9],
      [0.9, 0.25, 1.1],
      [1.9, 0, 0.8],
    ]) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      m.position.set(dx, dy, 0);
      m.scale.z = 0.4;
      c.add(m);
    }
    c.position.set(x + (x % 5), 8 + (x % 3), -16);
    g.add(c);
    list.push(c);
  }
  return list;
}

function sky(g: THREE.Object3D, x0: number, x1: number) {
  // Far green hills with a white paper edge
  for (let x = x0 - 6; x < x1 + 6; x += 7) {
    const r = 4 + ((x * 7) % 3);
    const edge = new THREE.Mesh(new THREE.CircleGeometry(r + 0.15, 32, 0, Math.PI), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    edge.position.set(x, -0.5, -14);
    const hill = new THREE.Mesh(new THREE.CircleGeometry(r, 32, 0, Math.PI), new THREE.MeshBasicMaterial({ color: (x / 7) % 2 ? 0x9ccc65 : 0x8bc34a }));
    hill.position.set(x, -0.5, -13.9);
    g.add(edge, hill);
  }
  const sun = new THREE.Mesh(new THREE.CircleGeometry(1.4, 32), new THREE.MeshBasicMaterial({ color: 0xfff59d }));
  sun.position.set(x1 - 4, 10, -17);
  g.add(sun);
  return clouds(g, x0 - 4, x1 + 4);
}

/** A grassy hill with a dark tunnel arch facing the screen. */
function tunnelHill(g: THREE.Object3D, x: number, label?: string) {
  const hill = new THREE.Mesh(new THREE.SphereGeometry(4.6, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x558b2f));
  hill.scale.set(1, 1.1, 0.5);
  hill.position.set(x, 0, -5.3);
  hill.receiveShadow = true;
  g.add(hill);
  // The dark tunnel opening, and a brown frame around it
  const shape = new THREE.Shape();
  shape.moveTo(-1.5, 0);
  shape.lineTo(-1.5, 1.8);
  shape.absarc(0, 1.8, 1.5, Math.PI, 0, true);
  shape.lineTo(1.5, 0);
  shape.closePath();
  const frame = new THREE.Mesh(new THREE.ShapeGeometry(shape), mat(0x8d6e63));
  frame.scale.set(1.15, 1.08, 1);
  frame.position.set(x, 0, 0.42);
  const hole = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ color: 0x1c262b }));
  hole.position.set(x, 0, 0.45);
  const tunnelGroup = new THREE.Group();
  tunnelGroup.add(frame, hole);
  tunnelGroup.position.z = -3.15;
  g.add(tunnelGroup);
  // A dark floor going into the hill so you walk into the dark
  block(g, x - 1.7, x + 1.7, 0, 0.012, -2.75, 0.2, 0x5d4037, false);
  if (label) picture(g, 2.2, 0.7, x, 4.4, -2.6, 100, (c, W, H) => paperSign(c, W, H, '#fff3e0', [[label, 46, '#3e2723']]));
}

/** Boards and rocks across the way. */
function blockage(g: THREE.Object3D, x: number, z0: number, z1: number) {
  const grp = new THREE.Group();
  const boards: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const b = box(grp, 0.18, 0.32, z1 - z0 + 0.4, 0xa1887f, 0, 0.35 + i * 0.5, 0);
    b.rotation.x = i % 2 ? 0.08 : -0.1;
    boards.push(b);
  }
  for (const zz of [z0 + 0.3, (z0 + z1) / 2, z1 - 0.3]) {
    const p = box(grp, 0.22, 2.2, 0.22, 0x6d4c41, -0.18, 1.1, zz);
    boards.push(p);
  }
  for (const [dz, r] of [
    [-1, 0.45],
    [0.2, 0.55],
    [1.3, 0.4],
  ])
    boards.push(rock(grp, 0.25, 0, (z0 + z1) / 2 + dz, r) as THREE.Mesh);
  grp.position.set(x, 0, (z0 + z1) / 2);
  for (const b of boards) b.position.z -= (z0 + z1) / 2 - (z0 + z1) / 2;
  g.add(grp);
  return grp;
}

/** A house in the town. */
function house(g: THREE.Object3D, x: number, w: number, color: number, roof: number) {
  block(g, x, x + w, 0, 3, -6.5, -4, color);
  const r = new THREE.Mesh(new THREE.CylinderGeometry(0.01, (w / 2) * 1.25, 1.6, 4, 1), mat(roof));
  r.rotation.y = Math.PI / 4;
  r.scale.set(1, 1, 0.55);
  r.position.set(x + w / 2, 3.8, -5.25);
  r.castShadow = true;
  g.add(r);
  block(g, x + w / 2 - 0.4, x + w / 2 + 0.4, 0, 1.4, -4.02, -3.95, 0x6d4c41);
  block(g, x + 0.4, x + 1.2, 1.6, 2.4, -4.02, -3.95, 0x81d4fa);
}

function wipTape(g: THREE.Object3D, x: number) {
  picture(g, 0.6, 3, x, 1.5, -2.4, 60, (c, W, H) => {
    c.fillStyle = '#ffd600';
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#212121';
    for (let y = -W; y < H; y += 30) {
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(W, y + W);
      c.lineTo(W, y + W + 14);
      c.lineTo(0, y + 14);
      c.closePath();
      c.fill();
    }
  });
}

// ---------------------------------------------------------------- the places

export function buildArea(id: AreaId, flag: (f: string) => boolean): Area {
  const g = new THREE.Group();
  const things: Record<string, THREE.Object3D> = {};
  const walls: Wall[] = [];
  let tick: ((t: number) => void) | undefined;
  const flat = () => 0;

  if (id === 'room') {
    // Tutorial Dave's room: the same room as before, now in 3D.
    block(g, -0.5, 22.5, -0.3, 0, -3, 9, woodFloor(8, 4));
    block(g, -0.5, 22.5, 0, 7.5, -3.4, -3, stripes(14, 1, '#ffe0b2', '#ffd59a'));
    block(g, -0.5, 22.5, 0, 0.35, -3.0, -2.85, 0x6d4c41);
    block(g, -0.8, -0.3, 0, 7.5, -3.4, 3, stripes(4, 1, '#ffe0b2', '#ffd59a'));
    block(g, 22.3, 22.8, 0, 7.5, -3.4, 3, stripes(4, 1, '#ffe0b2', '#ffd59a'));
    block(g, -0.5, 22.5, 7.2, 7.5, -3.4, 3, 0xbcaaa4, false);
    // The bed (left)
    block(g, 0.4, 4.6, 0, 0.5, -1.4, 0.6, 0x6d4c41);
    block(g, 0.5, 4.5, 0.5, 0.78, -1.3, 0.5, 0x5c6bc0);
    block(g, 0.6, 1.4, 0.78, 0.98, -1.1, 0.3, 0xffffff);
    block(g, 0.2, 0.45, 0, 1.6, -1.4, 0.6, 0x6d4c41);
    block(g, 4.5, 4.75, 0, 1.0, -1.4, 0.6, 0x6d4c41);
    // Desk with a computer
    block(g, 6, 8.4, 1.1, 1.25, -2.9, -1.9, 0xa1887f);
    for (const x of [6.15, 8.25]) block(g, x - 0.1, x + 0.1, 0, 1.1, -2.85, -1.95, 0x6d4c41);
    block(g, 6.6, 7.8, 1.25, 2.1, -2.75, -2.45, 0x37474f);
    block(g, 6.68, 7.72, 1.33, 2.02, -2.45, -2.43, 0x4fc3f7);
    // Window with the sun
    picture(g, 2.4, 1.9, 9.8, 3.6, -2.98, 100, (c, W, H) => {
      c.fillStyle = '#5d4037';
      c.fillRect(0, 0, W, H);
      c.fillStyle = '#81d4fa';
      c.fillRect(10, 10, W - 20, H - 20);
      c.fillStyle = '#fff59d';
      c.beginPath();
      c.arc(W - 60, 50, 24, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#5d4037';
      c.fillRect(W / 2 - 5, 0, 10, H);
      c.fillRect(0, H / 2 - 5, W, 10);
    });
    // Dave's poster
    const poster = picture(g, 1.8, 1.4, 13, 3.6, -2.97, 100, (c, W, H) =>
      paperSign(c, W, H, '#ef5350', [
        ["DAVE'S", 40, '#ffffff'],
        ['ROOM', 40, '#ffffff'],
        ['KEEP OUT!', 24, '#ffeb3b'],
      ]),
    );
    poster.rotation.z = 0.05;
    // Bookshelf
    block(g, 15.2, 16.9, 0, 3.4, -2.95, -2.2, 0x795548);
    const colors = [0xe53935, 0x1e88e5, 0x43a047, 0xfdd835, 0x8e24aa];
    for (let r = 0; r < 4; r++) {
      block(g, 15.3, 16.8, 0.15 + r * 0.82, 0.22 + r * 0.82, -2.95, -2.15, 0x5d4037);
      for (let b = 0; b < 5; b++) block(g, 15.42 + b * 0.28, 15.62 + b * 0.28, 0.22 + r * 0.82, 0.78 + r * 0.82, -2.8, -2.25, colors[(b + r) % 5]);
    }
    // Plant
    block(g, 18.2, 18.8, 0, 0.6, -2.7, -2.1, 0xd84315);
    bush(g, 18.5, -2.4, 0.5, 0x43a047).position.y = 0.55;
    // Rug
    const rug = new THREE.Mesh(new THREE.CircleGeometry(2.2, 32), mat(0xab47bc));
    rug.rotation.x = -Math.PI / 2;
    rug.scale.y = 0.45;
    rug.position.set(11, 0.01, 0.2);
    rug.receiveShadow = true;
    g.add(rug);
    // Ceiling lamp
    block(g, 10.97, 11.03, 5.8, 7.2, -0.05, 0.05, 0x5d4037, false);
    const lamp = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.5, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff176, side: THREE.DoubleSide }));
    lamp.position.set(11, 5.6, 0);
    g.add(lamp);
    // The door (right end of the back wall)
    block(g, 19.9, 21.5, 0, 3, -2.98, -2.88, 0xa1887f);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), mat(0xffd54f));
    knob.position.set(20.15, 1.45, -2.82);
    g.add(knob);
    things.doorArrow = picture(g, 0.9, 0.6, 20.7, 3.5, -2.8, 100, (c, W, H) => paperSign(c, W, H, '#fff3e0', [['🚪 →', 40, '#e65100']]));
    return { id, group: g, x0: 0.6, x1: 21.6, z0: -2.0, z1: 1.8, outside: false, sky: 0x3e2723, ground: flat, walls, things };
  }

  if (id === 'yard') {
    block(g, -6, 30, -0.3, 0, -16, 10, grass(18, 13));
    block(g, -6, 30, 0, 0.012, -0.3, 1.2, 0xd7b98e, false);
    const cl = sky(g, -6, 30);
    tunnelHill(g, -0.2, 'HQ ←');
    tree(g, 9, -3);
    tree(g, 12.5, -3.4, 1.15);
    bush(g, 6, -2.8, 0.7);
    bush(g, 15.5, -2.8, 0.6);
    // Dave's house (right)
    block(g, 17.5, 25, 0, 4.4, -7.5, -3.2, 0xffcc80);
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 5.6, 2.6, 4, 1), mat(0xe53935));
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1, 1, 0.6);
    roof.position.set(21.25, 5.7, -5.35);
    roof.castShadow = true;
    g.add(roof);
    block(g, 19.9, 21.3, 0, 2.6, -3.22, -3.12, 0x8d6e63);
    block(g, 22.5, 23.8, 2, 3.1, -3.22, -3.12, 0x81d4fa);
    picture(g, 2, 0.6, 21.25, 3.6, -3.1, 100, (c, W, H) => paperSign(c, W, H, '#e53935', [["DAVE'S", 44, '#ffffff']]));
    things.blockage = blockage(g, 3.4, -2.3, 2.2);
    walls.push({ x0: 2.9, x1: 3.9, z0: -3, z1: 3, on: () => !flag('blockage1') });
    tick = (t) => cl.forEach((c, i) => (c.position.x += Math.sin(t * 0.1 + i) * 0.002));
    return { id, group: g, x0: 0.7, x1: 24.5, z0: -2.0, z1: 2.0, outside: true, sky: 0x9fdcfb, ground: flat, walls, things, tick };
  }

  if (id === 'path') {
    block(g, -6, 36, -0.3, 0, -16, 10, grass(20, 13));
    block(g, -6, 36, 0, 0.012, -0.3, 1.2, 0xd7b98e, false);
    const cl = sky(g, -6, 36);
    tunnelHill(g, -0.2);
    tunnelHill(g, 30.2);
    tree(g, 6, -3.2);
    tree(g, 17, -3.6, 1.2);
    tree(g, 23, -3.1, 0.9);
    bush(g, 10, -2.7, 0.6, 0x43a047);
    bush(g, 20, -2.6, 0.5);
    rock(g, 13, 0, -2.4, 0.5);
    rock(g, 26, 0, 1.9, 0.35);
    // Fence along the back
    for (let x = 3; x < 27; x += 1.2) block(g, x - 0.06, x + 0.06, 0, 0.9, -2.75, -2.65, 0xffffff);
    block(g, 3, 27, 0.55, 0.68, -2.76, -2.64, 0xffffff);
    // A signpost
    block(g, 14.95, 15.15, 0, 1.8, -2.4, -2.2, 0x6d4c41);
    picture(g, 1.5, 0.55, 15.05, 1.7, -2.15, 100, (c, W, H) => paperSign(c, W, H, '#a1887f', [['← HQ', 40, '#ffffff']]));
    // Flowers
    for (let i = 0; i < 16; i++) {
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), mat([0xf06292, 0xfff176, 0xffffff, 0xba68c8][i % 4]));
      f.position.set(2 + ((i * 1.7) % 25), 0.12, -1.9 + ((i * 0.77) % 0.6));
      g.add(f);
    }
    tick = (t) => cl.forEach((c, i) => (c.position.x += Math.sin(t * 0.1 + i) * 0.002));
    return { id, group: g, x0: 0.7, x1: 29.3, z0: -2.0, z1: 2.0, outside: true, sky: 0x9fdcfb, ground: flat, walls, things, tick };
  }

  if (id === 'town') {
    block(g, -6, 62, -0.3, 0, -16, 10, grass(30, 13));
    block(g, -6, 62, 0, 0.012, -2.6, 2.2, tileFloor(40, 3, '#bdbdbd', '#cfcfcf'), false);
    const cl = sky(g, -6, 62);
    tunnelHill(g, -0.2);
    house(g, 5, 3, 0x4fc3f7, 0x1565c0);
    house(g, 10, 3.5, 0xf06292, 0xad1457);
    house(g, 16, 3, 0xaed581, 0x558b2f);
    house(g, 21.5, 3.4, 0xba68c8, 0x6a1b9a);
    tree(g, 26.8, -4.2, 0.9);
    // The Headquarters
    block(g, 29, 43, 0, 7, -9, -3.4, brick(6, 4, '#546e7a', '#455a64'));
    block(g, 31, 41, 7, 8.4, -8.5, -4, 0x37474f);
    for (let r = 0; r < 2; r++) for (let c = 0; c < 6; c++) if (!(r === 0 && (c === 2 || c === 3))) block(g, 29.8 + c * 2.15, 30.9 + c * 2.15, 1.6 + r * 2.1, 2.7 + r * 2.1, -3.42, -3.35, 0x90caf9, false);
    block(g, 35.1, 36.9, 0, 2.6, -3.44, -3.3, 0x263238);
    block(g, 34.8, 37.2, 2.6, 2.8, -3.44, -3.2, 0x37474f);
    picture(g, 6, 1.1, 36, 6.15, -3.36, 100, (c, W, H) => paperSign(c, W, H, '#37474f', [['HEADQUARTERS', 66, '#ffd54f']]));
    block(g, 35.95, 36.05, 8.4, 11.3, -6.3, -6.2, 0xeeeeee);
    const flagMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.8, 8, 1), new THREE.MeshLambertMaterial({ color: 0xe53935, side: THREE.DoubleSide }));
    flagMesh.position.set(36.75, 10.8, -6.25);
    g.add(flagMesh);
    things.hqArrow = picture(g, 0.9, 0.6, 36, 3.4, -3.2, 100, (c, W, H) => paperSign(c, W, H, '#fff3e0', [['↑', 44, '#e65100']]));
    // The blocked pathway on the right of the Headquarters, with the wooden sword sign
    block(g, 44, 62, 0, 0.02, -2.6, 2.2, 0xd7b98e, false);
    block(g, 45.4, 45.6, 0, 1.6, -2.35, -2.15, 0x6d4c41);
    picture(g, 1.5, 1.1, 45.5, 1.9, -2.1, 120, (c, W, H) => {
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, W, H);
      c.fillStyle = '#c8a165';
      c.fillRect(8, 8, W - 16, H - 16);
      c.save();
      c.translate(W / 2 - 40, H / 2 + 6);
      c.rotate(-0.35);
      woodenSword(c, 0.9);
      c.restore();
    });
    things.blockage = blockage(g, 48.5, -2.6, 2.2);
    walls.push({ x0: 48, x1: 49, z0: -3, z1: 3, on: () => !flag('blockage2') });
    wipTape(g, 56.5);
    tree(g, 52, -3.4, 0.9);
    bush(g, 54, -2.9, 0.6);
    const pos = flagMesh.geometry.attributes.position as THREE.BufferAttribute;
    const base = Float32Array.from(pos.array as Float32Array);
    tick = (t) => {
      cl.forEach((c, i) => (c.position.x += Math.sin(t * 0.1 + i) * 0.002));
      for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin(t * 5 + base[i * 3] * 3) * 0.12 * (base[i * 3] + 0.7));
      pos.needsUpdate = true;
    };
    return { id, group: g, x0: 0.7, x1: 57, z0: -2.4, z1: 2.0, outside: true, sky: 0x9fdcfb, ground: flat, walls, things, tick };
  }

  if (id === 'hq') {
    // Lobby floor, stairs up, the upper hall with the broken floor, and the door to the next hall.
    const tiles = tileFloor(12, 3);
    block(g, -0.5, 18.2, -0.3, 0, -3, 2.4, tiles);
    block(g, -0.5, 47, -0.3, 0, 2.4, 9, tileFloor(16, 3));
    block(g, -0.5, 47, 0, 11, -3.4, -3, brick(16, 4, '#cfd8dc', '#b0bec5'));
    block(g, -0.8, -0.3, 0, 11, -3.4, 3, 0xb0bec5);
    block(g, 46.3, 46.8, 0, 11, -3.4, 3, 0xb0bec5);
    // Entrance door (left)
    block(g, 0.4, 2.2, 0, 2.8, -2.98, -2.88, 0x263238);
    picture(g, 0.9, 0.6, 1.3, 3.3, -2.85, 100, (c, W, H) => paperSign(c, W, H, '#fff3e0', [['← EXIT', 30, '#2e7d32']]));
    picture(g, 3.6, 1.3, 9, 4.6, -2.95, 100, (c, W, H) => paperSign(c, W, H, '#37474f', [['HQ', 50, '#ffd54f'], ['LOBBY', 34, '#ffffff']]));
    bush(g, 4.5, -2.4, 0.55);
    bush(g, 15.5, -2.4, 0.55);
    block(g, 12.4, 13.6, 0, 0.5, -2.8, -2.2, 0x8d6e63);
    // Stairs: 8 steps up to the upper floor (y = 4)
    for (let i = 0; i < 8; i++) block(g, 18 + i * 0.75, 18.75 + i * 0.75, 0, 0.5 + i * 0.5, -3, 2.4, i % 2 ? 0x90a4ae : 0x78909c);
    // Upper floor, with a hole at x 34-38 (only a thin strip at the back is left)
    const up = (w: number, d: number) => tileFloor(w / 1.2, d / 1.2, '#a1887f', '#bcaaa4');
    block(g, 24, 34, 0, 4, -3, 2.4, up(10, 5.4));
    block(g, 34, 38, 0, 4, -3, -1.05, up(4, 2));
    block(g, 38, 46.3, 0, 4, -3, 2.4, up(8.3, 5.4));
    // The hole: dark all the way down
    block(g, 34, 38, -0.3, 2.6, -1.05, 2.4, 0x111111, false);
    // Broken edges of the hole
    for (const x of [34, 38]) for (let k = 0; k < 4; k++) block(g, x - 0.15, x + 0.15, 3.55 - k * 0.2, 3.75 - k * 0.2, -0.9 + k * 0.8, -0.5 + k * 0.8, 0x8d6e63);
    things.holeSign = picture(g, 1.4, 0.7, 33.3, 4.8, -2.6, 100, (c, W, H) => paperSign(c, W, H, '#ffd600', [['⚠ BROKEN', 30, '#212121']]));
    // The clerk's desk on the upper floor
    block(g, 27.4, 29.4, 4, 5.0, -2.9, -2.2, 0x5d4037);
    // Windows and lamps
    for (const x of [27, 41]) block(g, x, x + 2, 6, 7.6, -2.98, -2.9, 0x90caf9, false);
    for (const x of [6, 12, 30, 42]) {
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 0.25, 16), new THREE.MeshBasicMaterial({ color: 0xfff59d }));
      l.position.set(x, x < 20 ? 6.6 : 10.4, 0);
      g.add(l);
    }
    // Door to the hall (right end)
    block(g, 44.2, 45.9, 4, 6.8, -2.98, -2.88, 0x6d4c41);
    things.hallArrow = picture(g, 0.9, 0.6, 45, 7.3, -2.85, 100, (c, W, H) => paperSign(c, W, H, '#fff3e0', [['→', 44, '#e65100']]));
    const ground = (x: number, z: number) => {
      if (x < 18) return 0;
      if (x < 24) return ((x - 18) / 6) * 4;
      if (x > 34.15 && x < 37.85 && z > -1.0) return -30;
      return 4;
    };
    return { id, group: g, x0: 0.7, x1: 45.8, z0: -2.2, z1: 1.9, outside: false, sky: 0x37474f, ground, walls, things };
  }

  // hq2: the hall with the checkpoint, the green button, and the admin's office.
  block(g, -0.5, 40, -0.3, 0, -3, 9, tileFloor(14, 6, '#d7ccc8', '#efebe9'));
  block(g, 14, 40, 0, 0.015, -2.4, 1.6, 0xc62828, false);
  block(g, -0.5, 40, 0, 7, -3.4, -3, stripes(20, 1, '#eceff1', '#e3e8ea'));
  block(g, -0.8, -0.3, 0, 7, -3.4, 3, 0xb0bec5);
  block(g, 39.5, 40, 0, 7, -3.4, 3, 0xb0bec5);
  block(g, 0.4, 2.1, 0, 2.8, -2.98, -2.88, 0x6d4c41);
  // Checkpoint flag
  block(g, 3.95, 4.05, 0, 2.6, -2.45, -2.35, 0xeeeeee);
  const cpFlag = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.55), new THREE.MeshLambertMaterial({ color: 0x9e9e9e, side: THREE.DoubleSide }));
  cpFlag.position.set(4.5, 2.3, -2.4);
  g.add(cpFlag);
  things.cpFlag = cpFlag;
  // The green button on a stand
  block(g, 7.6, 8.4, 0, 1.0, -2.1, -1.3, 0x607d8b);
  const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.16, 20), new THREE.MeshLambertMaterial({ color: 0x43a047, emissive: 0x1b5e20 }));
  btn.position.set(8, 1.08, -1.7);
  g.add(btn);
  things.greenBtn = btn;
  picture(g, 2.4, 0.6, 8, 2.1, -2.95, 100, (c, W, H) => paperSign(c, W, H, '#2e7d32', [['HEAL STATION', 34, '#ffffff']]));
  // Office stuff
  for (const x of [13, 15]) block(g, x, x + 1, 0, 2.2, -2.95, -2.3, 0x90a4ae);
  block(g, 29, 31.5, 1.0, 1.15, -2.9, -1.9, 0x8d6e63);
  for (const x of [29.15, 31.35]) block(g, x - 0.1, x + 0.1, 0, 1.0, -2.85, -1.95, 0x5d4037);
  block(g, 29.6, 30.4, 1.15, 1.7, -2.75, -2.55, 0x37474f);
  picture(g, 2.4, 0.8, 30.2, 3.6, -2.95, 100, (c, W, H) => paperSign(c, W, H, '#1565c0', [["ADMIN'S OFFICE", 34, '#ffffff']]));
  for (const x of [20, 25]) block(g, x, x + 2, 3, 4.6, -2.98, -2.9, 0x90caf9, false);
  // The bush the kids jump into
  things.bush = bush(g, 34.5, -2.0, 1.1);
  return { id, group: g, x0: 0.7, x1: 38.5, z0: -2.2, z1: 1.9, outside: false, sky: 0x37474f, ground: flat, walls, things };
}
