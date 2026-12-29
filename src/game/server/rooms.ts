import { sql, withTransaction } from "@/lib/db";
import { addPlayer, applyInput, catchUp, createRoom, snapshot, type Snapshot } from "./sim";
import type { InputState, Look } from "../shared/defs";
import type { Player, RoomState } from "./types";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function makeCode(): string {
  let code = "";
  for (let i = 0; i < 5; i++) code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return code;
}

async function readRoom(query: typeof sql, code: string): Promise<RoomState | null> {
  const rows = await query<{ state: RoomState }>("select state from rooms where code = $1 for update", [code]);
  return rows[0]?.state ?? null;
}

async function writeRoom(query: typeof sql, state: RoomState) {
  await query("update rooms set state = $2::jsonb, updated_at = now() where code = $1", [state.code, JSON.stringify(state)]);
}

export async function createGame(solo: boolean): Promise<{ code: string }> {
  await sql("delete from rooms where updated_at < now() - interval '8 hours'");
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = makeCode();
    const state = createRoom(code, solo);
    try {
      await sql("insert into rooms (code, state) values ($1, $2::jsonb)", [code, JSON.stringify(state)]);
      return { code };
    } catch {
      // Code collision, try another.
    }
  }
  throw new Error("تعذر إنشاء الغرفة");
}

export async function joinGame(
  code: string,
  name: string,
  look: Partial<Look> | undefined,
): Promise<{ playerId: string; token: string; snap: Snapshot } | { error: string }> {
  const clean = code.trim().toUpperCase();
  return withTransaction(async (query) => {
    const state = await readRoom(query, clean);
    if (!state) return { error: "ما لقينا هالغرفة" };
    catchUp(state);
    const player = addPlayer(state, name, look);
    if ("error" in player) return player;
    const snap = snapshot(state, player.id);
    await writeRoom(query, state);
    return { playerId: player.id, token: player.token, snap };
  });
}

export async function syncGame(
  code: string,
  playerId: string,
  token: string,
  input: InputState,
): Promise<Snapshot | { error: string }> {
  const clean = code.trim().toUpperCase();
  return withTransaction(async (query) => {
    const state = await readRoom(query, clean);
    if (!state) return { error: "الغرفة انقفلت" };
    const player = applyInput(state, playerId, token, input);
    if (!player) return { error: "جلسة اللاعب انتهت" };
    catchUp(state);
    const snap = snapshot(state, player.id);
    await writeRoom(query, state);
    return snap;
  });
}

export async function peekRoom(code: string): Promise<boolean> {
  const rows = await sql<{ code: string }>("select code from rooms where code = $1", [code.trim().toUpperCase()]);
  return rows.length > 0;
}

export type { Player };
