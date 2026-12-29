export const WORLD = 168;
export const WATER = 0.55;
export const DAY_SECONDS = 180;
export const NIGHT_SECONDS = 120;
export const CYCLE = DAY_SECONDS + NIGHT_SECONDS;
export const MAX_PLAYERS = 8;
export const TICK = 0.05;

export type ItemId =
  | "wood"
  | "stone"
  | "fiber"
  | "berries"
  | "meat"
  | "hide"
  | "cooked"
  | "club"
  | "axe"
  | "pick"
  | "spear"
  | "bow"
  | "shirt"
  | "foundation"
  | "wall"
  | "door"
  | "campfire"
  | "bed";

export type CreatureKind = "dodo" | "deer" | "raptor" | "trike" | "rex" | "bronto" | "ptera";
export type NodeKind = "tree" | "rock" | "bush";
export type StructureKind = "foundation" | "wall" | "door" | "campfire" | "bed";

export interface Look {
  body: "m" | "f";
  skin: number;
  shirt: number;
  pants: number;
  hair: number;
}

export interface InputState {
  seq: number;
  mx: number;
  mz: number;
  yaw: number;
  sprint: boolean;
  jump: boolean;
  attack: boolean;
  interact: boolean;
  selected: number;
  craft: string | null;
  place: { kind: StructureKind; x: number; z: number; yaw: number } | null;
  eat: boolean;
}

export const ITEMS: Record<ItemId, { name: string; stack: number }> = {
  wood: { name: "خشب", stack: 99 },
  stone: { name: "حجر", stack: 99 },
  fiber: { name: "ليف", stack: 99 },
  berries: { name: "توت", stack: 40 },
  meat: { name: "لحم ني", stack: 30 },
  hide: { name: "جلد", stack: 40 },
  cooked: { name: "لحم مشوي", stack: 30 },
  club: { name: "هراوة", stack: 1 },
  axe: { name: "فأس", stack: 1 },
  pick: { name: "معول", stack: 1 },
  spear: { name: "رمح", stack: 1 },
  bow: { name: "قوس", stack: 1 },
  shirt: { name: "قميص", stack: 1 },
  foundation: { name: "أساس", stack: 20 },
  wall: { name: "جدار", stack: 20 },
  door: { name: "باب", stack: 10 },
  campfire: { name: "نار مخيم", stack: 5 },
  bed: { name: "سرير", stack: 3 },
};

export const RECIPES: { id: ItemId; cost: Partial<Record<ItemId, number>>; xp: number }[] = [
  { id: "club", cost: { wood: 3 }, xp: 4 },
  { id: "axe", cost: { wood: 6, stone: 4 }, xp: 8 },
  { id: "pick", cost: { wood: 6, stone: 6 }, xp: 8 },
  { id: "spear", cost: { wood: 8, fiber: 4 }, xp: 8 },
  { id: "bow", cost: { wood: 8, fiber: 8 }, xp: 10 },
  { id: "shirt", cost: { fiber: 10, hide: 2 }, xp: 8 },
  { id: "foundation", cost: { wood: 12 }, xp: 6 },
  { id: "wall", cost: { wood: 8 }, xp: 4 },
  { id: "door", cost: { wood: 10 }, xp: 5 },
  { id: "campfire", cost: { wood: 8, stone: 6 }, xp: 6 },
  { id: "bed", cost: { wood: 12, fiber: 8, hide: 4 }, xp: 10 },
];

export const CREATURES: Record<
  CreatureKind,
  {
    name: string;
    hp: number;
    torpor: number;
    speed: number;
    damage: number;
    aggro: number;
    meat: number;
    hide: number;
    ride: boolean;
    tameFood: ItemId;
    radius: number;
    height: number;
    rideHeight: number;
    reach: number;
    shake: number;
    fly: boolean;
  }
> = {
  dodo: { name: "دودو", hp: 28, torpor: 30, speed: 2.1, damage: 0, aggro: 0, meat: 2, hide: 1, ride: false, tameFood: "berries", radius: 0.45, height: 0.95, rideHeight: 0, reach: 0.5, shake: 0, fly: false },
  deer: { name: "غزال", hp: 40, torpor: 40, speed: 4.4, damage: 0, aggro: 0, meat: 3, hide: 2, ride: false, tameFood: "berries", radius: 0.7, height: 1.75, rideHeight: 0, reach: 0.7, shake: 0, fly: false },
  raptor: { name: "رابتور", hp: 70, torpor: 80, speed: 5.2, damage: 9, aggro: 16, meat: 4, hide: 3, ride: true, tameFood: "meat", radius: 0.95, height: 2.35, rideHeight: 1.7, reach: 1.25, shake: 0.16, fly: false },
  trike: { name: "ترايك", hp: 160, torpor: 140, speed: 3.2, damage: 16, aggro: 8, meat: 7, hide: 6, ride: true, tameFood: "berries", radius: 2.35, height: 6.4, rideHeight: 3.55, reach: 2.7, shake: 0.62, fly: false },
  rex: { name: "تي ركس", hp: 280, torpor: 200, speed: 4.5, damage: 30, aggro: 24, meat: 12, hide: 8, ride: false, tameFood: "meat", radius: 2.9, height: 9.2, rideHeight: 0, reach: 3.6, shake: 1, fly: false },
  bronto: { name: "برونتو", hp: 340, torpor: 220, speed: 2.3, damage: 18, aggro: 6, meat: 14, hide: 9, ride: true, tameFood: "berries", radius: 5.1, height: 17.5, rideHeight: 6.6, reach: 4.8, shake: 1.15, fly: false },
  ptera: { name: "بتيرانودون", hp: 55, torpor: 55, speed: 6.2, damage: 7, aggro: 12, meat: 3, hide: 2, ride: false, tameFood: "meat", radius: 1.35, height: 2.6, rideHeight: 0, reach: 1.5, shake: 0, fly: true },
};

export const SKINS = [0xf1c7a4, 0xd7a07a, 0xa86b45, 0x6e432c, 0xf6d7c3];
export const SHIRTS = [0xd4533e, 0x2f6f8f, 0x3e7a45, 0xd9a441, 0x5b4b8a, 0xe8e2d6];
export const PANTS = [0x2c3340, 0x4a3b2a, 0x1f4d3a, 0x6b3030];
export const HAIRS = [0x1b1410, 0x4a2c1a, 0xc2a15a, 0x6d6d6d, 0x8a3b2a];

export function xpForLevel(level: number): number {
  return 40 + level * 25;
}

export function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

export function dist(ax: number, az: number, bx: number, bz: number): number {
  const dx = ax - bx;
  const dz = az - bz;
  return Math.hypot(dx, dz);
}

export function cleanName(raw: string): string {
  const name = raw.replace(/[^\p{L}\p{N} _\-']/gu, "").trim().slice(0, 16);
  return name || "ناجي";
}

export function cleanLook(raw: Partial<Look> | undefined): Look {
  const body = raw?.body === "f" ? "f" : "m";
  const pick = (value: number | undefined, list: number[]) =>
    list.includes(value ?? -1) ? (value as number) : list[0];
  return {
    body,
    skin: pick(raw?.skin, SKINS),
    shirt: pick(raw?.shirt, SHIRTS),
    pants: pick(raw?.pants, PANTS),
    hair: pick(raw?.hair, HAIRS),
  };
}
