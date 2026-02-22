// app/api/confirm/accept-ai/route.ts
// Accept AI-extracted listing facts as confirmed facts (no edits) for a property session.
// This is a convenience endpoint so users can bulk-confirm without opening the facts editor.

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

function pickNumber(v: any): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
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
    const sessionId = must<string>(body.property_session_id || body.session_id, "property_session_id required");

    const db = supabaseServiceClient();

    // Ensure session belongs to user
    const { data: s, error: sErr } = await db
      .from("property_sessions")
      .select("id,user_id,status")
      .eq("id", sessionId)
      .single();
    if (sErr) throw sErr;
    if ((s as any).user_id !== userId) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    // Load AI-extracted facts
    const { data: raw, error: rErr } = await db
      .from("listing_facts_raw")
      .select("*")
      .eq("property_session_id", sessionId)
      .maybeSingle();
    if (rErr) throw rErr;
    if (!raw) return NextResponse.json({ error: "No AI facts found. Re-extract first." }, { status: 409 });

    // Validate required confirmed fields
    const missing: string[] = [];
    const price = pickNumber((raw as any).price);
    const bedrooms = pickNumber((raw as any).bedrooms);
    const property_type = (raw as any).property_type ? String((raw as any).property_type) : "";
    const tenure = (raw as any).tenure ? String((raw as any).tenure) : "";
    const postcode = (raw as any).postcode ? String((raw as any).postcode) : "";

    if (price === null) missing.push("price");
    if (bedrooms === null) missing.push("bedrooms");
    if (!property_type) missing.push("property_type");
    if (!tenure) missing.push("tenure");
    if (!postcode) missing.push("postcode");

    if (missing.length) {
      return NextResponse.json(
        { error: `Missing required fields: ${missing.join(", ")}. Please use 'Confirm facts' to edit.` },
        { status: 409 }
      );
    }

    const payload: any = {
      property_session_id: sessionId,
      price,
      bedrooms,
      property_type,
      tenure,
      postcode,
      bathrooms: pickNumber((raw as any).bathrooms),
      lease_years_remaining: pickNumber((raw as any).lease_years_remaining),
      address: (raw as any).address ?? null,
      description: (raw as any).description ?? null,
      estate_agent: (raw as any).estate_agent ?? null,
      // confirmed_at defaults to now()
    };

    const { error: upErr } = await db
      .from("listing_facts_confirmed")
      .upsert(payload, { onConflict: "property_session_id" });
    if (upErr) throw upErr;

    const { error: stErr } = await db
      .from("property_sessions")
      .update({ status: "CONFIRMED" })
      .eq("id", sessionId);
    if (stErr) throw stErr;

    return NextResponse.json({ ok: true, status: "CONFIRMED" });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || String(e) }, { status: 400 });
  }
}
