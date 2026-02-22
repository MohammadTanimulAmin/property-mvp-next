"use client";

import Link from "next/link";
import { use, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { AppShell } from "@/components/AppShell";

type LifecycleStage =
  | "CREATED"
  | "FETCHED_HTML"
  | "EXTRACTED_BASE"
  | "AI_PARSED"
  | "NEEDS_CONFIRMATION"
  | "CONFIRMED"
  | "STATS_RUNNING"
  | "STATS_NEEDS_CONFIRMATION"
  | "STATS_READY"
  | "STATS_FAILED"
  | "EVAL_RUNNING"
  | "AI_READY"
  | "EVAL_FAILED"
  | "VIDEO_REQUESTED"
  | "VIDEO_READY";

type Facts = {
  price: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  property_type: string | null;
  tenure: string | null;
  lease_years_remaining: number | null;
  postcode: string | null;
  address: string | null;
  description: string | null;
  estate_agent: string | null;
};

type StatsRaw = {
  stats_version: number | null;
  computed_at: string | null;
  commute_total_minutes: number | null;
  commute_walk_minutes: number | null;
  commute_mode: string | null;
  commute_confidence: string | null;
  commute_notes: string | null;

  nearest_station_distance_m: number | null;
  nearest_station_name: string | null;
  supermarket_distance_m: number | null;
  supermarket_name: string | null;
  gym_distance_m: number | null;
  gym_name: string | null;
  school_distance_m: number | null;
  school_name: string | null;
  religious_building_distance_m: number | null;
  religious_building_name: string | null;
  green_space_distance_m: number | null;
  green_space_name: string | null;

  safety_score: number | null;
  cleanliness_score: number | null;
  transport_convenience_score: number | null;

  service_charge_estimate_annual: number | null;
  ground_rent_estimate_annual: number | null;
  running_costs_confidence: string | null;
  running_costs_notes: string | null;

  required_confidence: Record<string, string> | null;
  required_source: Record<string, string[]> | null;
  optional_confidence: Record<string, string> | null;
  optional_source: Record<string, string[]> | null;
};

type StatsConfirmed = {
  commute_total_minutes: number | null;
  commute_walk_minutes: number | null;
  commute_mode: string | null;
  nearest_station_distance_m: number | null;
  nearest_station_name: string | null;
  supermarket_distance_m: number | null;
  supermarket_name: string | null;
  green_space_distance_m: number | null;
  green_space_name: string | null;
  safety_score: number | null;
  required_confidence: Record<string, string> | null;
  required_source: Record<string, string[]> | null;
  notes: string | null;
  confirmed_by_user: boolean | null;
  confirmed_at: string | null;
};

type EvaluationRaw = {
  rank_score: number | null;
  overall_score: number | null;
  executive_summary: string | null;
  estate_agent_snippet?: string | null;
  per_preference?: Record<string, any> | null;
  warnings?: string[] | null;
  assumptions?: string[] | null;
  evaluated_at: string | null;
};

type SessionRow = {
  id: string;
  created_at: string;
  last_extracted_at: string | null;
  rightmove_url: string;
  rightmove_listing_id: string | null;
  status: LifecycleStage;
  listing_facts_raw: Facts | Facts[] | null;
  listing_facts_confirmed: (Facts & { confirmed_at: string }) | (Facts & { confirmed_at: string })[] | null;
  listing_stats_raw: StatsRaw | StatsRaw[] | null;
  listing_stats_confirmed: StatsConfirmed | StatsConfirmed[] | null;
  listing_evaluation_raw: EvaluationRaw | EvaluationRaw[] | null;
};

type Preferences = {
  work_postcode: string;
  transport_mode: "public_transport" | "car" | "bike" | "walk";
};

function getOne<T>(v: T | T[] | null | undefined): T | null {
  if (!v) return null;
  return Array.isArray(v) ? (v[0] ?? null) : v;
}

function fmtMoney(n: number | null | undefined) {
  if (n == null) return "—";
  try {
    return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 }).format(n);
  } catch {
    return `£${Math.round(n)}`;
  }
}

function fmtMeters(m: number | null | undefined) {
  if (m == null) return "—";
  if (m >= 1000) return `${(m / 1000).toFixed(1)}km`;
  return `${Math.round(m)}m`;
}

