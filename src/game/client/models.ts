import * as THREE from "three";
import type { CreatureKind, Look } from "../shared/defs";

function mat(color: number, roughness = 0.72): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.04, flatShading: true });
}

function box(w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export interface ActorRig {
  root: THREE.Group;
  legL: THREE.Object3D;
  legR: THREE.Object3D;
  armL: THREE.Object3D;
  armR: THREE.Object3D;
  tail?: THREE.Object3D;
}

export function makePlayer(look: Look): ActorRig {
  const root = new THREE.Group();
  const female = look.body === "f";
  const hip = new THREE.Group();
  hip.position.y = 0.92;
  root.add(hip);

  const torso = box(female ? 0.42 : 0.5, 0.62, 0.28, look.shirt, 0, 0.38, 0);
  hip.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(female ? 0.2 : 0.22, 8, 6), mat(look.skin, 0.55));
  head.position.set(0, 0.86, 0);
  head.castShadow = true;
  hip.add(head);
  const hair = box(female ? 0.4 : 0.36, female ? 0.22 : 0.14, 0.34, look.hair, 0, 1.02, -0.02);
  hip.add(hair);
  if (female) hip.add(box(0.12, 0.28, 0.12, look.hair, 0.16, 0.78, -0.12));

  const armL = new THREE.Group();
  armL.position.set(female ? -0.28 : -0.34, 0.58, 0);
  armL.add(box(0.12, 0.5, 0.12, look.skin, 0, -0.22, 0));
  hip.add(armL);
  const armR = new THREE.Group();
  armR.position.set(female ? 0.28 : 0.34, 0.58, 0);
  armR.add(box(0.12, 0.5, 0.12, look.skin, 0, -0.22, 0));
  hip.add(armR);

  const legL = new THREE.Group();
  legL.position.set(-0.12, 0.92, 0);
  legL.add(box(0.16, 0.7, 0.18, look.pants, 0, -0.38, 0));
  root.add(legL);
  const legR = new THREE.Group();
  legR.position.set(0.12, 0.92, 0);
  legR.add(box(0.16, 0.7, 0.18, look.pants, 0, -0.38, 0));
  root.add(legR);

  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
  return { root, legL, legR, armL, armR };
}

