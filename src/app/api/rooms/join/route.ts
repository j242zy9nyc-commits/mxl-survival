import { NextResponse } from "next/server";
import { joinGame } from "@/game/server/rooms";
import type { Look } from "@/game/shared/defs";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = (await request.json()) as { code?: string; name?: string; look?: Partial<Look> };
  if (!body.code || !body.name) {
    return NextResponse.json({ error: "اكتب الاسم ورمز الغرفة" }, { status: 400 });
  }
  const result = await joinGame(body.code, body.name, body.look);
  if ("error" in result) return NextResponse.json(result, { status: 400 });
  return NextResponse.json(result);
}
