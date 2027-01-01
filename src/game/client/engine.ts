import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { SSAOPass } from "three/examples/jsm/postprocessing/SSAOPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { Water } from "three/examples/jsm/objects/Water.js";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";
import { CREATURES, CYCLE, WATER, WORLD, type InputState, type StructureKind } from "../shared/defs";
import { heightAt, slopeAt } from "../shared/terrain";
import type { Snapshot } from "../server/sim";
import { loadAssets } from "./assets";
import { GameAudio } from "./audio";
import { getAssets } from "./assets";
import { makeBush, makeCreature, makeDecorBush, makePlant, makePlayer, makeRock, makeStructure, makeTree, playRig, setAssets, type ActorRig } from "./models";

export type Quality = "low" | "medium" | "high";

interface Actor {
  rig: ActorRig;
  kind: string;
  lastX: number;
  lastZ: number;
  step: number;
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
uniform float time;
uniform float clouds;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(a, b, u.x) + (c - a) * u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    p *= 2.03;
    a *= 0.5;
  }
  return v;
}
void main() {
  vec3 dir = normalize(vPos);
  float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 col = mix(botColor, topColor, pow(h, 0.72));
  float sun = pow(max(dot(dir, normalize(sunDir)), 0.0), 220.0);
  float glow = pow(max(dot(dir, normalize(sunDir)), 0.0), 8.0);
    float disc = smoothstep(0.9993, 0.99985, dot(dir, normalize(sunDir)));
  col += sunColor * sun * 1.4;
  col += sunColor * glow * 0.28;
  col += vec3(1.0, 0.96, 0.82) * disc * 2.4;
    float haze = pow(1.0 - max(dir.y, 0.0), 2.4);
  col = mix(col, botColor, haze * 0.2);
  if (clouds > 0.5 && dir.y > 0.01) {
    vec2 uv = dir.xz / max(0.08, dir.y) * 0.42 + vec2(time * 0.006, time * 0.0025);
    float n = fbm(uv);
    float detail = fbm(uv * 2.4 + 8.0);
    float cover = smoothstep(0.4, 0.64, n * 0.72 + detail * 0.28) * smoothstep(0.02, 0.22, dir.y);
    vec3 cloudCol = mix(vec3(0.72, 0.78, 0.84), vec3(0.98, 0.98, 0.96), smoothstep(0.5, 0.82, n));
    cloudCol += sunColor * glow * 0.12;
    col = mix(col, cloudCol, cover * 0.82);
  }
  gl_FragColor = vec4(col, 1.0);
}`;

const WATER_VERT = `
uniform float time;
varying vec3 vWorld;
varying vec3 vNormalW;
void main() {
  vec3 p = position;
  float wave = sin(p.x * 0.22 + time * 1.4) * 0.16 + cos(p.z * 0.19 + time * 1.15) * 0.12 + sin((p.x + p.z) * 0.11 + time) * 0.08;
  p.y += wave;
  vec4 world = modelMatrix * vec4(p, 1.0);
  vWorld = world.xyz;
  float dx = cos(p.x * 0.22 + time * 1.4) * 0.16 * 0.22;
  float dz = -sin(p.z * 0.19 + time * 1.15) * 0.12 * 0.19;
  vNormalW = normalize(vec3(-dx, 1.0, -dz));
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const WATER_FRAG = `
uniform vec3 sunDir;
uniform vec3 sunColor;
uniform vec3 waterColor;
uniform vec3 skyColor;
uniform sampler2D normalMap;
uniform float time;
varying vec3 vWorld;
varying vec3 vNormalW;
void main() {
  vec3 view = normalize(cameraPosition - vWorld);
  vec2 uv = vWorld.xz * 0.035;
  vec3 n1 = texture2D(normalMap, uv + vec2(time * 0.018, time * 0.012)).xyz * 2.0 - 1.0;
  vec3 n2 = texture2D(normalMap, uv * 1.85 - vec2(time * 0.014, time * 0.02)).xyz * 2.0 - 1.0;
  vec3 n = normalize(vNormalW + vec3(n1.x + n2.x, 0.0, n1.y + n2.y) * 0.65);
  float fres = pow(1.0 - max(dot(view, n), 0.0), 2.6);
  float spec = pow(max(dot(reflect(-normalize(sunDir), n), view), 0.0), 180.0);
  vec3 deep = waterColor * 0.42;
  vec3 col = mix(deep, waterColor, 0.4 + n.y * 0.25);
  col = mix(col, skyColor, 0.12 + fres * 0.7);
  col += sunColor * spec * 1.45;
  float foam = smoothstep(0.55, 0.92, sin(vWorld.x * 0.55 + time * 1.3) * sin(vWorld.z * 0.42 - time * 0.8));
  col = mix(col, vec3(0.86, 0.93, 0.94), foam * 0.12);
  gl_FragColor = vec4(col, 0.92);
}`;

const GRADE = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    sat: { value: 1.04 },
    contrast: { value: 1.08 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float sat;
    uniform float contrast;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      c.rgb = mix(vec3(l), c.rgb, sat);
      c.rgb = (c.rgb - 0.5) * contrast + 0.5;
      c.rgb *= vec3(1.03, 1.01, 0.96);
      c.rgb = mix(c.rgb, c.rgb * vec3(1.02, 1.03, 0.94), 0.12);
      c.rgb = pow(max(c.rgb, 0.0), vec3(0.98));
      gl_FragColor = c;
    }`,
};

export class GameEngine {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private sky: THREE.Mesh;
  private water: THREE.Mesh;
  private reflective: Water | null = null;
  private seed = 1;
  private quality: Quality = "medium";
  private keys = new Set<string>();
  private yaw = 0;
  private pitch = 0.24;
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
  private waterTime = { value: 0 };
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private ssao: SSAOPass | null = null;
  private shake = 0;
  private audio = new GameAudio();
  private elapsed = 0;
  private onResize = () => this.resize();

  constructor(canvas: HTMLCanvasElement, tags: HTMLDivElement, quality: Quality) {
    this.canvas = canvas;
    this.tags = tags;
    this.quality = quality;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== "low", powerPreference: "high-performance" });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.98;
    this.renderer.shadowMap.enabled = quality !== "low";
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.camera = new THREE.PerspectiveCamera(58, 1, 0.12, 640);
    this.hemi = new THREE.HemisphereLight(0xe7f2fb, 0x6d7a4a, 0.82);
    this.sun = new THREE.DirectionalLight(0xffe6bc, 2.15);
    const fill = new THREE.DirectionalLight(0xd5e6f6, 0.46);
    fill.position.set(-30, 18, -20);
    this.scene.add(fill);
    this.sun.castShadow = quality !== "low";
    const shadow = quality === "high" ? 2048 : 1024;
    this.sun.shadow.mapSize.set(shadow, shadow);
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 140;
    this.sun.shadow.camera.left = -62;
    this.sun.shadow.camera.right = 62;
    this.sun.shadow.camera.top = 62;
    this.sun.shadow.camera.bottom = -62;
    this.sun.shadow.bias = -0.0003;
    this.sun.shadow.normalBias = 0.035;
    this.sun.shadow.radius = 2.5;
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.scene.fog = new THREE.FogExp2(0xb9d0de, quality === "low" ? 0.0062 : 0.0031);

    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x1d6fbe) },
        botColor: { value: new THREE.Color(0xc5e4f4) },
        sunDir: { value: new THREE.Vector3(0.4, 0.8, 0.2) },
        sunColor: { value: new THREE.Color(0xfff2c8) },
        time: { value: 0 },
        clouds: { value: quality === "low" ? 0 : 1 },
      },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
    });
    skyMat.fog = false;
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(520, 32, 20), skyMat);
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);

    this.water = this.makeWater();
    this.scene.add(this.water);
    this.setupPost();
    this.bind();
    this.resize();
    window.addEventListener("resize", this.onResize);
    const unlock = () => this.audio.start();
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    this.loop();
  }

  async prepare() {
    setAssets(await loadAssets());
    if (this.quality === "low") return;
    try {
      const hdr = await new RGBELoader().loadAsync("/__cursor/assets/textures/sky_1k.hdr");
      hdr.mapping = THREE.EquirectangularReflectionMapping;
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pmrem.fromEquirectangular(hdr).texture;
      this.scene.environmentIntensity = 0.62;
      hdr.dispose();
      pmrem.dispose();
    } catch {
      this.scene.environment = null;
    }
  }

  setQuality(quality: Quality) {
    this.quality = quality;
    this.renderer.shadowMap.enabled = quality !== "low";
    this.sun.castShadow = quality !== "low";
    this.resize();
  }

  startWorld(seed: number) {
    this.seed = seed;
    const segs = this.quality === "low" ? 72 : this.quality === "high" ? 140 : 104;
    const geo = new THREE.PlaneGeometry(WORLD, WORLD, segs, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, heightAt(pos.getX(i), pos.getZ(i), seed));
    }
    geo.computeVertexNormals();
    const terrain = new THREE.Mesh(geo, this.makeTerrainMaterial());
    terrain.receiveShadow = true;
    this.scene.add(terrain);
    this.addMeadow(seed);
    this.addPlants(seed);
    this.addScatter(seed);
  }

  private makeTerrainMaterial() {
    const loader = new THREE.TextureLoader();
    const load = (url: string, srgb: boolean) => {
      const tex = loader.load(url);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = this.quality === "low" ? 1 : 4;
      if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    };
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, metalness: 0.02 });
    const maps = {
      grass: load("/__cursor/assets/textures/grass001_diff.jpg", true),
      grassB: load("/__cursor/assets/textures/grass004_diff.jpg", true),
      dirt: load("/__cursor/assets/textures/forrest_ground_01_diff.jpg", true),
      sand: load("/__cursor/assets/textures/coast_sand_01_diff.jpg", true),
      rock: load("/__cursor/assets/textures/mossy_rock_diff.jpg", true),
      grassN: load("/__cursor/assets/textures/grass001_nor.jpg", false),
      rockN: load("/__cursor/assets/textures/mossy_rock_nor_gl.jpg", false),
      grassR: load("/__cursor/assets/textures/grass001_rough.jpg", false),
    };
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uGrass = { value: maps.grass };
      shader.uniforms.uGrassB = { value: maps.grassB };
      shader.uniforms.uDirt = { value: maps.dirt };
      shader.uniforms.uSand = { value: maps.sand };
      shader.uniforms.uRock = { value: maps.rock };
      shader.uniforms.uGrassN = { value: maps.grassN };
      shader.uniforms.uRockN = { value: maps.rockN };
      shader.uniforms.uGrassR = { value: maps.grassR };
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vTerrainPos;\nvarying vec3 vTerrainNrm;")
        .replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvTerrainPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvTerrainNrm = normalize(mat3(modelMatrix) * objectNormal);",
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          varying vec3 vTerrainPos;
          varying vec3 vTerrainNrm;
          uniform sampler2D uGrass;
          uniform sampler2D uGrassB;
          uniform sampler2D uDirt;
          uniform sampler2D uSand;
          uniform sampler2D uRock;
          uniform sampler2D uGrassN;
          uniform sampler2D uRockN;
          uniform sampler2D uGrassR;`,
        )
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          float h = vTerrainPos.y;
          float slope = 1.0 - clamp(normalize(vTerrainNrm).y, 0.0, 1.0);
          vec2 uv = vTerrainPos.xz * 0.11;
          vec3 grass = texture2D(uGrass, uv).rgb;
          vec3 grassB = texture2D(uGrassB, uv * 0.63 + vec2(0.17, 0.31)).rgb;
          vec3 grassFar = texture2D(uGrass, vTerrainPos.xz * 0.027 + vec2(0.4, 0.2)).rgb;
          grass = mix(grass, grassB, 0.38);
          grass = mix(grass, grassFar, 0.28);
          grass *= vec3(0.78, 0.9, 0.7);
          vec3 dirt = texture2D(uDirt, uv * 0.92).rgb * vec3(0.92, 0.96, 0.82);
          vec3 sand = texture2D(uSand, uv * 0.74).rgb;
          vec3 rock = texture2D(uRock, uv * 0.58).rgb;
          float macro = sin(vTerrainPos.x * 0.045) * sin(vTerrainPos.z * 0.038);
          float sandW = 1.0 - smoothstep(0.62, 1.7, h);
          float rockW = clamp(smoothstep(0.38, 0.78, slope) + smoothstep(11.2, 14.0, h), 0.0, 1.0);
          float dirtW = clamp(smoothstep(0.18, 0.68, macro) * 0.34 + smoothstep(8.2, 11.0, h) * 0.3, 0.0, 0.55) * (1.0 - rockW);
          vec3 albedo = mix(grass, dirt, dirtW);
          albedo = mix(albedo, sand, sandW);
          albedo = mix(albedo, rock, rockW);
          float wet = 1.0 - smoothstep(0.55, 1.25, h);
          albedo *= mix(vec3(1.0), vec3(0.62, 0.7, 0.66), wet * 0.55);
          diffuseColor.rgb *= albedo;`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
          vec3 grassN = texture2D(uGrassN, vTerrainPos.xz * 0.11).xyz * 2.0 - 1.0;
          vec3 rockN = texture2D(uRockN, vTerrainPos.xz * 0.16).xyz * 2.0 - 1.0;
          float rockAmt = clamp(smoothstep(0.32, 0.7, 1.0 - clamp(normalize(vTerrainNrm).y, 0.0, 1.0)), 0.0, 1.0);
          normal = normalize(normal + mix(grassN, rockN, rockAmt) * 0.7);`,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
          roughnessFactor *= mix(0.78, 1.04, texture2D(uGrassR, vTerrainPos.xz * 0.11).r);`,
        );
    };
    mat.customProgramCacheKey = () => "mxl-terrain-v10";
    return mat;
  }

  private makeWater(): THREE.Mesh {
    if (this.quality === "high") {
      const normals = new THREE.TextureLoader().load("/__cursor/assets/textures/waternormals.jpg", (tex) => {
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      });
      const water = new Water(new THREE.PlaneGeometry(WORLD * 1.5, WORLD * 1.5, 1, 1), {
        textureWidth: 512,
        textureHeight: 512,
        waterNormals: normals,
        sunDirection: new THREE.Vector3(0.4, 0.8, 0.2),
        sunColor: 0xfff1d0,
        waterColor: 0x0a5d72,
        distortionScale: 3.4,
        fog: true,
      });
      water.rotation.x = -Math.PI / 2;
      water.position.y = WATER;
      this.reflective = water;
      return water;
    }
    const geo = new THREE.PlaneGeometry(WORLD * 1.5, WORLD * 1.5, this.quality === "low" ? 24 : 48, this.quality === "low" ? 24 : 48);
    geo.rotateX(-Math.PI / 2);
    const normals = new THREE.TextureLoader().load("/__cursor/assets/textures/waternormals.jpg");
    normals.wrapS = normals.wrapT = THREE.RepeatWrapping;
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        time: this.waterTime,
        sunDir: { value: new THREE.Vector3(0.4, 0.8, 0.2) },
        sunColor: { value: new THREE.Color(0xfff1d0) },
        waterColor: { value: new THREE.Color(0x0d6d82) },
        skyColor: { value: new THREE.Color(0x8ec4e0) },
        normalMap: { value: normals },
      },
      vertexShader: WATER_VERT,
      fragmentShader: WATER_FRAG,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = WATER;
    return mesh;
  }

  private setupPost() {
    if (this.quality === "low") return;
    const composer = new EffectComposer(this.renderer);
    composer.addPass(new RenderPass(this.scene, this.camera));
    if (this.quality === "high") {
      this.ssao = new SSAOPass(this.scene, this.camera, 1, 1);
      this.ssao.kernelRadius = 8;
      this.ssao.minDistance = 0.002;
      this.ssao.maxDistance = 0.12;
      composer.addPass(this.ssao);
    }
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), this.quality === "high" ? 0.16 : 0.08, 0.42, 0.9);
    composer.addPass(this.bloom);
    composer.addPass(new ShaderPass(GRADE));
    composer.addPass(new OutputPass());
    this.composer = composer;
  }

  private addMeadow(seed: number) {
    const meadow = getAssets().meadow;
    let sourceMat: THREE.MeshStandardMaterial | null = null;
    meadow.scene.traverse((obj) => {
      if (sourceMat || !(obj instanceof THREE.Mesh)) return;
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      if (mat instanceof THREE.MeshStandardMaterial) sourceMat = mat;
    });
    const meadowMat = sourceMat as THREE.MeshStandardMaterial | null;
    if (!meadowMat?.map) return;
    const map = cutoutDark(meadowMat.map);
    const material = new THREE.MeshStandardMaterial({
      map,
      normalMap: meadowMat.normalMap,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.88,
      metalness: 0,
      color: 0xffffff,
      fog: true,
    });
    const meshes: THREE.Mesh[] = [];
    meadow.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) meshes.push(obj);
    });
    const limit = this.quality === "high" ? 1800 : 1000;
    const per = this.quality === "high" ? 720 : this.quality === "medium" ? 520 : 180;
    const dummy = new THREE.Object3D();
    for (const source of meshes) {
      const verts = source.geometry.attributes.position?.count ?? 0;
      if (verts < 200 || verts > limit) continue;
      const geo = source.geometry.clone();
      geo.computeBoundingBox();
      const box = geo.boundingBox!;
      const height = Math.max(0.001, box.max.y - box.min.y);
      geo.translate(-(box.min.x + box.max.x) * 0.5, -box.min.y, -(box.min.z + box.max.z) * 0.5);
      const mesh = new THREE.InstancedMesh(geo, material, per);
      let placed = 0;
      let guard = 0;
      while (placed < per && guard < per * 10) {
        guard++;
        const x = (Math.random() * 2 - 1) * WORLD * 0.42;
        const z = (Math.random() * 2 - 1) * WORLD * 0.42;
        const h = heightAt(x, z, seed);
        if (h < WATER + 0.7 || h > 13.4 || slopeAt(x, z, seed) > 0.7) continue;
        const target = 1.05 + Math.random() * 0.55;
        dummy.position.set(x, h - 0.02, z);
        dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
        dummy.scale.setScalar(target / height);
        dummy.updateMatrix();
        mesh.setMatrixAt(placed, dummy.matrix);
        placed++;
      }
      mesh.count = placed;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
    }
  }

  private addPlants(seed: number) {
    if (this.quality === "low") return;
    const count = this.quality === "high" ? 340 : 240;
    for (let i = 0; i < count; i++) {
      const x = (Math.random() * 2 - 1) * WORLD * 0.4;
      const z = (Math.random() * 2 - 1) * WORLD * 0.4;
      const h = heightAt(x, z, seed);
      if (h < WATER + 0.6 || h > 12.4 || slopeAt(x, z, seed) > 0.62) continue;
      const plant = makePlant(x, z);
      plant.position.y = h;
      this.scene.add(plant);
    }
  }

  private addScatter(seed: number) {
    const trees = this.quality === "low" ? 16 : this.quality === "high" ? 38 : 26;
    const bushes = this.quality === "low" ? 10 : 28;
    const rocks = this.quality === "low" ? 8 : 16;
    const place = (count: number, minR: number) => {
      const spots: { x: number; z: number }[] = [];
      let guard = 0;
      while (spots.length < count && guard < count * 30) {
        guard++;
        const x = (Math.random() * 2 - 1) * WORLD * 0.4;
        const z = (Math.random() * 2 - 1) * WORLD * 0.4;
        const h = heightAt(x, z, seed);
        if (h < WATER + 0.8 || slopeAt(x, z, seed) > 0.55 || Math.hypot(x, z) < minR) continue;
        spots.push({ x, z });
      }
      return spots;
    };
    for (const spot of place(trees, 16)) {
      const tree = makeTree(spot.x, spot.z);
      tree.position.set(spot.x, heightAt(spot.x, spot.z, seed), spot.z);
      this.scene.add(tree);
    }
    for (const spot of place(bushes, 10)) {
      const bush = makeDecorBush(spot.x, spot.z);
      bush.position.set(spot.x, heightAt(spot.x, spot.z, seed), spot.z);
      this.scene.add(bush);
    }
    for (const spot of place(rocks, 12)) {
      const rock = makeRock(spot.x, spot.z);
      rock.position.set(spot.x, heightAt(spot.x, spot.z, seed), spot.z);
      this.scene.add(rock);
    }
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
        obj = n.kind === "tree" ? makeTree(n.x, n.z) : n.kind === "rock" ? makeRock(n.x, n.z) : makeBush(n.x, n.z);
        obj.position.set(n.x, heightAt(n.x, n.z, snap.seed), n.z);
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
        actor = { rig: makePlayer(p.look), kind: "player", lastX: p.x, lastZ: p.z, step: 0 };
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
      const moved = Math.hypot(x - actor.lastX, z - actor.lastZ);
      actor.lastX = x;
      actor.lastZ = z;
      const sprint = mine && (this.keys.has("ShiftLeft") || this.keys.has("ShiftRight"));
      playRig(actor.rig, moved > 0.08 ? (sprint ? "run" : "walk") : "idle");
    }
    for (const c of snap.creatures) {
      seen.add(c.id);
      let actor = this.actors.get(c.id);
      if (!actor) {
        actor = { rig: makeCreature(c.kind), kind: c.kind, lastX: c.x, lastZ: c.z, step: 0 };
        this.scene.add(actor.rig.root);
        this.actors.set(c.id, actor);
      }
      actor.rig.root.position.lerp(new THREE.Vector3(c.x, c.y, c.z), 0.45);
      actor.rig.root.rotation.y = c.yaw;
      actor.rig.root.visible = true;
      const down = c.mode === "down";
      actor.rig.root.rotation.z = down ? 1.15 : 0;
      const moved = Math.hypot(c.x - actor.lastX, c.z - actor.lastZ);
      actor.lastX = c.x;
      actor.lastZ = c.z;
      const def = CREATURES[c.kind];
      if (down) playRig(actor.rig, "death");
      else if (c.atk > 0) playRig(actor.rig, "attack", 0.08);
      else playRig(actor.rig, moved > 0.12 ? (moved > 0.28 ? "run" : "walk") : "idle");
      if (!down && def.shake > 0 && moved > 0.04) {
        actor.step += moved;
        if (actor.step > (def.height > 6 ? 2.4 : 1.3)) {
          actor.step = 0;
          const dist = Math.hypot(c.x - this.local.x, c.z - this.local.z);
          this.audio.footstep(dist, def.shake);
          if (dist < 28) this.shake = Math.max(this.shake, def.shake * (1 - dist / 28) * 0.35);
        }
      }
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
    if (action === "attack") {
      const me = this.snap?.you;
      const actor = me ? this.actors.get(me.id) : null;
      if (actor) playRig(actor.rig, "attack", 0.06);
    }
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
      this.pitch = Math.max(0.08, Math.min(1.2, this.pitch + dy * 0.004));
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
        this.pitch = Math.max(0.08, Math.min(1.2, this.pitch + dy * 0.005));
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
    this.composer?.setSize(w, h);
    this.ssao?.setSize(w, h);
    this.bloom?.setSize(w, h);
  }

  private loop = () => {
    if (!this.running) return;
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, this.clock.getDelta());
    this.elapsed += dt;
    this.waterTime.value = this.elapsed;
    const t = this.snap?.time ?? 40;
    const cycleT = t % CYCLE;
    const night = cycleT > 180;
    const dayU = night ? 1 : cycleT / 180;
    const sunY = night ? -0.15 : Math.sin(Math.max(0.08, dayU) * Math.PI);
    const sunAngle = night ? Math.PI : dayU * Math.PI;
    const sunDir = new THREE.Vector3(Math.cos(sunAngle), Math.max(0.12, sunY), 0.28).normalize();
    this.sun.position.set(this.local.x + sunDir.x * 70, this.local.y + 16 + sunDir.y * 50, this.local.z + sunDir.z * 70);
    this.sun.target.position.set(this.local.x, this.local.y, this.local.z);
    this.sun.intensity = night ? 0.72 : 2.25;
    this.hemi.intensity = night ? 0.62 : 0.78;
    this.sun.color.set(night ? 0xb7c6ee : 0xffe2b0);
    this.renderer.toneMappingExposure = night ? 1.12 : 1.02;
    if (this.scene.environment) this.scene.environmentIntensity = night ? 0.16 : 0.48;
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.set(night ? 0x10182a : 0xb7cedc);
    this.renderer.setClearColor(fog.color);
    const skyMat = this.sky.material as THREE.ShaderMaterial;
    skyMat.uniforms.topColor.value.set(night ? 0x0a1428 : 0x1d6fbe);
    skyMat.uniforms.botColor.value.set(night ? 0x1c2a44 : 0xc5e4f4);
    skyMat.uniforms.sunDir.value.copy(sunDir);
    skyMat.uniforms.time.value = this.elapsed;
    this.sky.position.copy(this.camera.position);
    if (this.reflective) {
      this.reflective.material.uniforms.time.value += dt * 0.6;
      this.reflective.material.uniforms.sunDirection.value.copy(sunDir);
    } else if (this.water.material instanceof THREE.ShaderMaterial) {
      this.water.material.uniforms.sunDir.value.copy(sunDir);
      this.water.material.uniforms.skyColor.value.copy(fog.color);
    }

    const mount = this.snap?.you?.riding ? this.snap.creatures.find((c) => c.id === this.snap?.you?.riding) : null;
    const mountDef = mount ? CREATURES[mount.kind] : null;
    let back = mountDef ? 9.5 + mountDef.height * 0.92 : 6.8;
    const lookY = mountDef ? Math.max(1.8, mountDef.rideHeight * 0.42) : 1.45;
    let camX = this.local.x - Math.sin(this.yaw) * Math.cos(this.pitch) * back;
    let camZ = this.local.z - Math.cos(this.yaw) * Math.cos(this.pitch) * back;
    let camY = this.local.y + (mountDef ? 2.2 : 1.85) + Math.sin(this.pitch) * back * 0.72;
    if (this.snap) {
      for (const creature of this.snap.creatures) {
        const def = CREATURES[creature.kind];
        const dx = camX - creature.x;
        const dz = camZ - creature.z;
        const dist = Math.hypot(dx, dz);
        const minD = def.radius + 1.6;
        if (dist < minD && camY < creature.y + def.height + 0.4) {
          const push = (minD - dist) / Math.max(dist, 0.001);
          camX += dx * push;
          camZ += dz * push;
          back += minD - dist;
        }
      }
    }
    const floor = heightAt(camX, camZ, this.seed) + 0.7;
    if (camY < floor) camY = floor;
    this.camera.position.lerp(new THREE.Vector3(camX, camY, camZ), 1 - Math.pow(0.001, dt));
    if (this.shake > 0.002) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake;
      this.camera.position.y += (Math.random() - 0.5) * this.shake * 0.6;
      this.shake *= 0.86;
    }
    this.camera.lookAt(this.local.x, this.local.y + lookY, this.local.z);

    if (this.ghost) {
      const x = this.local.x + Math.sin(this.yaw) * 3.2;
      const z = this.local.z + Math.cos(this.yaw) * 3.2;
      this.ghost.position.set(x, heightAt(x, z, this.seed), z);
      this.ghost.rotation.y = this.yaw;
    }

    for (const actor of this.actors.values()) {
      actor.rig.mixer?.update(dt);
      if (actor.rig.fly && actor.rig.root.rotation.z < 0.2) {
        actor.rig.phase += dt;
        const model = actor.rig.root.children[0];
        if (model) {
          model.rotation.z = Math.sin(actor.rig.phase * 6) * 0.18;
          model.position.y = Math.sin(actor.rig.phase * 3) * 0.15;
        }
      } else if (!actor.rig.mixer) {
        actor.rig.phase += dt * 6;
        const model = actor.rig.root.children[0];
        if (model) model.position.y = Math.abs(Math.sin(actor.rig.phase)) * 0.08;
      }
    }
    for (const g of this.builds.values()) {
      const flame = g.getObjectByName("flame");
      if (flame) flame.scale.setScalar(0.9 + Math.sin(performance.now() / 90) * 0.12);
    }

    const moving = Math.hypot(this.joy.x, this.joy.y) > 0.1 || this.keys.has("KeyW") || this.keys.has("KeyA") || this.keys.has("KeyS") || this.keys.has("KeyD");
    this.audio.update(this.elapsed, night, moving);

    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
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
    this.audio.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
  }
}

function cutoutDark(texture: THREE.Texture): THREE.Texture {
  const image = texture.image as CanvasImageSource & { width: number; height: number };
  if (!image?.width) return texture;
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const r = pixels.data[i];
    const g = pixels.data[i + 1];
    const b = pixels.data[i + 2];
    const peak = Math.max(r, g, b);
    if (peak < 18) {
      pixels.data[i + 3] = 0;
      continue;
    }
    pixels.data[i] = Math.min(255, Math.round(r * 1.15 + 16));
    pixels.data[i + 1] = Math.min(255, Math.round(g * 1.28 + 28));
    pixels.data[i + 2] = Math.min(255, Math.round(b * 0.85 + 6));
    pixels.data[i + 3] = peak < 36 ? Math.round(((peak - 18) / 18) * 255) : 255;
  }
  ctx.putImageData(pixels, 0, 0);
  const next = new THREE.CanvasTexture(canvas);
  next.colorSpace = THREE.SRGBColorSpace;
  next.flipY = texture.flipY;
  next.wrapS = texture.wrapS;
  next.wrapT = texture.wrapT;
  next.needsUpdate = true;
  return next;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] ?? ch);
}
