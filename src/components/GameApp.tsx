"use client";

import { useEffect, useRef, useState } from "react";
import { GameEngine, type Quality } from "@/game/client/engine";
import {
  HAIRS,
  ITEMS,
  PANTS,
  RECIPES,
  SHIRTS,
  SKINS,
  CYCLE,
  xpForLevel,
  type ItemId,
  type Look,
  type StructureKind,
} from "@/game/shared/defs";
import type { Snapshot } from "@/game/server/sim";

type Screen = "title" | "join" | "character" | "play";

const defaultLook: Look = { body: "m", skin: SKINS[1], shirt: SHIRTS[0], pants: PANTS[0], hair: HAIRS[0] };

export function GameApp() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tagsRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const session = useRef<{ code: string; playerId: string; token: string } | null>(null);
  const snapRef = useRef<Snapshot | null>(null);

  const [screen, setScreen] = useState<Screen>("title");
  const [help, setHelp] = useState(false);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [look, setLook] = useState<Look>(defaultLook);
  const [pending, setPending] = useState<"create" | "join" | "solo" | null>(null);
  const [error, setError] = useState("");
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [toast, setToast] = useState("");
  const [craftOpen, setCraftOpen] = useState(false);
  const [buildOpen, setBuildOpen] = useState(false);
  const [quality, setQuality] = useState<Quality>("medium");
  const [roomCode, setRoomCode] = useState("");
  const [loading, setLoading] = useState(false);
  const touch = useRef(false);

  useEffect(() => {
    touch.current = window.matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0;
    const saved = localStorage.getItem("mxl-quality");
    if (saved === "low" || saved === "medium" || saved === "high") setQuality(saved);
    const room = new URLSearchParams(window.location.search).get("room");
    if (room) {
      setCode(room.toUpperCase());
      setScreen("join");
    }
  }, []);

  useEffect(() => {
    if (screen !== "play" || !canvasRef.current || !tagsRef.current || !snapRef.current) return;
    const engine = new GameEngine(canvasRef.current, tagsRef.current, quality);
    engineRef.current = engine;
    let alive = true;
    let worldReady = false;
    setLoading(true);
    void engine.prepare().then(() => {
      if (!alive || !snapRef.current) return;
      engine.startWorld(snapRef.current.seed);
      engine.applySnapshot(snapRef.current);
      worldReady = true;
      setLoading(false);
    }).catch(() => {
      if (alive) setError("تعذر تحميل المجسمات");
    });
    let busy = false;
    const timer = window.setInterval(async () => {
      const current = session.current;
      const eng = engineRef.current;
      if (!alive || !current || !eng || busy || !worldReady) return;
      busy = true;
      try {
        const res = await fetch("/api/rooms/sync", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...current, input: eng.consumeInput() }),
        });
        const data = (await res.json()) as Snapshot & { error?: string };
        if (!alive) return;
        if (data.error) {
          setError(data.error);
          return;
        }
        snapRef.current = data;
        eng.applySnapshot(data);
        setSnap(data);
        if (data.events?.length) {
          setToast(data.events[data.events.length - 1]);
        }
      } catch {
        if (alive) setError("الاتصال ضعيف، جاري المحاولة...");
      } finally {
        busy = false;
      }
    }, 90);
    return () => {
      alive = false;
      window.clearInterval(timer);
      engine.dispose();
      engineRef.current = null;
      setLoading(false);
    };
  }, [screen, quality]);

  async function enterWorld(mode: "create" | "join" | "solo") {
    setError("");
    if (!name.trim()) {
      setError("اكتب اسمك أول");
      return;
    }
    try {
      let room = code.trim().toUpperCase();
      if (mode !== "join") {
        const created = await fetch("/api/rooms", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ solo: mode === "solo" }),
        });
        const data = (await created.json()) as { code?: string; error?: string };
        if (!data.code) throw new Error(data.error || "تعذر إنشاء الغرفة");
        room = data.code;
      }
      const joined = await fetch("/api/rooms/join", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: room, name, look }),
      });
      const data = (await joined.json()) as { playerId?: string; token?: string; snap?: Snapshot; error?: string };
      if (!data.playerId || !data.token || !data.snap) throw new Error(data.error || "تعذر الدخول");
      session.current = { code: room, playerId: data.playerId, token: data.token };
      snapRef.current = data.snap;
      setSnap(data.snap);
      setRoomCode(room);
      const url = new URL(window.location.href);
      url.searchParams.set("room", room);
      window.history.replaceState({}, "", url);
      setScreen("play");
    } catch (err) {
      setError(err instanceof Error ? err.message : "صار خطأ");
    }
  }

  const you = snap?.you;
  const night = snap ? snap.time % CYCLE > 180 : false;
  const dayNum = snap ? Math.floor(snap.time / CYCLE) + 1 : 1;

  return (
    <main className="app">
      {screen !== "play" && (
        <section className="menu">
          <div className="hero">
            <p className="eyebrow">جزيرة · ديناصورات · أصحاب</p>
            <h1>MXL Survival</h1>
            <p className="lead">اجمع، اصنع، روّض، وابنِ ملجأك مع الشباب من الجوال أو الكمبيوتر.</p>
          </div>

          {screen === "title" && (
            <div className="card">
              <label>
                اسمك
                <input value={name} maxLength={16} onChange={(e) => setName(e.target.value)} placeholder="مثلاً بتال" />
              </label>
              <button className="primary" onClick={() => { setPending("create"); setScreen("character"); }}>سو غرفة</button>
              <button onClick={() => setScreen("join")}>ادخل برمز</button>
              <button onClick={() => { setPending("solo"); setScreen("character"); }}>العب لحالك</button>
              <button className="ghost" onClick={() => setHelp(true)}>كيف تلعب</button>
            </div>
          )}

          {screen === "join" && (
            <div className="card">
              <label>
                اسمك
                <input value={name} maxLength={16} onChange={(e) => setName(e.target.value)} placeholder="اسمك في اللعبة" />
              </label>
              <label>
                رمز الغرفة
                <input value={code} maxLength={5} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="ABC12" />
              </label>
              <button className="primary" onClick={() => { setPending("join"); setScreen("character"); }}>كمّل</button>
              <button className="ghost" onClick={() => setScreen("title")}>رجوع</button>
            </div>
          )}

          {screen === "character" && (
            <div className="card wide">
              <h2>اختَر شخصيتك</h2>
              <div className="row">
                <button className={look.body === "m" ? "primary" : ""} onClick={() => setLook({ ...look, body: "m" })}>ولد</button>
                <button className={look.body === "f" ? "primary" : ""} onClick={() => setLook({ ...look, body: "f" })}>بنت</button>
              </div>
              <Swatches label="البشرة" colors={SKINS} value={look.skin} onPick={(skin) => setLook({ ...look, skin })} />
              <Swatches label="القميص" colors={SHIRTS} value={look.shirt} onPick={(shirt) => setLook({ ...look, shirt })} />
              <Swatches label="البنطال" colors={PANTS} value={look.pants} onPick={(pants) => setLook({ ...look, pants })} />
              <Swatches label="الشعر" colors={HAIRS} value={look.hair} onPick={(hair) => setLook({ ...look, hair })} />
              <label>
                الجودة
                <select value={quality} onChange={(e) => {
                  const q = e.target.value as Quality;
                  setQuality(q);
                  localStorage.setItem("mxl-quality", q);
                }}>
                  <option value="low">منخفضة — للجوال المتوسط</option>
                  <option value="medium">متوسطة</option>
                  <option value="high">عالية</option>
                </select>
              </label>
              {error && <p className="error">{error}</p>}
              <button className="primary" onClick={() => pending && enterWorld(pending)}>ادخل الجزيرة</button>
              <button className="ghost" onClick={() => setScreen(pending === "join" ? "join" : "title")}>رجوع</button>
            </div>
          )}
        </section>
      )}

      {screen === "play" && (
        <section className="play">
          <canvas ref={canvasRef} className="view" />
          <div ref={tagsRef} className="tags" />
          <div className="hud">
            <div className="topbar">
              <strong>MXL Survival</strong>
              <span>غرفة {roomCode}</span>
              <span>{night ? "ليل" : "نهار"} · يوم {dayNum}</span>
              <span>مستوى {you?.level ?? 1}</span>
              <button onClick={() => {
                const link = `${window.location.origin}/?room=${roomCode}`;
                navigator.clipboard?.writeText(link).catch(() => undefined);
                setToast("انسخنا رابط الغرفة");
              }}>انسخ الرابط</button>
            </div>
            {you && (
              <div className="bars">
                <Bar label="صحة" value={you.hp} color="#e15b4c" />
                <Bar label="جوع" value={you.hunger} color="#e0a23a" />
                <Bar label="عطش" value={you.thirst} color="#3aa0d8" />
                <Bar label="طاقة" value={you.stamina} color="#7dce6a" />
                <div className="xp">خبرة {Math.floor(you.xp)}/{xpForLevel(you.level)}</div>
              </div>
            )}
            <div className="hotbar">
              {(you?.hotbar ?? []).map((item, i) => (
                <button key={i} className={you?.selected === i ? "slot on" : "slot"} onClick={() => engineRef.current?.setSelected(i)}>
                  <small>{i + 1}</small>
                  <span>{item ? ITEMS[item].name : "—"}</span>
                  <em>{item ? you?.inv[item] ?? 0 : ""}</em>
                </button>
              ))}
            </div>
            <div className="actions">
              <button onClick={() => setCraftOpen((v) => !v)}>اصنع</button>
              <button onClick={() => setBuildOpen((v) => !v)}>ابنِ</button>
              <button onClick={() => engineRef.current?.press("eat")}>كل</button>
              <button onClick={() => engineRef.current?.press("interact")}>استخدم</button>
              <button
                onPointerDown={() => engineRef.current?.setAttackHeld(true)}
                onPointerUp={() => engineRef.current?.setAttackHeld(false)}
                onPointerCancel={() => engineRef.current?.setAttackHeld(false)}
              >اضرب</button>
            </div>
            {craftOpen && you && (
              <div className="panel">
                <h3>الصناعة</h3>
                {RECIPES.map((recipe) => (
                  <button key={recipe.id} onClick={() => engineRef.current?.queueCraft(recipe.id)}>
                    {ITEMS[recipe.id].name}
                    <small>{Object.entries(recipe.cost).map(([id, n]) => `${ITEMS[id as ItemId].name} ${n}`).join(" · ")}</small>
                  </button>
                ))}
              </div>
            )}
            {buildOpen && (
              <div className="panel">
                <h3>البناء</h3>
                {(["foundation", "wall", "door", "campfire", "bed"] as StructureKind[]).map((kind) => (
                  <button key={kind} onClick={() => { engineRef.current?.setBuild(kind); setBuildOpen(false); }}>
                    {ITEMS[kind].name}
                  </button>
                ))}
                <button className="primary" onClick={() => engineRef.current?.confirmBuild()}>حط القطعة قدامك</button>
                <button onClick={() => engineRef.current?.setBuild(null)}>إلغاء</button>
              </div>
            )}
            <div className="bag">
              {you && Object.entries(you.inv).map(([id, n]) => (
                <span key={id}>{ITEMS[id as ItemId]?.name ?? id} {n}</span>
              ))}
            </div>
            {toast && <div className="toast">{toast}</div>}
            {loading && <div className="dead">جاري تحميل الجزيرة...</div>}
            {you?.dead && <div className="dead">طحت... بترجع بعد شوي</div>}
            {error && <div className="toast">{error}</div>}
          </div>
          <TouchPad
            onMove={(x, y) => engineRef.current?.setJoystick(x, y)}
            onJump={() => engineRef.current?.press("jump")}
          />
          <p className="hint">كمبيوتر: WASD حركة، اسحب الفأرة للكاميرا، كليك يسار ضرب، E استخدام، F أكل. جوال: العصا يسار واسحب يمين عشان تلف.</p>
        </section>
      )}

      {help && (
        <div className="modal" onClick={() => setHelp(false)}>
          <div className="card" onClick={(e) => e.stopPropagation()}>
            <h2>كيف تلعب</h2>
            <ol>
              <li>سو غرفة وانسخ الرابط لأصحابك، أو ادخل برمز الغرفة.</li>
              <li>اضرب الشجر والصخر والشجيرات عشان تجمع خشب وحجر وليف وتوت.</li>
              <li>افتح اصنع وسو فأس ومعول وهراوة ورمح.</li>
              <li>الهراوة تطوّح المخلوق. إذا طاح، قرّب واستخدم وأطعمه توت أو لحم عشان يتروض.</li>
              <li>الرابتور والترايك والبرونتو المروّضين تقدر تركبهم بزر استخدم.</li>
              <li>ابنِ أساس وجدار وباب ونار وسرير. السرير يصير نقطة رجوعك.</li>
              <li>كل واشرب من الموية. التي ركس والرابتور خطرين، وبالليل يصيرون أشرس.</li>
            </ol>
            <button className="primary" onClick={() => setHelp(false)}>فهمت</button>
          </div>
        </div>
      )}
    </main>
  );
}

