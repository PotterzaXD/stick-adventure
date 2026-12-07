import * as THREE from 'three';
import { saveSound, sound } from './audio';
import { h, show } from './dom';
import { Hero } from './hero';
import { lang, setLang, t, type Key } from './i18n';
import { jingle, playMusic, stopMusic, type TrackId } from './music';
import { dummy, iconCanvas, powerCard, stickman, woodenStick, woodenSword, type Ctx, type StickOpts } from './paper';
import { sfx } from './sfx';
import { PaperSprite } from './sprite';
import { buildArea, type Area, type AreaId } from './world';

/*
 * Stick Adventure, now its own game and in 3D (December 7, 2026).
 * Side-on camera: ← → walk, ↑ ↓ move away from / toward the screen, Space jumps, Shift dashes, F slashes, E talks.
 * Turn-based battles: on your turn you either attack (Stick, or Power Stick for 1 SP with the Power Card equipped)
 * or Defend. After your first attack you get one more move: attack again, or Pass. Defend and Pass give +1 SP.
 * Then every enemy attacks once.
 */

const HP_MAX = 10;
const SP_MAX = 5;
const BP_MAX = 3;
const GREEN: [number, number] = [0.7, 0.9];
const SAVE_KEY = 'stick-adventure-save';

type Flag = 'stick' | 'dummy' | 'card' | 'roomDone' | 'blockage1' | 'lil' | 'clerk' | 'checkpoint' | 'kids' | 'sword' | 'blockage2' | 'wip';

interface SaveData {
  v: 1;
  area: AreaId;
  x: number;
  y: number;
  z: number;
  dir: number;
  hp: number;
  sp: number;
  xp: number;
  coins: number;
  flags: Flag[];
  cardOn: boolean;
}

interface Npc {
  id: string;
  kind: 'stick' | 'dummy';
  name: Key;
  sprite: PaperSprite;
  x: number;
  y: number;
  z: number;
  dir: number;
  flip: number;
  pose: StickOpts['pose'];
  sc: number;
  look: Partial<StickOpts>;
  swingK: number;
  spin?: number;
  hurt: number;
  hp: number;
  max: number;
  dmg: number;
  xp: number;
  coins: number;
  showHp: boolean;
  ko: boolean;
  appear: number;
  wobble: number;
  shake: number;
  target: boolean;
  walking: boolean;
}

type Action = { k: 'attack'; power: boolean } | { k: 'defend' } | { k: 'pass' };

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const ease = (k: number) => k * k * (3 - 2 * k);

