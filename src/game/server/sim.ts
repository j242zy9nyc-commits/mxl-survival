import {
  CREATURES,
  CYCLE,
  ITEMS,
  MAX_PLAYERS,
  RECIPES,
  TICK,
  WATER,
  WORLD,
  clamp,
  cleanLook,
  cleanName,
  dist,
  xpForLevel,
  type InputState,
  type ItemId,
  type Look,
  type StructureKind,
} from "../shared/defs";
import { heightAt, isWater } from "../shared/terrain";
import { generateWorld } from "../shared/worldgen";
import type { Creature, NodeEnt, Player, RoomState, Structure } from "./types";

const emptyInput = (): InputState => ({
  seq: 0,
  mx: 0,
  mz: 0,
  yaw: 0,
  sprint: false,
  jump: false,
  attack: false,
  interact: false,
  selected: 0,
  craft: null,
  place: null,
  eat: false,
});

function nid(state: RoomState, prefix: string): string {
  state.nextId += 1;
  return `${prefix}${state.nextId}`;
}

function count(p: Player, id: ItemId): number {
  return p.inv[id] ?? 0;
}

function addItem(p: Player, id: ItemId, n: number) {
  const stack = ITEMS[id].stack;
  p.inv[id] = Math.min(stack * 4, count(p, id) + n);
  if (!p.hotbar.includes(id) && ITEMS[id].stack === 1) {
    const slot = p.hotbar.findIndex((s) => s == null);
    if (slot >= 0) p.hotbar[slot] = id;
  }
}

function takeItem(p: Player, id: ItemId, n: number): boolean {
  if (count(p, id) < n) return false;
  p.inv[id] = count(p, id) - n;
  if ((p.inv[id] ?? 0) <= 0) {
    delete p.inv[id];
    p.hotbar = p.hotbar.map((s) => (s === id ? null : s));
  }
  return true;
}

function grantXp(p: Player, n: number) {
  p.xp += n;
  while (p.xp >= xpForLevel(p.level)) {
    p.xp -= xpForLevel(p.level);
    p.level += 1;
    p.events.push(`ارتقيت للمستوى ${p.level}`);
  }
}

function held(p: Player): ItemId | null {
  return p.hotbar[p.selected] ?? null;
}

function blocked(state: RoomState, x: number, z: number, radius: number, ignoreDoor = false): boolean {
  if (Math.abs(x) > WORLD * 0.48 || Math.abs(z) > WORLD * 0.48) return true;
  for (const n of state.nodes) {
    if (n.hp <= 0) continue;
    const r = n.kind === "tree" ? 0.55 : n.kind === "rock" ? 0.7 : 0.35;
    if (dist(x, z, n.x, n.z) < r + radius) return true;
  }
  for (const s of state.structures) {
    if (s.kind === "foundation" || s.kind === "campfire" || s.kind === "bed") continue;
    if (s.kind === "door" && (s.open || ignoreDoor)) continue;
    const dx = x - s.x;
    const dz = z - s.z;
    const c = Math.cos(-s.yaw);
    const sn = Math.sin(-s.yaw);
    const lx = dx * c - dz * sn;
    const lz = dx * sn + dz * c;
    if (Math.abs(lx) < 1.15 + radius && Math.abs(lz) < 0.28 + radius) return true;
  }
  return false;
}

function moveBody(state: RoomState, x: number, z: number, dx: number, dz: number, radius: number) {
  let nx = x + dx;
  let nz = z + dz;
  if (blocked(state, nx, z, radius)) nx = x;
  if (blocked(state, nx, nz, radius)) nz = z;
  const h = heightAt(nx, nz, state.seed);
  if (h < WATER - 1.6) {
    nx = x;
    nz = z;
  }
  return { x: nx, z: nz };
}

