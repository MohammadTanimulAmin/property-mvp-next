import { NextRequest, NextResponse } from "next/server";
import { supabaseAuthClient, supabaseServiceClient } from "@/lib/supabaseServer";

function getBearerToken(req: NextRequest): string | null {
  const auth = req.headers.get("authorization") || "";
  const m = auth.match(/^Bearer\s+(.+)$/i);
  return m?.[1] ?? null;
}

function isUuid(v: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
}

// Next.js 16 may provide dynamic route params as a Promise.
// We defensively await it so both shapes work:
//   ctx.params: { id: string }
//   ctx.params: Promise<{ id: string }>
export async function GET(req: NextRequest, ctx: { params: any }) {
  try {
    const token = getBearerToken(req);
    if (!token) return NextResponse.json({ error: "Missing bearer token" }, { status: 401 });

    const auth = supabaseAuthClient();
    const { data: userRes, error: userErr } = await auth.auth.getUser(token);
    if (userErr || !userRes.user) return NextResponse.json({ error: "Invalid JWT" }, { status: 401 });

    const userId = userRes.user.id;
    const params = await ctx.params;
    const sessionId = params?.id;

    // Avoid PostgreSQL "invalid input syntax for type uuid" errors.
    if (!sessionId || !isUuid(sessionId)) {
      return NextResponse.json({ error: "Invalid session id" }, { status: 400 });
    }
    const db = supabaseServiceClient();

    const { data, error } = await db
      .from("property_sessions")
      .select(
        `
        id,
        created_at,
        last_extracted_at,
        rightmove_url,
        rightmove_listing_id,
        status,
        listing_stats_raw (
          stats_version,
          computed_at,
          commute_total_minutes,
          commute_walk_minutes,
          commute_mode,
          commute_confidence,
          commute_notes,
          nearest_station_distance_m,
          nearest_station_name,
          supermarket_distance_m,
          supermarket_name,
          gym_distance_m,
          gym_name,
          school_distance_m,
          school_name,
          religious_building_distance_m,
          religious_building_name,
          green_space_distance_m,
          green_space_name,
          safety_score,
          cleanliness_score,
          transport_convenience_score,
          service_charge_estimate_annual,
          ground_rent_estimate_annual,
          running_costs_confidence,
          running_costs_notes,
          required_confidence,
          required_source,
          optional_confidence,
          optional_source
        ),
        listing_stats_confirmed (
          commute_total_minutes,
          commute_walk_minutes,
          commute_mode,
          nearest_station_distance_m,
          nearest_station_name,
          supermarket_distance_m,
          supermarket_name,
          green_space_distance_m,
          green_space_name,
          safety_score,
          required_confidence,
          required_source,
          notes,
          confirmed_by_user,
          confirmed_at
        ),
        listing_evaluation_raw (
          rank_score,
          overall_score,
          executive_summary,
          estate_agent_snippet,
          per_preference,
          warnings,
          assumptions,
          evaluated_at
        ),
        listing_facts_raw (
          price,
          bedrooms,
          bathrooms,
          property_type,
          tenure,
          lease_years_remaining,
          postcode,
          address,
          description,
          estate_agent
        ),
        listing_facts_confirmed (
          price,
          bedrooms,
          bathrooms,
          property_type,
          tenure,
          lease_years_remaining,
          postcode,
          address,
          description,
          estate_agent,
          confirmed_at
        )
      `
      )
      .eq("id", sessionId)
      .eq("user_id", userId)
      .maybeSingle();

    if (error) throw error;
    if (!data) return NextResponse.json({ error: "Not found" }, { status: 404 });

    return NextResponse.json({ ok: true, session: data });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || String(e) }, { status: 500 });
  }
}
