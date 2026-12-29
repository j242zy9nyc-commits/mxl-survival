import { CREATURES, WATER, WORLD, type CreatureKind, type NodeKind } from "./defs";
import { findLand, heightAt, isWater, slopeAt } from "./terrain";

export interface SpawnNode {
  id: string;
  kind: NodeKind;
  x: number;
  z: number;
  hp: number;
}

export interface SpawnCreature {
  id: string;
  kind: CreatureKind;
  x: number;
  z: number;
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function place(
  rand: () => number,
  seed: number,
  count: number,
  minGap: number,
  taken: { x: number; z: number }[],
): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  let guard = 0;
  while (out.length < count && guard < count * 40) {
    guard++;
    const x = (rand() * 2 - 1) * (WORLD * 0.42);
    const z = (rand() * 2 - 1) * (WORLD * 0.42);
    if (isWater(x, z, seed) || slopeAt(x, z, seed) > 0.75) continue;
    if (heightAt(x, z, seed) < WATER + 0.7) continue;
    if (Math.hypot(x, z) < 12) continue;
    if (taken.some((p) => Math.hypot(p.x - x, p.z - z) < minGap)) continue;
    if (out.some((p) => Math.hypot(p.x - x, p.z - z) < minGap)) continue;
    out.push({ x, z });
  }
  return out;
}

export function generateWorld(seed: number): { nodes: SpawnNode[]; creatures: SpawnCreature[]; spawn: { x: number; z: number } } {
  const rand = rng(seed ^ 0x9e3779b9);
  const trees = place(rand, seed, 72, 6.4, []);
  const rocks = place(rand, seed, 42, 4.2, trees);
  const bushes = place(rand, seed, 46, 3.4, [...trees, ...rocks]);
  const nodes: SpawnNode[] = [];
  trees.forEach((p, i) => nodes.push({ id: `t${i}`, kind: "tree", x: p.x, z: p.z, hp: 4 }));
  rocks.forEach((p, i) => nodes.push({ id: `r${i}`, kind: "rock", x: p.x, z: p.z, hp: 5 }));
  bushes.forEach((p, i) => nodes.push({ id: `b${i}`, kind: "bush", x: p.x, z: p.z, hp: 2 }));

  const creatures: SpawnCreature[] = [];
  const kinds: CreatureKind[] = [
    ...Array(7).fill("dodo"),
    ...Array(5).fill("deer"),
    ...Array(4).fill("raptor"),
    ...Array(3).fill("trike"),
    ...Array(2).fill("rex"),
    ...Array(2).fill("bronto"),
    ...Array(3).fill("ptera"),
  ] as CreatureKind[];
  const spots = place(rand, seed, kinds.length, 10, nodes);
  kinds.forEach((kind, i) => {
    let spot = spots[i] ?? findLand(seed, (rand() - 0.5) * 40, (rand() - 0.5) * 40);
    if (kind === "dodo" && i === 0) spot = findLand(seed, 12, 8);
    const showcase = kind === "trike" && i === kinds.indexOf("trike");
    if (showcase) spot = findLand(seed, 18, 12);
    if (kind === "rex") spot = findLand(seed, i % 2 === 0 ? 46 : -44, i % 2 === 0 ? -34 : 40);
    if (kind === "bronto") spot = findLand(seed, i % 2 === 0 ? -50 : 48, i % 2 === 0 ? 34 : -42);
    const far = kind === "raptor" || kind === "ptera" || kind === "trike" ? 28 : 0;
    if (!showcase && far && Math.hypot(spot.x, spot.z) < far) {
      spot = findLand(seed, spot.x + 30, spot.z + 26);
    }
    creatures.push({ id: `c${i}`, kind, x: spot.x, z: spot.z });
  });

  return { nodes, creatures, spawn: findLand(seed, 0, 0) };
}

export function creatureMax(kind: CreatureKind) {
  return CREATURES[kind];
}
