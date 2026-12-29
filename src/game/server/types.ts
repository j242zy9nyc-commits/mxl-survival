import type { CreatureKind, InputState, ItemId, Look, NodeKind, StructureKind } from "../shared/defs";

export interface Player {
  id: string;
  token: string;
  name: string;
  look: Look;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vy: number;
  hp: number;
  hunger: number;
  thirst: number;
  stamina: number;
  xp: number;
  level: number;
  inv: Partial<Record<ItemId, number>>;
  hotbar: (ItemId | null)[];
  selected: number;
  dead: boolean;
  respawnAt: number;
  lastSeen: number;
  attackCd: number;
  riding: string | null;
  spawnX: number;
  spawnZ: number;
  grounded: boolean;
  input: InputState;
  events: string[];
  shirtOn: boolean;
}

export interface Creature {
  id: string;
  kind: CreatureKind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  torpor: number;
  tame: number;
  mode: "wild" | "down" | "tame";
  owner: string | null;
  homeX: number;
  homeZ: number;
  cd: number;
  wander: number;
  wx: number;
  wz: number;
  rider: string | null;
  flash: number;
  atk: number;
}

export interface NodeEnt {
  id: string;
  kind: NodeKind;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
}

export interface Structure {
  id: string;
  kind: StructureKind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  owner: string;
  open: boolean;
}

export interface RoomState {
  code: string;
  seed: number;
  solo: boolean;
  simAt: number;
  time: number;
  players: Player[];
  creatures: Creature[];
  nodes: NodeEnt[];
  structures: Structure[];
  nextId: number;
}
