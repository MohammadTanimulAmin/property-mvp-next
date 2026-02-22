// app/api/stats/accept-ai/route.ts
import { NextRequest, NextResponse } from "next/server";
import { supabaseAuthClient, supabaseServiceClient } from "@/lib/supabaseServer";

function getBearerToken(req: NextRequest): string | null {
  const auth = req.headers.get("authorization") || "";
  const m = auth.match(/^Bearer\s+(.+)$/i);
  return m?.[1] ?? null;
}

function must<T>(v: T | null | undefined, msg: string): T {
  if (v === null || v === undefined || (typeof v === "string" && v.trim() === "")) throw new Error(msg);
  return v;
}

export async function POST(req: NextRequest) {
  try {
    const token = getBearerToken(req);
    if (!token) return NextResponse.json({ error: "Missing bearer token" }, { status: 401 });

    const auth = supabaseAuthClient();
    const { data: userRes, error: userErr } = await auth.auth.getUser(token);
    if (userErr || !userRes.user) return NextResponse.json({ error: "Invalid JWT" }, { status: 401 });
    const userId = userRes.user.id;

    const body = await req.json().catch(() => ({}));
    const sessionId = must<string>(body.property_session_id, "property_session_id required");

    const db = supabaseServiceClient();

    const { data: s, error: sErr } = await db
      .from("property_sessions")
      .select("id,user_id,status")
      .eq("id", sessionId)
      .single();
    if (sErr) throw sErr;
    if ((s as any).user_id !== userId) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    // Load the latest raw stats to accept.
    const { data: raw, error: rErr } = await db
      .from("listing_stats_raw")
      .select("*")
      .eq("property_session_id", sessionId)
      .maybeSingle();
    if (rErr) throw rErr;
    if (!raw) return NextResponse.json({ error: "No AI stats found. Run stats first." }, { status: 409 });

    const nowIso = new Date().toISOString();

    // Confirm the required fields. Use the raw values directly.
    const payload: any = {
      property_session_id: sessionId,
      commute_total_minutes: Number((raw as any).commute_total_minutes ?? 0),
      commute_walk_minutes: Number((raw as any).commute_walk_minutes ?? 0),
      commute_mode: String((raw as any).commute_mode ?? "public_transport"),
      nearest_station_distance_m: Number((raw as any).nearest_station_distance_m ?? 0),
      nearest_station_name: String((raw as any).nearest_station_name ?? ""),
      supermarket_distance_m: Number((raw as any).supermarket_distance_m ?? 0),
      supermarket_name: String((raw as any).supermarket_name ?? ""),
      green_space_distance_m: Number((raw as any).green_space_distance_m ?? 0),
      green_space_name: String((raw as any).green_space_name ?? ""),
      safety_score: Number((raw as any).safety_score ?? 0),

      required_confidence: (raw as any).required_confidence ?? null,
      required_source: (raw as any).required_source ?? null,
      notes: "Accepted AI stats (no edits)",
      confirmed_by_user: false,
      confirmed_at: nowIso,
    };

    const { error: upErr } = await db
      .from("listing_stats_confirmed")
      .upsert(payload, { onConflict: "property_session_id" });
    if (upErr) throw upErr;

    const { error: stErr } = await db
      .from("property_sessions")
      .update({ status: "STATS_READY" })
      .eq("id", sessionId);
    if (stErr) throw stErr;

    return NextResponse.json({ ok: true, status: "STATS_READY" });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || String(e) }, { status: 400 });
  }
}
