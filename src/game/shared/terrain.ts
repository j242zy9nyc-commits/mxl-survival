import { WATER, WORLD } from "./defs";

function hash(ix: number, iz: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function fade(t: number): number {
  return t * t * (3 - 2 * t);
}

function valueNoise(x: number, z: number, seed: number): number {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const tx = fade(x - x0);
  const tz = fade(z - z0);
  const a = hash(x0, z0, seed);
  const b = hash(x0 + 1, z0, seed);
  const c = hash(x0, z0 + 1, seed);
  const d = hash(x0 + 1, z0 + 1, seed);
  return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
}

export function fbm(x: number, z: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < 5; i++) {
    sum += valueNoise(x * freq, z * freq, seed + i * 19) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

export function heightAt(x: number, z: number, seed: number): number {
  const nx = x / (WORLD * 0.52);
  const nz = z / (WORLD * 0.52);
  const r = Math.hypot(nx, nz);
  const island = Math.max(0, Math.min(1, (1.02 - r) / 0.28));
  const hills = fbm(x * 0.035, z * 0.035, seed);
  const ridge = fbm(x * 0.012 + 20, z * 0.012, seed + 7);
  const detail = fbm(x * 0.09, z * 0.09, seed + 3);
  const land = 1.4 + hills * 9.5 + ridge * 5.5 + detail * 1.4;
  return land * island + (1 - island) * -3.2;
}

export function slopeAt(x: number, z: number, seed: number): number {
  const e = 0.8;
  const hx = heightAt(x + e, z, seed) - heightAt(x - e, z, seed);
  const hz = heightAt(x, z + e, seed) - heightAt(x, z - e, seed);
  return Math.hypot(hx, hz) / (e * 2);
}

export function isWater(x: number, z: number, seed: number): boolean {
  return heightAt(x, z, seed) < WATER + 0.15;
}

export function findLand(seed: number, ox = 0, oz = 0): { x: number; z: number } {
  for (let i = 0; i < 80; i++) {
    const a = i * 2.399;
    const r = 4 + i * 0.7;
    const x = ox + Math.cos(a) * r;
    const z = oz + Math.sin(a) * r;
    if (heightAt(x, z, seed) > WATER + 0.8 && slopeAt(x, z, seed) < 0.7) return { x, z };
  }
  return { x: 0, z: 0 };
}

export function groundColor(h: number, slope: number): [number, number, number] {
  if (h < WATER + 0.25) return [0.76, 0.68, 0.42];
  if (slope > 0.85 || h > 11) return [0.45, 0.43, 0.4];
  if (h > 8) return [0.38, 0.5, 0.28];
  const t = Math.max(0, Math.min(1, (h - 1) / 6));
  return [0.27 + t * 0.08, 0.52 - t * 0.08, 0.24];
}
