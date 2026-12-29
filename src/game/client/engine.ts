import * as THREE from "three";
import { CYCLE, WATER, WORLD, type InputState, type StructureKind } from "../shared/defs";
import { groundColor, heightAt } from "../shared/terrain";
import type { Snapshot } from "../server/sim";
import { makeBush, makeCreature, makePlayer, makeRock, makeStructure, makeTree, type ActorRig } from "./models";

export type Quality = "low" | "medium" | "high";

interface Actor {
  rig: ActorRig;
  kind: string;
}

const SKY_VERT = `
varying vec3 vPos;
void main() {
  vPos = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const SKY_FRAG = `
varying vec3 vPos;
uniform vec3 topColor;
uniform vec3 botColor;
uniform vec3 sunDir;
uniform vec3 sunColor;
void main() {
  float h = clamp(normalize(vPos).y * 0.5 + 0.5, 0.0, 1.0);
  vec3 col = mix(botColor, topColor, pow(h, 0.85));
  float sun = pow(max(dot(normalize(vPos), normalize(sunDir)), 0.0), 180.0);
  col += sunColor * sun;
  gl_FragColor = vec4(col, 1.0);
}`;

export class GameEngine {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private sky: THREE.Mesh;
  private water: THREE.Mesh;
  private seed = 1;
  private quality: Quality = "medium";
  private keys = new Set<string>();
  private yaw = 0;
  private pitch = 0.42;
  private joy = { x: 0, y: 0 };
  private lookTouch: number | null = null;
  private lastLook = { x: 0, y: 0 };
  private attack = false;
  private attackHeld = false;
  private interact = false;
  private jump = false;
  private eat = false;
  private craft: string | null = null;
  private place: InputState["place"] = null;
  private selected = 0;
  private seq = 0;
  private snap: Snapshot | null = null;
  private actors = new Map<string, Actor>();
  private nodes = new Map<string, THREE.Object3D>();
  private builds = new Map<string, THREE.Group>();
  private ghost: THREE.Group | null = null;
  private buildKind: StructureKind | null = null;
  private local = { x: 0, y: 2, z: 0 };
  private tags: HTMLDivElement;
  private running = true;
  private clock = new THREE.Clock();
  private grass: THREE.InstancedMesh | null = null;
  private onResize = () => this.resize();

  constructor(canvas: HTMLCanvasElement, tags: HTMLDivElement, quality: Quality) {
    this.canvas = canvas;
    this.tags = tags;
    this.quality = quality;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== "low", powerPreference: "high-performance" });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = quality !== "low";
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.1, 420);
    this.hemi = new THREE.HemisphereLight(0xd7ecff, 0x8aa05a, 1.15);
    this.sun = new THREE.DirectionalLight(0xfff1d0, 1.35);
    this.sun.castShadow = quality !== "low";
    const shadow = quality === "high" ? 2048 : 1024;
    this.sun.shadow.mapSize.set(shadow, shadow);
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 90;
    this.sun.shadow.camera.left = -36;
    this.sun.shadow.camera.right = 36;
    this.sun.shadow.camera.top = 36;
    this.sun.shadow.camera.bottom = -36;
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.scene.fog = new THREE.Fog(0xc9e4f2, 40, quality === "low" ? 110 : 160);

    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x4ea0e0) },
        botColor: { value: new THREE.Color(0xd7eef8) },
        sunDir: { value: new THREE.Vector3(0.4, 0.8, 0.2) },
        sunColor: { value: new THREE.Color(0xfff2c8) },
      },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(380, 24, 16), skyMat);
    this.scene.add(this.sky);

    this.water = new THREE.Mesh(
      new THREE.CircleGeometry(WORLD * 0.72, 48),
      new THREE.MeshStandardMaterial({
        color: 0x1d7f9a,
        roughness: 0.18,
        metalness: 0.15,
        transparent: true,
        opacity: 0.82,
      }),
    );
    this.water.rotation.x = -Math.PI / 2;
    this.water.position.y = WATER;
    this.scene.add(this.water);

    this.bind();
    this.resize();
    window.addEventListener("resize", this.onResize);
    this.loop();
  }

  setQuality(quality: Quality) {
    this.quality = quality;
    this.renderer.shadowMap.enabled = quality !== "low";
    this.sun.castShadow = quality !== "low";
    this.resize();
  }

  startWorld(seed: number) {
    this.seed = seed;
    const segs = this.quality === "low" ? 56 : this.quality === "high" ? 108 : 80;
    const geo = new THREE.PlaneGeometry(WORLD, WORLD, segs, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors: number[] = [];
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = heightAt(x, z, seed);
      pos.setY(i, h);
      const slope = Math.abs(heightAt(x + 1.2, z, seed) - h) + Math.abs(heightAt(x, z + 1.2, seed) - h);
      const [r, g, b] = groundColor(h, slope);
      colors.push(r, g, b);
    }
    geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const terrain = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.02, flatShading: true }),
    );
    terrain.receiveShadow = true;
    this.scene.add(terrain);
    this.addGrass(seed);
  }

  private addGrass(seed: number) {
    const count = this.quality === "low" ? 500 : this.quality === "high" ? 2800 : 1400;
    const geo = new THREE.ConeGeometry(0.08, 0.45, 3);
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0x4f9a3c, flatShading: true }), count);
    const dummy = new THREE.Object3D();
    let placed = 0;
    let guard = 0;
    while (placed < count && guard < count * 8) {
      guard++;
      const x = (Math.random() * 2 - 1) * WORLD * 0.42;
      const z = (Math.random() * 2 - 1) * WORLD * 0.42;
      const h = heightAt(x, z, seed);
      if (h < WATER + 0.5 || h > 9) continue;
      dummy.position.set(x, h + 0.2, z);
      dummy.rotation.y = Math.random() * Math.PI;
      dummy.scale.setScalar(0.7 + Math.random() * 0.8);
      dummy.updateMatrix();
      mesh.setMatrixAt(placed, dummy.matrix);
      placed++;
    }
    mesh.count = placed;
    mesh.instanceMatrix.needsUpdate = true;
    this.grass = mesh;
    this.scene.add(mesh);
  }

  applySnapshot(snap: Snapshot) {
    this.snap = snap;
    if (snap.you) {
      const dx = snap.you.x - this.local.x;
      const dz = snap.you.z - this.local.z;
      if (Math.hypot(dx, dz) > 2.5 || this.local.y === 2) {
        this.local.x = snap.you.x;
        this.local.y = snap.you.y;
        this.local.z = snap.you.z;
      } else {
        this.local.x += dx * 0.35;
        this.local.y += (snap.you.y - this.local.y) * 0.45;
        this.local.z += dz * 0.35;
      }
    }
    this.syncNodes(snap);
    this.syncBuilds(snap);
    this.syncActors(snap);
  }

  private syncNodes(snap: Snapshot) {
    for (const n of snap.nodes) {
      let obj = this.nodes.get(n.id);
      if (!obj) {
        obj = n.kind === "tree" ? makeTree() : n.kind === "rock" ? makeRock() : makeBush();
        obj.position.set(n.x, heightAt(n.x, n.z, snap.seed), n.z);
        obj.rotation.y = (n.x * 12.3 + n.z) % Math.PI;
        this.scene.add(obj);
        this.nodes.set(n.id, obj);
      }
      obj.visible = n.hp > 0;
    }
  }

  private syncBuilds(snap: Snapshot) {
    const seen = new Set<string>();
    for (const s of snap.structures) {
      seen.add(s.id);
      let g = this.builds.get(s.id);
      if (!g) {
        g = makeStructure(s.kind);
        this.scene.add(g);
        this.builds.set(s.id, g);
      }
      g.position.set(s.x, s.y, s.z);
      g.rotation.y = s.yaw;
      const leaf = g.getObjectByName("leaf");
      if (leaf) leaf.rotation.y = s.open ? Math.PI / 2 : 0;
    }
    for (const [id, g] of this.builds) {
      if (!seen.has(id)) {
        this.scene.remove(g);
        this.builds.delete(id);
      }
    }
  }

  private syncActors(snap: Snapshot) {
    const seen = new Set<string>();
    for (const p of snap.players) {
      seen.add(p.id);
      let actor = this.actors.get(p.id);
      if (!actor) {
        actor = { rig: makePlayer(p.look), kind: "player" };
        this.scene.add(actor.rig.root);
        this.actors.set(p.id, actor);
      }
      const mine = snap.you?.id === p.id;
      const x = mine ? this.local.x : p.x;
      const y = mine ? this.local.y : p.y;
      const z = mine ? this.local.z : p.z;
      actor.rig.root.position.set(x, y, z);
      actor.rig.root.rotation.y = mine ? this.yaw : p.yaw;
      actor.rig.root.visible = !p.dead;
    }
    for (const c of snap.creatures) {
      seen.add(c.id);
      let actor = this.actors.get(c.id);
      if (!actor) {
        actor = { rig: makeCreature(c.kind), kind: c.kind };
        this.scene.add(actor.rig.root);
        this.actors.set(c.id, actor);
      }
      actor.rig.root.position.lerp(new THREE.Vector3(c.x, c.y, c.z), 0.45);
      actor.rig.root.rotation.y = c.yaw;
      actor.rig.root.visible = true;
      const down = c.mode === "down";
      actor.rig.root.rotation.z = down ? 1.2 : 0;
      actor.rig.root.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
          obj.material.emissive = new THREE.Color(c.flash > 0 ? 0x662222 : c.mode === "tame" ? 0x143018 : 0x000000);
        }
      });
    }
    for (const [id, actor] of this.actors) {
      if (!seen.has(id)) {
        this.scene.remove(actor.rig.root);
        this.actors.delete(id);
      }
    }
  }

  setJoystick(x: number, y: number) {
    this.joy.x = x;
    this.joy.y = y;
  }

  press(action: "attack" | "interact" | "jump" | "eat") {
    this[action] = true;
  }

  setAttackHeld(held: boolean) {
    this.attackHeld = held;
    if (held) this.attack = true;
  }

  setSelected(slot: number) {
    this.selected = slot;
  }

  queueCraft(id: string) {
    this.craft = id;
  }

  setBuild(kind: StructureKind | null) {
    this.buildKind = kind;
    if (this.ghost) {
      this.scene.remove(this.ghost);
      this.ghost = null;
    }
    if (kind) {
      this.ghost = makeStructure(kind);
      this.ghost.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
          obj.material = obj.material.clone();
          obj.material.transparent = true;
          obj.material.opacity = 0.55;
        }
      });
      this.scene.add(this.ghost);
    }
  }

  confirmBuild() {
    if (!this.buildKind || !this.snap?.you) return;
    const dist = 3.2;
    const x = this.local.x + Math.sin(this.yaw) * dist;
    const z = this.local.z + Math.cos(this.yaw) * dist;
    this.place = { kind: this.buildKind, x, z, yaw: this.yaw };
  }

  consumeInput(): InputState {
    let mx = this.joy.x;
    let mz = this.joy.y;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) mx -= 1;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) mx += 1;
    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) mz += 1;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) mz -= 1;
    this.seq += 1;
    const input: InputState = {
      seq: this.seq,
      mx: Math.max(-1, Math.min(1, mx)),
      mz: Math.max(-1, Math.min(1, mz)),
      yaw: this.yaw,
      sprint: this.keys.has("ShiftLeft") || this.keys.has("ShiftRight"),
      jump: this.jump,
      attack: this.attack || this.attackHeld,
      interact: this.interact,
      selected: this.selected,
      craft: this.craft,
      place: this.place,
      eat: this.eat,
    };
    this.jump = false;
    this.attack = false;
    this.interact = false;
    this.eat = false;
    this.craft = null;
    this.place = null;
    return input;
  }

  private bind() {
    window.addEventListener("keydown", (e) => {
      this.keys.add(e.code);
      if (e.code.startsWith("Digit")) {
        const n = Number(e.code.slice(5));
        if (n >= 1 && n <= 6) this.selected = n - 1;
      }
      if (e.code === "KeyE") this.interact = true;
      if (e.code === "Space") {
        e.preventDefault();
        this.jump = true;
      }
      if (e.code === "KeyF") this.eat = true;
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    this.canvas.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button === 0) this.setAttackHeld(true);
      if (e.pointerType === "mouse" && e.button === 2) this.interact = true;
      this.canvas.setPointerCapture(e.pointerId);
      this.lastLook = { x: e.clientX, y: e.clientY };
    });
    this.canvas.addEventListener("pointermove", (e) => {
      if (e.pointerType === "mouse" && e.buttons === 0) return;
      if (e.pointerType !== "mouse" && this.lookTouch !== null && e.pointerId !== this.lookTouch) return;
      const dx = e.clientX - this.lastLook.x;
      const dy = e.clientY - this.lastLook.y;
      this.lastLook = { x: e.clientX, y: e.clientY };
      if (Math.hypot(dx, dy) < 0.2) return;
      this.yaw -= dx * 0.005;
      this.pitch = Math.max(0.12, Math.min(1.15, this.pitch + dy * 0.004));
    });
    this.canvas.addEventListener("pointerup", (e) => {
      if (e.pointerType === "mouse" && e.button === 0) this.setAttackHeld(false);
    });
    this.canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    this.canvas.addEventListener("touchstart", (e) => {
      const t = e.changedTouches[0];
      if (!t) return;
      if (t.clientX > window.innerWidth * 0.42) {
        this.lookTouch = t.identifier;
        this.lastLook = { x: t.clientX, y: t.clientY };
      }
    }, { passive: true });
    this.canvas.addEventListener("touchmove", (e) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier !== this.lookTouch) continue;
        const dx = t.clientX - this.lastLook.x;
        const dy = t.clientY - this.lastLook.y;
        this.lastLook = { x: t.clientX, y: t.clientY };
        this.yaw -= dx * 0.006;
        this.pitch = Math.max(0.12, Math.min(1.15, this.pitch + dy * 0.005));
      }
    }, { passive: true });
    this.canvas.addEventListener("touchend", (e) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.lookTouch) this.lookTouch = null;
      }
    });
  }

  private resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const ratio = this.quality === "low" ? 1 : this.quality === "high" ? Math.min(devicePixelRatio, 1.75) : Math.min(devicePixelRatio, 1.25);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  private loop = () => {
    if (!this.running) return;
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, this.clock.getDelta());
    const t = this.snap?.time ?? 40;
    const cycleT = t % CYCLE;
    const night = cycleT > 180;
    const dayU = night ? 1 : cycleT / 180;
    const sunY = night ? -0.15 : Math.sin(Math.max(0.08, dayU) * Math.PI);
    const sunAngle = night ? Math.PI : dayU * Math.PI;
    this.sun.position.set(this.local.x + Math.cos(sunAngle) * 46, this.local.y + 18 + sunY * 36, this.local.z + 16);
    this.sun.target.position.set(this.local.x, this.local.y, this.local.z);
    this.sun.intensity = night ? 0.22 : 1.55;
    this.hemi.intensity = night ? 0.35 : 1.15;
    this.sun.color.set(night ? 0x9bb0e0 : 0xfff4dc);
    this.renderer.toneMappingExposure = night ? 0.85 : 1.15;
    const fog = this.scene.fog as THREE.Fog;
    fog.color.set(night ? 0x10182a : 0xb9ddf2);
    this.renderer.setClearColor(fog.color);
    const skyMat = this.sky.material as THREE.ShaderMaterial;
    skyMat.uniforms.topColor.value.set(night ? 0x0a1428 : 0x3d93d6);
    skyMat.uniforms.botColor.value.set(night ? 0x1c2a44 : 0xd7f1fb);
    skyMat.uniforms.sunDir.value.set(Math.cos(sunAngle), Math.max(0.12, sunY), 0.28);
    this.sky.position.copy(this.camera.position);
    this.water.position.y = WATER + Math.sin(t * 1.4) * 0.03;

    const back = 5.2;
    const camX = this.local.x - Math.sin(this.yaw) * Math.cos(this.pitch) * back;
    const camZ = this.local.z - Math.cos(this.yaw) * Math.cos(this.pitch) * back;
    const camY = this.local.y + 1.6 + Math.sin(this.pitch) * back;
    this.camera.position.lerp(new THREE.Vector3(camX, camY, camZ), 1 - Math.pow(0.001, dt));
    this.camera.lookAt(this.local.x, this.local.y + 1.35, this.local.z);

    if (this.ghost) {
      const x = this.local.x + Math.sin(this.yaw) * 3.2;
      const z = this.local.z + Math.cos(this.yaw) * 3.2;
      this.ghost.position.set(x, heightAt(x, z, this.seed), z);
      this.ghost.rotation.y = this.yaw;
    }

    const walk = performance.now() / 140;
    for (const actor of this.actors.values()) {
      const swing = Math.sin(walk) * 0.45;
      actor.rig.legL.rotation.x = swing;
      actor.rig.legR.rotation.x = -swing;
      actor.rig.armL.rotation.x = -swing * 0.6;
      actor.rig.armR.rotation.x = swing * 0.6;
      if (actor.rig.tail) actor.rig.tail.rotation.y = Math.sin(walk * 0.7) * 0.25;
    }
    for (const g of this.builds.values()) {
      const flame = g.getObjectByName("flame");
      if (flame) flame.scale.setScalar(0.9 + Math.sin(performance.now() / 90) * 0.12);
    }

    this.renderer.render(this.scene, this.camera);
    this.drawTags();
  };

  private drawTags() {
    const snap = this.snap;
    if (!snap) {
      this.tags.replaceChildren();
      return;
    }
    const bits: string[] = [];
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    for (const p of snap.players) {
      if (p.dead) continue;
      const v = new THREE.Vector3(p.x, p.y + 2.15, p.z).project(this.camera);
      if (v.z > 1) continue;
      const x = (v.x * 0.5 + 0.5) * w;
      const y = (-v.y * 0.5 + 0.5) * h;
      bits.push(`<div class="tag" style="left:${x}px;top:${y}px">${escapeHtml(p.name)}</div>`);
    }
    this.tags.innerHTML = bits.join("");
  }

  dispose() {
    this.running = false;
    window.removeEventListener("resize", this.onResize);
    this.renderer.dispose();
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] ?? ch);
}