function labelForLens(k: string) {
  const map: Record<string, string> = {
    budget: "Budget fit",
    commute: "Commute",
    amenities: "Amenities",
    safety: "Safety",
    transport: "Transport",
    schools: "Schools",
    tenure: "Tenure",
    running_costs: "Running costs",
    parking: "Parking",
    condition: "Condition",
    resale: "Resale",
    renovation_potential: "Renovation",
    emotional_fit: "Emotional fit",
  };
  return map[k] ?? k.replace(/_/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
}

function Chip({ label, value }: { label: string; value: string }) {
  return (
    <div className="inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs">
      <span className="font-semibold text-zinc-600">{label}</span>
      <span className="font-black text-zinc-900">{value}</span>
    </div>
  );
}

function titleForSession(s: SessionRow) {
  const conf = getOne(s.listing_facts_confirmed);
  const raw = getOne(s.listing_facts_raw);
  const postcode = conf?.postcode ?? raw?.postcode ?? null;
  const addr = conf?.address ?? raw?.address ?? null;
  if (postcode && addr) return `${postcode} — ${addr}`;
  if (postcode) return postcode;
  return "Listing";
}

function evalState(s: SessionRow): "missing" | "fresh" | "stale" {
  const statsC = getOne(s.listing_stats_confirmed);
  const evalR = getOne(s.listing_evaluation_raw);
  if (!evalR?.evaluated_at) return "missing";
  const tEval = new Date(evalR.evaluated_at).getTime();
  const tStats = statsC?.confirmed_at ? new Date(statsC.confirmed_at).getTime() : null;
  if (tStats !== null && tEval < tStats) return "stale";
  return "fresh";
}

function statusToSteps(status: LifecycleStage) {
  const extracted = status !== "CREATED";
  const confirmed =
    status !== "CREATED" &&
    status !== "FETCHED_HTML" &&
    status !== "EXTRACTED_BASE" &&
    status !== "AI_PARSED" &&
    status !== "NEEDS_CONFIRMATION";
  const statsDone =
    status === "STATS_READY" ||
    status === "AI_READY" ||
    status === "VIDEO_REQUESTED" ||
    status === "VIDEO_READY";
  const evalDone = status === "AI_READY" || status === "VIDEO_REQUESTED" || status === "VIDEO_READY";
  return { extracted, confirmed, statsDone, evalDone };
}

function nextPrimaryAction(status: LifecycleStage) {
  if (status === "NEEDS_CONFIRMATION") return { key: "confirm", label: "Confirm facts" } as const;
  if (status === "CONFIRMED" || status === "STATS_FAILED") return { key: "stats", label: "Run stats" } as const;
  if (status === "STATS_NEEDS_CONFIRMATION") return { key: "review_stats", label: "Review stats" } as const;
  if (status === "STATS_READY" || status === "EVAL_FAILED") return { key: "evaluate", label: "Run evaluation" } as const;
  if (status === "AI_READY" || status === "VIDEO_READY") return { key: "view", label: "View evaluation" } as const;
  if (status === "STATS_RUNNING") return { key: "none", label: "Stats running" } as const;
  if (status === "EVAL_RUNNING") return { key: "none", label: "Evaluating" } as const;
  return { key: "none", label: status } as const;
}

function gmSearchUrl(query: string) {
  const q = encodeURIComponent(query);
  return `https://www.google.com/maps/search/?api=1&query=${q}`;
}

function gmDirectionsEmbedUrl(origin: string, destination: string) {
  // No API key needed for this older embed format.
  const o = encodeURIComponent(origin);
  const d = encodeURIComponent(destination);
  return `https://www.google.com/maps?output=embed&f=d&source=s_d&saddr=${o}&daddr=${d}`;
}

function scorePill(score: number | null | undefined) {
  if (score == null) return "—";
  return `${Math.round(score)}/10`;
}

function StepperPills({ steps }: { steps: ReturnType<typeof statusToSteps> }) {
  const items: Array<{ k: string; ok: boolean }> = [
    { k: "Extract", ok: steps.extracted },
    { k: "Confirm", ok: steps.confirmed },
    { k: "Stats", ok: steps.statsDone },
    { k: "Eval", ok: steps.evalDone },
  ];
  return (
    <div className="flex flex-wrap gap-2 text-xs text-neutral-600">
      {items.map((it) => (
        <span
          key={it.k}
          className={`rounded-full border px-2 py-1 ${it.ok ? "bg-emerald-50 border-emerald-200" : "bg-neutral-50 border-neutral-200"}`}
        >
          {it.ok ? "✓" : "·"} {it.k}
        </span>
      ))}
    </div>
  );
}

function isUuid(v: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
}

export default function PropertyDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const actionParam = searchParams.get("action") || "";
  const { id: sessionId } = use(params);

  // Defensive: prevent calling APIs with undefined/invalid ids.
  if (!sessionId || typeof sessionId !== "string" || !isUuid(sessionId)) {
    return (
      <AppShell title="Property details">
        <div className="mx-auto max-w-4xl px-4 py-10">
          <div className="rounded-3xl border border-red-200 bg-red-50 p-6">
            <div className="text-lg font-black">Invalid property id</div>
            <div className="mt-2 text-sm text-red-800">
              Please go back and open the property again from your list.
            </div>
          </div>
        </div>
      </AppShell>
    );
  }

  const [session, setSession] = useState<SessionRow | null>(null);
  const [prefs, setPrefs] = useState<Preferences | null>(null);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<string>("");
  const [busy, setBusy] = useState<string | null>(null);

  const [showFactsModal, setShowFactsModal] = useState(false);
  const [showStatsModal, setShowStatsModal] = useState(false);
  const [factsDraft, setFactsDraft] = useState<Facts | null>(null);
  const [statsDraft, setStatsDraft] = useState<StatsConfirmed | null>(null);

  async function getToken(): Promise<string> {
    const { data } = await supabaseBrowser.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error("Not logged in");
    return token;
  }

  async function loadAll() {
    setLoading(true);
    try {
      const { data } = await supabaseBrowser.auth.getSession();
      if (!data.session) {
        router.push("/login");
        return;
      }
      const token = await getToken();

      const [sRes, pRes] = await Promise.all([
        fetch(`/api/sessions/${sessionId}`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`/api/preferences`, { headers: { Authorization: `Bearer ${token}` } }),
      ]);

      const sJson = await sRes.json();
      if (!sRes.ok) throw new Error(sJson?.error || "Failed to load session");
      setSession(sJson.session);

      const pJson = await pRes.json();
      if (pRes.ok && pJson?.preferences) {
        setPrefs({ work_postcode: pJson.preferences.work_postcode, transport_mode: pJson.preferences.transport_mode });
      } else {
        setPrefs(null);
      }

      setStatus("");
    } catch (e: any) {
      setStatus(e?.message || String(e));
    } finally {
      setLoading(false);
    }
  }

  async function acceptAiFacts() {
    if (!session) return;
    setBusy("accept_facts");
    setStatus("");
    try {
      const token = await getToken();
      const res = await fetch("/api/confirm/accept-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ property_session_id: session.id }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Accept AI facts failed");
      await loadAll();
    } catch (e: any) {
      setStatus(e?.message || String(e));
    } finally {
      setBusy(null);
    }
  }

  function openFactsModalFor(s: SessionRow) {
    const conf = getOne(s.listing_facts_confirmed);
    const raw = getOne(s.listing_facts_raw);
    const base = conf || raw;
    setFactsDraft({
      price: base?.price ?? null,
      bedrooms: base?.bedrooms ?? null,
      property_type: base?.property_type ?? null,
      tenure: base?.tenure ?? null,
      postcode: base?.postcode ?? null,
      bathrooms: base?.bathrooms ?? null,
      lease_years_remaining: base?.lease_years_remaining ?? null,
      address: base?.address ?? null,
      description: base?.description ?? null,
      estate_agent: base?.estate_agent ?? null,
    });
    setShowFactsModal(true);
  }

  function openStatsModalFor(s: SessionRow) {
    const raw = getOne(s.listing_stats_raw);
    const conf = getOne(s.listing_stats_confirmed);
    const base = conf || raw;
    if (!base) return;
    setStatsDraft({
      commute_total_minutes: (base as any).commute_total_minutes ?? null,
      commute_walk_minutes: (base as any).commute_walk_minutes ?? null,
      commute_mode: (base as any).commute_mode ?? null,
      nearest_station_distance_m: (base as any).nearest_station_distance_m ?? null,
      nearest_station_name: (base as any).nearest_station_name ?? null,
      supermarket_distance_m: (base as any).supermarket_distance_m ?? null,
      supermarket_name: (base as any).supermarket_name ?? null,
      green_space_distance_m: (base as any).green_space_distance_m ?? null,
      green_space_name: (base as any).green_space_name ?? null,
      safety_score: (base as any).safety_score ?? null,
      required_confidence: (raw as any)?.required_confidence ?? (conf as any)?.required_confidence ?? null,
      required_source: (raw as any)?.required_source ?? (conf as any)?.required_source ?? null,
      notes: (conf as any)?.notes ?? null,
      confirmed_by_user: true,
      confirmed_at: (conf as any)?.confirmed_at ?? null,
    });
    setShowStatsModal(true);
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  useEffect(() => {
    if (!session) return;
    if (actionParam === "confirm_facts") {
      openFactsModalFor(session);
      router.replace(`/properties/${sessionId}`);
    } else if (actionParam === "review_stats") {
      openStatsModalFor(session);
      router.replace(`/properties/${sessionId}`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actionParam, session, sessionId]);

  async function refreshAnalysis() {
    if (!session) return;
    setBusy("refresh");
    setStatus("");
    try {
      const token = await getToken();
      // Default choice A: stats + eval only (no extract)
      const statsRes = await fetch("/api/stats", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ property_session_id: session.id, force_recalc: true }),
      });
      const statsJson = await statsRes.json();
      if (!statsRes.ok) throw new Error(statsJson?.error || "Stats failed");

      if (statsJson?.status === "STATS_NEEDS_CONFIRMATION") {
        setStatus("Stats need confirmation before evaluation.");
        await loadAll();
        // Open the review modal so you can confirm immediately.
        try {
          const token = await getToken();
          const r = await fetch(`/api/sessions/${sessionId}`, { headers: { Authorization: `Bearer ${token}` } });
          const j = await r.json();
          if (r.ok && j?.session) openStatsModalFor(j.session);
        } catch {
          // ignore
        }
        return;
      }

      const evalRes = await fetch("/api/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ property_session_id: session.id }),
      });
      const evalJson = await evalRes.json();
      if (!evalRes.ok) throw new Error(evalJson?.error || "Evaluation failed");

      await loadAll();
    } catch (e: any) {
      setStatus(e?.message || String(e));
    } finally {
      setBusy(null);
    }
  }

  async function runStatsOnly(force = false) {
    setBusy("stats");
    setStatus(force ? "Running stats (force)…" : "Running stats…");
    try {
      const token = await getToken();
      const res = await fetch("/api/stats", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ property_session_id: sessionId, force_recalc: force }),
      });
      const j = await res.json();
      if (!res.ok) {
        if (j?.error === "MIN_PREFS_MISSING") {
          throw new Error(`Complete preferences before stats. Missing: ${(j?.missing || []).join(", ")}`);
        }
        throw new Error(j?.error || "Stats failed");
      }
      await loadAll();
      if (j?.status === "STATS_NEEDS_CONFIRMATION") {
        // Open stats confirm
        try {
          const r = await fetch(`/api/sessions/${sessionId}`, { headers: { Authorization: `Bearer ${token}` } });
          const jj = await r.json();
          if (r.ok && jj?.session) openStatsModalFor(jj.session);
        } catch {
          // ignore
        }
      }
      setStatus("");
    } catch (e: any) {
      setStatus(e?.message || String(e));
    } finally {
      setBusy(null);
    }
  }

  async function runEvaluateOnly() {
    setBusy("evaluate");
    setStatus("Running evaluation…");
    try {
      const token = await getToken();
      const res = await fetch("/api/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ property_session_id: sessionId }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j?.error || "Evaluate failed");
      await loadAll();
      setStatus("");
    } catch (e: any) {
      setStatus(e?.message || String(e));
    } finally {
      setBusy(null);
    }
  }

  async function reExtract() {
    if (!session?.rightmove_url) return;
    setBusy("extract");
    setStatus("Re-extracting listing…");
    try {
      const token = await getToken();
      const res = await fetch("/api/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ rightmove_url: session.rightmove_url, stage: "full" }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j?.error || "Extract failed");
      await loadAll();
      // Usually means facts need reconfirming.
      if (session) openFactsModalFor(session);
      setStatus("Re-extracted. Please confirm facts if they changed.");
    } catch (e: any) {
      setStatus(e?.message || String(e));
    } finally {
      setBusy(null);
    }
  }

  async function submitFactsConfirm() {
    if (!factsDraft) return;
    setBusy("confirm");
    setStatus("Confirming facts…");
    try {
      const token = await getToken();
      const res = await fetch("/api/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ session_id: sessionId, facts: factsDraft }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j?.error || "Confirm failed");
      setShowFactsModal(false);
      await loadAll();
      setStatus("");
    } catch (e: any) {
      setStatus(e?.message || String(e));
    } finally {
      setBusy(null);
    }
  }

  async function submitStatsConfirm() {
    if (!statsDraft) return;
    setBusy("confirm_stats");
    setStatus("Saving stats…");
    try {
      const token = await getToken();
      const res = await fetch("/api/stats/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          property_session_id: sessionId,
          stats: {
            commute_total_minutes: statsDraft.commute_total_minutes,
            commute_walk_minutes: statsDraft.commute_walk_minutes,
            commute_mode: statsDraft.commute_mode,
            nearest_station_distance_m: statsDraft.nearest_station_distance_m,
            nearest_station_name: statsDraft.nearest_station_name,
            supermarket_distance_m: statsDraft.supermarket_distance_m,
            supermarket_name: statsDraft.supermarket_name,
            green_space_distance_m: statsDraft.green_space_distance_m,
            green_space_name: statsDraft.green_space_name,
            safety_score: statsDraft.safety_score,
            required_confidence: statsDraft.required_confidence,
            required_source: statsDraft.required_source,
            notes: statsDraft.notes,
          },
        }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j?.error || "Save stats failed");
      setShowStatsModal(false);
      await loadAll();
      setStatus("");
    } catch (e: any) {
      setStatus(e?.message || String(e));
    } finally {
      setBusy(null);
    }
  }

  const conf = useMemo(() => (session ? getOne(session.listing_facts_confirmed) : null), [session]);
  const rawFacts = useMemo(() => (session ? getOne(session.listing_facts_raw) : null), [session]);
  const statsC = useMemo(() => (session ? getOne(session.listing_stats_confirmed) : null), [session]);
  const statsR = useMemo(() => (session ? getOne(session.listing_stats_raw) : null), [session]);
  const ev = useMemo(() => (session ? (getOne(session.listing_evaluation_raw) as any) : null), [session]);
  const title = session ? titleForSession(session) : "Property";

  const originPostcode = conf?.postcode ?? rawFacts?.postcode ?? "";
  const workPostcode = prefs?.work_postcode ?? "";

  const mapEmbed = originPostcode && workPostcode ? gmDirectionsEmbedUrl(originPostcode, workPostcode) : "";
  const evalFreshness = session ? evalState(session) : "missing";

  const steps = statusToSteps(session?.status ?? "CREATED");
  const primary = nextPrimaryAction(session?.status ?? "CREATED");

  const runningCostsAnnual = (statsR?.service_charge_estimate_annual ?? 0) + (statsR?.ground_rent_estimate_annual ?? 0);
  const runningCostsMonthly = runningCostsAnnual > 0 ? Math.round(runningCostsAnnual / 12) : null;

  const thumb = (statsR as any)?.optional_source?.thumbnail_url?.[0] ?? null;
  const perPref = (ev?.per_preference ?? {}) as Record<string, any>;
  const breakdownOrder = [
    "budget",
    "commute",
    "safety",
    "condition",
    "tenure",
    "running_costs",
    "parking",
    "resale",
    "renovation_potential",
    "emotional_fit",
  ];

  if (loading) {
    return (
      <AppShell title="Property" subtitle="Loading…">
        <div className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
          <div className="text-sm text-zinc-600">Loading…</div>
        </div>
      </AppShell>
    );
  }

  if (!session) {
    return (
      <AppShell title="Property" subtitle="Could not load property">
        <div className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
          <Link href="/properties" className="text-sm font-semibold text-blue-600 hover:underline">
            ← Back to properties
          </Link>
          <div className="mt-4 text-sm text-zinc-700">{status || "Unknown error"}</div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell
      title={title}
      subtitle={
        <span>
          {conf?.property_type ?? rawFacts?.property_type ?? "—"} • {conf?.tenure ?? rawFacts?.tenure ?? "—"}
          {conf?.lease_years_remaining ? ` • ${conf.lease_years_remaining}y left` : ""}
        </span>
      }
      actions={
        <div className="flex items-center gap-2">
          <a
            href={session.rightmove_url}
            target="_blank"
            rel="noreferrer"
            className="rounded-full border border-zinc-200 bg-white px-3 py-2 text-sm font-semibold text-zinc-900 hover:bg-zinc-50"
          >
            Rightmove
          </a>
          <button
            onClick={refreshAnalysis}
            disabled={busy === "refresh"}
            className="rounded-full bg-zinc-900 px-4 py-2 text-sm font-semibold text-white shadow-sm disabled:opacity-50 hover:bg-zinc-800"
          >
            {busy === "refresh" ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      }
    >
      <Link href="/properties" className="text-sm font-semibold text-blue-600 hover:underline">
        ← Back to properties
      </Link>

      {status ? (
        <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{status}</div>
      ) : null}

      {/* Hero */}
      <section className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <div className="rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex min-w-0 gap-4">
                <div className="relative size-28 shrink-0 overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-100">
                  {thumb ? (
                    <img src={thumb} alt="Listing thumbnail" className="h-full w-full object-cover" loading="lazy" />
                  ) : (
                    <div className="grid h-full w-full place-items-center text-xs font-semibold text-zinc-500">No photo</div>
                  )}
                  <div className="absolute left-2 top-2 rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-semibold text-zinc-800 backdrop-blur">
                    {ev?.overall_score != null ? Number(ev.overall_score).toFixed(1) : "—"}
                  </div>
                </div>

                <div className="min-w-0">
                  <h1 className="truncate text-2xl font-black tracking-tight">{title}</h1>
                  <div className="mt-1 flex flex-wrap gap-2 text-sm text-zinc-600">
                    <span>{conf?.property_type ?? rawFacts?.property_type ?? "—"}</span>
                    <span>•</span>
                    <span>{conf?.tenure ?? rawFacts?.tenure ?? "—"}</span>
                    {conf?.lease_years_remaining ? (
                      <>
                        <span>•</span>
                        <span>{conf.lease_years_remaining}y left</span>
                      </>
                    ) : null}
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <Chip label="Commute" value={statsC?.commute_total_minutes != null ? `${statsC.commute_total_minutes}m` : "—"} />
                    <Chip label="Beds" value={String(conf?.bedrooms ?? rawFacts?.bedrooms ?? "—")} />
                    <Chip label="Postcode" value={String(conf?.postcode ?? rawFacts?.postcode ?? "—")} />
                  </div>

                  <div className="mt-3">
                    <StepperPills steps={steps} />
                  </div>
                </div>
              </div>

              <div className="text-right">
                <div className="text-2xl font-black tracking-tight">{fmtMoney(conf?.price ?? rawFacts?.price ?? null)}</div>
                <div className="mt-1 text-sm text-zinc-600">
                  {conf?.bedrooms ?? rawFacts?.bedrooms ?? "—"} beds • {conf?.bathrooms ?? rawFacts?.bathrooms ?? "—"} baths
                </div>
              </div>
            </div>

            {/* Snapshot row */}
            <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
              <div className="rounded-2xl bg-zinc-50 p-3">
                <div className="text-xs font-semibold text-zinc-500">Overall</div>
                <div className="mt-1 text-lg font-black">{ev?.overall_score != null ? Number(ev.overall_score).toFixed(1) : "—"}</div>
                <div className="text-xs text-zinc-500">{ev?.rank_score != null ? `Rank ${Math.round(Number(ev.rank_score))}/100` : ""}</div>
              </div>
              <div className="rounded-2xl bg-zinc-50 p-3">
                <div className="text-xs font-semibold text-zinc-500">Commute</div>
                <div className="mt-1 text-lg font-black">{statsC?.commute_total_minutes != null ? `${statsC.commute_total_minutes}m` : "—"}</div>
                <div className="text-xs text-zinc-500">{statsC?.commute_mode ?? ""}</div>
              </div>
              <div className="rounded-2xl bg-zinc-50 p-3">
                <div className="text-xs font-semibold text-zinc-500">Station</div>
                <div className="mt-1 text-lg font-black">{fmtMeters(statsC?.nearest_station_distance_m ?? statsR?.nearest_station_distance_m)}</div>
                <div className="truncate text-xs text-zinc-500">{statsC?.nearest_station_name ?? statsR?.nearest_station_name ?? ""}</div>
              </div>
              <div className="rounded-2xl bg-zinc-50 p-3">
                <div className="text-xs font-semibold text-zinc-500">Safety</div>
                <div className="mt-1 text-lg font-black">{scorePill(statsC?.safety_score ?? statsR?.safety_score)}</div>
                <div className="text-xs text-zinc-500">{evalFreshness === "stale" ? "Eval stale" : evalFreshness === "missing" ? "Not evaluated" : ""}</div>
              </div>
            </div>

            {/* Executive summary pinned */}
            <div className="mt-4 rounded-2xl border border-zinc-200 bg-white p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-zinc-500">Executive summary</div>
                  <div className="mt-2 whitespace-pre-wrap text-sm leading-6 text-neutral-900">
                    {ev?.executive_summary ? String(ev.executive_summary) : "Run evaluation to generate an executive summary."}
                  </div>
                </div>
              </div>
            </div>

            {/* Primary actions (keep it simple, always available) */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                onClick={() => {
                  if (!session) return;
                  if (primary.key === "confirm") return openFactsModalFor(session);
                  if (primary.key === "stats") return runStatsOnly(false);
                  if (primary.key === "review_stats") return openStatsModalFor(session);
                  if (primary.key === "evaluate") return runEvaluateOnly();
                  if (primary.key === "view") {
                    const el = document.getElementById("evaluation");
                    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
                  }
                }}
                disabled={primary.key === "none" || !!busy}
                className="rounded-full bg-zinc-900 px-4 py-2 text-sm font-semibold text-white shadow-sm disabled:opacity-50 hover:bg-zinc-800"
              >
                {busy ? "Working…" : primary.label}
              </button>

              <button
                onClick={() => openFactsModalFor(session)}
                className="rounded-full border border-zinc-200 bg-white px-4 py-2 text-sm font-semibold text-zinc-900 hover:bg-zinc-50"
              >
                Edit facts
              </button>

              <button
                onClick={() => openStatsModalFor(session)}
                disabled={!statsR}
                className="rounded-full border border-zinc-200 bg-white px-4 py-2 text-sm font-semibold text-zinc-900 disabled:opacity-50 hover:bg-zinc-50"
                title={!statsR ? "Run stats first" : "Review or edit confirmed stats"}
              >
                Review stats
              </button>

              {session.status === "NEEDS_CONFIRMATION" ? (
                <button
                  onClick={acceptAiFacts}
                  disabled={busy === "accept_facts"}
                  className="rounded-full border border-amber-200 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                  title="Accept the AI-extracted listing facts as-is (no edits)"
                >
                  {busy === "accept_facts" ? "Accepting…" : "Accept AI facts"}
                </button>
              ) : null}

              <details className="relative">
                <summary className="cursor-pointer list-none rounded-full border border-zinc-200 bg-white px-4 py-2 text-sm font-semibold text-zinc-900 hover:bg-zinc-50">
                  More
                </summary>
                <div className="absolute left-0 z-20 mt-2 w-[260px] overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-lg">
                  <button
                    onClick={reExtract}
                    disabled={busy === "extract"}
                    className="block w-full px-4 py-3 text-left text-sm hover:bg-zinc-50 disabled:opacity-50"
                  >
                    {busy === "extract" ? "Re-extracting…" : "Re-extract"}
                  </button>
                  <button
                    onClick={() => runStatsOnly(true)}
                    disabled={busy === "stats"}
                    className="block w-full px-4 py-3 text-left text-sm hover:bg-zinc-50 disabled:opacity-50"
                  >
                    {busy === "stats" ? "Re-statting…" : "Re-stat (force)"}
                  </button>
                  <button
                    onClick={runEvaluateOnly}
                    disabled={busy === "evaluate"}
                    className="block w-full px-4 py-3 text-left text-sm hover:bg-zinc-50 disabled:opacity-50"
                  >
                    {busy === "evaluate" ? "Re-evaluating…" : "Re-evaluate"}
                  </button>
                </div>
              </details>
            </div>
          </div>
        </div>

        {/* Right rail: actions + risks */}
        <div className="rounded-3xl border bg-white p-5 shadow-sm">
          <div className="text-sm font-semibold">Risks & flags</div>

          <div className="mt-3 space-y-2 text-sm">
            {session.status === "NEEDS_CONFIRMATION" ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">Facts need confirmation before stats/eval.</div>
            ) : null}
            {session.status === "STATS_NEEDS_CONFIRMATION" ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">Stats need confirmation before evaluation.</div>
            ) : null}
            {session.status?.endsWith("FAILED") ? (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3">Last run failed: {session.status}</div>
            ) : null}
            {evalFreshness === "stale" ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">Evaluation is stale (stats updated after evaluation).</div>
            ) : null}
          </div>

          <div className="mt-4">
            <div className="text-xs font-medium text-neutral-500">Warnings</div>
            {Array.isArray(ev?.warnings) && ev.warnings.length ? (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                {ev.warnings.slice(0, 6).map((w: any, i: number) => (
                  <li key={i}>{String(w)}</li>
                ))}
              </ul>
            ) : (
              <div className="mt-2 text-sm text-neutral-600">—</div>
            )}
          </div>

          <div className="mt-4">
            <div className="text-xs font-medium text-neutral-500">Assumptions</div>
            {Array.isArray(ev?.assumptions) && ev.assumptions.length ? (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                {ev.assumptions.slice(0, 6).map((a: any, i: number) => (
                  <li key={i}>{String(a)}</li>
                ))}
              </ul>
            ) : (
              <div className="mt-2 text-sm text-neutral-600">—</div>
            )}
          </div>
        </div>
      </section>

      {/* Fit breakdown */}
      <section id="evaluation" className="mt-6 rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-black tracking-tight">Fit breakdown</h2>
          <div className="text-xs text-zinc-500">0–10 per lens</div>
        </div>

        {Object.keys(perPref).length ? (
          <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {breakdownOrder
              .filter((k) => perPref?.[k])
              .map((k) => {
                const item = perPref[k] as any;
                const score = item?.score;
                const explanation = item?.explanation ? String(item.explanation) : "";
                const evidence = Array.isArray(item?.evidence) ? (item.evidence as any[]).slice(0, 2) : [];
                return (
                  <div key={k} className="rounded-3xl border border-zinc-200 bg-zinc-50 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="text-sm font-black text-zinc-900">{labelForLens(k)}</div>
                      <div className="rounded-full bg-white px-3 py-1 text-sm font-black text-zinc-900 shadow-sm">
                        {score != null ? `${score}/10` : "—"}
                      </div>
                    </div>

                    <div
                      className="mt-2 text-sm leading-6 text-zinc-700"
                      style={{
                        display: "-webkit-box",
                        WebkitLineClamp: 3,
                        WebkitBoxOrient: "vertical",
                        overflow: "hidden",
                      }}
                    >
                      {explanation || "—"}
                    </div>

                    {evidence.length ? (
                      <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-zinc-600">
                        {evidence.map((e, idx) => (
                          <li key={idx}>{String(e)}</li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                );
              })}
          </div>
        ) : (
          <div className="mt-3 text-sm text-zinc-600">No breakdown yet — run evaluation to generate it.</div>
        )}
      </section>

      {/* Map + infographics */}
      <section className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <div className="rounded-3xl border bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-semibold">Commute map</div>
                <div className="text-xs text-neutral-500">Home → work (from preferences)</div>
              </div>
              <div className="flex gap-2">
                {originPostcode ? (
                  <a
                    href={gmSearchUrl(originPostcode)}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-full border px-3 py-2 text-xs hover:bg-neutral-50"
                  >
                    Open home
                  </a>
                ) : null}
                {originPostcode && workPostcode ? (
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(originPostcode)}&destination=${encodeURIComponent(workPostcode)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-full bg-black px-3 py-2 text-xs text-white"
                  >
                    Open in Google Maps
                  </a>
                ) : null}
              </div>
            </div>

            {!originPostcode ? (
              <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                Add a postcode by confirming facts to enable the map.
              </div>
            ) : !workPostcode ? (
              <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                Set your work postcode in <Link className="underline" href="/preferences">Preferences</Link> to enable commute directions.
              </div>
            ) : (
              <div className="mt-4 overflow-hidden rounded-2xl border">
                <iframe
                  title="Commute map"
                  src={mapEmbed}
                  className="h-[360px] w-full"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                />
              </div>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-3xl border bg-white p-4 shadow-sm">
            <div className="text-sm font-semibold">Lifestyle snapshot</div>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-neutral-50 p-3">
                <div className="text-xs text-neutral-500">Safety</div>
                <div className="mt-1 text-base font-semibold">{scorePill(statsC?.safety_score ?? statsR?.safety_score)}</div>
              </div>
              <div className="rounded-2xl bg-neutral-50 p-3">
                <div className="text-xs text-neutral-500">Cleanliness</div>
                <div className="mt-1 text-base font-semibold">{scorePill(statsR?.cleanliness_score)}</div>
              </div>
              <div className="rounded-2xl bg-neutral-50 p-3">
                <div className="text-xs text-neutral-500">Transport</div>
                <div className="mt-1 text-base font-semibold">{scorePill(statsR?.transport_convenience_score)}</div>
              </div>
              <div className="rounded-2xl bg-neutral-50 p-3">
                <div className="text-xs text-neutral-500">Green space</div>
                <div className="mt-1 text-base font-semibold">{fmtMeters(statsC?.green_space_distance_m ?? statsR?.green_space_distance_m)}</div>
              </div>
            </div>

            <div className="mt-3 space-y-2 text-xs">
              {statsR?.nearest_station_name ? (
                <a className="block rounded-xl border px-3 py-2 hover:bg-neutral-50" target="_blank" rel="noreferrer" href={gmSearchUrl(`${statsR.nearest_station_name} near ${originPostcode}`)}>
                  Station: <span className="font-medium">{statsR.nearest_station_name}</span> ({fmtMeters(statsR.nearest_station_distance_m)})
                </a>
              ) : null}
              {statsR?.supermarket_name ? (
                <a className="block rounded-xl border px-3 py-2 hover:bg-neutral-50" target="_blank" rel="noreferrer" href={gmSearchUrl(`${statsR.supermarket_name} near ${originPostcode}`)}>
                  Supermarket: <span className="font-medium">{statsR.supermarket_name}</span> ({fmtMeters(statsR.supermarket_distance_m)})
                </a>
              ) : null}
              {statsR?.green_space_name ? (
                <a className="block rounded-xl border px-3 py-2 hover:bg-neutral-50" target="_blank" rel="noreferrer" href={gmSearchUrl(`${statsR.green_space_name} near ${originPostcode}`)}>
                  Green: <span className="font-medium">{statsR.green_space_name}</span> ({fmtMeters(statsR.green_space_distance_m)})
                </a>
              ) : null}
            </div>
          </div>

          <div className="rounded-3xl border bg-white p-4 shadow-sm">
            <div className="text-sm font-semibold">Running costs</div>
            <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-2xl bg-neutral-50 p-3">
                <div className="text-xs text-neutral-500">Service charge (annual)</div>
                <div className="mt-1 font-semibold">{fmtMoney(statsR?.service_charge_estimate_annual ?? null)}</div>
              </div>
              <div className="rounded-2xl bg-neutral-50 p-3">
                <div className="text-xs text-neutral-500">Ground rent (annual)</div>
                <div className="mt-1 font-semibold">{fmtMoney(statsR?.ground_rent_estimate_annual ?? null)}</div>
              </div>
            </div>
            <div className="mt-3 rounded-2xl border bg-white p-3">
              <div className="text-xs text-neutral-500">Estimated monthly (charges only)</div>
              <div className="mt-1 text-lg font-semibold">{runningCostsMonthly != null ? fmtMoney(runningCostsMonthly) : "—"}</div>
              {statsR?.running_costs_notes ? (
                <div className="mt-1 text-xs text-neutral-600">{statsR.running_costs_notes}</div>
              ) : null}
            </div>
            <div className="mt-2 text-xs text-neutral-500">
              Mortgage estimate is coming next (we’ll add it once payment + preference enhancements land).
            </div>
          </div>
        </div>
      </section>

      {/* Debug / details */}
      <section className="mt-6">
        <details className="rounded-3xl border bg-white p-4">
          <summary className="cursor-pointer text-sm font-semibold">Details (advanced)</summary>
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-2xl bg-neutral-50 p-4">
              <div className="text-sm font-semibold">Confirmed listing facts</div>
              <div className="mt-3 space-y-1 text-sm">
                <div><span className="text-neutral-500">Postcode:</span> {conf?.postcode ?? "—"}</div>
                <div><span className="text-neutral-500">Address:</span> {conf?.address ?? "—"}</div>
                <div><span className="text-neutral-500">Agent:</span> {conf?.estate_agent ?? "—"}</div>
              </div>
            </div>
            <div className="rounded-2xl bg-neutral-50 p-4">
              <div className="text-sm font-semibold">Raw objects (debug)</div>
              <pre className="mt-3 max-h-[260px] overflow-auto rounded-xl bg-white p-3 text-xs">
{JSON.stringify({ listing_facts_confirmed: conf, listing_stats_confirmed: statsC, listing_stats_raw: statsR, listing_evaluation_raw: ev }, null, 2)}
              </pre>
            </div>
          </div>
        </details>
      </section>
    </AppShell>
  );
}