export class Game {
  readonly el: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 200);
  private sun = new THREE.DirectionalLight(0xffffff, 1.6);
  private hemi = new THREE.HemisphereLight(0xffffff, 0x8d6e63, 1.5);
  private hero = new Hero();
  private area!: Area;
  private npcs: Npc[] = [];
  private raf = 0;
  private dead = false;
  private time = 0;
  private last = performance.now();

  // Your stats
  private hp = HP_MAX;
  private sp = SP_MAX;
  private xp = 0;
  private coins = 0;
  private flags = new Set<Flag>();
  private cardOn = false;

  // Moving around
  private mode: 'free' | 'script' | 'battle' = 'script';
  private keys = new Set<string>();
  private pad = { l: false, r: false, u: false, d: false };
  private vy = 0;
  private dashT = 0;
  private dashCd = 0;
  private swingT = -1;
  private limitX: number | null = null;
  private safe = new THREE.Vector3();
  private cam = new THREE.Vector3(0, 3, 12);
  private camLook = new THREE.Vector3();
  private camFocus: { x: number; y: number; dist?: number } | null = null;
  private fade = 1;
  private fadeTo = 0;
  private waits: { t: number; done: () => void }[] = [];
  private tweens: { t: number; dur: number; f: (k: number) => void; done: () => void }[] = [];
  private listeners = new Map<string, (() => void)[]>();
  private advanceFn: (() => void) | null = null;
  private speaker: string | null = null;
  private hintKey: Key | null = null;
  private prompt: { label: string; act: () => void } | null = null;

  // Battle
  private holdState: 'off' | 'armed' | 'holding' = 'off';
  private power = 0;
  private powerDir = 1;
  private targetResolve: ((n: Npc) => void) | null = null;
  private battleFoes: Npc[] = [];

  // HTML pieces
  private canvas: HTMLCanvasElement;
  private hud = h('div', { class: 'hud hidden' });
  private hudStats = h('div', { class: 'hud-stats' });
  private hudPlace = h('div', { class: 'hud-place' });
  private menuBtn = h('button', { class: 'menu-btn hidden' }, h('small', {}, 'CLICK'), h('span', { class: 'bars' }, h('i'), h('i'), h('i')), h('b', {}));
  private panel = h('div', { class: 'panel hidden' });
  private actions = h('div', { class: 'actions hidden' });
  private slashBtn: HTMLButtonElement;
  private dashBtn: HTMLButtonElement;
  private dpad = h('div', { class: 'dpad hidden' });
  private jumpBtn = h('button', { class: 'jump-btn hidden', 'aria-label': 'Jump' }, '⬆');
  private promptBtn = h('button', { class: 'prompt hidden' });
  private hint = h('div', { class: 'hint hidden' });
  private dialog = h('div', { class: 'dialog hidden' });
  private choices = h('div', { class: 'choices hidden' });
  private itemBox = h('div', { class: 'item hidden' });
  private pops = h('div', { class: 'pops' });
  private bMenu = h('div', { class: 'bmenu hidden' });
  private bCard = h('div', { class: 'bcard hidden' });
  private bTurn = h('div', { class: 'bturn hidden' });
  private powerBar = h('div', { class: 'powerbar hidden' }, h('div', { class: 'pb-track' }, h('i', { class: 'pb-green' }), h('b', { class: 'pb-mark' })), h('span', {}, '⏺ SPACE'));
  private over = h('div', { class: 'over hidden' });
  private toast = h('div', { class: 'toast hidden' });
  private popList: { el: HTMLElement; pos: THREE.Vector3; t: number }[] = [];
  private touch = matchMedia('(pointer: coarse)').matches;

  constructor(
    private onQuit: () => void,
    load: SaveData | null,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.canvas = this.renderer.domElement;
    this.canvas.classList.add('game-canvas');
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -16;
    sc.right = 16;
    sc.top = 12;
    sc.bottom = -8;
    sc.near = 1;
    sc.far = 60;
    this.sun.shadow.bias = -0.0008;
    this.scene.add(this.sun, this.sun.target, this.hemi, this.hero.root);

    // Bottom action bar (Slash and Dash), like the reference picture.
    const tile = (cls: string, label: Key, icon: HTMLElement, key: string, on: () => void) => {
      const b = h('button', { class: `act ${cls}` }, h('small', {}, this.touch ? 'TAP' : key), icon, h('b', {}, t(label)));
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        on();
      });
      return b;
    };
    this.slashBtn = tile(
      'act-slash',
      'slash',
      iconCanvas(44, 44, (c) => {
        c.fillStyle = '#e53950';
        c.beginPath();
        c.roundRect(-20, -20, 40, 40, 8);
        c.fill();
        c.rotate(-0.8);
        c.translate(-18, 0);
        woodenSword(c, 0.32, '#ffffff', '#5d4037');
      }),
      'F',
      () => this.slash(),
    );
    this.dashBtn = tile(
      'act-dash',
      'dash',
      iconCanvas(44, 44, (c) => {
        c.fillStyle = '#43a047';
        c.beginPath();
        c.roundRect(-20, -20, 40, 40, 8);
        c.fill();
        c.fillStyle = '#ffeb3b';
        c.beginPath();
        c.moveTo(-12, -6);
        c.lineTo(4, -6);
        c.lineTo(4, -14);
        c.lineTo(16, 0);
        c.lineTo(4, 14);
        c.lineTo(4, 6);
        c.lineTo(-12, 6);
        c.closePath();
        c.fill();
      }),
      'SHIFT',
      () => this.dash(),
    );
    this.actions.append(this.slashBtn, this.dashBtn);
    // Touch: a d-pad and a jump button
    for (const [k, label] of [
      ['u', '▲'],
      ['l', '◀'],
      ['r', '▶'],
      ['d', '▼'],
    ] as const) {
      const b = h('button', { class: `dp dp-${k}` }, label);
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.pad[k] = true;
        b.setPointerCapture(e.pointerId);
      });
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => (this.pad[k] = false));
      this.dpad.append(b);
    }
    this.jumpBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (this.advanceFn) return this.advanceFn();
      this.jump();
    });
    this.menuBtn.querySelector('b')!.textContent = t('menu');
    this.menuBtn.addEventListener('click', () => this.toggleMenu());
    this.promptBtn.addEventListener('click', () => this.prompt?.act());
    this.hud.append(this.hudStats, this.hudPlace);
    const stage = h(
      'div',
      { class: 'stage' },
      this.canvas,
      this.pops,
      this.hud,
      this.menuBtn,
      this.hint,
      this.actions,
      this.dpad,
      this.jumpBtn,
      this.promptBtn,
      this.bMenu,
      this.bCard,
      this.bTurn,
      this.powerBar,
      this.dialog,
      this.choices,
      this.itemBox,
      this.panel,
      this.over,
      this.toast,
    );
    this.el = stage;
    this.dialog.addEventListener('click', () => this.advanceFn?.());
    this.itemBox.addEventListener('click', () => this.advanceFn?.());
    // Battle: hold the screen to fill the power bar; click an enemy to pick it.
    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.holdState === 'armed') {
        this.holdState = 'holding';
        return;
      }
      if (this.targetResolve) {
        const foe = this.pickAt(e);
        if (foe) this.targetResolve(foe);
        return;
      }
      if (this.advanceFn) this.advanceFn();
    });
    const up = () => this.releaseHold();
    this.canvas.addEventListener('pointerup', up);
    this.canvas.addEventListener('pointercancel', up);
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKey);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('resize', this.onResize);

    if (import.meta.env.DEV) (window as unknown as { __game: Game }).__game = this;
    if (load) this.loadFrom(load);
    else this.newGame();
    this.raf = requestAnimationFrame(this.frame);
  }

  destroy() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKey);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('resize', this.onResize);
    this.renderer.dispose();
    stopMusic();
  }

  // ------------------------------------------------------------------ saving

  static readSave(): SaveData | null {
    try {
      const r = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null');
      if (!r || r.v !== 1) return null;
      return r as SaveData;
    } catch {
      return null;
    }
  }

  static clearSave() {
    localStorage.removeItem(SAVE_KEY);
  }

  private save(quiet = false) {
    const d: SaveData = {
      v: 1,
      area: this.area.id,
      x: this.hero.pos.x,
      y: this.hero.pos.y,
      z: this.hero.pos.z,
      dir: this.hero.dir,
      hp: this.hp,
      sp: this.sp,
      xp: this.xp,
      coins: this.coins,
      flags: [...this.flags],
      cardOn: this.cardOn,
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(d));
    if (!quiet) this.showToast(`💾 ${t('saved')}`);
  }

  private loadFrom(d: SaveData) {
    this.flags = new Set(d.flags);
    this.hp = clamp(d.hp, 1, HP_MAX);
    this.sp = clamp(d.sp, 0, SP_MAX);
    this.xp = d.xp;
    this.coins = d.coins;
    this.cardOn = d.cardOn && this.flags.has('card');
    this.hero.weapon = this.flags.has('sword') ? 'sword' : this.flags.has('stick') ? 'stick' : 'none';
    if (this.flags.has('wip')) {
      this.enter('town', 54, 0, 0, -1, false);
      this.showWip();
      return;
    }
    if (!this.flags.has('roomDone')) return this.newGame();
    this.enter(d.area, d.x, d.y, d.z, d.dir, false);
    this.mode = 'free';
    this.fade = 1;
    this.fadeTo = 0;
    this.refresh();
  }

  // ------------------------------------------------------------------ places

  private enter(id: AreaId, x: number, y: number, z: number, dir: number, save = true) {
    if (this.area) {
      this.scene.remove(this.area.group);
      for (const n of this.npcs) this.scene.remove(n.sprite.group);
    }
    this.npcs = [];
    this.area = buildArea(id, (f) => this.flags.has(f as Flag));
    this.scene.add(this.area.group);
    this.scene.background = new THREE.Color(this.area.sky);
    this.scene.fog = this.area.outside ? new THREE.Fog(this.area.sky, 30, 70) : null;
    this.hemi.intensity = this.area.outside ? 1.6 : 1.35;
    this.sun.intensity = this.area.outside ? 1.7 : 1.0;
    this.hero.pos.set(x, y, z);
    this.hero.groundY = y;
    this.hero.face(dir);
    this.safe.set(x, y, z);
    this.vy = 0;
    this.limitX = null;
    // Things already done stay done.
    if (this.flags.has('blockage1') && id === 'yard') this.area.things.blockage.visible = false;
    if (this.flags.has('blockage2') && id === 'town') this.area.things.blockage.visible = false;
    if (id === 'hq2' && this.flags.has('checkpoint')) ((this.area.things.cpFlag as THREE.Mesh).material as THREE.MeshLambertMaterial).color.setHex(0x43a047);
    this.spawnNpcs();
    const music: TrackId = id === 'hq' || id === 'hq2' ? 'hq' : 'adventure';
    this.setMusic(music);
    this.snapCamera();
    this.hudPlace.textContent = t(`place.${id}` as Key);
    if (save && this.flags.has('roomDone')) this.save(true);
  }

  private setMusic(id: TrackId) {
    playMusic(id);
  }

  private makeNpc(id: string, name: Key, kind: Npc['kind'], x: number, y: number, z: number, sc: number, look: Partial<StickOpts>, stats: Partial<Npc> = {}): Npc {
    const n: Npc = {
      id,
      kind,
      name,
      sprite: null as unknown as PaperSprite,
      x,
      y,
      z,
      dir: -1,
      flip: -1,
      pose: 'stand',
      sc,
      look,
      swingK: 0,
      hurt: 0,
      hp: 1,
      max: 1,
      dmg: 0,
      xp: 0,
      coins: 0,
      showHp: false,
      ko: false,
      appear: 1,
      wobble: 0,
      shake: 0,
      target: false,
      walking: false,
      ...stats,
    };
    n.sprite = new PaperSprite((c) => this.drawNpc(n, c), 4.2, 4);
    this.scene.add(n.sprite.group);
    this.npcs.push(n);
    return n;
  }

  private npc(id: string) {
    return this.npcs.find((n) => n.id === id);
  }

  private spawnNpcs() {
    const id = this.area.id;
    const f = (x: Flag) => this.flags.has(x);
    if (id === 'room') this.makeNpc('dave', 'dave', 'stick', 14, 0, -0.4, 1.05, { shirt: '#ff7043', cap: '#1e88e5' });
    if (id === 'hq') {
      if (!f('lil')) this.makeNpc('lil', 'lil', 'stick', 10, 0, 0, 0.62, { stick: true, angry: true }, { hp: 2, max: 2, dmg: 1, xp: 1, coins: 1 });
      const clerk = this.makeNpc('clerk', 'clerk', 'stick', 30.2, 4, -2.1, 0.95, { shirt: '#8e24aa', hair: '#ffb300' });
      clerk.dir = clerk.flip = -1;
    }
    if (id === 'hq2') {
      const admin = this.makeNpc('admin', 'admin', 'stick', 27.6, 0, -0.6, 1, { shirt: '#eceff1', tie: '#c62828', glasses: true });
      admin.pose = f('sword') ? 'stand' : f('kids') ? 'sit' : 'lie';
      admin.dir = admin.flip = -1;
      if (!f('kids')) {
        const k1 = this.makeNpc('kid1', 'kid1', 'stick', 24.3, 0, 0.5, 0.74, { shirt: '#e53935', cap: '#fdd835', sword: '#e0e0e0', angry: true }, { hp: 6, max: 6, dmg: 1, xp: 2, coins: 2 });
        const k2 = this.makeNpc('kid2', 'kid2', 'stick', 25.6, 0, -0.9, 0.72, { shirt: '#43a047', hair: '#6d4c41', sword: '#d7b98e', angry: true }, { hp: 7, max: 7, dmg: 1, xp: 2, coins: 2 });
        k1.dir = k1.flip = k2.dir = k2.flip = 1;
      }
    }
  }

  private drawNpc(n: Npc, c: Ctx) {
    const PX = 100;
    if (n.kind === 'dummy') {
      dummy(c, 0, 0, n.appear, n.wobble, n.hp, this.time, n.sc);
    } else {
      const talking = this.speaker === n.id;
      const pose = n.walking ? 'walk' : n.ko ? 'cry' : n.id === 'dave' && talking ? 'shout' : n.pose;
      stickman(c, 0, 0, n.sc, {
        color: '#212121',
        t: this.time + n.x,
        ...n.look,
        flip: n.flip,
        pose,
        swingK: n.swingK,
        spin: n.spin,
        hurt: n.hurt,
        angry: n.look.angry || (n.id === 'dave' && (talking || n.shake > 0.3)),
      });
      if (n.id === 'dave' && n.shake > 0.3) {
        c.font = '900 40px "Baloo 2", sans-serif';
        c.fillStyle = '#d50000';
        c.textAlign = 'center';
        c.fillText('!!', 10, -250);
      }
    }
    // Enemy HP bar above the head in battle
    if (n.showHp) {
      const top = n.kind === 'dummy' ? -300 * n.sc - 20 : -215 * n.sc - 26;
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.roundRect(-62, top - 30, 124, 30, 8);
      c.fill();
      c.fillStyle = '#3e2723';
      c.fillRect(-56, top - 24, 112, 18);
      c.fillStyle = n.hp / n.max > 0.4 ? '#fdd835' : '#ef5350';
      c.fillRect(-56, top - 24, (112 * Math.max(0, n.hp)) / n.max, 18);
      c.font = '900 22px "Baloo 2", sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineWidth = 5;
      c.strokeStyle = '#ffffff';
      const label = `${t(n.name)} ${Math.max(0, n.hp)}/${n.max}`;
      c.strokeText(label, 0, top - 46);
      c.fillStyle = '#3e2723';
      c.fillText(label, 0, top - 46);
    }
    if (n.target) {
      const top = n.kind === 'dummy' ? -300 * n.sc - 80 : -215 * n.sc - 96;
      const bob = Math.sin(this.time * 6) * 8;
      c.fillStyle = '#ffeb3b';
      c.strokeStyle = '#3e2723';
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(0, top + bob);
      c.lineTo(-22, top - 34 + bob);
      c.lineTo(22, top - 34 + bob);
      c.closePath();
      c.fill();
      c.stroke();
    }
    void PX;
  }

  // ------------------------------------------------------------------ async helpers for the story

  private wait(s: number) {
    return new Promise<void>((done) => this.waits.push({ t: s, done }));
  }

  private tween(dur: number, f: (k: number) => void) {
    return new Promise<void>((done) => this.tweens.push({ t: 0, dur, f, done }));
  }

  private on(ev: string) {
    return new Promise<void>((res) => {
      const list = this.listeners.get(ev) ?? [];
      list.push(res);
      this.listeners.set(ev, list);
    });
  }

  private emit(ev: string) {
    const list = this.listeners.get(ev);
    if (!list) return;
    this.listeners.delete(ev);
    list.forEach((f) => f());
  }

  private say(who: string | null, key: Key) {
    return this.sayText(who, t(key));
  }

  private sayText(who: string | null, text: string) {
    this.speaker = who;
    const name = who ? t((this.npc(who)?.name ?? who) as Key) : null;
    this.dialog.replaceChildren(...(name ? [h('div', { class: 'tag' }, name)] : []), h('p', {}, text), h('div', { class: 'next' }, h('small', {}, t('tap')), h('i')));
    this.dialog.classList.toggle('narrate', !name);
    show(this.dialog, true);
    return new Promise<void>((res) => {
      this.advanceFn = () => {
        this.advanceFn = null;
        this.speaker = null;
        show(this.dialog, false);
        sfx.click();
        res();
      };
    });
  }

  private choose(who: string, key: Key, opts: Key[]): Promise<number> {
    this.speaker = who;
    this.dialog.replaceChildren(h('div', { class: 'tag' }, t(this.npc(who)?.name ?? 'dave')), h('p', {}, t(key)), this.choices);
    this.dialog.classList.remove('narrate');
    show(this.dialog, true);
    return new Promise((res) => {
      this.choices.replaceChildren(
        ...opts.map((o, i) =>
          h(
            'button',
            {
              class: 'btn primary',
              onclick: () => {
                sfx.click();
                show(this.choices, false);
                show(this.dialog, false);
                this.speaker = null;
                res(i);
              },
            },
            t(o),
          ),
        ),
      );
      show(this.choices, true);
    });
  }

  private item(kind: 'stick' | 'card' | 'sword', text: Key) {
    sfx.achievement();
    const art = iconCanvas(260, 200, (c) => {
      c.rotate(-0.5);
      if (kind === 'stick') woodenStick(c, 1.6);
      else if (kind === 'sword') (c.translate(-70, 0), woodenSword(c, 1.4));
      else (c.rotate(0.5), powerCard(c, 1.25, true, 0));
    });
    this.itemBox.replaceChildren(h('div', { class: 'rays' }), art, h('h2', {}, t(text)), h('small', {}, t('tap')));
    show(this.itemBox, true);
    return new Promise<void>((res) => {
      setTimeout(() => {
        this.advanceFn = () => {
          this.advanceFn = null;
          show(this.itemBox, false);
          sfx.click();
          res();
        };
      }, 350);
    });
  }

  private setHint(k: Key | null) {
    this.hintKey = k;
    this.hint.textContent = k ? t(k) : '';
    this.hint.classList.toggle('in-battle', this.mode === 'battle');
    show(this.hint, !!k);
  }

  private pop(text: string, pos: THREE.Vector3, color: string, big = false) {
    const el = h('div', { class: `pop ${big ? 'big' : ''}`, style: `color:${color}` }, text);
    this.pops.append(el);
    this.popList.push({ el, pos: pos.clone(), t: 0 });
  }

  private showToast(text: string) {
    this.toast.textContent = text;
    show(this.toast, true);
    this.toast.classList.remove('go');
    void this.toast.offsetWidth;
    this.toast.classList.add('go');
  }

  private run(script: () => Promise<void>) {
    this.mode = 'script';
    this.refresh();
    void script().then(() => {
      if (this.dead) return;
      if (this.mode === 'script') this.mode = 'free';
      this.refresh();
    });
  }

  private async fadeOut() {
    this.fadeTo = 1;
    sfx.transition();
    await this.wait(0.45);
  }

  private async fadeIn() {
    this.fadeTo = 0;
    await this.wait(0.35);
  }

  /** Show or hide the HUD pieces for the current mode. */
  private refresh() {
    const free = this.mode === 'free';
    const battle = this.mode === 'battle';
    const wipOn = this.flags.has('wip') && this.over.classList.contains('wip');
    show(this.hud, !battle && this.flags.has('card') && !wipOn);
    show(this.menuBtn, !battle && this.flags.has('card') && !wipOn);
    show(this.actions, free && (this.hero.weapon !== 'none' || this.flags.has('stick')));
    show(this.slashBtn, this.hero.weapon !== 'none');
    show(this.dpad, this.touch && (free || this.limitX !== null));
    show(this.jumpBtn, this.touch && (free || !!this.advanceFn));
    this.slashBtn.querySelector('b')!.textContent = t('slash');
    this.paintHud();
    if (!free) this.setPrompt(null);
    if (battle) {
      show(this.hint, !!this.hintKey);
    }
  }

  private paintHud() {
    const stat = (cls: string, icon: string, v: string | number) => h('span', { class: `st ${cls}` }, h('i', {}, icon), h('b', {}, String(v)));
    this.hudStats.replaceChildren(stat('hp', '❤', this.hp), stat('coin', '🪙', this.coins), stat('sp', '⚡', this.sp), stat('xp', '⬆', this.xp));
    this.paintCard();
  }

  private setPrompt(p: { label: string; act: () => void } | null) {
    if (p?.label === this.prompt?.label && !!p === !!this.prompt) return;
    this.prompt = p;
    if (p) this.promptBtn.textContent = p.label;
    show(this.promptBtn, !!p);
  }

  // ------------------------------------------------------------------ input

  private onBlur = () => {
    this.keys.clear();
  };

  private onResize = () => {
    const r = this.el.getBoundingClientRect();
    this.renderer.setSize(r.width, r.height, false);
    this.camera.aspect = r.width / Math.max(1, r.height);
    this.camera.updateProjectionMatrix();
  };

  private onKey = (e: KeyboardEvent) => {
    const down = e.type === 'keydown';
    if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
    if (down) this.keys.add(e.code);
    else this.keys.delete(e.code);
    if (e.code === 'Space') {
      if (!down) {
            this.releaseHold();
        return;
      }
      if (e.repeat) return;
      if (this.holdState === 'armed') {
        this.holdState = 'holding';
        return;
      }
    }
    if (!down || e.repeat) return;
    if (e.code === 'Escape') {
      if (!this.panel.classList.contains('hidden')) this.toggleMenu();
      else if (this.mode === 'free') this.toggleMenu();
      return;
    }
    const adv = e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyE' || e.code === 'NumpadEnter';
    if (adv && this.advanceFn) return this.advanceFn();
    if (this.targetResolve) {
      const alive = this.battleFoes.filter((f) => !f.ko && f.hp > 0);
      const cur = Math.max(0, alive.findIndex((f) => f.target));
      if (e.code === 'ArrowRight' || e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'KeyD' || e.code === 'ArrowUp' || e.code === 'ArrowDown') {
        const n = (cur + (e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'ArrowUp' ? alive.length - 1 : 1)) % alive.length;
        alive.forEach((f, i) => (f.target = i === n));
        sfx.click();
      } else if (adv) this.targetResolve(alive[cur]);
      return;
    }
    if (this.mode !== 'free' && this.limitX === null) return;
    if (e.code === 'Space') this.jump();
    else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.dash();
    else if (e.code === 'KeyF' || e.code === 'KeyJ') this.slash();
    else if ((e.code === 'KeyE' || e.code === 'Enter') && this.prompt) this.prompt.act();
  };

  private held(k: 'l' | 'r' | 'u' | 'd') {
    const K = this.keys;
    if (k === 'l') return this.pad.l || K.has('ArrowLeft') || K.has('KeyA');
    if (k === 'r') return this.pad.r || K.has('ArrowRight') || K.has('KeyD');
    if (k === 'u') return this.pad.u || K.has('ArrowUp') || K.has('KeyW');
    return this.pad.d || K.has('ArrowDown') || K.has('KeyS');
  }

  private canAct() {
    return (this.mode === 'free' || this.limitX !== null) && !this.advanceFn && this.panel.classList.contains('hidden');
  }

  private jump() {
    if (!this.canAct()) return;
    if (this.hero.pos.y > this.area.ground(this.hero.pos.x, this.hero.pos.z) + 0.05) return;
    this.vy = 7.6;
    sfx.jump();
  }

  private dash() {
    if (!this.canAct() || this.dashCd > 0) return;
    this.dashT = 0.24;
    this.dashCd = 0.5;
    sfx.slash();
    this.emit('dash');
  }

  private slash() {
    if (!this.canAct() || this.hero.weapon === 'none' || this.swingT >= 0) return;
    this.swingT = 0;
    sfx.slash();
    // Break a blockage in front of you.
    const hx = this.hero.pos.x;
    if (this.area.id === 'yard' && !this.flags.has('blockage1') && Math.abs(hx - 3.4) < 2.8) {
      this.flags.add('blockage1');
      this.breakBlockage();
    } else if (this.area.id === 'town' && !this.flags.has('blockage2') && Math.abs(48.5 - hx) < 2.8) {
      if (this.hero.weapon !== 'sword') {
        this.pop(t('tooStrong'), new THREE.Vector3(48.5, 3, 0), '#c62828');
        sfx.block();
        return;
      }
      this.flags.add('blockage2');
      this.breakBlockage();
    }
  }

  private breakBlockage() {
    const g = this.area.things.blockage;
    const parts = [...g.children];
    const start = parts.map((p) => p.position.clone());
    const vel = parts.map((_, i) => new THREE.Vector3((i % 3) - 1 + Math.random(), 3 + Math.random() * 3, (Math.random() - 0.5) * 3));
    setTimeout(() => {
      sfx.heavy();
      this.pop(t('cleared'), g.position.clone().add(new THREE.Vector3(0, 3, 0)), '#2e7d32', true);
      void this.tween(1.1, (k) => {
        parts.forEach((p, i) => {
          const tt = k * 1.1;
          p.position.set(start[i].x + vel[i].x * tt, start[i].y + vel[i].y * tt - 6 * tt * tt, start[i].z + vel[i].z * tt);
          p.rotation.x += 0.15;
          p.scale.setScalar(Math.max(0.01, 1 - k * 0.8));
        });
      }).then(() => (g.visible = false));
    }, 150);
    this.save(true);
  }

  // ------------------------------------------------------------------ the menu (top right)

  private menuView: 'main' | 'cards' = 'main';
  private teaching: 'menu' | 'cards' | 'card' | null = null;

  private toggleMenu() {
    if (this.mode === 'battle') return;
    if (!this.panel.classList.contains('hidden')) {
      if (this.teaching) return;
      show(this.panel, false);
      sfx.click();
      return;
    }
    if (this.mode !== 'free' && this.teaching !== 'menu') return;
    sfx.click();
    this.menuView = 'main';
    this.paintPanel();
    show(this.panel, true);
    if (this.teaching === 'menu') {
      this.menuBtn.classList.remove('pulse');
      this.emit('menuOpen');
    }
  }

  private bpUsed() {
    return this.cardOn ? 0 : 0;
  }

  private paintPanel() {
    const close = h('button', { class: 'btn ghost', onclick: () => this.toggleMenu() }, `✕ ${t('close')}`);
    if (this.menuView === 'main') {
      const cardsBtn = h(
        'button',
        {
          class: `btn primary ${this.teaching === 'cards' ? 'pulse' : ''}`,
          onclick: () => {
            sfx.click();
            this.menuView = 'cards';
            this.paintPanel();
            if (this.teaching === 'cards') this.emit('cardsOpen');
          },
        },
        `🃏 ${t('cards')}`,
      );
      const slider = (label: Key, key: 'music' | 'sfx') => {
        const input = h('input', { type: 'range', min: 0, max: 100, value: sound[key] }) as HTMLInputElement;
        input.addEventListener('input', () => {
          sound[key] = Number(input.value);
          saveSound();
        });
        return h('label', { class: 'slider' }, h('span', {}, t(label)), input);
      };
      const langBtn = h(
        'button',
        {
          class: 'btn ghost',
          onclick: () => {
            setLang(lang === 'en' ? 'th' : 'en');
            this.paintPanel();
            this.relabel();
          },
        },
        `🌐 ${t('language')}`,
      );
      const title = h(
        'button',
        {
          class: 'btn ghost',
          onclick: () => {
            if (confirm(t('toTitleQ'))) this.onQuit();
          },
        },
        `🏠 ${t('toTitle')}`,
      );
      this.panel.replaceChildren(
        h('h3', {}, `☰ ${t('menu')}`),
        h('div', { class: 'stats' }, h('span', {}, `❤ ${this.hp}/${HP_MAX} ${t('hp')}`), h('span', {}, `⚡ ${this.sp}/${SP_MAX} ${t('sp')}`), h('span', {}, `⬆ ${this.xp} ${t('xp')}`), h('span', {}, `🪙 ${this.coins} ${t('coins')}`), h('span', {}, `🔷 ${t('bpLeft', { n: BP_MAX - this.bpUsed() })}`)),
        cardsBtn,
        ...(this.teaching ? [] : [h('div', { class: 'sound' }, slider('music', 'music'), slider('sfx', 'sfx')), langBtn, title, close]),
      );
    } else {
      const cards: HTMLElement[] = [];
      if (this.flags.has('card')) {
        const art = iconCanvas(90, 120, (c) => powerCard(c, 0.8, this.cardOn, this.time));
        const btn = h(
          'button',
          {
            class: `btn ${this.cardOn ? 'ghost' : 'primary'} ${this.teaching === 'card' ? 'pulse' : ''}`,
            onclick: () => {
              if (this.teaching === 'card' && this.cardOn) return;
              this.cardOn = !this.cardOn;
              if (this.cardOn) sfx.achievement();
              else sfx.click();
              this.paintPanel();
              if (this.teaching === 'card' && this.cardOn) this.emit('cardOn');
            },
          },
          this.cardOn ? t('unequip') : t('equip'),
        );
        cards.push(
          h(
            'div',
            { class: `card-row ${this.cardOn ? 'lit' : ''}` },
            art,
            h('div', {}, h('b', {}, t('powerCard')), h('small', {}, t('powerCardDesc')), h('em', {}, `${t('bpCost', { n: 0 })} · ${this.cardOn ? `✓ ${t('equipped')}` : ''}`), btn),
          ),
        );
      } else cards.push(h('p', { class: 'muted' }, t('noCards')));
      this.panel.replaceChildren(
        h('h3', {}, `🃏 ${t('cards')}`),
        h('p', { class: 'bp' }, `🔷 ${t('bpLeft', { n: BP_MAX - this.bpUsed() })}`),
        ...cards,
        ...(this.teaching ? [] : [h('button', { class: 'btn ghost', onclick: () => ((this.menuView = 'main'), this.paintPanel()) }, `← ${t('back')}`), close]),
      );
    }
  }

  private relabel() {
    this.menuBtn.querySelector('b')!.textContent = t('menu');
    this.slashBtn.querySelector('b')!.textContent = t('slash');
    this.dashBtn.querySelector('b')!.textContent = t('dash');
    this.hudPlace.textContent = t(`place.${this.area.id}` as Key);
    if (this.hintKey) this.setHint(this.hintKey);
  }

  // ------------------------------------------------------------------ the story

  private newGame() {
    this.flags.clear();
    this.hp = HP_MAX;
    this.sp = SP_MAX;
    this.xp = 0;
    this.coins = 0;
    this.cardOn = false;
    this.hero.weapon = 'none';
    this.enter('room', 3.0, 1.18, -0.4, 1, false);
    this.hero.pose = 'lie';
    this.fade = 1;
    this.fadeTo = 0;
    this.run(() => this.roomScript());
  }

  private async roomScript() {
    const dave = this.npc('dave')!;
    this.camFocus = { x: 8.2, y: 1.2 };
    await this.wait(1.2);
    await this.say(null, 'wake');
    // Get out of bed
    const from = this.hero.pos.clone();
    this.hero.pose = 'stand';
    this.hero.face(1);
    await this.tween(0.5, (k) => this.hero.pos.set(from.x + k * 2.6, from.y * (1 - k) + Math.sin(k * Math.PI) * 0.6, from.z + k * 0.4));
    this.hero.pos.y = 0;
    dave.shake = 1;
    await this.say('dave', 'd1');
    await this.say('dave', 'd2');
    await this.say('dave', 'd3');
    // The dash lesson: Dave won't let you past.
    this.camFocus = null;
    this.limitX = dave.x - 1.4;
    this.setHint('dashNow');
    show(this.actions, true);
    show(this.slashBtn, false);
    show(this.dpad, this.touch);
    show(this.jumpBtn, this.touch);
    this.dashBtn.classList.add('pulse');
    await this.on('dash');
    this.dashBtn.classList.remove('pulse');
    await this.wait(0.7);
    this.limitX = null;
    this.setHint(null);
    show(this.actions, false);
    show(this.dpad, false);
    dave.shake = 0;
    await this.say('dave', 'd4');
    this.flags.add('stick');
    this.hero.weapon = 'stick';
    await this.item('stick', 'gotStick');
    await this.say('dave', 'd5');
    // The dummy pops up, and Dave steps back.
    const cx = clamp(this.hero.pos.x + 2.2, 7, 14);
    await this.walkNpc(dave, 18.5, -1.9);
    dave.dir = -1;
    const dm = this.makeNpc('dummy', 'dummy', 'dummy', cx + 1.8, 0, 0.3, 0.62, {}, { hp: 2, max: 2, dmg: 0, xp: 1, coins: 0 });
    dm.appear = 0;
    sfx.snowman();
    await this.tween(0.4, (k) => (dm.appear = k));
    await this.battle([dm], cx);
    this.flags.add('dummy');
    // Dave comes back with the Power Card.
    await this.walkNpc(dave, this.hero.pos.x + 2.4, -0.2);
    this.hero.face(1);
    dave.dir = -1;
    await this.say('dave', 'e1');
    this.flags.add('card');
    this.refresh();
    await this.item('card', 'gotCard');
    const a = await this.choose('dave', 'e2', ['yes', 'no']);
    let teach = a === 1;
    if (!teach) teach = (await this.choose('dave', 'sure', ['imSure', 'no'])) === 1;
    if (teach) {
      await this.say('dave', 'teach1');
      this.teaching = 'menu';
      this.setHint('teachMenu');
      this.menuBtn.classList.add('pulse');
      await this.on('menuOpen');
      this.teaching = 'cards';
      this.setHint('teachCards');
      this.paintPanel();
      await this.on('cardsOpen');
      this.teaching = 'card';
      this.setHint('teachCard');
      this.paintPanel();
      await this.on('cardOn');
      this.teaching = null;
      this.setHint(null);
      await this.wait(1.1);
      show(this.panel, false);
      await this.say('dave', 'teach2');
    } else await this.say('dave', 'okay');
    await this.say('dave', 'sp1');
    await this.say('dave', 'sp2');
    await this.say('dave', 'sp3');
    await this.say('dave', 'town');
    this.flags.add('roomDone');
    this.setHint('toDoor');
    this.save();
  }

  private async walkNpc(n: Npc, x: number, z: number, speed = 5) {
    const fx = n.x;
    const fz = n.z;
    const d = Math.hypot(x - fx, z - fz);
    if (d < 0.05) return;
    n.dir = x >= fx ? 1 : -1;
    n.walking = true;
    await this.tween(d / speed, (k) => {
      n.x = fx + (x - fx) * k;
      n.z = fz + (z - fz) * k;
    });
    n.walking = false;
  }

  private async goTo(id: AreaId, x: number, y: number, z: number, dir: number) {
    this.mode = 'script';
    this.refresh();
    await this.fadeOut();
    this.enter(id, x, y, z, dir);
    this.setHint(null);
    await this.fadeIn();
    this.mode = 'free';
    this.refresh();
  }

  /** Things that happen when you walk somewhere. Runs every frame while you can move. */
  private triggers() {
    const p = this.hero.pos;
    const id = this.area.id;
    const f = (x: Flag) => this.flags.has(x);
    const pushL = this.held('l');
    const pushR = this.held('r');
    const pushU = this.held('u');
    let prompt: { label: string; act: () => void } | null = null;
    // Walking off the edges and through doors
    if (id === 'room' && f('roomDone') && p.x >= this.area.x1 - 0.05 && pushR) return void this.goTo('yard', 20.6, 0, -1.6, -1);
    if (id === 'yard' && p.x <= this.area.x0 + 0.05 && pushL) return void this.goTo('path', 28.4, 0, 0, -1);
    if (id === 'path' && p.x <= this.area.x0 + 0.05 && pushL) return void this.goTo('town', 1.8, 0, 0, 1);
    if (id === 'path' && p.x >= this.area.x1 - 0.05 && pushR) return void this.goTo('yard', 1.8, 0, 0, 1);
    if (id === 'town' && p.x <= this.area.x0 + 0.05 && pushL) return void this.goTo('path', 28.4, 0, 0, -1);
    if (id === 'town' && p.x >= 55) return void this.run(() => this.wipScript());
    if (id === 'town' && Math.abs(p.x - 36) < 1.1 && p.z <= this.area.z0 + 0.25) {
      if (pushU) return void this.goTo('hq', 1.8, 0, -0.6, 1);
      prompt = { label: `↑ ${t('enter')}`, act: () => void this.goTo('hq', 1.8, 0, -0.6, 1) };
    }
    if (id === 'hq' && p.x <= this.area.x0 + 0.05 && pushL) return void this.goTo('town', 36, 0, -1.9, 1);
    if (id === 'hq' && p.x >= this.area.x1 - 0.05 && pushR && p.y > 3) return void this.goTo('hq2', 1.8, 0, -0.3, 1);
    if (id === 'hq2' && p.x <= this.area.x0 + 0.05 && pushL) return void this.goTo('hq', 44.8, 4, -0.3, -1);

    // Hints
    let hint: Key | null = this.hintKey;
    if (id === 'room') hint = f('roomDone') ? 'toDoor' : null;
    if (id === 'yard') hint = f('blockage1') ? (p.x < 8 ? 'through' : 'toTunnel') : p.x < 7.5 ? 'useSlash' : 'toTunnel';
    if (id === 'path') hint = 'pathHint';
    if (id === 'town') {
      if (!f('sword')) hint = Math.abs(p.x - 45.5) < 2.2 ? 'sign' : Math.abs(p.x - 36) < 3 ? 'hqDoor' : p.x < 30 ? 'townHint' : null;
      else hint = f('blockage2') ? null : p.x > 44 ? 'useSlash' : 'goDown';
    }
    if (id === 'hq') hint = f('sword') ? 'goDown' : !f('lil') && Math.abs(p.x - (this.npc('lil')?.x ?? 99)) < 6 ? 'lilHint' : p.x > 31 && p.x < 34.5 && p.y > 3 ? 'holeHint' : null;
    if (id === 'hq2') hint = f('sword') ? 'goDown' : Math.abs(p.x - 8) < 2.5 ? 'greenBtn' : null;
    if (hint !== this.hintKey) this.setHint(hint);

    // Lil stick: walk into it to fight
    const lil = this.npc('lil');
    if (lil && !f('lil') && Math.abs(p.x - lil.x) < 0.9 && Math.abs(p.z - lil.z) < 1.0 && p.y < 1) {
      return void this.run(async () => {
        const cx = clamp(p.x + (lil.x > p.x ? 2 : -2), 4.5, 14);
        this.hero.face(1);
        const won = await this.battle([lil], cx);
        if (won) {
          this.flags.add('lil');
          this.save(true);
        }
      });
    }
    // The clerk upstairs
    if (id === 'hq' && !f('clerk') && p.x > 26.2 && p.y > 3.5) {
      return void this.run(async () => {
        this.hero.face(1);
        await this.say('clerk', 'clerk1');
        await this.say('clerk', 'clerk2');
        this.flags.add('clerk');
      });
    }
    // Checkpoint
    if (id === 'hq2' && p.x > 3.6 && p.x < 4.6) {
      if (!f('checkpoint')) {
        this.flags.add('checkpoint');
        ((this.area.things.cpFlag as THREE.Mesh).material as THREE.MeshLambertMaterial).color.setHex(0x43a047);
        this.pop(t('checkpoint'), new THREE.Vector3(4.5, 3.2, -2), '#2e7d32', true);
        sfx.chime();
        this.save();
      }
    }
    // The green button
    if (id === 'hq2' && Math.abs(p.x - 8) < 1.4) prompt = { label: `🟢 ${t('press')} (E)`, act: () => this.pressGreen() };
    // The kids
    if (id === 'hq2' && !f('kids') && p.x > 17.5) return void this.run(() => this.kidsScript());
    // The admin
    const admin = this.npc('admin');
    if (id === 'hq2' && f('kids') && !f('sword') && admin && Math.abs(p.x - admin.x) < 2.6) prompt = { label: `💬 ${t('talk')} (E)`, act: () => this.run(() => this.adminScript()) };
    this.setPrompt(prompt);
  }

  private pressGreen() {
    const b = this.area.things.greenBtn;
    if (!b) return;
    sfx.coin();
    this.hp = HP_MAX;
    this.sp = SP_MAX;
    this.paintHud();
    this.pop(t('healed'), new THREE.Vector3(8, 2.6, -1.5), '#2e7d32', true);
    void this.tween(0.3, (k) => (b.position.y = 1.08 - Math.sin(k * Math.PI) * 0.08));
    this.save(true);
  }

  private async kidsScript() {
    const k1 = this.npc('kid1')!;
    const k2 = this.npc('kid2')!;
    this.hero.face(1);
    this.hero.pose = 'stand';
    this.camFocus = { x: 23.5, y: 1.2 };
    await this.wait(0.6);
    // They're beating up the admin
    k1.pose = 'swing';
    await this.tween(0.3, (k) => (k1.swingK = k));
    sfx.hit();
    k1.pose = 'stand';
    await this.say('kid1', 'k1a');
    k2.pose = 'stab';
    await this.tween(0.25, (k) => (k2.swingK = k));
    k2.pose = 'stand';
    await this.say('kid2', 'k2a');
    // They turn round and see you
    k1.dir = k2.dir = -1;
    sfx.secret();
    this.pop('!', new THREE.Vector3(k1.x, 2.3, k1.z), '#d50000', true);
    this.pop('!', new THREE.Vector3(k2.x, 2.3, k2.z), '#d50000', true);
    await this.wait(0.7);
    await this.say('kid1', 'k1b');
    this.camFocus = null;
    const won = await this.battle([k1, k2], 21.4, { keep: true });
    if (!won) return;
    this.camFocus = { x: 24.5, y: 1.2 };
    // They cry, then jump into the bush
    k1.ko = k2.ko = true;
    k1.dir = k2.dir = -1;
    await this.wait(1.2);
    await this.say('kid1', 'k1c');
    k1.ko = k2.ko = false;
    const bush = this.area.things.bush;
    for (const k of [k1, k2]) {
      k.dir = 1;
      k.pose = 'jump';
      const fx = k.x;
      const fz = k.z;
      sfx.jump();
      void this.tween(0.8, (q) => {
        k.x = fx + (bush.position.x - fx) * q;
        k.z = fz + (bush.position.z + 0.6 - fz) * q;
        k.y = Math.sin(q * Math.PI) * 2.6;
        k.sprite.scale = q > 0.75 ? 1 - (q - 0.75) * 4 : 1;
      }).then(() => {
        k.sprite.visible = false;
        sfx.wind();
        void this.tween(0.5, (q) => (bush.rotation.z = Math.sin(q * Math.PI * 6) * 0.08 * (1 - q)));
      });
      await this.wait(0.35);
    }
    await this.wait(1.2);
    this.flags.add('kids');
    const admin = this.npc('admin')!;
    admin.pose = 'sit';
    await this.wait(0.6);
    this.camFocus = null;
    this.save(true);
  }

  private async adminScript() {
    const admin = this.npc('admin')!;
    this.hero.face(admin.x > this.hero.pos.x ? 1 : -1);
    await this.say('admin', 'adm1');
    this.flags.add('sword');
    this.hero.weapon = 'sword';
    await this.item('sword', 'gotSword');
    await this.say(null, 'swordNote');
    this.refresh();
    this.save();
  }

  private async wipScript() {
    this.flags.add('wip');
    this.save(true);
    await this.fadeOut();
    this.showWip();
    stopMusic();
    jingle('victory');
  }

  private showWip() {
    this.mode = 'script';
    this.over.className = 'over wip';
    this.over.replaceChildren(
      h('div', { class: 'tape top' }),
      h('div', { class: 'tape bottom' }),
      h('div', { class: 'wip-box' }, h('div', { class: 'cone' }, '🚧'), h('h1', {}, t('wip')), h('p', {}, t('wipSub')), h('p', { class: 'stats' }, `❤ ${this.hp}  ⚡ ${this.sp}  ⬆ ${this.xp} XP  🪙 ${this.coins}`), h('button', { class: 'btn primary big', onclick: () => this.onQuit() }, `🏠 ${t('toTitle')}`)),
    );
    show(this.over, true);
    this.refresh();
  }

  // ------------------------------------------------------------------ battles

  private paintCard() {
    const face = iconCanvas(70, 64, (c) => {
      // Your face in the corner of the card: blue hair under a navy cap.
      c.fillStyle = '#0073cf';
      c.fillRect(-26, -18, 52, 30);
      c.fillStyle = '#f3e2cf';
      c.fillRect(-20, -12, 40, 36);
      c.fillStyle = '#0073cf';
      c.fillRect(-20, -12, 40, 8);
      c.fillStyle = '#1a2a6c';
      c.fillRect(-24, -28, 48, 16);
      c.fillRect(0, -16, 30, 6);
      c.fillStyle = '#1b1b1b';
      c.fillRect(-10, 2, 5, 7);
      c.fillRect(5, 2, 5, 7);
    });
    const bar = (v: number, max: number) => h('span', { class: 'cells' }, h('i', { style: `width:${(v / max) * 100}%` }));
    this.bCard.replaceChildren(h('div', { class: 'face' }, face), h('div', { class: 'body' }, h('div', { class: 'name' }, t('you')), h('div', { class: 'row' }, h('b', {}, 'HP'), bar(this.hp, HP_MAX), h('em', {}, String(this.hp))), h('div', { class: 'row' }, h('b', {}, 'SP'), bar(this.sp, SP_MAX), h('em', {}, String(this.sp)))));
  }

  private async battle(foes: Npc[], cx: number, opt: { keep?: boolean } = {}): Promise<boolean> {
    this.mode = 'battle';
    this.battleFoes = foes;
    this.setHint(null);
    this.setPrompt(null);
    show(this.panel, false);
    playMusic('battle');
    sfx.secret();
    const gy = this.area.ground(cx, 0);
    const home = this.hero.pos.clone();
    // Line up: you on the left, them on the right.
    await this.fadeOut();
    this.hero.pos.set(cx - 3, gy, 0.3);
    this.hero.face(1);
    this.hero.pose = 'stand';
    foes.forEach((f, i) => {
      f.x = cx + 1.7 + i * 1.7;
      f.z = foes.length > 1 ? (i ? -0.7 : 0.9) : 0.3;
      f.y = gy;
      f.dir = -1;
      f.flip = -1;
      f.showHp = true;
      (f as Npc & { homeX: number }).homeX = f.x;
    });
    this.camFocus = { x: cx, y: gy + 1.1, dist: 9.5 };
    this.snapCamera();
    this.refresh();
    show(this.bCard, true);
    await this.fadeIn();
    let won = false;
    for (;;) {
      // ---- your turn: up to 2 moves
      let defending = false;
      let attacked = false;
      for (let move = 1; move <= 2; move++) {
        this.paintCard();
        this.turnText(`${t('yourTurn')} · ${t('move', { n: move })}`, move === 1 ? t('firstMove') : t('secondMove'));
        const act = await this.pickAction(attacked);
        if (act.k === 'defend' || act.k === 'pass') {
          this.sp = Math.min(SP_MAX, this.sp + 1);
          defending = act.k === 'defend';
          this.hero.pose = defending ? 'defend' : 'stand';
          sfx.block();
          this.pop(`+1 SP`, this.hero.pos.clone().add(new THREE.Vector3(0, 2.6, 0)), '#7e57c2', true);
          if (defending) this.pop(t('defend'), this.hero.pos.clone().add(new THREE.Vector3(0, 3.2, 0)), '#1565c0');
          this.paintCard();
          await this.wait(0.8);
          break;
        }
        const alive = foes.filter((f) => !f.ko && f.hp > 0);
        const target = alive.length === 1 ? alive[0] : await this.pickTarget(alive);
        await this.attack(target, act.power);
        attacked = true;
        if (foes.every((f) => f.hp <= 0)) {
          won = true;
          break;
        }
      }
      if (won) break;
      // ---- their turn
      this.turnText(t('enemyTurn'), '');
      show(this.bMenu, false);
      await this.wait(0.4);
      for (const f of foes) {
        if (f.hp <= 0) continue;
        await this.foeAttack(f, defending);
        this.paintCard();
        if (this.hp <= 0) break;
      }
      this.hero.pose = 'stand';
      if (this.hp <= 0) break;
      await this.wait(0.3);
    }
    show(this.bTurn, false);
    show(this.bMenu, false);
    if (!won) {
      await this.gameOver();
      return false;
    }
    // ---- you won
    jingle('victory');
    this.hero.pose = 'cheer';
    const xp = foes.reduce((s, f) => s + f.xp, 0);
    const coins = foes.reduce((s, f) => s + f.coins, 0);
    this.xp += xp;
    this.coins += coins;
    this.hp = Math.min(HP_MAX, this.hp + 1);
    this.sp = Math.min(SP_MAX, this.sp + 1);
    this.paintCard();
    const top = new THREE.Vector3(cx, gy + 3.4, 0);
    this.pop(t('win'), top, '#f9a825', true);
    setTimeout(() => this.pop(coins ? t('reward', { xp, coins }) : t('rewardXp', { xp }), top.clone().setY(gy + 2.6), '#2e7d32', true), 500);
    setTimeout(() => this.pop(t('afterHeal'), top.clone().setY(gy + 1.9), '#1565c0', true), 1000);
    if (!opt.keep) await this.tween(0.6, (k) => foes.forEach((f) => (f.sprite.scale = 1 - k)));
    await this.wait(2.2);
    for (const f of foes) {
      f.showHp = false;
      if (!opt.keep) {
        f.sprite.visible = false;
        this.scene.remove(f.sprite.group);
        this.npcs = this.npcs.filter((n) => n !== f);
      } else f.ko = true;
    }
    await this.fadeOut();
    show(this.bCard, false);
    this.hero.pose = 'stand';
    this.camFocus = null;
    this.hero.pos.copy(home);
    this.hero.pos.x = clamp(home.x, this.area.x0, this.area.x1);
    if (opt.keep) this.hero.pos.set(cx - 3, gy, 0.3);
    this.mode = 'script';
    this.battleFoes = [];
    this.setMusic(this.area.id === 'hq' || this.area.id === 'hq2' ? 'hq' : 'adventure');
    this.snapCamera();
    this.refresh();
    await this.fadeIn();
    return true;
  }

  private turnText(a: string, b: string) {
    this.bTurn.replaceChildren(h('b', {}, a), b ? h('small', {}, b) : '');
    show(this.bTurn, true);
  }

  /** The battle menu (top left): Stick (or Sword) and Strategies. */
  private pickAction(attacked: boolean): Promise<Action> {
    const sword = this.hero.weapon === 'sword';
    const tileBtn = (cls: string, label: string, icon: HTMLElement, on: () => void, extra?: string, off = false) => {
      const b = h('button', { class: `tile ${cls}`, disabled: off }, h('b', {}, label), icon, extra ? h('small', {}, extra) : '');
      b.addEventListener('click', () => {
        sfx.click();
        on();
      });
      return b;
    };
    const weaponIcon = (power: boolean) =>
      iconCanvas(64, 64, (c) => {
        c.fillStyle = power ? '#7e57c2' : '#d81b60';
        c.strokeStyle = '#ffffff';
        c.lineWidth = 3;
        c.beginPath();
        c.roundRect(-28, -28, 56, 56, 12);
        c.fill();
        c.stroke();
        c.rotate(-0.8);
        if (sword) (c.translate(-24, 0), woodenSword(c, 0.45, '#ffffff'));
        else woodenStick(c, 0.42);
        if (power) {
          c.rotate(0.8);
          c.fillStyle = '#ffeb3b';
          c.font = '900 18px sans-serif';
          c.textAlign = 'center';
          c.fillText('+1', 14, 22);
        }
      });
    const stratIcon = () =>
      iconCanvas(64, 64, (c) => {
        c.fillStyle = '#29b6f6';
        c.strokeStyle = '#ffffff';
        c.lineWidth = 3;
        c.beginPath();
        c.roundRect(-28, -28, 56, 56, 12);
        c.fill();
        c.stroke();
        // A puzzle piece
        c.fillStyle = '#0277bd';
        c.fillRect(-14, -14, 28, 28);
        c.beginPath();
        c.arc(0, -14, 7, 0, Math.PI * 2);
        c.arc(14, 0, 7, 0, Math.PI * 2);
        c.fill();
      });
    const shieldIcon = (pass: boolean) =>
      iconCanvas(64, 64, (c) => {
        c.fillStyle = pass ? '#78909c' : '#43a047';
        c.strokeStyle = '#ffffff';
        c.lineWidth = 3;
        c.beginPath();
        c.roundRect(-28, -28, 56, 56, 12);
        c.fill();
        c.stroke();
        c.fillStyle = '#ffffff';
        c.font = '900 30px sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(pass ? '⏭' : '🛡', 0, 2);
      });
    return new Promise((res) => {
      const done = (a: Action) => {
        show(this.bMenu, false);
        res(a);
      };
      const main = () => {
        this.bMenu.replaceChildren(
          h('div', { class: 'grid' }, tileBtn('t-weapon', t(sword ? 'sword' : 'stick'), weaponIcon(false), sub), tileBtn('t-strat', t('strategies'), stratIcon(), strat)),
        );
      };
      const back = () => h('button', { class: 'tile t-back' }, h('b', {}, `← ${t('back')}`));
      const sub = () => {
        const can = this.cardOn && this.sp >= 1;
        const b = back();
        b.addEventListener('click', main);
        this.bMenu.replaceChildren(
          h(
            'div',
            { class: 'grid' },
            tileBtn('t-weapon', t(sword ? 'sword' : 'stick'), weaponIcon(false), () => done({ k: 'attack', power: false })),
            tileBtn('t-power', t(sword ? 'powerSword' : 'powerStick'), weaponIcon(true), () => done({ k: 'attack', power: true }), !this.cardOn ? t('needCard') : this.sp < 1 ? t('noSp') : '1 SP', !can),
            b,
          ),
        );
      };
      const strat = () => {
        const b = back();
        b.addEventListener('click', main);
        this.bMenu.replaceChildren(
          h(
            'div',
            { class: 'grid' },
            attacked ? tileBtn('t-pass', t('pass'), shieldIcon(true), () => done({ k: 'pass' }), t('passDesc')) : tileBtn('t-defend', t('defend'), shieldIcon(false), () => done({ k: 'defend' }), t('defendDesc')),
            b,
          ),
        );
      };
      main();
      show(this.bMenu, true);
    });
  }

  private pickTarget(alive: Npc[]): Promise<Npc> {
    alive.forEach((f, i) => (f.target = i === 0));
    this.setHint('choose');
    this.bMenu.replaceChildren(
      h(
        'div',
        { class: 'grid' },
        ...alive.map((f) => {
          const b = h('button', { class: 'tile t-target' }, h('b', {}, t(f.name)), h('small', {}, `❤ ${f.hp}/${f.max}`));
          b.addEventListener('click', () => this.targetResolve?.(f));
          b.addEventListener('pointerenter', () => alive.forEach((o) => (o.target = o === f)));
          return b;
        }),
      ),
    );
    show(this.bMenu, true);
    return new Promise((res) => {
      this.targetResolve = (f) => {
        sfx.click();
        this.targetResolve = null;
        alive.forEach((o) => (o.target = false));
        show(this.bMenu, false);
        this.setHint(null);
        res(f);
      };
    });
  }

  private pickAt(e: PointerEvent): Npc | null {
    const r = this.canvas.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera);
    const alive = this.battleFoes.filter((f) => !f.ko && f.hp > 0);
    const hits = ray.intersectObjects(alive.map((f) => f.sprite.mesh));
    if (hits.length) return alive.find((f) => f.sprite.mesh === hits[0].object) ?? null;
    // Or the closest one on screen
    let best: Npc | null = null;
    let bd = 0.25;
    for (const f of alive) {
      const v = new THREE.Vector3(f.x, f.y + 1, f.z).project(this.camera);
      const d = Math.hypot(v.x - (((e.clientX - r.left) / r.width) * 2 - 1), v.y + (((e.clientY - r.top) / r.height) * 2 - 1));
      if (d < bd) {
        bd = d;
        best = f;
      }
    }
    return best;
  }

  private holdDone: ((p: number) => void) | null = null;

  private releaseHold() {
    if (this.holdState !== 'holding') return;
    this.holdState = 'off';
    show(this.powerBar, false);
    this.holdDone?.(this.power);
  }

  /** Hold Space (or the screen) and let go on the green. */
  private holdPower(): Promise<number> {
    this.power = 0;
    this.powerDir = 1;
    this.setHint('hold');
    show(this.powerBar, true);
    this.powerBar.classList.remove('holding');
    // If Space is still down from picking, wait for a fresh press.
    this.holdState = 'armed';
    return new Promise((res) => {
      this.holdDone = (p) => {
        this.holdDone = null;
        this.setHint(null);
        res(p);
      };
    });
  }

  private async attack(f: Npc, power: boolean) {
    if (power) {
      this.sp -= 1;
      this.pop('-1 SP', this.hero.pos.clone().add(new THREE.Vector3(0, 2.6, 0)), '#7e57c2');
      this.paintCard();
    }
    this.hero.pose = 'ready';
    const p = await this.holdPower();
    const green = p >= GREEN[0] && p <= GREEN[1];
    const base = this.hero.weapon === 'sword' ? 2 : 1;
    const dmg = base + (green ? 1 : 0) + (power ? 1 : 0);
    // Run up, swing, run back
    const from = this.hero.pos.clone();
    const to = new THREE.Vector3(f.x - 1.25, from.y, f.z + 0.15);
    this.hero.pose = 'walk';
    await this.tween(0.32, (k) => this.hero.pos.lerpVectors(from, to, ease(k)));
    this.hero.pose = 'swing';
    sfx.slash();
    await this.tween(0.22, (k) => (this.hero.swingK = k));
    f.hp = Math.max(0, f.hp - dmg);
    f.hurt = 1;
    f.wobble = 1;
    sfx.hit();
    this.pop(green || power ? t('hitN', { n: dmg }) : t('hit1', { n: dmg }), new THREE.Vector3(f.x, f.y + 2.6, f.z), green ? '#2e7d32' : '#c62828', true);
    await this.wait(0.35);
    if (f.hp <= 0) {
      sfx.ko();
      f.target = false;
      if (this.battleFoes.length > 1 && this.battleFoes.some((o) => o.hp > 0)) f.ko = true;
    }
    this.hero.pose = 'walk';
    this.hero.face(-1);
    await this.tween(0.32, (k) => this.hero.pos.lerpVectors(to, from, ease(k)));
    this.hero.face(1);
    this.hero.pose = 'stand';
    this.hero.swingK = 0;
  }

  private async foeAttack(f: Npc, defending: boolean) {
    if (f.kind === 'dummy') {
      this.pop(t('dummyTurn'), new THREE.Vector3(f.x, f.y + 3, f.z), '#ffffff');
      f.wobble = 0.4;
      await this.wait(1.6);
      return;
    }
    const hx = this.hero.pos.x;
    const homeX = (f as Npc & { homeX: number }).homeX;
    const homeZ = f.z;
    // Run up to you
    f.walking = true;
    const fx = f.x;
    await this.tween(0.4, (k) => {
      f.x = fx + (hx + 1.3 - fx) * ease(k);
      f.z = homeZ + (this.hero.pos.z - homeZ) * ease(k);
    });
    f.walking = false;
    if (f.id === 'kid1') {
      // Spins the sword round and round
      this.pop(t('spin'), new THREE.Vector3(f.x, f.y + 2.4, f.z), '#e65100');
      sfx.whip();
      await this.tween(0.7, (k) => (f.spin = k * Math.PI * 6));
      f.spin = undefined;
    } else if (f.id === 'kid2') {
      // Stabs your leg
      this.pop(t('stab'), new THREE.Vector3(f.x, f.y + 2.4, f.z), '#e65100');
      f.pose = 'stab';
      await this.tween(0.28, (k) => (f.swingK = k));
    } else {
      f.pose = 'swing';
      await this.tween(0.28, (k) => (f.swingK = k));
    }
    const dmg = Math.max(0, f.dmg - (defending ? 1 : 0));
    if (dmg > 0) {
      this.hp = Math.max(0, this.hp - dmg);
      this.hero.hurtT = 0.45;
      this.hero.pose = 'hurt';
      sfx.hit();
      this.pop(`-${dmg} HP`, this.hero.pos.clone().add(new THREE.Vector3(0, 2.5, 0)), '#c62828', true);
    } else {
      sfx.block();
      this.pop(t('blocked'), this.hero.pos.clone().add(new THREE.Vector3(0, 2.5, 0)), '#1565c0', true);
    }
    this.paintCard();
    await this.wait(0.45);
    f.pose = 'stand';
    f.swingK = 0;
    this.hero.pose = defending ? 'defend' : 'stand';
    f.walking = true;
    f.dir = 1;
    const bx = f.x;
    const bz = f.z;
    await this.tween(0.4, (k) => {
      f.x = bx + (homeX - bx) * ease(k);
      f.z = bz + (homeZ - bz) * ease(k);
    });
    f.walking = false;
    f.dir = -1;
  }

  private async gameOver() {
    jingle('defeat');
    this.hero.pose = 'lie';
    await this.wait(1.2);
    this.over.className = 'over lose';
    this.over.replaceChildren(
      h(
        'div',
        { class: 'lose-box' },
        h('h1', {}, t('lose')),
        h(
          'button',
          {
            class: 'btn primary big',
            onclick: () => {
              show(this.over, false);
              const d = Game.readSave();
              this.camFocus = null;
              show(this.bCard, false);
              this.hero.pose = 'stand';
              this.battleFoes = [];
              if (d) {
                d.hp = HP_MAX;
                d.sp = SP_MAX;
                this.loadFrom(d);
              } else this.newGame();
            },
          },
          `↺ ${t('retry')}`,
        ),
      ),
    );
    show(this.over, true);
    // The story script that started this battle stops here.
    await new Promise<void>(() => {});
  }

  // ------------------------------------------------------------------ the loop

  private frame = (now: number) => {
    if (this.dead) return;
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.update(dt);
    this.render();
  };

  private update(dt: number) {
    this.time += dt;
    // Timers and tweens for the story
    for (const w of [...this.waits]) {
      w.t -= dt;
      if (w.t <= 0) {
        this.waits.splice(this.waits.indexOf(w), 1);
        w.done();
      }
    }
    for (const tw of [...this.tweens]) {
      tw.t += dt;
      const k = Math.min(1, tw.t / tw.dur);
      tw.f(k);
      if (k >= 1) {
        this.tweens.splice(this.tweens.indexOf(tw), 1);
        tw.done();
      }
    }
    this.fade += (this.fadeTo - this.fade) * Math.min(1, dt * 9);
    const h = this.hero;
    const p = h.pos;
    // Moving
    const free = (this.mode === 'free' || this.limitX !== null) && !this.advanceFn && this.panel.classList.contains('hidden');
    if (free) {
      const lr = (this.held('r') ? 1 : 0) - (this.held('l') ? 1 : 0);
      const ud = (this.held('d') ? 1 : 0) - (this.held('u') ? 1 : 0);
      let vx = lr * 5.2;
      const vz = ud * 3.8;
      if (lr) h.face(lr);
      h.depthLook = ud;
      if (this.dashT > 0) {
        this.dashT -= dt;
        vx = h.dir * 17;
      }
      const g0 = this.area.ground(p.x, p.z);
      const nx = p.x + vx * dt;
      const nz = clamp(p.z + vz * dt, this.area.z0, this.area.z1);
      const blocked = (x: number, z: number) => this.area.walls.some((w) => w.on() && x + 0.35 > w.x0 && x - 0.35 < w.x1 && z + 0.3 > w.z0 && z - 0.3 < w.z1);
      const stepOk = (x: number, z: number) => this.area.ground(x, z) - p.y < 0.65;
      if (!blocked(nx, p.z) && stepOk(nx, p.z)) p.x = nx;
      if (!blocked(p.x, nz) && stepOk(p.x, nz)) p.z = nz;
      p.x = clamp(p.x, this.area.x0, this.limitX ?? this.area.x1);
      // Gravity, jumping, stairs and holes
      this.vy -= 22 * dt;
      p.y += this.vy * dt;
      const g = this.area.ground(p.x, p.z);
      if (p.y <= g && this.vy <= 0 && g > -5) {
        p.y = g;
        this.vy = 0;
      } else if (p.y < g + 0.6 && p.y > g && this.vy <= 0 && g >= g0 && g - g0 < 0.65) {
        p.y = g;
        this.vy = 0;
      }
      if (p.y <= g + 0.001 && g > -5) this.safe.copy(p);
      if (p.y < -3) {
        // Fell in the hole: back to the edge.
        sfx.ko();
        p.set(33.2, 4, 0.4);
        this.vy = 0;
        this.pop(t('holeHint'), new THREE.Vector3(33.2, 6.5, 0), '#c62828', true);
      }
      h.groundY = Math.max(-0.5, g > -5 ? g : 0);
      const onGround = p.y <= g + 0.01;
      h.pose = this.swingT >= 0 ? 'swing' : this.dashT > 0 ? 'dash' : !onGround ? 'jump' : lr || ud ? 'walk' : 'stand';
      if (this.mode === 'free' && !this.tweens.length) this.triggers();
    } else if (this.mode === 'free') this.setPrompt(null);
    if (this.dashCd > 0) this.dashCd -= dt;
    if (this.swingT >= 0) {
      this.swingT += dt;
      h.swingK = Math.min(1, this.swingT / 0.25);
      if (this.swingT > 0.35) {
        this.swingT = -1;
        h.swingK = 0;
      }
    }
    if (this.mode !== 'free' && this.limitX === null) h.groundY = this.area.ground(p.x, p.z) > -5 ? this.area.ground(p.x, p.z) : h.groundY;
    h.update(dt);
    // Power bar
    if (this.holdState === 'holding') {
      this.power += this.powerDir * dt * 0.9;
      if (this.power >= 1) {
        this.power = 1;
        this.powerDir = -1;
      } else if (this.power <= 0) {
        this.power = 0;
        this.powerDir = 1;
      }
      this.powerBar.classList.add('holding');
    }
    if (!this.powerBar.classList.contains('hidden')) {
      (this.powerBar.querySelector('.pb-mark') as HTMLElement).style.left = `${this.power * 100}%`;
      this.place(this.powerBar, new THREE.Vector3(p.x, p.y + 2.9, p.z));
    }
    // People
    for (const n of this.npcs) {
      n.flip += (n.dir - n.flip) * Math.min(1, dt * 12);
      n.hurt = Math.max(0, n.hurt - dt * 2.5);
      n.wobble *= Math.pow(0.03, dt);
      if (n.shake > 0 && this.speaker !== n.id && !this.limitX) n.shake = Math.max(0, n.shake - dt * 2);
      if (n.id === 'dave' && this.limitX !== null) n.shake = 1;
      // Lil stick paces around
      if (n.id === 'lil' && this.mode === 'free') {
        n.x = 10 + Math.sin(this.time * 0.8) * 2;
        n.dir = Math.cos(this.time * 0.8) > 0 ? 1 : -1;
        n.walking = true;
      } else if (n.id === 'lil' && this.mode !== 'battle') n.walking = false;
      const s = n.sprite;
      s.x = n.x;
      s.y = n.y;
      s.z = n.z;
      const gN = this.area.ground(n.x, n.z);
      s.groundY = gN > -5 ? gN : n.y;
      s.update();
    }
    this.area.tick?.(this.time);
    // Floating text
    for (const q of this.popList) {
      q.t += dt;
      const v = q.pos.clone().add(new THREE.Vector3(0, q.t * 0.7, 0));
      this.place(q.el, v);
      q.el.style.opacity = String(Math.min(1, 2.4 - q.t * 1.4));
    }
    this.popList = this.popList.filter((q) => {
      if (q.t < 1.7) return true;
      q.el.remove();
      return false;
    });
    this.updateCamera(dt);
  }

  /** Put an HTML element over a point in the world. */
  private place(el: HTMLElement, v: THREE.Vector3) {
    const s = v.clone().project(this.camera);
    const r = this.el.getBoundingClientRect();
    el.style.transform = `translate(${((s.x + 1) / 2) * r.width}px, ${((1 - s.y) / 2) * r.height}px) translate(-50%, -50%)`;
  }

  private camWant() {
    const a = this.area;
    const f = this.camFocus;
    const p = this.hero.pos;
    const dist = f?.dist ?? 11.5;
    const half = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * dist * this.camera.aspect;
    const pad = a.outside ? 3 : 0.6;
    const lo = a.x0 - pad + half;
    const hi = a.x1 + pad - half;
    const x = f ? f.x : lo > hi ? (a.x0 + a.x1) / 2 : clamp(p.x, lo, hi);
    const y = f ? f.y : Math.max(0, this.hero.groundY) + 1.2;
    return { x, y, dist };
  }

  private snapCamera() {
    const w = this.camWant();
    this.cam.set(w.x, w.y + 2.3, w.dist);
    this.camLook.set(w.x, w.y, -0.4);
  }

  private updateCamera(dt: number) {
    const w = this.camWant();
    const k = Math.min(1, dt * 5);
    this.cam.x += (w.x - this.cam.x) * k;
    this.cam.y += (w.y + 2.3 - this.cam.y) * k;
    this.cam.z += (w.dist - this.cam.z) * k;
    this.camLook.x += (w.x - this.camLook.x) * k;
    this.camLook.y += (w.y - this.camLook.y) * k;
    this.camera.position.copy(this.cam);
    this.camera.lookAt(this.camLook.x, this.camLook.y, -0.4);
    this.sun.position.set(this.cam.x + 6, 18, 12);
    this.sun.target.position.set(this.cam.x, 0, -1);
  }

  private render() {
    const r = this.el.getBoundingClientRect();
    const c = this.canvas;
    if (c.width !== Math.round(r.width * this.renderer.getPixelRatio()) || c.height !== Math.round(r.height * this.renderer.getPixelRatio())) this.onResize();
    this.renderer.render(this.scene, this.camera);
    this.el.style.setProperty('--fade', String(this.fade.toFixed(3)));
  }
}
