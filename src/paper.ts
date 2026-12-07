/*
 * Paper cut-outs, kept from the first Stick Adventure: the stickmen (Tutorial Dave and everyone else), the dummy,
 * the Wooden Stick, the Wooden Sword and the Power Card. They are drawn on a 2D canvas and shown in the 3D world
 * as flat paper sprites (see sprite.ts). The feet are at (0, 0) and a stickman at scale 1 is about 200 px tall.
 */

export type Ctx = CanvasRenderingContext2D;

/** A paper rectangle: a white cut edge and a soft shadow. */
export function paperRect(ctx: Ctx, x: number, y: number, w: number, h: number, fill: string) {
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(x + 5, y + 6, w, h);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x - 4, y - 4, w + 8, h + 8);
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);
}

export function paperText(ctx: Ctx, text: string, x: number, y: number, size: number, color: string, outline = true) {
  ctx.font = `900 ${size}px "Baloo 2", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (outline) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = size * 0.28;
    ctx.strokeStyle = '#ffffff';
    ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

/** The Wooden Stick, drawn along +x from the hand. */
export function woodenStick(ctx: Ctx, s: number) {
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 16 * s;
  ctx.beginPath();
  ctx.moveTo(-50 * s, 0);
  ctx.lineTo(50 * s, 0);
  ctx.stroke();
  ctx.strokeStyle = '#8d5524';
  ctx.lineWidth = 9 * s;
  ctx.stroke();
  ctx.strokeStyle = '#5d3a1a';
  ctx.lineWidth = 2 * s;
  ctx.beginPath();
  ctx.moveTo(-30 * s, -2 * s);
  ctx.lineTo(10 * s, -2 * s);
  ctx.moveTo(20 * s, 2 * s);
  ctx.lineTo(40 * s, 2 * s);
  ctx.stroke();
  ctx.strokeStyle = '#8d5524';
  ctx.lineWidth = 4 * s;
  ctx.beginPath();
  ctx.moveTo(15 * s, -2 * s);
  ctx.lineTo(25 * s, -14 * s);
  ctx.stroke();
}

/** The Wooden Sword (and the kids' toy swords), drawn along +x from the hand. */
export function woodenSword(ctx: Ctx, s: number, blade = '#d7b98e', grip = '#6d4c41') {
  ctx.save();
  ctx.scale(s, s);
  ctx.lineJoin = 'round';
  // White paper edge
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(-28, -8);
  ctx.lineTo(10, -14);
  ctx.lineTo(78, -14);
  ctx.lineTo(104, 0);
  ctx.lineTo(78, 14);
  ctx.lineTo(10, 14);
  ctx.lineTo(-28, 8);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(4, -26, 16, 52);
  // Grip
  ctx.fillStyle = grip;
  ctx.fillRect(-24, -5, 30, 10);
  ctx.beginPath();
  ctx.arc(-26, 0, 6, 0, Math.PI * 2);
  ctx.fill();
  // Guard
  ctx.fillStyle = '#8d6e63';
  ctx.fillRect(7, -22, 10, 44);
  // Blade
  ctx.fillStyle = blade;
  ctx.beginPath();
  ctx.moveTo(17, -9);
  ctx.lineTo(78, -9);
  ctx.lineTo(97, 0);
  ctx.lineTo(78, 9);
  ctx.lineTo(17, 9);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(93,64,55,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(20, 0);
  ctx.lineTo(84, 0);
  ctx.stroke();
  ctx.restore();
}

export interface StickOpts {
  flip: number;
  color: string;
  t: number;
  pose: 'stand' | 'walk' | 'shout' | 'swing' | 'stab' | 'cry' | 'lie' | 'sit' | 'jump';
  shirt?: string;
  cap?: string;
  angry?: boolean;
  eyesClosed?: boolean;
  stick?: boolean;
  sword?: string;
  swingK?: number;
  /** The sword spins round and round (Kid 1). */
  spin?: number;
  tie?: string;
  glasses?: boolean;
  hair?: string;
  hurt?: number;
}

/** A paper stickman standing on (x, y). flip squashes it sideways when it turns, like a paper cut-out. */
export function stickman(ctx: Ctx, x: number, y: number, sc: number, o: StickOpts) {
  ctx.save();
  ctx.translate(x, y);
  if (o.hurt) ctx.translate(Math.sin(o.t * 70) * 8 * o.hurt, 0);
  const bob = o.pose === 'walk' ? Math.abs(Math.sin(o.t * 12)) * 4 : o.pose === 'cry' ? Math.abs(Math.sin(o.t * 16)) * 3 : Math.sin(o.t * 2) * 1.5;
  ctx.translate(0, -bob);
  ctx.scale(sc * (Math.abs(o.flip) < 0.15 ? 0.15 * Math.sign(o.flip || 1) : o.flip), sc);
  if (o.pose === 'lie') {
    // Knocked down: lying on the floor, head to the right.
    ctx.translate(0, -34);
    ctx.rotate(Math.PI / 2);
  } else if (o.pose === 'sit') {
    ctx.translate(0, 40);
  }
  const sw = o.pose === 'walk' ? Math.sin(o.t * 12) * 0.6 : 0;
  const hip = { x: 0, y: -70 };
  const neck = { x: 0, y: -135 };
  const legs =
    o.pose === 'sit'
      ? [
          [45, -40],
          [55, -40],
        ]
      : o.pose === 'jump'
        ? [
            [-25, -25],
            [25, -15],
          ]
        : o.pose === 'stab'
          ? [
              [-45, 0],
              [40, 0],
            ]
          : [
              [hip.x + Math.sin(sw) * 40, 0],
              [hip.x - Math.sin(sw) * 40, 0],
            ];
  const shout = o.pose === 'shout';
  const cry = o.pose === 'cry';
  const swingA = o.pose === 'swing' ? -1.8 + (o.swingK ?? 0) * 2.6 : o.pose === 'stab' ? 0.9 - (o.swingK ?? 0) * 0.6 : null;
  const hand =
    o.spin !== undefined
      ? { x: 40, y: neck.y + 20 }
      : swingA !== null
        ? { x: Math.cos(swingA) * 55, y: neck.y + 10 + Math.sin(swingA) * 55 }
        : shout
          ? { x: 40, y: neck.y - 40 }
          : cry
            ? { x: 12, y: neck.y - 28 }
            : o.pose === 'jump'
              ? { x: 40, y: neck.y - 50 }
              : { x: 28 + sw * 10, y: neck.y + 55 };
  const hand2 = shout ? { x: -30, y: neck.y - 40 } : cry ? { x: 24, y: neck.y - 30 } : o.pose === 'jump' ? { x: -40, y: neck.y - 50 } : { x: -26 - sw * 10, y: neck.y + 55 };
  const line = (pts: number[][], w: number, c: string) => {
    ctx.strokeStyle = c;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.stroke();
  };
  const legPts = (l: number[]) => (o.pose === 'sit' ? [[hip.x, hip.y], [l[0], l[1]], [l[0] + 5, 0]] : [[hip.x, hip.y], l]);
  // The paper cut: a white edge all around first, then the black stick figure.
  for (const [w, c] of [
    [22, '#ffffff'],
    [10, o.color],
  ] as [number, string][]) {
    for (const l of legs) line(legPts(l), w, c);
    line([[hip.x, hip.y], [neck.x, neck.y]], w, c);
    line([[hand2.x, hand2.y], [0, neck.y + 8], [hand.x, hand.y]], w, c);
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(0, neck.y - 30, 30 + (w - 10) / 2, 0, Math.PI * 2);
    ctx.fill();
  }
  if (o.hair) {
    ctx.fillStyle = o.hair;
    ctx.beginPath();
    ctx.arc(0, neck.y - 36, 30, Math.PI * 1.05, Math.PI * 1.95);
    ctx.closePath();
    ctx.fill();
  }
  if (o.shirt) {
    ctx.fillStyle = o.shirt;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(-18, neck.y + 2, 36, 64, 8);
    ctx.fill();
    ctx.stroke();
  }
  if (o.tie) {
    ctx.fillStyle = o.tie;
    ctx.beginPath();
    ctx.moveTo(-5, neck.y + 4);
    ctx.lineTo(5, neck.y + 4);
    ctx.lineTo(8, neck.y + 40);
    ctx.lineTo(0, neck.y + 50);
    ctx.lineTo(-8, neck.y + 40);
    ctx.closePath();
    ctx.fill();
  }
  const held = (draw: () => void, angle: number) => {
    ctx.save();
    ctx.translate(hand.x, hand.y);
    ctx.rotate(angle);
    draw();
    ctx.restore();
  };
  if (o.stick) held(() => (ctx.translate(40, 0), woodenStick(ctx, 0.8)), swingA !== null ? swingA + 0.2 : -1.2);
  if (o.sword) {
    const ang = o.spin !== undefined ? o.spin : swingA !== null ? swingA + 0.2 : -1.1;
    held(() => (ctx.translate(o.spin !== undefined ? -35 : 8, 0), woodenSword(ctx, 0.8, o.sword)), ang);
  }
  // Face
  ctx.fillStyle = '#ffffff';
  const ey = neck.y - 34;
  if (o.eyesClosed || cry) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    for (const ex of [6, 20]) {
      ctx.beginPath();
      if (cry) {
        ctx.moveTo(ex - 6, ey - 3);
        ctx.lineTo(ex, ey + 2);
        ctx.lineTo(ex + 6, ey - 3);
      } else {
        ctx.moveTo(ex - 5, ey);
        ctx.lineTo(ex + 5, ey);
      }
      ctx.stroke();
    }
  } else
    for (const ex of [6, 20]) {
      ctx.beginPath();
      ctx.ellipse(ex, ey, 4.5, 7, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  if (cry) {
    // Big tears
    ctx.fillStyle = '#4fc3f7';
    for (const ex of [4, 22]) {
      const k = (o.t * 1.6 + ex * 0.05) % 1;
      ctx.beginPath();
      ctx.ellipse(ex, ey + 8 + k * 50, 5, 8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ff8a80';
    ctx.beginPath();
    ctx.ellipse(14, ey + 22, 10, 7 + Math.abs(Math.sin(o.t * 14)) * 4, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (o.glasses) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    for (const ex of [6, 20]) {
      ctx.beginPath();
      ctx.arc(ex, ey, 8, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  if (o.angry) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(0, ey - 14);
    ctx.lineTo(12, ey - 8);
    ctx.moveTo(26, ey - 14);
    ctx.lineTo(14, ey - 8);
    ctx.stroke();
  }
  if (shout) {
    ctx.fillStyle = '#ff8a80';
    ctx.beginPath();
    ctx.ellipse(14, ey + 20, 9, 6 + Math.abs(Math.sin(o.t * 18)) * 5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (o.cap) {
    ctx.fillStyle = o.cap;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, neck.y - 38, 31, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(10, neck.y - 44, 40, 10, 4);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/** The training dummy: a burlap sack on a post with a stitched face. */
export function dummy(ctx: Ctx, x: number, y: number, k: number, wobble: number, hp: number, time: number, sc = 1) {
  if (k <= 0) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(sc, k * sc);
  ctx.rotate(Math.sin(time * 18) * wobble * 0.25);
  paperRect(ctx, -50, -18, 100, 18, '#6d4c41');
  paperRect(ctx, -8, -150, 16, 140, '#8d6e63');
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(-52, -200, 104, 120, 30);
  ctx.fill();
  ctx.fillStyle = '#d7b98e';
  ctx.beginPath();
  ctx.roundRect(-46, -194, 92, 108, 26);
  ctx.fill();
  for (const [r, c] of [
    [30, '#e53935'],
    [20, '#ffffff'],
    [10, '#e53935'],
  ] as [number, string][]) {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(0, -140, r, 0, Math.PI * 2);
    ctx.fill();
  }
  paperRect(ctx, -85, -185, 170, 14, '#8d6e63');
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, -238, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#d7b98e';
  ctx.beginPath();
  ctx.arc(0, -238, 36, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#5d4037';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  for (const ex of [-13, 13]) {
    ctx.beginPath();
    ctx.moveTo(ex - 6, -250);
    ctx.lineTo(ex + 6, -238);
    ctx.moveTo(ex + 6, -250);
    ctx.lineTo(ex - 6, -238);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(-14, -222);
  for (let i = 0; i <= 4; i++) ctx.lineTo(-14 + i * 7, -222 + (i % 2 ? 4 : 0));
  ctx.stroke();
  if (hp < 2) paperRect(ctx, 18, -120, 22, 18, '#a1887f');
  ctx.restore();
}

/** The Power Card: a paper card with a glowing stick on it. */
export function powerCard(ctx: Ctx, s: number, lit: boolean, time: number) {
  ctx.save();
  ctx.scale(s, s);
  if (lit) {
    ctx.shadowColor = '#ffeb3b';
    ctx.shadowBlur = 24 + Math.sin(time * 6) * 8;
  }
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(-50, -70, 100, 140, 12);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#7e57c2';
  ctx.beginPath();
  ctx.roundRect(-44, -64, 88, 128, 9);
  ctx.fill();
  ctx.fillStyle = '#ffd54f';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 ? 14 : 30;
    ctx.lineTo(Math.cos(a) * r, -12 + Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  ctx.save();
  ctx.translate(0, -12);
  ctx.rotate(-0.8);
  woodenStick(ctx, 0.45);
  ctx.restore();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 16px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('+1', 0, 34);
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillText('0 BP', 0, 52);
  ctx.restore();
}

/** A small canvas with something drawn in the middle, for icons in the HTML. */
export function iconCanvas(w: number, h: number, draw: (ctx: Ctx) => void): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const dpr = Math.min(2, devicePixelRatio || 1);
  c.width = w * dpr;
  c.height = h * dpr;
  c.style.width = `${w}px`;
  c.style.height = `${h}px`;
  const ctx = c.getContext('2d')!;
  ctx.scale(dpr, dpr);
  ctx.translate(w / 2, h / 2);
  draw(ctx);
  return c;
}
