import { NextResponse } from "next/server";
import { syncGame } from "@/game/server/rooms";
import type { InputState } from "@/game/shared/defs";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = (await request.json()) as {
    code?: string;
    playerId?: string;
    token?: string;
    input?: InputState;
  };
  if (!body.code || !body.playerId || !body.token || !body.input) {
    return NextResponse.json({ error: "طلب ناقص" }, { status: 400 });
  }
  const result = await syncGame(body.code, body.playerId, body.token, body.input);
  if ("error" in result) return NextResponse.json(result, { status: 400 });
  return NextResponse.json(result);
}