function Bar({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="bar">
      <span>{label}</span>
      <i><b style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }} /></i>
    </div>
  );
}

function Swatches({ label, colors, value, onPick }: { label: string; colors: number[]; value: number; onPick: (c: number) => void }) {
  return (
    <div className="swatches">
      <span>{label}</span>
      <div>
        {colors.map((c) => (
          <button key={c} className={c === value ? "swatch on" : "swatch"} style={{ background: `#${c.toString(16).padStart(6, "0")}` }} onClick={() => onPick(c)} />
        ))}
      </div>
    </div>
  );
}

function TouchPad({ onMove, onJump }: { onMove: (x: number, y: number) => void; onJump: () => void }) {
  const base = useRef<HTMLDivElement>(null);
  return (
    <div className="touch">
      <div
        ref={base}
        className="stick"
        onPointerDown={(e) => {
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (e.buttons === 0 && e.pointerType === "mouse") return;
          const rect = base.current?.getBoundingClientRect();
          if (!rect) return;
          const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          const y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
          const len = Math.hypot(x, y) || 1;
          const scale = Math.min(1, len);
          onMove((x / len) * scale, (y / len) * scale);
        }}
        onPointerUp={() => onMove(0, 0)}
        onPointerCancel={() => onMove(0, 0)}
      >
        <span />
      </div>
      <button className="jump" onClick={onJump}>اقفز</button>
    </div>
  );
}
