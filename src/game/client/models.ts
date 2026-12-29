import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { CREATURES, type CreatureKind, type Look } from "../shared/defs";
import { prepMaterials, type WorldAssets } from "./assets";

export interface ActorRig {
  root: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  actions: Record<string, THREE.AnimationAction>;
  current: string;
  phase: number;
  fly: boolean;
}

let assets: WorldAssets | null = null;

export function setAssets(next: WorldAssets) {
  assets = next;
}

function need(): WorldAssets {
  if (!assets) throw new Error("assets not loaded");
  return assets;
}

function mat(color: number, roughness = 0.72): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.04 });
}

function box(w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function groundAndScale(model: THREE.Object3D, target: number, mode: "height" | "span" | "max") {
  model.updateMatrixWorld(true);
  const box3 = new THREE.Box3().setFromObject(model);
  const size = box3.getSize(new THREE.Vector3());
  const measure = mode === "span" ? Math.max(size.x, size.z, 0.001) : mode === "max" ? Math.max(size.x, size.y, size.z, 0.001) : Math.max(size.y, 0.001);
  model.scale.multiplyScalar(target / measure);
  model.updateMatrixWorld(true);
  const fitted = new THREE.Box3().setFromObject(model);
  const center = fitted.getCenter(new THREE.Vector3());
  model.position.x -= center.x;
  model.position.z -= center.z;
  model.position.y -= fitted.min.y;
}

const CREATURE_PAINT: Partial<Record<CreatureKind, Record<string, number>>> = {
  trike: { Purple: 0x8a7354, LightBrown: 0xd7b27a, Brown: 0xa78452 },
  rex: { Green: 0x6d784c, LightGreen: 0xa3a67a, LightYellow: 0xd2b48a, Black: 0x2c2824, Red: 0x8d4540 },
  bronto: { Material: 0xcbb89a, Brown: 0x9a8870 },
  raptor: { LightBrown: 0xc4a06e, Brown: 0x8a5e3c, Black: 0x2a2420 },
  deer: { Main: 0xb57845, Main_Light: 0xe0ccaa, Main_Dark: 0x7a4c2c, Hooves: 0x2a221c },
};

const skinMaps = new Map<string, THREE.CanvasTexture>();

function skinTexture(kind: string): THREE.CanvasTexture {
  const cached = skinMaps.get(kind);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#d8d2c6";
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const px = x * 16 + ((y % 2) * 8);
      const py = y * 16;
      const shade = 168 + ((x * 13 + y * 7 + kind.length * 11) % 52);
      ctx.fillStyle = `rgb(${shade},${shade - 8},${shade - 18})`;
      ctx.beginPath();
      ctx.ellipse(px + 8, py + 8, 7.2, 6.1, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(70,58,42,0.35)";
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  skinMaps.set(kind, tex);
  return tex;
}

function applyCreatureSkin(model: THREE.Object3D, kind: CreatureKind) {
  if (kind === "dodo" || kind === "ptera") return;
  const map = skinTexture(kind);
  const scale = kind === "bronto" ? 0.22 : kind === "rex" || kind === "trike" ? 0.38 : 0.7;
  model.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const item of mats) {
      if (!(item instanceof THREE.MeshStandardMaterial) || item.map) continue;
      item.onBeforeCompile = (shader) => {
        shader.uniforms.uSkin = { value: map };
        shader.uniforms.uSkinScale = { value: scale };
        shader.vertexShader = shader.vertexShader
          .replace("#include <common>", "#include <common>\nvarying vec3 vSkinPos;\nvarying vec3 vSkinNrm;")
          .replace("#include <skinning_vertex>", "#include <skinning_vertex>\nvSkinPos = transformed;\nvSkinNrm = objectNormal;")
          .replace("#include <begin_vertex>", "#include <begin_vertex>\n#ifndef USE_SKINNING\nvSkinPos = transformed;\nvSkinNrm = objectNormal;\n#endif");
        shader.fragmentShader = shader.fragmentShader
          .replace(
            "#include <common>",
            `#include <common>
            varying vec3 vSkinPos;
            varying vec3 vSkinNrm;
            uniform sampler2D uSkin;
            uniform float uSkinScale;
            vec3 sampleSkin(vec3 p, vec3 n) {
              vec3 blend = pow(abs(normalize(n)), vec3(4.0));
              blend /= max(dot(blend, vec3(1.0)), 0.001);
              vec3 cx = texture2D(uSkin, p.zy * uSkinScale).rgb;
              vec3 cy = texture2D(uSkin, p.xz * uSkinScale).rgb;
              vec3 cz = texture2D(uSkin, p.xy * uSkinScale).rgb;
              return cx * blend.x + cy * blend.y + cz * blend.z;
            }`,
          )
          .replace(
            "#include <color_fragment>",
            `#include <color_fragment>
            vec3 hide = sampleSkin(vSkinPos, vSkinNrm);
            diffuseColor.rgb *= mix(vec3(1.0), hide * 1.25, 0.62);`,
          );
      };
      item.customProgramCacheKey = () => `mxl-hide-${kind}`;
      item.needsUpdate = true;
    }
  });
}

