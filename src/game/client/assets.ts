import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { CreatureKind } from "../shared/defs";

export interface WorldAssets {
  male: GLTF;
  female: GLTF;
  creatures: Record<CreatureKind, GLTF>;
  trees: GLTF[];
  palms: GLTF[];
  rocks: GLTF[];
  bushes: GLTF[];
  berryBush: GLTF;
  grass: GLTF[];
  meadow: GLTF;
  plants: GLTF[];
}

let pending: Promise<WorldAssets> | null = null;
let loaded: WorldAssets | null = null;

function load(loader: GLTFLoader, url: string): Promise<GLTF> {
  return new Promise((resolve, reject) => {
    loader.load(url, resolve, undefined, reject);
  });
}

export function getAssets(): WorldAssets {
  if (!loaded) throw new Error("assets not loaded");
  return loaded;
}

export function loadAssets(): Promise<WorldAssets> {
  if (!pending) {
    const loader = new GLTFLoader();
    const kit = (name: string) => load(loader, `/__cursor/assets/models/kit/${name}.gltf`);
    pending = Promise.all([
      load(loader, "/__cursor/assets/models/Casual2_Male.glb"),
      load(loader, "/__cursor/assets/models/Casual_Woman.glb"),
      load(loader, "/__cursor/assets/models/dodo.glb"),
      load(loader, "/__cursor/assets/models/animals_pack_Deer.glb"),
      load(loader, "/__cursor/assets/models/dinosaurs_pack_Velociraptor.glb"),
      load(loader, "/__cursor/assets/models/dinosaurs_pack_Triceratops.glb"),
      load(loader, "/__cursor/assets/models/dinosaurs_pack_Trex.glb"),
      load(loader, "/__cursor/assets/models/dinosaurs_pack_Apatosaurus.glb"),
      load(loader, "/__cursor/assets/models/pteranodon.glb"),
      kit("CommonTree_1"),
      kit("CommonTree_2"),
      kit("CommonTree_3"),
      kit("CommonTree_5"),
      kit("Pine_1"),
      kit("Pine_3"),
      kit("Pine_5"),
      load(loader, "/__cursor/assets/models/nature_PalmTree_1.glb"),
      load(loader, "/__cursor/assets/models/nature_PalmTree_2.glb"),
      kit("Rock_Medium_1"),
      kit("Rock_Medium_2"),
      kit("Rock_Medium_3"),
      load(loader, "/__cursor/assets/models/ph/rock_07/rock_07_1k.gltf"),
      load(loader, "/__cursor/assets/models/ph/namaqualand_boulder_02/namaqualand_boulder_02_1k.gltf"),
      kit("Bush_Common"),
      kit("Bush_Common_Flowers"),
      load(loader, "/__cursor/assets/models/nature_BushBerries_1.glb"),
      kit("Grass_Common_Short"),
      kit("Grass_Common_Tall"),
      kit("Grass_Wispy_Short"),
      kit("Fern_1"),
      kit("Plant_1"),
      kit("Plant_7"),
      kit("Clover_1"),
      load(loader, "/__cursor/assets/models/ph/grass_medium_01/grass_medium_01_1k.gltf"),
    ]).then(([male, female, dodo, deer, raptor, trike, rex, bronto, ptera, ...rest]) => {
      loaded = {
        male,
        female,
        creatures: { dodo, deer, raptor, trike, rex, bronto, ptera },
        trees: rest.slice(0, 7),
        palms: rest.slice(7, 9),
        rocks: rest.slice(9, 14),
        bushes: rest.slice(14, 16),
        berryBush: rest[16],
        grass: rest.slice(17, 20),
        plants: rest.slice(20, 24),
        meadow: rest[24],
      };
      return loaded;
    });
  }
  return pending;
}

export function prepMaterials(root: THREE.Object3D) {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const cloned = mats.map((mat) => {
      const next = mat.clone();
      if (next instanceof THREE.MeshStandardMaterial) {
        next.roughness = Math.min(0.94, Math.max(0.38, next.roughness || 0.72));
        next.metalness = 0.02;
        next.envMapIntensity = 0.85;
        const leafy = /grass|leaf|leaves|flower|fern|plant|clover/i.test(next.name);
        if (leafy || next.alphaTest > 0 || next.transparent) {
          next.alphaTest = Math.max(next.alphaTest, leafy ? 0.38 : next.alphaTest);
          next.transparent = false;
          next.side = THREE.DoubleSide;
          next.depthWrite = true;
        }
      }
      return next;
    });
    obj.material = Array.isArray(obj.material) ? cloned : cloned[0];
  });
}