export function makeCreature(kind: CreatureKind): ActorRig {
  const root = new THREE.Group();
  const legL = new THREE.Group();
  const legR = new THREE.Group();
  const armL = new THREE.Group();
  const armR = new THREE.Group();
  const tail = new THREE.Group();

  if (kind === "dodo") {
    root.add(box(0.42, 0.38, 0.5, 0xc4b49a, 0, 0.42, 0));
    root.add(box(0.28, 0.26, 0.28, 0xd9cbb4, 0, 0.68, 0.22));
    root.add(box(0.08, 0.08, 0.22, 0xe0a23a, 0, 0.64, 0.42));
    legL.position.set(-0.1, 0.28, 0);
    legL.add(box(0.08, 0.28, 0.08, 0xe0a23a, 0, -0.12, 0));
    legR.position.set(0.1, 0.28, 0);
    legR.add(box(0.08, 0.28, 0.08, 0xe0a23a, 0, -0.12, 0));
    root.add(legL, legR);
  } else if (kind === "deer") {
    root.add(box(0.38, 0.42, 0.9, 0xa56b3c, 0, 0.85, 0));
    root.add(box(0.22, 0.28, 0.28, 0xb57a48, 0, 1.15, 0.48));
    root.add(box(0.06, 0.28, 0.06, 0xe6d3b0, -0.1, 1.4, 0.5));
    root.add(box(0.06, 0.28, 0.06, 0xe6d3b0, 0.1, 1.4, 0.5));
    const legs: [THREE.Group, number, number][] = [
      [legL, -0.12, 0.28],
      [legR, 0.12, 0.28],
      [armL, -0.12, -0.28],
      [armR, 0.12, -0.28],
    ];
    for (const [leg, x, z] of legs) {
      leg.position.set(x, 0.7, z);
      leg.add(box(0.1, 0.7, 0.1, 0x8c5730, 0, -0.32, 0));
      root.add(leg);
    }
  } else if (kind === "raptor") {
    root.add(box(0.38, 0.4, 0.85, 0x6d7a45, 0, 0.85, 0));
    root.add(box(0.28, 0.26, 0.42, 0x7d8a52, 0, 1.05, 0.5));
    root.add(box(0.16, 0.1, 0.28, 0xc45a3a, 0, 0.98, 0.78));
    tail.position.set(0, 0.9, -0.4);
    tail.add(box(0.12, 0.12, 0.9, 0x5c6838, 0, 0, -0.4));
    root.add(tail);
    legL.position.set(-0.14, 0.7, -0.05);
    legL.add(box(0.12, 0.7, 0.16, 0x5c6838, 0, -0.32, 0));
    legR.position.set(0.14, 0.7, -0.05);
    legR.add(box(0.12, 0.7, 0.16, 0x5c6838, 0, -0.32, 0));
    armL.position.set(-0.22, 0.95, 0.25);
    armL.add(box(0.08, 0.28, 0.08, 0x6d7a45, 0, -0.1, 0.05));
    armR.position.set(0.22, 0.95, 0.25);
    armR.add(box(0.08, 0.28, 0.08, 0x6d7a45, 0, -0.1, 0.05));
    root.add(legL, legR, armL, armR);
  } else {
    root.add(box(1.15, 0.7, 1.5, 0x8a6238, 0, 1.05, 0));
    root.add(box(0.7, 0.55, 0.45, 0x9a7044, 0, 1.25, 0.85));
    root.add(box(0.9, 0.7, 0.12, 0xc4a06a, 0, 1.45, 0.7));
    root.add(box(0.08, 0.08, 0.45, 0xe8d7b0, -0.22, 1.28, 1.15));
    root.add(box(0.08, 0.08, 0.45, 0xe8d7b0, 0.22, 1.28, 1.15));
    root.add(box(0.08, 0.08, 0.35, 0xe8d7b0, 0, 1.42, 1.1));
    const legs: [THREE.Group, number, number][] = [
      [legL, -0.38, 0.4],
      [legR, 0.38, 0.4],
      [armL, -0.38, -0.4],
      [armR, 0.38, -0.4],
    ];
    for (const [leg, x, z] of legs) {
      leg.position.set(x, 0.85, z);
      leg.add(box(0.22, 0.85, 0.22, 0x6e4c2a, 0, -0.38, 0));
      root.add(leg);
    }
  }

  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
  return { root, legL, legR, armL, armR, tail };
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
    const light = new THREE.PointLight(0xff9a3c, 1.4, 10);
    light.position.y = 0.8;
    g.add(light);
  } else if (kind === "bed") {
    g.add(box(1.1, 0.22, 2.0, 0x7a4e2c, 0, 0.2, 0));
    g.add(box(1.0, 0.16, 1.8, 0xd9c7a2, 0, 0.38, 0));
    g.add(box(0.9, 0.16, 0.4, 0xefe6d2, 0, 0.5, -0.7));
  }
  return g;
}

export function makeTree(): THREE.Group {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 1.8, 6), mat(0x6b4428));
  trunk.position.y = 0.9;
  trunk.castShadow = true;
  const crown = new THREE.Mesh(new THREE.ConeGeometry(1.15, 2.2, 7), mat(0x2f7a3a));
  crown.position.y = 2.3;
  crown.castShadow = true;
  const crown2 = new THREE.Mesh(new THREE.ConeGeometry(0.8, 1.5, 7), mat(0x3d9148));
  crown2.position.y = 3.15;
  crown2.castShadow = true;
  g.add(trunk, crown, crown2);
  return g;
}

export function makeRock(): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(0.7, 0), mat(0x8b8680, 0.9));
  mesh.scale.set(1.1, 0.75, 0.95);
  mesh.position.y = 0.4;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function makeBush(): THREE.Group {
  const g = new THREE.Group();
  const a = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45, 0), mat(0x3e8a3a));
  a.position.y = 0.4;
  a.castShadow = true;
  const berry = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 4), mat(0xc23b4a));
  berry.position.set(0.2, 0.5, 0.15);
  g.add(a, berry);
  return g;
}