export function createRoom(code: string, solo: boolean): RoomState {
  const seed = (Math.random() * 1e9) | 0;
  const gen = generateWorld(seed);
  const creatures: Creature[] = gen.creatures.map((c) => {
    const def = CREATURES[c.kind];
    return {
      id: c.id,
      kind: c.kind,
      x: c.x,
      y: heightAt(c.x, c.z, seed),
      z: c.z,
      yaw: Math.random() * Math.PI * 2,
      hp: def.hp,
      torpor: 0,
      tame: 0,
      mode: "wild",
      owner: null,
      homeX: c.x,
      homeZ: c.z,
      cd: 0,
      wander: 0,
      wx: c.x,
      wz: c.z,
      rider: null,
      flash: 0,
      atk: 0,
    };
  });
  const nodes: NodeEnt[] = gen.nodes.map((n) => ({ ...n, maxHp: n.hp }));
  return {
    code,
    seed,
    solo,
    simAt: Date.now(),
    time: 40,
    players: [],
    creatures,
    nodes,
    structures: [],
    nextId: 1,
  };
}

export function addPlayer(state: RoomState, name: string, look: Partial<Look> | undefined): Player | { error: string } {
  state.players = state.players.filter((p) => Date.now() - p.lastSeen < 45000 || p.riding);
  if (state.players.length >= (state.solo ? 1 : MAX_PLAYERS)) return { error: "الغرفة ممتلئة" };
  const spawn = { x: 0, z: 0 };
  const landY = heightAt(spawn.x, spawn.z, state.seed);
  const player: Player = {
    id: nid(state, "p"),
    token: `${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`,
    name: cleanName(name),
    look: cleanLook(look),
    x: spawn.x + (state.players.length % 4) * 1.4,
    y: Math.max(landY, WATER),
    z: spawn.z,
    yaw: 0,
    vy: 0,
    hp: 100,
    hunger: 100,
    thirst: 100,
    stamina: 100,
    xp: 0,
    level: 1,
    inv: { berries: 5 },
    hotbar: [null, null, null, null, null, null],
    selected: 0,
    dead: false,
    respawnAt: 0,
    lastSeen: Date.now(),
    attackCd: 0,
    riding: null,
    spawnX: spawn.x,
    spawnZ: spawn.z,
    grounded: true,
    input: emptyInput(),
    events: ["حيّاك في الجزيرة. اجمع خشب وحجر وخلّك قريب من أصحابك."],
    shirtOn: false,
  };
  if (heightAt(player.x, player.z, state.seed) < WATER + 0.4) {
    player.x = 2;
    player.z = 2;
    player.y = heightAt(player.x, player.z, state.seed);
  }
  player.spawnX = player.x;
  player.spawnZ = player.z;
  state.players.push(player);
  return player;
}

export function applyInput(state: RoomState, playerId: string, token: string, input: InputState): Player | null {
  const p = state.players.find((pl) => pl.id === playerId && pl.token === token);
  if (!p) return null;
  p.lastSeen = Date.now();
  const prev = p.input;
  p.input = {
    seq: input.seq | 0,
    mx: clamp(Number(input.mx) || 0, -1, 1),
    mz: clamp(Number(input.mz) || 0, -1, 1),
    yaw: Number(input.yaw) || 0,
    sprint: !!input.sprint,
    jump: !!input.jump,
    attack: !!input.attack || prev.attack,
    interact: !!input.interact || prev.interact,
    selected: clamp(input.selected | 0, 0, 5),
    craft: typeof input.craft === "string" ? input.craft : prev.craft,
    place: input.place ?? prev.place,
    eat: !!input.eat || prev.eat,
  };
  p.selected = p.input.selected;
  return p;
}

function hurtPlayer(p: Player, dmg: number) {
  if (p.dead) return;
  const armor = p.shirtOn ? 0.75 : 1;
  p.hp -= dmg * armor;
  if (p.hp <= 0) {
    p.hp = 0;
    p.dead = true;
    p.respawnAt = Date.now() + 5000;
    p.riding = null;
    p.events.push("طحت. بترجع بعد شوي.");
  }
}

