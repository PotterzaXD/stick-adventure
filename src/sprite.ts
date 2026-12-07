import * as THREE from 'three';
import type { Ctx } from './paper';

/** Pixels on the sprite canvas per world unit. */
const PX = 100;

/**
 * A paper cut-out standing in the 3D world: a flat plane with a canvas drawing on it (Tutorial Dave, the dummy,
 * the enemies). Its feet are at (x, y, z). The drawing is redone every frame so it can move.
 */
export class PaperSprite {
  readonly canvas = document.createElement('canvas');
  readonly ctx: Ctx;
  readonly tex: THREE.CanvasTexture;
  readonly mesh: THREE.Mesh;
  readonly group = new THREE.Group();
  readonly shadow: THREE.Mesh;
  x = 0;
  y = 0;
  z = 0;
  visible = true;
  /** Shrinks to nothing when it goes away. */
  scale = 1;

  constructor(
    public draw: (ctx: Ctx) => void,
    readonly w = 4,
    readonly h = 4,
  ) {
    this.canvas.width = w * PX;
    this.canvas.height = h * PX;
    this.ctx = this.canvas.getContext('2d')!;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;
    const mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, alphaTest: 0.04, side: THREE.DoubleSide, depthWrite: true });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    this.mesh.position.y = h / 2 - 0.2;
    this.mesh.renderOrder = 2;
    const sm = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false });
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.55, 24), sm);
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.scale.set(1, 0.45, 1);
    this.shadow.position.y = 0.02;
    this.group.add(this.mesh, this.shadow);
  }

  update() {
    this.group.visible = this.visible && this.scale > 0.01;
    if (!this.group.visible) return;
    this.group.position.set(this.x, this.y, this.z);
    this.mesh.scale.setScalar(this.scale);
    this.mesh.position.y = (this.h / 2 - 0.2) * this.scale;
    this.shadow.position.y = 0.02 + this.groundY - this.y;
    const c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.canvas.width, this.canvas.height);
    c.translate(this.canvas.width / 2, this.canvas.height - 20);
    this.draw(c);
    this.tex.needsUpdate = true;
  }

  /** The floor under the sprite (for its shadow while it jumps). */
  groundY = 0;
}
