import { NextResponse } from "next/server";
import { createGame } from "@/game/server/rooms";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let solo = false;
  try {
    const body = (await request.json()) as { solo?: boolean };
    solo = !!body.solo;
  } catch {
    solo = false;
  }
  try {
    const room = await createGame(solo);
    return NextResponse.json(room);
  } catch (error) {
    const message = error instanceof Error ? error.message : "تعذر إنشاء الغرفة";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