function paintCreature(model: THREE.Object3D, kind: CreatureKind) {
  const palette = CREATURE_PAINT[kind];
  model.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const item of mats) {
      if (!(item instanceof THREE.MeshStandardMaterial) || item.map) continue;
      const painted = palette?.[item.name];
      if (painted) item.color.setHex(painted);
      else {
        const hsl = { h: 0, s: 0, l: 0 };
        item.color.getHSL(hsl);
        if (hsl.l < 0.28) item.color.setHSL(hsl.h, Math.min(1, hsl.s + 0.12), 0.36);
      }
      item.roughness = 0.78;
      item.metalness = 0.02;
    }
  });
}

function paintNature(model: THREE.Object3D) {
  model.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const item of mats) {
      if (!(item instanceof THREE.MeshStandardMaterial) || item.map) continue;
      if (item.name === "Green") item.color.setHex(0x3f7d3a);
      else if (item.name === "DarkGreen") item.color.setHex(0x2d5c32);
      else if (item.name === "Wood") item.color.setHex(0x6a4630);
      else if (item.name === "Rock") item.color.setHex(0x8d8880);
      else if (item.name === "Berry") item.color.setHex(0xb4333a);
      item.roughness = 0.86;
      item.metalness = 0.02;
    }
  });
}

function makeRig(model: THREE.Object3D, clips: THREE.AnimationClip[], fly: boolean, kind?: CreatureKind): ActorRig {
  prepMaterials(model);
  if (kind) {
    paintCreature(model, kind);
    applyCreatureSkin(model, kind);
  }
  const root = new THREE.Group();
  root.add(model);
  const mixer = clips.length ? new THREE.AnimationMixer(model) : null;
  const actions: Record<string, THREE.AnimationAction> = {};
  if (mixer) {
    for (const clip of clips) {
      const key = clip.name.toLowerCase();
      const action = mixer.clipAction(clip);
      if (key.includes("idle") && !key.includes("head") && !actions.idle) actions.idle = action;
      if (key.includes("walk") && !key.includes("carry") && !actions.walk) actions.walk = action;
      if ((key.includes("run") || key.includes("gallop")) && !key.includes("carry") && !actions.run) actions.run = action;
      if ((key.includes("attack") || key.includes("punch") || key.includes("slash")) && !actions.attack) actions.attack = action;
      if (key.includes("death") && !actions.death) actions.death = action;
    }
    const start = actions.idle ?? actions.walk;
    if (start) {
      start.play();
      return { root, mixer, actions, current: actions.idle ? "idle" : "walk", phase: Math.random() * 10, fly };
    }
  }
  return { root, mixer, actions, current: "idle", phase: Math.random() * 10, fly };
}

export function playRig(rig: ActorRig, name: string, fade = 0.18) {
  if (!rig.mixer || rig.current === name) return;
  const next = rig.actions[name] ?? rig.actions.idle;
  if (!next) return;
  const prev = rig.actions[rig.current];
  next.reset().fadeIn(fade).play();
  if (name === "attack" || name === "death") {
    next.setLoop(THREE.LoopOnce, 1);
    next.clampWhenFinished = true;
  } else {
    next.setLoop(THREE.LoopRepeat, Infinity);
  }
  prev?.fadeOut(fade);
  rig.current = name;
}

export function makePlayer(look: Look): ActorRig {
  const pack = need();
  const gltf = look.body === "f" ? pack.female : pack.male;
  const model = cloneSkinned(gltf.scene);
  groundAndScale(model, 1.82, "height");
  model.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !(obj.material instanceof THREE.MeshStandardMaterial)) return;
    const name = obj.material.name;
    if (name === "Skin" || name === "Skin_Darker" || name === "Face") obj.material.color.setHex(look.skin);
    if (name === "Shirt" || name === "LightBrown" || (look.body === "f" && name === "White")) obj.material.color.setHex(look.shirt);
    if (name === "Pants" || name === "Belt" || name === "LightBlue" || name === "Orange") {
      obj.material.color.setHex(look.pants);
      obj.material.vertexColors = false;
    }
    if (name === "Hair" || name === "Hair_Brown" || name === "Hair_Blond") obj.material.color.setHex(look.hair);
    obj.material.roughness = 0.68;
    obj.material.envMapIntensity = 0.55;
  });
  return makeRig(model, gltf.animations, false);
}