function nearestNode(state: RoomState, p: Player, range: number): NodeEnt | null {
  let best: NodeEnt | null = null;
  let bestD = range;
  for (const n of state.nodes) {
    if (n.hp <= 0) continue;
    const d = dist(p.x, p.z, n.x, n.z);
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best;
}

function nearestCreature(state: RoomState, p: Player, range: number, pred?: (c: Creature) => boolean): Creature | null {
  let best: Creature | null = null;
  let bestD = range;
  for (const c of state.creatures) {
    if (c.hp <= 0 && c.mode !== "down") continue;
    if (pred && !pred(c)) continue;
    const d = dist(p.x, p.z, c.x, c.z) - (CREATURES[c.kind]?.radius ?? 0.6);
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

function doAttack(state: RoomState, p: Player) {
  if (p.attackCd > 0 || p.dead) return;
  const tool = held(p);
  p.attackCd = tool === "bow" ? 0.7 : 0.45;
  const range = tool === "bow" ? 16 : tool === "spear" ? 3.2 : 2.6;
  const creature = nearestCreature(state, p, range, (c) => c.mode !== "tame" || c.owner !== p.id);
  const node = nearestNode(state, p, 3.1);
  const useNode = node && (!creature || dist(p.x, p.z, node.x, node.z) + 0.4 < dist(p.x, p.z, creature.x, creature.z));

  if (useNode && node) {
    let dmg = 1;
    if (node.kind === "tree") dmg = tool === "axe" ? 2 : 1;
    if (node.kind === "rock") dmg = tool === "pick" ? 2 : 0.45;
    if (node.kind === "bush") dmg = 1;
    node.hp -= dmg;
    if (node.hp <= 0) {
      node.hp = 0;
      if (node.kind === "tree") {
        addItem(p, "wood", tool === "axe" ? 6 : 4);
        addItem(p, "fiber", 1);
        p.events.push("جمعت خشب");
      } else if (node.kind === "rock") {
        addItem(p, "stone", tool === "pick" ? 5 : 2);
        p.events.push("جمعت حجر");
      } else {
        addItem(p, "fiber", 3);
        addItem(p, "berries", 2);
        p.events.push("جمعت ليف وتوت");
      }
      grantXp(p, 3);
      node.hp = -8;
    }
    return;
  }

  if (!creature) return;
  const dmg = tool === "spear" ? 16 : tool === "bow" ? 14 : tool === "axe" ? 11 : tool === "club" ? 6 : 5;
  const torpor = tool === "club" ? 18 : tool === "bow" ? 4 : 2;
  creature.flash = 0.2;
  if (creature.mode === "tame" && creature.owner === p.id) return;
  creature.hp -= dmg;
  creature.torpor += torpor;
  const def = CREATURES[creature.kind];
  if (creature.torpor >= def.torpor && creature.hp > 0) {
    creature.mode = "down";
    creature.hp = Math.max(1, creature.hp);
    creature.rider = null;
    p.events.push(`${def.name} طاح. قرّب وأطعمه عشان تروّضه.`);
    return;
  }
  if (creature.hp <= 0) {
    creature.hp = 0;
    creature.mode = "wild";
    addItem(p, "meat", def.meat);
    addItem(p, "hide", def.hide);
    grantXp(p, 8);
    p.events.push(`صدت ${def.name}`);
    creature.x = creature.homeX;
    creature.z = creature.homeZ;
    creature.hp = def.hp;
    creature.torpor = 0;
    creature.tame = 0;
    creature.owner = null;
    creature.mode = "wild";
  }
}

function doInteract(state: RoomState, p: Player) {
  if (p.dead) return;
  if (p.riding) {
    const mount = state.creatures.find((c) => c.id === p.riding);
    p.riding = null;
    if (mount) mount.rider = null;
    p.events.push("نزلت");
    return;
  }

  const down = nearestCreature(state, p, 3.6, (c) => c.mode === "down");
  if (down) {
    const def = CREATURES[down.kind];
    if (!takeItem(p, def.tameFood, 1)) {
      p.events.push(`تبي ${ITEMS[def.tameFood].name} عشان تروّضه`);
      return;
    }
    down.tame += 34;
    down.torpor = def.torpor;
    if (down.tame >= 100) {
      down.mode = "tame";
      down.owner = p.id;
      down.tame = 100;
      down.hp = Math.max(down.hp, def.hp * 0.6);
      grantXp(p, 20);
      p.events.push(`روّضت ${def.name}!`);
    } else {
      p.events.push(`الترويض ${Math.floor(down.tame)}٪`);
    }
    return;
  }

  const tame = nearestCreature(state, p, 4.2, (c) => c.mode === "tame" && CREATURES[c.kind].ride && !c.rider);
  if (tame) {
    p.riding = tame.id;
    tame.rider = p.id;
    p.events.push(`ركبت ${CREATURES[tame.kind].name}`);
    return;
  }

  if (isWater(p.x, p.z, state.seed) || heightAt(p.x, p.z, state.seed) < WATER + 0.45) {
    p.thirst = Math.min(100, p.thirst + 28);
    p.events.push("شربت موية");
    return;
  }

  const fire = state.structures.find((s) => s.kind === "campfire" && dist(p.x, p.z, s.x, s.z) < 3);
  if (fire && count(p, "meat") > 0) {
    takeItem(p, "meat", 1);
    addItem(p, "cooked", 1);
    p.events.push("شويت اللحم");
    return;
  }

  const door = state.structures.find((s) => s.kind === "door" && dist(p.x, p.z, s.x, s.z) < 2.6);
  if (door) {
    door.open = !door.open;
    return;
  }

  const bed = state.structures.find((s) => s.kind === "bed" && dist(p.x, p.z, s.x, s.z) < 2.8);
  if (bed) {
    p.spawnX = bed.x;
    p.spawnZ = bed.z;
    p.hp = Math.min(100, p.hp + 15);
    p.events.push("السرير صار نقطة رجوعك");
  }
}

function doEat(p: Player) {
  const order: ItemId[] = ["cooked", "berries", "meat"];
  for (const id of order) {
    if (count(p, id) <= 0) continue;
    takeItem(p, id, 1);
    if (id === "cooked") {
      p.hunger = Math.min(100, p.hunger + 38);
      p.hp = Math.min(100, p.hp + 8);
    } else if (id === "berries") {
      p.hunger = Math.min(100, p.hunger + 12);
      p.thirst = Math.min(100, p.thirst + 6);
    } else {
      p.hunger = Math.min(100, p.hunger + 16);
      p.hp = Math.max(1, p.hp - 2);
    }
    p.events.push(`أكلت ${ITEMS[id].name}`);
    return;
  }
  p.events.push("ما عندك أكل");
}

function doCraft(p: Player, id: string) {
  const recipe = RECIPES.find((r) => r.id === id);
  if (!recipe) return;
  for (const [item, n] of Object.entries(recipe.cost)) {
    if (count(p, item as ItemId) < (n ?? 0)) {
      p.events.push("الموارد ما تكفي");
      return;
    }
  }
  for (const [item, n] of Object.entries(recipe.cost)) takeItem(p, item as ItemId, n ?? 0);
  addItem(p, recipe.id, 1);
  if (recipe.id === "shirt") p.shirtOn = true;
  grantXp(p, recipe.xp);
  p.events.push(`صنعت ${ITEMS[recipe.id].name}`);
}

function doPlace(state: RoomState, p: Player, place: { kind: StructureKind; x: number; z: number; yaw: number }) {
  const kind = place.kind;
  if (!["foundation", "wall", "door", "campfire", "bed"].includes(kind)) return;
  if (count(p, kind) < 1) {
    p.events.push("اصنع القطعة أول");
    return;
  }
  const x = clamp(place.x, -WORLD * 0.45, WORLD * 0.45);
  const z = clamp(place.z, -WORLD * 0.45, WORLD * 0.45);
  if (dist(p.x, p.z, x, z) > 6) return;
  if (heightAt(x, z, state.seed) < WATER + 0.3) {
    p.events.push("ما ينفع تبني على الموية");
    return;
  }
  if (state.structures.some((s) => dist(s.x, s.z, x, z) < (kind === "foundation" ? 2.2 : 1.1))) {
    p.events.push("المكان مشغول");
    return;
  }
  takeItem(p, kind, 1);
  state.structures.push({
    id: nid(state, "s"),
    kind,
    x,
    y: heightAt(x, z, state.seed),
    z,
    yaw: place.yaw || 0,
    hp: kind === "foundation" ? 120 : 80,
    owner: p.id,
    open: false,
  });
  grantXp(p, 4);
  p.events.push(`بنيت ${ITEMS[kind].name}`);
}

function tickPlayer(state: RoomState, p: Player, dt: number) {
  p.attackCd = Math.max(0, p.attackCd - dt);
  if (p.dead) {
    if (Date.now() >= p.respawnAt) {
      p.dead = false;
      p.hp = 70;
      p.hunger = 60;
      p.thirst = 60;
      p.stamina = 80;
      p.x = p.spawnX;
      p.z = p.spawnZ;
      p.y = heightAt(p.x, p.z, state.seed);
      p.events.push("رجعت للحياة");
    }
    return;
  }

  const input = p.input;
  p.yaw = input.yaw;
  const moving = Math.hypot(input.mx, input.mz) > 0.08;
  const sprint = input.sprint && moving && p.stamina > 1 && !p.riding;
  let speed = p.riding ? 7.2 : sprint ? 6.4 : 4.1;
  if (isWater(p.x, p.z, state.seed)) speed *= 0.55;
  if (p.stamina < 8) speed *= 0.75;

  const fx = Math.sin(p.yaw);
  const fz = Math.cos(p.yaw);
  const rx = Math.cos(p.yaw);
  const rz = -Math.sin(p.yaw);
  let dx = (rx * input.mx + fx * input.mz) * speed * dt;
  let dz = (rz * input.mx + fz * input.mz) * speed * dt;
  const len = Math.hypot(input.mx, input.mz);
  if (len > 1) {
    dx /= len;
    dz /= len;
  }

  if (p.riding) {
    const mount = state.creatures.find((c) => c.id === p.riding);
    if (!mount || mount.mode !== "tame") {
      p.riding = null;
    } else {
      const mountDef = CREATURES[mount.kind];
      const next = moveBody(state, mount.x, mount.z, dx, dz, mountDef.radius);
      mount.x = next.x;
      mount.z = next.z;
      mount.y = heightAt(mount.x, mount.z, state.seed);
      if (moving) mount.yaw = Math.atan2(dx, dz);
      p.x = mount.x;
      p.z = mount.z;
      p.y = mount.y + mountDef.rideHeight;
    }
  } else {
    const next = moveBody(state, p.x, p.z, dx, dz, 0.38);
    p.x = next.x;
    p.z = next.z;
    const ground = Math.max(heightAt(p.x, p.z, state.seed), WATER - 0.35);
    if (input.jump && p.grounded && p.stamina > 8) {
      p.vy = 6.2;
      p.grounded = false;
      p.stamina -= 8;
    }
    p.vy -= 18 * dt;
    p.y += p.vy * dt;
    if (p.y <= ground) {
      p.y = ground;
      p.vy = 0;
      p.grounded = true;
    }
  }

  if (sprint) p.stamina = Math.max(0, p.stamina - 18 * dt);
  else p.stamina = Math.min(100, p.stamina + 12 * dt);

  p.hunger = Math.max(0, p.hunger - 0.35 * dt);
  p.thirst = Math.max(0, p.thirst - 0.48 * dt);
  if (p.hunger <= 0 || p.thirst <= 0) p.hp -= 2.2 * dt;
  else if (p.hunger > 70 && p.thirst > 70) p.hp = Math.min(100, p.hp + 0.6 * dt);
  if (p.hp <= 0) hurtPlayer(p, 0);

  const night = state.time % CYCLE > 180;
  if (night) {
    const fire = state.structures.some((s) => s.kind === "campfire" && dist(p.x, p.z, s.x, s.z) < 6);
    if (!fire) p.thirst = Math.max(0, p.thirst - 0.05 * dt);
  }

  if (input.attack) doAttack(state, p);
  if (input.interact) doInteract(state, p);
  if (input.eat) doEat(p);
  if (input.craft) doCraft(p, input.craft);
  if (input.place) doPlace(state, p, input.place);
  input.attack = false;
  input.interact = false;
  input.eat = false;
  input.craft = null;
  input.place = null;
  input.jump = false;
}

function tickCreature(state: RoomState, c: Creature, dt: number) {
  const def = CREATURES[c.kind];
  c.cd = Math.max(0, c.cd - dt);
  c.flash = Math.max(0, c.flash - dt);
  c.atk = Math.max(0, c.atk - dt);
  const ground = heightAt(c.x, c.z, state.seed);
  c.y = def.fly && c.mode !== "down" ? ground + 7.2 + Math.sin(state.time * 1.3 + c.homeX) * 0.55 : ground;
  if (c.rider) return;

  if (c.mode === "down") {
    c.torpor -= 6 * dt;
    if (c.torpor <= 0) {
      c.mode = "wild";
      c.tame = Math.max(0, c.tame - 10);
    }
    return;
  }

  if (c.mode === "tame") {
    const owner = state.players.find((p) => p.id === c.owner && !p.dead);
    let tx = c.x;
    let tz = c.z;
    let speed = def.speed * 0.9;
    const prey = state.creatures.find(
      (o) => o.id !== c.id && o.mode === "wild" && CREATURES[o.kind].damage > 0 && dist(c.x, c.z, o.x, o.z) < 12,
    );
    const threat = state.creatures.find(
      (o) => o.mode === "wild" && (o.kind === "raptor" || o.kind === "rex") && owner && dist(owner.x, owner.z, o.x, o.z) < 12,
    );
    const foe = threat ?? prey;
    if (foe) {
      tx = foe.x;
      tz = foe.z;
      speed = def.speed * 1.05;
      if (dist(c.x, c.z, foe.x, foe.z) < 2.2 + def.radius && c.cd <= 0) {
        foe.hp -= Math.max(6, def.damage);
        foe.flash = 0.2;
        c.cd = 0.8;
        c.atk = 0.45;
        if (foe.hp <= 0) {
          foe.hp = CREATURES[foe.kind].hp;
          foe.x = foe.homeX;
          foe.z = foe.homeZ;
          foe.torpor = 0;
        }
      }
    } else if (owner && dist(c.x, c.z, owner.x, owner.z) > 4) {
      tx = owner.x;
      tz = owner.z;
    } else {
      return;
    }
    const ang = Math.atan2(tx - c.x, tz - c.z);
    c.yaw = ang;
    const next = moveBody(state, c.x, c.z, Math.sin(ang) * speed * dt, Math.cos(ang) * speed * dt, def.radius);
    c.x = next.x;
    c.z = next.z;
    return;
  }

  const night = state.time % CYCLE > 180;
  let target: Player | null = null;
  if (def.aggro > 0) {
    let best = def.aggro * (night ? 1.35 : 1);
    for (const p of state.players) {
      if (p.dead) continue;
      const d = dist(c.x, c.z, p.x, p.z);
      if (d < best) {
        best = d;
        target = p;
      }
    }
  }

  if (c.kind === "deer" || c.kind === "dodo") {
    const hunter = state.players.find((p) => !p.dead && dist(p.x, p.z, c.x, c.z) < 5);
    if (hunter && c.kind === "deer") {
      const ang = Math.atan2(c.x - hunter.x, c.z - hunter.z);
      c.yaw = ang;
      const next = moveBody(state, c.x, c.z, Math.sin(ang) * def.speed * dt, Math.cos(ang) * def.speed * dt, def.radius);
      c.x = next.x;
      c.z = next.z;
      return;
    }
  }

  if (target) {
    const ang = Math.atan2(target.x - c.x, target.z - c.z);
    c.yaw = ang;
    const d = dist(c.x, c.z, target.x, target.z);
    if (d > 1.7 + def.radius) {
      const next = moveBody(state, c.x, c.z, Math.sin(ang) * def.speed * dt, Math.cos(ang) * def.speed * dt, def.radius);
      c.x = next.x;
      c.z = next.z;
    } else if (c.cd <= 0) {
      hurtPlayer(target, def.damage * (night ? 1.15 : 1));
      c.cd = 1.05;
      c.atk = 0.5;
    }
    return;
  }

  c.wander -= dt;
  if (c.wander <= 0) {
    c.wander = 2 + Math.random() * 3;
    const a = Math.random() * Math.PI * 2;
    c.wx = c.homeX + Math.cos(a) * (4 + Math.random() * 8);
    c.wz = c.homeZ + Math.sin(a) * (4 + Math.random() * 8);
  }
  const ang = Math.atan2(c.wx - c.x, c.wz - c.z);
  if (dist(c.x, c.z, c.wx, c.wz) > 0.6) {
    c.yaw = ang;
    const next = moveBody(state, c.x, c.z, Math.sin(ang) * def.speed * 0.35 * dt, Math.cos(ang) * def.speed * 0.35 * dt, def.radius);
    c.x = next.x;
    c.z = next.z;
  }
}

function tickStructures(state: RoomState, dt: number) {
  const night = state.time % CYCLE > 180;
  if (!night) return;
  for (const c of state.creatures) {
    if ((c.kind !== "raptor" && c.kind !== "rex") || c.mode !== "wild") continue;
    for (const s of state.structures) {
      if (dist(c.x, c.z, s.x, s.z) < 1.8 && c.cd <= 0) {
        s.hp -= 6;
        c.cd = 1.2;
      }
    }
  }
  state.structures = state.structures.filter((s) => s.hp > 0);
  void dt;
}

export function catchUp(state: RoomState) {
  const now = Date.now();
  let dt = (now - state.simAt) / 1000;
  state.simAt = now;
  if (dt < 0) dt = 0;
  if (dt > 1.25) dt = 1.25;
  if (dt < 0.001) return;
  const steps = Math.max(1, Math.min(10, Math.round(dt / TICK)));
  const step = dt / steps;
  for (let i = 0; i < steps; i++) {
    state.time += step;
    for (const n of state.nodes) {
      if (n.hp < 0) {
        n.hp += step;
        if (n.hp >= 0) n.hp = n.maxHp;
      }
    }
    for (const p of state.players) tickPlayer(state, p, step);
    for (const c of state.creatures) tickCreature(state, c, step);
    tickStructures(state, step);
  }
  state.players = state.players.filter((p) => Date.now() - p.lastSeen < 60000);
}

export function snapshot(state: RoomState, playerId: string) {
  const me = state.players.find((p) => p.id === playerId);
  const events = me ? me.events.splice(0, me.events.length) : [];
  return {
    code: state.code,
    seed: state.seed,
    time: state.time,
    you: me
      ? {
          id: me.id,
          x: me.x,
          y: me.y,
          z: me.z,
          yaw: me.yaw,
          hp: me.hp,
          hunger: me.hunger,
          thirst: me.thirst,
          stamina: me.stamina,
          xp: me.xp,
          level: me.level,
          inv: me.inv,
          hotbar: me.hotbar,
          selected: me.selected,
          dead: me.dead,
          riding: me.riding,
          shirtOn: me.shirtOn,
          seq: me.input.seq,
        }
      : null,
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      look: p.look,
      x: p.x,
      y: p.y,
      z: p.z,
      yaw: p.yaw,
      hp: p.hp,
      dead: p.dead,
      riding: p.riding,
      shirtOn: p.shirtOn,
    })),
    creatures: state.creatures.map((c) => ({
      id: c.id,
      kind: c.kind,
      x: c.x,
      y: c.y,
      z: c.z,
      yaw: c.yaw,
      hp: c.hp,
      torpor: c.torpor,
      tame: c.tame,
      mode: c.mode,
      owner: c.owner,
      rider: c.rider,
      flash: c.flash,
      atk: c.atk,
    })),
    nodes: state.nodes.map((n) => ({ id: n.id, kind: n.kind, x: n.x, z: n.z, hp: n.hp })),
    structures: state.structures,
    events,
  };
}

export type Snapshot = ReturnType<typeof snapshot>;