export function makeCreature(kind: CreatureKind): ActorRig {
  const pack = need();
  const gltf = pack.creatures[kind];
  const skinned = kind !== "dodo" && kind !== "ptera";
  const model = skinned ? cloneSkinned(gltf.scene) : gltf.scene.clone(true);
  const def = CREATURES[kind];
  groundAndScale(model, kind === "ptera" ? 7.2 : def.height, kind === "ptera" ? "span" : "height");
  return makeRig(model, gltf.animations, def.fly, kind);
}

function pick(list: GLTF[], seed: number): GLTF {
  return list[Math.abs(Math.floor(seed)) % list.length];
}

function placeModel(gltf: GLTF, height: number, yaw: number): THREE.Group {
  const model = gltf.scene.clone(true);
  groundAndScale(model, height, "height");
  prepMaterials(model);
  paintNature(model);
  const root = new THREE.Group();
  root.add(model);
  root.rotation.y = yaw;
  return root;
}

export function makeTree(x: number, z: number): THREE.Group {
  const pack = need();
  const coast = Math.hypot(x, z) > 46;
  const palm = coast && Math.abs(Math.floor(x * 3 + z)) % 3 === 0;
  const gltf = palm ? pick(pack.palms, x * 13.1 + z * 7.7) : pick(pack.trees, x * 13.1 + z * 7.7);
  const height = palm ? 11.5 : 10.8 + (Math.abs(x * 3 + z) % 3.4);
  return placeModel(gltf, height, (x * 1.7 + z) % (Math.PI * 2));
}

export function makeRock(x: number, z: number): THREE.Group {
  const gltf = pick(need().rocks, x * 5.3 + z * 9.1);
  return placeModel(gltf, 1.35 + (Math.abs(x * 0.3 + z) % 1.5), (x + z * 2.2) % (Math.PI * 2));
}

export function makeBush(x: number, z: number): THREE.Group {
  return placeModel(need().berryBush, 1.2, (x * 0.7 + z) % (Math.PI * 2));
}

export function makeDecorBush(x: number, z: number): THREE.Group {
  const gltf = pick(need().bushes, x * 3.3 + z);
  return placeModel(gltf, 1.25 + (Math.abs(z) % 0.4), (x * 0.7 + z) % (Math.PI * 2));
}

export function makePlant(x: number, z: number): THREE.Object3D {
  const pack = need();
  const gltf = pick(pack.plants, x * 1.7 + z);
  const fern = Math.abs(x * 0.3 + z) % 2 > 1.2;
  const model = placeModel(gltf, fern ? 0.55 : 0.32 + (Math.abs(x) % 0.16), (x * 0.7 + z) % (Math.PI * 2));
  model.position.set(x, model.position.y, z);
  return model;
}

export function makeStructure(kind: string): THREE.Group {
  const g = new THREE.Group();
  if (kind === "foundation") {
    g.add(box(2.4, 0.22, 2.4, 0x8d6236, 0, 0.11, 0));
  } else if (kind === "wall") {
    g.add(box(2.3, 2.1, 0.18, 0xa87440, 0, 1.15, 0));
    g.add(box(2.3, 0.12, 0.22, 0x6e4a28, 0, 2.15, 0));
  } else if (kind === "door") {
    g.add(box(0.18, 2.1, 0.18, 0x6e4a28, -0.7, 1.15, 0));
    g.add(box(0.18, 2.1, 0.18, 0x6e4a28, 0.7, 1.15, 0));
    const leaf = box(1.2, 1.9, 0.1, 0xc4894a, 0, 1.05, 0);
    leaf.name = "leaf";
    g.add(leaf);
  } else if (kind === "campfire") {
    g.add(box(0.7, 0.12, 0.18, 0x5a3a22, 0, 0.08, 0));
    g.add(box(0.18, 0.12, 0.7, 0x5a3a22, 0, 0.08, 0));
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.7, 6), mat(0xff8a2a, 0.4));
    flame.position.y = 0.5;
    flame.name = "flame";
    g.add(flame);
    const light = new THREE.PointLight(0xff9a3c, 1.6, 12);
    light.position.y = 0.8;
    g.add(light);
  } else if (kind === "bed") {
    g.add(box(1.1, 0.22, 2.0, 0x7a4e2c, 0, 0.2, 0));
    g.add(box(1.0, 0.16, 1.8, 0xd9c7a2, 0, 0.38, 0));
    g.add(box(0.9, 0.16, 0.4, 0xefe6d2, 0, 0.5, -0.7));
  }
  return g;
}
