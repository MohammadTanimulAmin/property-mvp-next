"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { useRouter } from "next/navigation";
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

type BulkMode = "continue" | "refreshStale";

type UsageCounters = {
  stats_used: number;
  stats_limit: number;
  evaluate_used: number;
  evaluate_limit: number;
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

function Pill({ label, value }: { label: string; value: string }) {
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

function needsStatsConfirmation(s: SessionRow) {
  // Prefer the explicit lifecycle stage, but also handle any edge cases where the status
  // didn't update yet (raw exists but confirmed is missing).
  if (s.status === "STATS_NEEDS_CONFIRMATION") return true;
  const raw = getOne(s.listing_stats_raw);
  const conf = getOne(s.listing_stats_confirmed);
  return !!raw && !conf;
}

function statusBadgeColor(status: LifecycleStage) {
  if (status === "NEEDS_CONFIRMATION" || status === "STATS_NEEDS_CONFIRMATION") return "bg-amber-100 text-amber-900 border-amber-200";
  if (status === "CONFIRMED" || status === "STATS_READY" || status === "AI_READY" || status === "VIDEO_READY") return "bg-emerald-100 text-emerald-900 border-emerald-200";
  if (status.endsWith("FAILED")) return "bg-red-100 text-red-900 border-red-200";
  if (status.endsWith("RUNNING")) return "bg-blue-100 text-blue-900 border-blue-200";
  return "bg-neutral-100 text-neutral-900 border-neutral-200";
}

function niceStatus(status: LifecycleStage) {
  const map: Partial<Record<LifecycleStage, string>> = {
    NEEDS_CONFIRMATION: "Confirm facts",
    CONFIRMED: "Ready for stats",
    STATS_NEEDS_CONFIRMATION: "Review stats",
    STATS_READY: "Ready for evaluation",
    AI_READY: "Evaluated",
    STATS_FAILED: "Stats failed",
    EVAL_FAILED: "Eval failed",
    STATS_RUNNING: "Running stats",
    EVAL_RUNNING: "Running eval",
  };
  return map[status] ?? status;
}

export default function PropertiesPage() {
  const router = useRouter();

  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<string>("");

  const [url, setUrl] = useState("");

  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<"newest" | "score" | "commute" | "price">("newest");

  const [statusFilter, setStatusFilter] = useState<
    "all" | "needs_facts" | "needs_stats" | "needs_eval" | "evaluated" | "failed"
  >("all");
  const [evalFilter, setEvalFilter] = useState<"all" | "missing" | "stale" | "fresh">("all");
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);

  const [actionBusy, setActionBusy] = useState<Record<string, string | null>>({});

  // Confirm facts modal
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmSession, setConfirmSession] = useState<SessionRow | null>(null);
  const [confirmFacts, setConfirmFacts] = useState<Facts | null>(null);
  const [confirmErr, setConfirmErr] = useState<string>("");

  // Stats confirm modal
  const [statsConfirmOpen, setStatsConfirmOpen] = useState(false);
  const [statsConfirmSession, setStatsConfirmSession] = useState<SessionRow | null>(null);
  const [statsDraft, setStatsDraft] = useState<Partial<StatsConfirmed> & { notes?: string } | null>(null);
  const [statsConfirmErr, setStatsConfirmErr] = useState<string>("");

  // Bulk
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkMode, setBulkMode] = useState<BulkMode>("continue");
  const [bulkIds, setBulkIds] = useState<string[]>([]);
  const [bulkSkipped, setBulkSkipped] = useState<{ id: string; title: string; reason: string }[]>([]);
  const [bulkEstimate, setBulkEstimate] = useState<{ stats: number; eval: number; evalUpperBound?: boolean }>({ stats: 0, eval: 0 });
  const [counters, setCounters] = useState<UsageCounters | null>(null);
  const [bulkError, setBulkError] = useState<string>("");

  const [bulkRunning, setBulkRunning] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<{ done: number; total: number; currentTitle: string; failures: { id: string; message: string }[] } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    (async () => {
      const { data } = await supabaseBrowser.auth.getSession();
      if (!data.session) router.push("/login");
      else await refresh();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function getToken(): Promise<string> {
    const { data } = await supabaseBrowser.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error("Not logged in");
    return token;
  }

  async function refresh() {
    setLoading(true);
    setStatus("Loading…");
    try {
      const token = await getToken();
      const res = await fetch("/api/sessions", { headers: { Authorization: `Bearer ${token}` } });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Failed to load sessions");
      setSessions(json.sessions || []);
      setStatus("");
    } catch (e: any) {
      setStatus(e?.message || String(e));
    } finally {
      setLoading(false);
    }
  }

  async function runExtract() {
    if (!url.trim()) return;
    setStatus("Extracting…");
    try {
      const token = await getToken();
      const res = await fetch("/api/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ rightmove_url: url.trim(), stage: "full" }),
      });
      const json = await res.json();
      if (!res.ok) {
        if (json?.error === "MAX_LINKS_REACHED") {
          throw new Error("You've reached the 100 link limit. Remove one to add another.");
        }
        throw new Error(json?.error || "Extract failed");
      }
      setUrl("");
      await refresh();
      setStatus("");
    } catch (e: any) {
      setStatus(e?.message || String(e));
    }
  }

  function setBusy(sessionId: string, what: string | null) {
    setActionBusy((p) => ({ ...p, [sessionId]: what }));
  }

  async function runReExtract(s: SessionRow) {
    setBusy(s.id, "extract");
    setStatus("");
    try {
      const token = await getToken();
      const res = await fetch("/api/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ rightmove_url: s.rightmove_url, stage: "full" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Re-extract failed");
      await refresh();
    } catch (e: any) {
      setStatus(e?.message || String(e));
    } finally {
      setBusy(s.id, null);
    }
  }

  async function runStats(s: SessionRow, force = false, signal?: AbortSignal) {
    setBusy(s.id, "stats");
    setStatus("");
    try {
      const token = await getToken();
      const res = await fetch("/api/stats", {
        method: "POST",
        signal,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ property_session_id: s.id, force_recalc: force }),
      });
      const json = await res.json();
      if (!res.ok) {
        if (json?.error === "MIN_PREFS_MISSING") {
          throw new Error(`Complete preferences before stats. Missing: ${(json?.missing || []).join(", ")}`);
        }
        throw new Error(json?.error || "Stats failed");
      }
      return json as any;
    } finally {
      setBusy(s.id, null);
    }
  }

  async function runEvaluate(s: SessionRow, signal?: AbortSignal) {
    setBusy(s.id, "evaluate");
    setStatus("");
    try {
      const token = await getToken();
      const res = await fetch("/api/evaluate", {
        method: "POST",
        signal,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ property_session_id: s.id }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Evaluate failed");
      return json as any;
    } finally {
      setBusy(s.id, null);
    }
  }

  async function refreshAnalysis(s: SessionRow, signal?: AbortSignal) {
    // Choice A: stats + evaluate only
    const statsJson = await runStats(s, true, signal);
    if (statsJson?.status === "STATS_NEEDS_CONFIRMATION") {
      return { ok: true as const, needs_confirmation: true as const };
    }
    await runEvaluate(s, signal);
    return { ok: true as const, needs_confirmation: false as const };
  }

  async function fullRefresh(s: SessionRow, signal?: AbortSignal) {
    // Optional: re-extract + refresh analysis (kept in overflow menu)
    await runReExtract(s);
    await refreshAnalysis(s, signal);
  }

  function openConfirm(s: SessionRow) {
    setConfirmErr("");
    setConfirmSession(s);
    const raw = getOne(s.listing_facts_raw);
    const conf = getOne(s.listing_facts_confirmed);
    const initial: Facts = {
      price: (conf?.price ?? raw?.price ?? null) as any,
      bedrooms: (conf?.bedrooms ?? raw?.bedrooms ?? null) as any,
      bathrooms: (conf?.bathrooms ?? raw?.bathrooms ?? null) as any,
      property_type: (conf?.property_type ?? raw?.property_type ?? null) as any,
      tenure: (conf?.tenure ?? raw?.tenure ?? null) as any,
      lease_years_remaining: (conf?.lease_years_remaining ?? raw?.lease_years_remaining ?? null) as any,
      postcode: (conf?.postcode ?? raw?.postcode ?? null) as any,
      address: (conf?.address ?? raw?.address ?? null) as any,
      description: (conf?.description ?? raw?.description ?? null) as any,
      estate_agent: (conf?.estate_agent ?? raw?.estate_agent ?? null) as any,
    };
    setConfirmFacts(initial);
    setConfirmOpen(true);
  }

  async function submitConfirm() {
    if (!confirmSession || !confirmFacts) return;
    setConfirmErr("");

    if (!confirmFacts.price || confirmFacts.price <= 0) return setConfirmErr("Price is required.");
    if (!confirmFacts.bedrooms || confirmFacts.bedrooms <= 0) return setConfirmErr("Bedrooms is required.");
    if (!confirmFacts.property_type?.trim()) return setConfirmErr("Property type is required.");
    if (!confirmFacts.tenure?.trim()) return setConfirmErr("Tenure is required.");
    if (!confirmFacts.postcode?.trim()) return setConfirmErr("Postcode is required.");

    try {
      const token = await getToken();
      const res = await fetch("/api/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ session_id: confirmSession.id, facts: confirmFacts }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Confirm failed");
      setConfirmOpen(false);
      setConfirmSession(null);
      setConfirmFacts(null);
      await refresh();
    } catch (e: any) {
      setConfirmErr(e?.message || String(e));
    }
  }

  function openStatsConfirm(s: SessionRow) {
    setStatsConfirmErr("");
    setStatsConfirmSession(s);
    const raw = getOne(s.listing_stats_raw);
    if (!raw) {
      setStatsConfirmErr("No stats_raw found.");
      return;
    }
    setStatsDraft({
      commute_total_minutes: raw.commute_total_minutes ?? 0,
      commute_walk_minutes: raw.commute_walk_minutes ?? 0,
      commute_mode: raw.commute_mode ?? "",
      nearest_station_distance_m: raw.nearest_station_distance_m ?? 0,
      nearest_station_name: raw.nearest_station_name ?? "",
      supermarket_distance_m: raw.supermarket_distance_m ?? 0,
      supermarket_name: raw.supermarket_name ?? "",
      green_space_distance_m: raw.green_space_distance_m ?? 0,
      green_space_name: raw.green_space_name ?? "",
      safety_score: raw.safety_score ?? 0,
      required_confidence: raw.required_confidence ?? null,
      required_source: raw.required_source ?? null,
      notes: "Confirmed by user",
    });
    setStatsConfirmOpen(true);
  }

  async function submitStatsConfirm() {
    if (!statsConfirmSession || !statsDraft) return;
    setStatsConfirmErr("");
    try {
      const token = await getToken();
      const res = await fetch("/api/stats/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ property_session_id: statsConfirmSession.id, stats: statsDraft }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Stats confirm failed");
      setStatsConfirmOpen(false);
      setStatsConfirmSession(null);
      setStatsDraft(null);
      await refresh();
    } catch (e: any) {
      setStatsConfirmErr(e?.message || String(e));
    }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let rows = [...(sessions || [])];
    if (q) {
      rows = rows.filter((s) => {
        const title = titleForSession(s).toLowerCase();
        const url = (s.rightmove_url || "").toLowerCase();
        return title.includes(q) || url.includes(q);
      });
    }

    if (statusFilter !== "all") {
      rows = rows.filter((s) => {
        if (statusFilter === "needs_facts") return s.status === "NEEDS_CONFIRMATION";
        if (statusFilter === "needs_stats") return s.status === "CONFIRMED" || s.status === "STATS_FAILED";
        if (statusFilter === "needs_eval") return s.status === "STATS_READY" || s.status === "EVAL_FAILED";
        if (statusFilter === "evaluated") return s.status === "AI_READY" || s.status === "VIDEO_READY";
        if (statusFilter === "failed") return String(s.status).endsWith("FAILED");
        return true;
      });
    }

    if (evalFilter !== "all") {
      rows = rows.filter((s) => {
        const st = evalState(s);
        if (evalFilter === "missing") return st === "missing";
        if (evalFilter === "stale") return st === "stale";
        if (evalFilter === "fresh") return st === "fresh";
        return true;
      });
    }

    const getScore = (s: SessionRow) => {
      const ev = getOne(s.listing_evaluation_raw) as any;
      return ev?.overall_score != null ? Number(ev.overall_score) : null;
    };
    const getCommute = (s: SessionRow) => {
      const st = getOne(s.listing_stats_confirmed) || getOne(s.listing_stats_raw);
      return st?.commute_total_minutes != null ? Number(st.commute_total_minutes) : null;
    };
    const getPrice = (s: SessionRow) => {
      const conf = getOne(s.listing_facts_confirmed);
      const raw = getOne(s.listing_facts_raw);
      const p = conf?.price ?? raw?.price ?? null;
      return p != null ? Number(p) : null;
    };

    rows.sort((a, b) => {
      if (sort === "newest") return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      if (sort === "score") {
        const sa = getScore(a);
        const sb = getScore(b);
        return (sb ?? -Infinity) - (sa ?? -Infinity);
      }
      if (sort === "commute") {
        const ca = getCommute(a);
        const cb = getCommute(b);
        return (ca ?? Infinity) - (cb ?? Infinity);
      }
      if (sort === "price") {
        const pa = getPrice(a);
        const pb = getPrice(b);
        return (pa ?? Infinity) - (pb ?? Infinity);
      }
      return 0;
    });
    return rows;
  }, [sessions, search, sort, statusFilter, evalFilter]);

  const summary = useMemo(() => {
    const total = sessions.length;
    const needsFacts = sessions.filter((s) => s.status === "NEEDS_CONFIRMATION").length;
    const needsStatsConf = sessions.filter((s) => needsStatsConfirmation(s)).length;
    const evaluated = sessions.filter((s) => s.status === "AI_READY").length;
    const stale = sessions.filter((s) => evalState(s) === "stale").length;
    return { total, needsFacts, needsStatsConf, evaluated, stale };
  }, [sessions]);

  function primaryActionFor(s: SessionRow): { label: string; onClick: () => void; disabled?: boolean } {
    const evFresh = evalState(s);
    if (s.status === "NEEDS_CONFIRMATION") return { label: "Confirm facts", onClick: () => openConfirm(s) };
    if (s.status === "CONFIRMED") return { label: "Run stats", onClick: () => runStats(s, false).then(refresh), disabled: actionBusy[s.id] === "stats" };
    if (s.status === "STATS_FAILED") return { label: "Retry stats", onClick: () => runStats(s, true).then(refresh), disabled: actionBusy[s.id] === "stats" };
    if (s.status === "STATS_NEEDS_CONFIRMATION") return { label: "Review stats", onClick: () => openStatsConfirm(s) };
    if (s.status === "STATS_READY") return { label: "Run evaluation", onClick: () => runEvaluate(s).then(refresh), disabled: actionBusy[s.id] === "evaluate" };
    if (s.status === "EVAL_FAILED") return { label: "Retry evaluation", onClick: () => runEvaluate(s).then(refresh), disabled: actionBusy[s.id] === "evaluate" };
    if (s.status === "STATS_RUNNING") return { label: "Stats running…", onClick: () => {}, disabled: true };
    if (s.status === "EVAL_RUNNING") return { label: "Evaluating…", onClick: () => {}, disabled: true };
    if (s.status === "AI_READY") {
      if (evFresh === "stale") return { label: "View (stale)", onClick: () => router.push(`/properties/${s.id}`) };
      return { label: "View details", onClick: () => router.push(`/properties/${s.id}`) };
    }
    return { label: "View details", onClick: () => router.push(`/properties/${s.id}`) };
  }

  function canRefreshAnalysis(s: SessionRow) {
    // Needs confirmed facts to run stats
    const conf = getOne(s.listing_facts_confirmed);
    return !!conf && s.status !== "STATS_RUNNING" && s.status !== "EVAL_RUNNING";
  }

  function canAutoConfirmFacts(s: SessionRow) {
    const raw = getOne(s.listing_facts_raw);
    if (!raw) return false;
    const okPrice = raw.price != null && Number(raw.price) > 0;
    const okBeds = raw.bedrooms != null && Number(raw.bedrooms) >= 0;
    const okType = !!raw.property_type;
    const okTenure = !!raw.tenure;
    const okPostcode = !!raw.postcode;
    return okPrice && okBeds && okType && okTenure && okPostcode;
  }

  function bulkCandidates(mode: BulkMode) {
    if (mode === "refreshStale") {
      return sessions.filter((s) => {
        const evFresh = evalState(s);
        const canEval = s.status === "STATS_READY" || s.status === "AI_READY" || s.status === "EVAL_FAILED";
        return canEval && (evFresh === "stale" || evFresh === "missing");
      });
    }

    // continue: attempt to (1) auto-confirm facts where possible, then (2) run stats, then (3) run evaluation.
    return sessions.filter((s) => {
      if (s.status === "STATS_NEEDS_CONFIRMATION") return false;
      if (s.status === "STATS_RUNNING" || s.status === "EVAL_RUNNING") return false;
      // If already evaluated and fresh, skip
      if (s.status === "AI_READY" && evalState(s) === "fresh") return false;
      if (s.status === "NEEDS_CONFIRMATION") return true;
      // Must have confirmed facts to do stats
      if ((s.status === "CONFIRMED" || s.status === "STATS_FAILED") && !getOne(s.listing_facts_confirmed)) return false;
      return ["CONFIRMED", "STATS_FAILED", "STATS_READY", "EVAL_FAILED", "AI_READY"].includes(s.status);
    });
  }

  function estimateBulk(mode: BulkMode, items: SessionRow[]) {
    let stats = 0;
    let evals = 0;
    let evalUpper = false;

    for (const s of items) {
      if (mode === "refreshStale") {
        evals += 1;
        continue;
      }

      if (s.status === "NEEDS_CONFIRMATION") {
        stats += 1;
        evals += 1;
        evalUpper = true;
      } else if (s.status === "CONFIRMED" || s.status === "STATS_FAILED") {
        stats += 1;
        evals += 1;
        evalUpper = true; // stats may end as NEEDS_CONFIRMATION
      } else if (s.status === "STATS_READY" || s.status === "EVAL_FAILED") {
        evals += 1;
      } else if (s.status === "AI_READY") {
        // only included if stale/missing
        evals += 1;
      }
    }

    return { stats, eval: evals, evalUpperBound: evalUpper };
  }

  async function openBulk(mode: BulkMode) {
    setBulkError("");
    const candidates = bulkCandidates(mode);
    const items = mode === "continue" ? candidates.filter((s) => s.status !== "NEEDS_CONFIRMATION" || canAutoConfirmFacts(s)) : candidates;
    const skipped =
      mode === "continue"
        ? candidates
            .filter((s) => s.status === "NEEDS_CONFIRMATION" && !canAutoConfirmFacts(s))
            .map((s) => ({ id: s.id, title: titleForSession(s), reason: "Facts missing required fields" }))
        : [];
    setBulkMode(mode);
    setBulkIds(items.map((s) => s.id));
    setBulkSkipped(skipped);
    setBulkEstimate(estimateBulk(mode, items));
    setBulkOpen(true);

    try {
      const token = await getToken();
      const res = await fetch("/api/account", { headers: { Authorization: `Bearer ${token}` } });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Failed to load account usage");
      setCounters(json.counters);
    } catch (e: any) {
      setCounters(null);
      setBulkError(e?.message || String(e));
    }
  }

  async function acceptAiFactsById(sessionId: string, signal?: AbortSignal) {
    const token = await getToken();
    const res = await fetch("/api/confirm/accept-ai", {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ property_session_id: sessionId }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json?.error || "Accept AI facts failed");
    return json as any;
  }

  async function runBulk() {
    if (bulkIds.length === 0 || bulkRunning) return;
    setBulkRunning(true);
    setBulkError("");
    abortRef.current = new AbortController();
    const signal = abortRef.current.signal;

    const byId = new Map(sessions.map((s) => [s.id, s] as const));
    const failures: { id: string; message: string }[] = [];

    try {
      for (let i = 0; i < bulkIds.length; i++) {
        if (signal.aborted) throw new Error("Cancelled");
        const id = bulkIds[i];
        const s = byId.get(id);
        if (!s) continue;
        setBulkProgress({ done: i, total: bulkIds.length, currentTitle: titleForSession(s), failures: [...failures] });

        try {
          if (bulkMode === "refreshStale") {
            await runEvaluate(s, signal);
            continue;
          }

          // continue
          if (s.status === "NEEDS_CONFIRMATION") {
            await acceptAiFactsById(id, signal);
            const st = await runStats(s, false, signal);
            if (st?.status === "STATS_NEEDS_CONFIRMATION") continue;
            await runEvaluate(s, signal);
            continue;
          }

          if (s.status === "CONFIRMED" || s.status === "STATS_FAILED") {
            const st = await runStats(s, false, signal);
            if (st?.status === "STATS_NEEDS_CONFIRMATION") continue;
            await runEvaluate(s, signal);
            continue;
          }

          if (s.status === "STATS_READY" || s.status === "EVAL_FAILED") {
            await runEvaluate(s, signal);
            continue;
          }

          if (s.status === "AI_READY") {
            await runEvaluate(s, signal);
            continue;
          }
        } catch (e: any) {
          failures.push({ id, message: e?.message || String(e) });
          setBulkProgress({ done: i, total: bulkIds.length, currentTitle: titleForSession(s), failures: [...failures] });
        }
      }
    } catch (e: any) {
      if (String(e?.message || e) !== "Cancelled") setBulkError(e?.message || String(e));
    } finally {
      setBulkProgress((p) => (p ? { ...p, done: p.total, failures } : null));
      setBulkRunning(false);
      abortRef.current = null;
      await refresh();

      // Auto-close the modal on success (prevents accidental re-run).
      if (!signal.aborted && failures.length === 0) {
        setStatus("Bulk run complete");
        setTimeout(() => closeBulk(), 650);
      }
    }
  }

  function closeBulk() {
    if (bulkRunning) return;
    setBulkOpen(false);
    setBulkIds([]);
    setBulkSkipped([]);
    setBulkProgress(null);
    setBulkError("");
  }

  function cancelBulk() {
    abortRef.current?.abort();
  }

  const remaining = useMemo(() => {
    if (!counters) return null;
    const statsRemaining = Math.max(0, Number(counters.stats_limit ?? 0) - Number(counters.stats_used ?? 0));
    const evalRemaining = Math.max(0, Number(counters.evaluate_limit ?? 0) - Number(counters.evaluate_used ?? 0));
    return { statsRemaining, evalRemaining };
  }, [counters]);

  function toggleCompare(id: string) {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 3) {
        setStatus("Compare: pick up to 3 properties.");
        return prev;
      }
      return [...prev, id];
    });
  }

  const compareRows = useMemo(() => {
    const map = new Map(sessions.map((s) => [s.id, s] as const));
    return compareIds.map((id) => map.get(id)).filter(Boolean) as SessionRow[];
  }, [compareIds, sessions]);

  return (
    <AppShell
      title="Properties"
      subtitle="Save Rightmove links, confirm facts, then generate stats + an AI evaluation."
      actions={
        <button
          onClick={refresh}
          disabled={loading}
          className="rounded-full border border-zinc-200 bg-white px-3 py-2 text-sm font-semibold text-zinc-900 hover:bg-zinc-50 disabled:opacity-50"
        >
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      }
    >

      {/* Add link */}
      <section className="rounded-3xl border border-zinc-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            className="w-full flex-1 rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-sm outline-none placeholder:text-zinc-400 focus:border-zinc-300"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="Paste a Rightmove URL…"
          />
          <button
            onClick={runExtract}
            disabled={!url.trim()}
            className="rounded-2xl bg-zinc-900 px-5 py-3 text-sm font-semibold text-white shadow-sm disabled:opacity-50 hover:bg-zinc-800"
          >
            Add & extract
          </button>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm text-zinc-600">
            {status ? status : (
              <>
                <span className="font-medium">{summary.total}</span> saved • {summary.needsFacts} need facts • {summary.needsStatsConf} need stats check • {summary.evaluated} evaluated • {summary.stale} stale
              </>
            )}
          </div>
          <div className="text-xs text-zinc-500">Limit: 100 saved listings</div>
        </div>
      </section>

      {/* Controls */}
      <section className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search postcode, address, or URL…"
            className="w-full rounded-2xl border border-zinc-200 bg-white px-4 py-2 text-sm outline-none placeholder:text-zinc-400 focus:border-zinc-300 sm:w-[360px]"
          />
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as any)}
            className="rounded-2xl border border-zinc-200 bg-white px-3 py-2 text-sm"
          >
            <option value="newest">Newest</option>
            <option value="score">Score (high → low)</option>
            <option value="commute">Commute (low → high)</option>
            <option value="price">Price (low → high)</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="rounded-2xl border border-zinc-200 bg-white px-3 py-2 text-sm"
          >
            <option value="all">All statuses</option>
            <option value="needs_facts">Needs facts</option>
            <option value="needs_stats">Needs stats</option>
            <option value="needs_eval">Needs evaluation</option>
            <option value="evaluated">Evaluated</option>
            <option value="failed">Failed</option>
          </select>

          <select
            value={evalFilter}
            onChange={(e) => setEvalFilter(e.target.value as any)}
            className="rounded-2xl border border-zinc-200 bg-white px-3 py-2 text-sm"
            title="Evaluation freshness"
          >
            <option value="all">All evals</option>
            <option value="missing">Missing</option>
            <option value="stale">Stale</option>
            <option value="fresh">Fresh</option>
          </select>

          <div className="flex items-center rounded-2xl border p-1 text-sm">
            <button
              onClick={() => setViewMode("cards")}
              className={`rounded-xl px-3 py-1.5 ${viewMode === "cards" ? "bg-zinc-900 text-white" : "hover:bg-zinc-50"}`}
            >
              Cards
            </button>
            <button
              onClick={() => setViewMode("table")}
              className={`rounded-xl px-3 py-1.5 ${viewMode === "table" ? "bg-zinc-900 text-white" : "hover:bg-zinc-50"}`}
            >
              Evaluation table
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => openBulk("refreshStale")}
            className="rounded-2xl border border-zinc-200 bg-white px-4 py-2 text-sm font-semibold text-zinc-900 hover:bg-zinc-50"
            title="Runs evaluation for stale or missing evaluations (stats already ready)."
          >
            Refresh stale evals
          </button>
          <button
            onClick={() => openBulk("continue")}
            className="rounded-2xl bg-zinc-900 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-zinc-800"
            title="Attempts to auto-confirm facts where possible, then runs stats + evaluation. Skips items that still need manual edits."
          >
            Run stats + eval (bulk)
          </button>
        </div>
      </section>

      {/* Content */}
      {viewMode === "table" ? (
        <section className="mt-4 overflow-hidden rounded-3xl border bg-white shadow-sm">
          <div className="overflow-auto">
            <table className="min-w-[980px] w-full text-left text-sm">
              <thead className="bg-neutral-50 text-xs text-neutral-600">
                <tr>
                  <th className="px-4 py-3">Property</th>
                  <th className="px-4 py-3">Score</th>
                  <th className="px-4 py-3">Price</th>
                  <th className="px-4 py-3">Beds</th>
                  <th className="px-4 py-3">Commute</th>
                  <th className="px-4 py-3">Station</th>
                  <th className="px-4 py-3">Safety</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((s) => {
                  const conf = getOne(s.listing_facts_confirmed);
                  const raw = getOne(s.listing_facts_raw);
                  const statsC = getOne(s.listing_stats_confirmed);
                  const statsR = getOne(s.listing_stats_raw);
                  const ev = getOne(s.listing_evaluation_raw) as any;

                  const score = ev?.overall_score != null ? Number(ev.overall_score).toFixed(1) : "—";
                  const title = titleForSession(s);
                  const price = conf?.price ?? raw?.price ?? null;
                  const beds = conf?.bedrooms ?? raw?.bedrooms ?? null;
                  const commute = statsC?.commute_total_minutes ?? statsR?.commute_total_minutes ?? null;
                  const station = statsC?.nearest_station_distance_m ?? statsR?.nearest_station_distance_m ?? null;
                  const safety = statsC?.safety_score ?? statsR?.safety_score ?? null;

                  return (
                    <tr key={s.id} className="border-t hover:bg-neutral-50">
                      <td className="px-4 py-3">
                        <div className="max-w-[360px]">
                          <button onClick={() => router.push(`/properties/${s.id}`)} className="truncate font-medium hover:underline">
                            {title}
                          </button>
                          <div
                            className="mt-1 text-xs text-neutral-500"
                            style={{
                              display: "-webkit-box",
                              WebkitLineClamp: 1,
                              WebkitBoxOrient: "vertical",
                              overflow: "hidden",
                            }}
                          >
                            {ev?.executive_summary ? String(ev.executive_summary) : ""}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-semibold">{score}</td>
                      <td className="px-4 py-3">{fmtMoney(price)}</td>
                      <td className="px-4 py-3">{beds ?? "—"}</td>
                      <td className="px-4 py-3">{commute != null ? `${commute}m` : "—"}</td>
                      <td className="px-4 py-3">{fmtMeters(station)}</td>
                      <td className="px-4 py-3">{safety != null ? `${safety}/10` : "—"}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs ${statusBadgeColor(s.status)}`}>{niceStatus(s.status)}</span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <a href={s.rightmove_url} target="_blank" rel="noreferrer" className="text-xs text-blue-600 hover:underline">
                          Rightmove
                        </a>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 ? (
                  <tr>
                    <td className="px-4 py-8 text-sm text-neutral-600" colSpan={9}>
                      No properties match your search.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <section className="mt-4 grid gap-4">
          {filtered.map((s) => {
            const conf = getOne(s.listing_facts_confirmed);
            const raw = getOne(s.listing_facts_raw);
            const statsC = getOne(s.listing_stats_confirmed);
            const statsR = getOne(s.listing_stats_raw);
            const ev = getOne(s.listing_evaluation_raw) as any;

            const thumb = (statsR as any)?.optional_source?.thumbnail_url?.[0] ?? null;
            const compareSelected = compareIds.includes(s.id);

            const title = titleForSession(s);
            const evFresh = evalState(s);
            const score = ev?.overall_score != null ? Number(ev.overall_score).toFixed(1) : "—";
            const rank = ev?.rank_score != null ? `Rank ${Math.round(Number(ev.rank_score))}/100` : "";

            const commute = statsC?.commute_total_minutes ?? statsR?.commute_total_minutes ?? null;
            const station = statsC?.nearest_station_distance_m ?? statsR?.nearest_station_distance_m ?? null;
            const safety = statsC?.safety_score ?? statsR?.safety_score ?? null;
            const price = conf?.price ?? raw?.price ?? null;
            const beds = conf?.bedrooms ?? raw?.bedrooms ?? null;
            const baths = conf?.bathrooms ?? raw?.bathrooms ?? null;

            const busyWhat = actionBusy[s.id];
            const primary = primaryActionFor(s);

            return (
              <div key={s.id} className="rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm">
                <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                  <div className="flex min-w-0 gap-4">
                    <div className="relative size-24 shrink-0 overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-100">
                      {thumb ? (
                        // Using <img> (not next/image) to avoid remote domain config.
                        // Single image only (per product guidance).
                        <img src={thumb} alt="Listing thumbnail" className="h-full w-full object-cover" loading="lazy" />
                      ) : (
                        <div className="grid h-full w-full place-items-center text-xs font-semibold text-zinc-500">No photo</div>
                      )}
                      <div className="absolute left-2 top-2 rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-semibold text-zinc-800 backdrop-blur">
                        {ev?.overall_score != null ? Number(ev.overall_score).toFixed(1) : "—"}
                      </div>
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          onClick={() => router.push(`/properties/${s.id}`)}
                          className="max-w-[760px] truncate text-lg font-black tracking-tight hover:underline"
                          title={title}
                        >
                          {title}
                        </button>
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs ${statusBadgeColor(s.status)}`}
                        >
                          {niceStatus(s.status)}
                        </span>
                        {evFresh === "stale" ? (
                          <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs text-amber-900">
                            Stale
                          </span>
                        ) : null}
                      </div>

                      <div className="mt-1 flex flex-wrap gap-2 text-xs text-zinc-500">
                        <span>Added {new Date(s.created_at).toLocaleDateString()}</span>
                        {ev?.evaluated_at ? <span>• Evaluated {new Date(ev.evaluated_at).toLocaleDateString()}</span> : null}
                      </div>

                      <div className="mt-3 flex flex-wrap gap-2">
                        <Pill label="Commute" value={commute != null ? `${commute}m` : "—"} />
                        <Pill label="Price" value={fmtMoney(price)} />
                        <Pill label="Beds" value={beds != null ? String(beds) : "—"} />
                        <Pill label="Safety" value={safety != null ? `${safety}/10` : "—"} />
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 md:justify-end">
                    <button
                      onClick={() => toggleCompare(s.id)}
                      className={`rounded-full border px-3 py-2 text-sm font-semibold ${
                        compareSelected
                          ? "border-zinc-900 bg-zinc-900 text-white"
                          : "border-zinc-200 bg-white text-zinc-900 hover:bg-zinc-50"
                      }`}
                      title="Pick up to 3 properties to compare"
                    >
                      {compareSelected ? "Selected" : "Compare"}
                    </button>
                    <a
                      href={s.rightmove_url}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-full border border-zinc-200 bg-white px-3 py-2 text-sm font-semibold text-zinc-900 hover:bg-zinc-50"
                    >
                      Rightmove
                    </a>
                    <button
                      onClick={() => refreshAnalysis(s).then(refresh)}
                      disabled={!canRefreshAnalysis(s) || busyWhat === "stats" || busyWhat === "evaluate"}
                      className="rounded-full bg-zinc-900 px-3 py-2 text-sm font-semibold text-white shadow-sm disabled:opacity-50 hover:bg-zinc-800"
                      title={!canRefreshAnalysis(s) ? "Confirm facts first" : "Re-run stats + evaluation"}
                    >
                      {busyWhat ? "Working…" : "Refresh"}
                    </button>
                  </div>
                </div>

                {/* Executive summary snippet */}
                <div className="mt-4 rounded-2xl border border-zinc-200 bg-white p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-xs font-semibold text-zinc-500">Executive summary</div>
                    <button
                      onClick={() => router.push(`/properties/${s.id}`)}
                      className="text-xs text-blue-600 hover:underline"
                    >
                      Open details
                    </button>
                  </div>
                  <div
                    className="mt-2 whitespace-pre-wrap text-sm leading-6 text-zinc-900"
                    style={{
                      display: "-webkit-box",
                      WebkitLineClamp: 3,
                      WebkitBoxOrient: "vertical",
                      overflow: "hidden",
                    }}
                  >
                    {ev?.executive_summary ? String(ev.executive_summary) : "No summary yet. Complete the steps to generate it."}
                  </div>
                </div>

                {/* Actions */}
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <button
                    onClick={primary.onClick}
                    disabled={!!primary.disabled}
                    className="rounded-2xl bg-zinc-900 px-4 py-2 text-sm font-semibold text-white shadow-sm disabled:opacity-50 hover:bg-zinc-800"
                  >
                    {primary.label}
                  </button>

                  {/* Overflow */}
                  <details className="relative">
                    <summary className="cursor-pointer list-none rounded-2xl border border-zinc-200 bg-white px-4 py-2 text-sm font-semibold text-zinc-900 hover:bg-zinc-50">More</summary>
                    <div className="absolute right-0 z-20 mt-2 w-[260px] overflow-hidden rounded-2xl border bg-white shadow-lg">
                      <button
                        onClick={() => router.push(`/properties/${s.id}`)}
                        className="block w-full px-4 py-3 text-left text-sm hover:bg-neutral-50"
                      >
                        View details
                      </button>
                      <button
                        onClick={() => runReExtract(s)}
                        className="block w-full px-4 py-3 text-left text-sm hover:bg-neutral-50"
                        disabled={busyWhat === "extract"}
                      >
                        {busyWhat === "extract" ? "Re-extracting…" : "Re-extract"}
                      </button>
                      <button
                        onClick={() => runStats(s, true).then(refresh)}
                        className="block w-full px-4 py-3 text-left text-sm hover:bg-neutral-50 disabled:opacity-50"
                        disabled={!getOne(s.listing_facts_confirmed) || busyWhat === "stats"}
                        title={!getOne(s.listing_facts_confirmed) ? "Confirm facts first" : ""}
                      >
                        {busyWhat === "stats" ? "Re-statting…" : "Re-stat (force)"}
                      </button>
                      <button
                        onClick={() => openStatsConfirm(s)}
                        className="block w-full px-4 py-3 text-left text-sm hover:bg-neutral-50 disabled:opacity-50"
                        disabled={!getOne(s.listing_stats_raw)}
                        title={!getOne(s.listing_stats_raw) ? "Run stats first" : "Review or edit confirmed stats"}
                      >
                        Review stats
                      </button>
                      <button
                        onClick={() => runEvaluate(s).then(refresh)}
                        className="block w-full px-4 py-3 text-left text-sm hover:bg-neutral-50 disabled:opacity-50"
                        disabled={!(["STATS_READY", "AI_READY", "EVAL_FAILED"].includes(s.status)) || busyWhat === "evaluate"}
                        title={!(["STATS_READY", "AI_READY", "EVAL_FAILED"].includes(s.status)) ? "Stats must be ready" : ""}
                      >
                        {busyWhat === "evaluate" ? "Re-evaluating…" : "Re-evaluate"}
                      </button>
                      <div className="border-t" />
                      <button
                        onClick={() => fullRefresh(s).then(refresh)}
                        className="block w-full px-4 py-3 text-left text-sm hover:bg-neutral-50"
                      >
                        Full refresh (extract + analysis)
                      </button>
                    </div>
                  </details>
                  {s.status === "NEEDS_CONFIRMATION" ? (
                    <button onClick={() => openConfirm(s)} className="rounded-2xl border px-4 py-2 text-sm hover:bg-neutral-50">
                      Edit facts
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}

          {filtered.length === 0 ? (
            <div className="rounded-3xl border bg-white p-6 text-sm text-neutral-600">No properties yet. Add a link above.</div>
          ) : null}
        </section>
      )}

      {/* Compare tray */}
      {compareIds.length ? (
        <div className="fixed inset-x-0 bottom-4 z-40 px-4">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 rounded-3xl border border-zinc-200 bg-white/85 p-3 shadow-lg backdrop-blur">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-semibold text-zinc-600">Compare</span>
              {compareRows.map((s) => (
                <button
                  key={s.id}
                  onClick={() => toggleCompare(s.id)}
                  className="rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-semibold text-zinc-900 hover:bg-zinc-100"
                  title="Remove"
                >
                  {titleForSession(s)}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setCompareIds([])}
                className="rounded-full border border-zinc-200 bg-white px-3 py-2 text-sm font-semibold text-zinc-900 hover:bg-zinc-50"
              >
                Clear
              </button>
              <button
                onClick={() => setCompareOpen(true)}
                className="rounded-full bg-zinc-900 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-zinc-800"
              >
                Compare ({compareIds.length})
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {compareOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setCompareOpen(false)}>
          <div className="w-full max-w-5xl rounded-3xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-lg font-black tracking-tight">Quick compare</div>
                <div className="mt-1 text-sm text-zinc-600">Client-side snapshot (fast). Use details for full reasoning.</div>
              </div>
              <button
                onClick={() => setCompareOpen(false)}
                className="rounded-full border border-zinc-200 bg-white px-3 py-2 text-sm font-semibold text-zinc-900 hover:bg-zinc-50"
              >
                Close
              </button>
            </div>

            <div className="mt-4 overflow-auto rounded-2xl border border-zinc-200">
              <table className="min-w-[900px] w-full text-left text-sm">
                <thead className="bg-zinc-50 text-xs text-zinc-600">
                  <tr>
                    <th className="px-4 py-3">Property</th>
                    <th className="px-4 py-3">Score</th>
                    <th className="px-4 py-3">Price</th>
                    <th className="px-4 py-3">Beds</th>
                    <th className="px-4 py-3">Commute</th>
                    <th className="px-4 py-3">Safety</th>
                    <th className="px-4 py-3">Tenure</th>
                    <th className="px-4 py-3"></th>
                  </tr>
                </thead>
                <tbody>
                  {compareRows.map((s) => {
                    const conf = getOne(s.listing_facts_confirmed);
                    const raw = getOne(s.listing_facts_raw);
                    const stats = getOne(s.listing_stats_confirmed) || getOne(s.listing_stats_raw);
                    const ev = getOne(s.listing_evaluation_raw) as any;
                    return (
                      <tr key={s.id} className="border-t">
                        <td className="px-4 py-3">
                          <button onClick={() => router.push(`/properties/${s.id}`)} className="font-semibold hover:underline">
                            {titleForSession(s)}
                          </button>
                          <div className="mt-1 text-xs text-zinc-500">{niceStatus(s.status)}</div>
                        </td>
                        <td className="px-4 py-3 font-semibold">
                          {ev?.overall_score != null ? Number(ev.overall_score).toFixed(1) : "—"}
                        </td>
                        <td className="px-4 py-3">{fmtMoney(conf?.price ?? raw?.price ?? null)}</td>
                        <td className="px-4 py-3">{conf?.bedrooms ?? raw?.bedrooms ?? "—"}</td>
                        <td className="px-4 py-3">{stats?.commute_total_minutes != null ? `${stats.commute_total_minutes}m` : "—"}</td>
                        <td className="px-4 py-3">{stats?.safety_score != null ? `${stats.safety_score}/10` : "—"}</td>
                        <td className="px-4 py-3">{conf?.tenure ?? raw?.tenure ?? "—"}</td>
                        <td className="px-4 py-3 text-right">
                          <a
                            className="text-xs font-semibold text-blue-600 hover:underline"
                            href={s.rightmove_url}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Rightmove
                          </a>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {/* Bulk modal */}
      {bulkOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={closeBulk}
        >
          <div
            className="w-full max-w-xl rounded-3xl bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-lg font-semibold">
                  {bulkMode === "continue"
                    ? "Run stats + evaluation (bulk)"
                    : bulkMode === "refreshStale"
                      ? "Refresh stale/missing evaluations"
                      : "Bulk"}
                </div>
                <div className="mt-1 text-sm text-neutral-600">
                  {bulkIds.length} selected
                  {bulkMode === "continue" && bulkSkipped.length ? (
                    <span className="text-neutral-500"> • {bulkSkipped.length} skipped (needs manual facts)</span>
                  ) : null}
                </div>
              </div>
              <button
                onClick={closeBulk}
                disabled={bulkRunning}
                className="rounded-full border px-3 py-2 text-sm hover:bg-neutral-50 disabled:opacity-50"
              >
                Close
              </button>
            </div>

            <div className="mt-4 rounded-2xl border bg-neutral-50 p-4 text-sm">
              <div className="font-medium">
                Estimated credits
              </div>
              <div className="mt-2 grid grid-cols-2 gap-3">
                <div className="rounded-2xl bg-white p-3">
                  <div className="text-xs text-neutral-500">Stats</div>
                  <div className="mt-1 text-base font-semibold">{bulkEstimate.stats}</div>
                </div>
                <div className="rounded-2xl bg-white p-3">
                  <div className="text-xs text-neutral-500">Evaluation</div>
                  <div className="mt-1 text-base font-semibold">
                    {bulkEstimate.eval}
                    {bulkEstimate.evalUpperBound ? <span className="ml-1 text-xs text-neutral-500">(up to)</span> : null}
                  </div>
                </div>
              </div>
              {remaining ? (
                <div className="mt-3 text-xs text-neutral-600">
                  Remaining: <span className="font-medium">{remaining.statsRemaining}</span> stats • <span className="font-medium">{remaining.evalRemaining}</span> eval
                </div>
              ) : null}
              {bulkError ? <div className="mt-3 text-sm text-red-600">{bulkError}</div> : null}
            </div>

            {bulkMode === "continue" && bulkSkipped.length ? (
              <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <div className="font-semibold">Skipped listings</div>
                <div className="mt-1 text-amber-800">
                  These listings are missing required facts (e.g. postcode/tenure/price) and need manual edits.
                </div>
                <details className="mt-2">
                  <summary className="cursor-pointer text-sm font-semibold">Show skipped</summary>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
                    {bulkSkipped.slice(0, 12).map((x) => (
                      <li key={x.id}>
                        {x.title} — {x.reason}
                      </li>
                    ))}
                  </ul>
                </details>
              </div>
            ) : null}

            {bulkProgress ? (
              <div className="mt-4 rounded-2xl border p-4">
                <div className="text-sm font-medium">Progress</div>
                <div className="mt-2 text-sm text-neutral-600">
                  {bulkProgress.done}/{bulkProgress.total} • {bulkProgress.currentTitle}
                </div>
                {bulkProgress.failures.length ? (
                  <details className="mt-3">
                    <summary className="cursor-pointer text-sm text-red-700">{bulkProgress.failures.length} failures</summary>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-red-700">
                      {bulkProgress.failures.slice(0, 12).map((f, i) => (
                        <li key={i}>{f.message}</li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </div>
            ) : null}

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
              {bulkRunning ? (
                <button onClick={cancelBulk} className="rounded-2xl border px-4 py-2 text-sm hover:bg-neutral-50">
                  Cancel
                </button>
              ) : (
                <button onClick={closeBulk} className="rounded-2xl border px-4 py-2 text-sm hover:bg-neutral-50">
                  Not now
                </button>
              )}
              <button
                onClick={runBulk}
                disabled={bulkIds.length === 0 || bulkRunning}
                className="rounded-2xl bg-black px-5 py-2 text-sm text-white disabled:opacity-50"
              >
                {bulkRunning
                  ? "Running…"
                  : "Confirm & run"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Confirm facts modal */}
      {confirmOpen && confirmSession && confirmFacts ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setConfirmOpen(false)}>
          <div className="w-full max-w-2xl rounded-3xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-lg font-semibold">Confirm listing facts</div>
                <div className="mt-1 text-sm text-neutral-600">{titleForSession(confirmSession)}</div>
              </div>
              <button className="rounded-full border px-3 py-2 text-sm hover:bg-neutral-50" onClick={() => setConfirmOpen(false)}>
                Close
              </button>
            </div>

            {confirmErr ? <div className="mt-3 rounded-2xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{confirmErr}</div> : null}

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-sm">
                <div className="text-xs text-neutral-500">Price (£)</div>
                <input
                  value={confirmFacts.price ?? ""}
                  onChange={(e) => setConfirmFacts((p) => ({ ...(p as Facts), price: e.target.value ? Number(e.target.value) : null }))}
                  className="mt-1 w-full rounded-2xl border px-3 py-2"
                  type="number"
                />
              </label>
              <label className="text-sm">
                <div className="text-xs text-neutral-500">Bedrooms</div>
                <input
                  value={confirmFacts.bedrooms ?? ""}
                  onChange={(e) => setConfirmFacts((p) => ({ ...(p as Facts), bedrooms: e.target.value ? Number(e.target.value) : null }))}
                  className="mt-1 w-full rounded-2xl border px-3 py-2"
                  type="number"
                />
              </label>
              <label className="text-sm">
                <div className="text-xs text-neutral-500">Bathrooms</div>
                <input
                  value={confirmFacts.bathrooms ?? ""}
                  onChange={(e) => setConfirmFacts((p) => ({ ...(p as Facts), bathrooms: e.target.value ? Number(e.target.value) : null }))}
                  className="mt-1 w-full rounded-2xl border px-3 py-2"
                  type="number"
                />
              </label>
              <label className="text-sm">
                <div className="text-xs text-neutral-500">Property type</div>
                <input
                  value={confirmFacts.property_type ?? ""}
                  onChange={(e) => setConfirmFacts((p) => ({ ...(p as Facts), property_type: e.target.value }))}
                  className="mt-1 w-full rounded-2xl border px-3 py-2"
                />
              </label>
              <label className="text-sm">
                <div className="text-xs text-neutral-500">Tenure</div>
                <input
                  value={confirmFacts.tenure ?? ""}
                  onChange={(e) => setConfirmFacts((p) => ({ ...(p as Facts), tenure: e.target.value }))}
                  className="mt-1 w-full rounded-2xl border px-3 py-2"
                />
              </label>
              <label className="text-sm">
                <div className="text-xs text-neutral-500">Lease years remaining</div>
                <input
                  value={confirmFacts.lease_years_remaining ?? ""}
                  onChange={(e) => setConfirmFacts((p) => ({ ...(p as Facts), lease_years_remaining: e.target.value ? Number(e.target.value) : null }))}
                  className="mt-1 w-full rounded-2xl border px-3 py-2"
                  type="number"
                />
              </label>
              <label className="text-sm sm:col-span-2">
                <div className="text-xs text-neutral-500">Postcode</div>
                <input
                  value={confirmFacts.postcode ?? ""}
                  onChange={(e) => setConfirmFacts((p) => ({ ...(p as Facts), postcode: e.target.value }))}
                  className="mt-1 w-full rounded-2xl border px-3 py-2"
                />
              </label>
              <label className="text-sm sm:col-span-2">
                <div className="text-xs text-neutral-500">Address</div>
                <input
                  value={confirmFacts.address ?? ""}
                  onChange={(e) => setConfirmFacts((p) => ({ ...(p as Facts), address: e.target.value }))}
                  className="mt-1 w-full rounded-2xl border px-3 py-2"
                />
              </label>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button className="rounded-2xl border px-4 py-2 text-sm hover:bg-neutral-50" onClick={() => setConfirmOpen(false)}>
                Cancel
              </button>
              <button className="rounded-2xl bg-black px-5 py-2 text-sm text-white" onClick={submitConfirm}>
                Save & continue
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Stats confirm modal */}
      {statsConfirmOpen && statsConfirmSession && statsDraft ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setStatsConfirmOpen(false)}>
          <div className="w-full max-w-2xl rounded-3xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-lg font-semibold">Review & confirm stats</div>
                <div className="mt-1 text-sm text-neutral-600">{titleForSession(statsConfirmSession)}</div>
              </div>
              <button className="rounded-full border px-3 py-2 text-sm hover:bg-neutral-50" onClick={() => setStatsConfirmOpen(false)}>
                Close
              </button>
            </div>

            {statsConfirmErr ? <div className="mt-3 rounded-2xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{statsConfirmErr}</div> : null}

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-sm">
                <div className="text-xs text-neutral-500">Commute total (min)</div>
                <input
                  value={statsDraft.commute_total_minutes ?? ""}
                  onChange={(e) => setStatsDraft((p) => ({ ...(p as any), commute_total_minutes: e.target.value ? Number(e.target.value) : null }))}
                  className="mt-1 w-full rounded-2xl border px-3 py-2"
                  type="number"
                />
              </label>
              <label className="text-sm">
                <div className="text-xs text-neutral-500">Walk minutes</div>
                <input
                  value={statsDraft.commute_walk_minutes ?? ""}
                  onChange={(e) => setStatsDraft((p) => ({ ...(p as any), commute_walk_minutes: e.target.value ? Number(e.target.value) : null }))}
                  className="mt-1 w-full rounded-2xl border px-3 py-2"
                  type="number"
                />
              </label>
              <label className="text-sm">
                <div className="text-xs text-neutral-500">Commute mode</div>
                <input
                  value={statsDraft.commute_mode ?? ""}
                  onChange={(e) => setStatsDraft((p) => ({ ...(p as any), commute_mode: e.target.value }))}
                  className="mt-1 w-full rounded-2xl border px-3 py-2"
                />
              </label>
              <label className="text-sm">
                <div className="text-xs text-neutral-500">Safety score (0–10)</div>
                <input
                  value={statsDraft.safety_score ?? ""}
                  onChange={(e) => setStatsDraft((p) => ({ ...(p as any), safety_score: e.target.value ? Number(e.target.value) : null }))}
                  className="mt-1 w-full rounded-2xl border px-3 py-2"
                  type="number"
                />
              </label>
              <label className="text-sm sm:col-span-2">
                <div className="text-xs text-neutral-500">Nearest station</div>
                <div className="mt-1 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    value={statsDraft.nearest_station_name ?? ""}
                    onChange={(e) => setStatsDraft((p) => ({ ...(p as any), nearest_station_name: e.target.value }))}
                    className="w-full rounded-2xl border px-3 py-2"
                    placeholder="Name"
                  />
                  <input
                    value={statsDraft.nearest_station_distance_m ?? ""}
                    onChange={(e) => setStatsDraft((p) => ({ ...(p as any), nearest_station_distance_m: e.target.value ? Number(e.target.value) : null }))}
                    className="w-full rounded-2xl border px-3 py-2"
                    placeholder="Distance (m)"
                    type="number"
                  />
                </div>
              </label>
              <label className="text-sm sm:col-span-2">
                <div className="text-xs text-neutral-500">Supermarket</div>
                <div className="mt-1 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    value={statsDraft.supermarket_name ?? ""}
                    onChange={(e) => setStatsDraft((p) => ({ ...(p as any), supermarket_name: e.target.value }))}
                    className="w-full rounded-2xl border px-3 py-2"
                    placeholder="Name"
                  />
                  <input
                    value={statsDraft.supermarket_distance_m ?? ""}
                    onChange={(e) => setStatsDraft((p) => ({ ...(p as any), supermarket_distance_m: e.target.value ? Number(e.target.value) : null }))}
                    className="w-full rounded-2xl border px-3 py-2"
                    placeholder="Distance (m)"
                    type="number"
                  />
                </div>
              </label>
              <label className="text-sm sm:col-span-2">
                <div className="text-xs text-neutral-500">Green space</div>
                <div className="mt-1 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    value={statsDraft.green_space_name ?? ""}
                    onChange={(e) => setStatsDraft((p) => ({ ...(p as any), green_space_name: e.target.value }))}
                    className="w-full rounded-2xl border px-3 py-2"
                    placeholder="Name"
                  />
                  <input
                    value={statsDraft.green_space_distance_m ?? ""}
                    onChange={(e) => setStatsDraft((p) => ({ ...(p as any), green_space_distance_m: e.target.value ? Number(e.target.value) : null }))}
                    className="w-full rounded-2xl border px-3 py-2"
                    placeholder="Distance (m)"
                    type="number"
                  />
                </div>
              </label>
              <label className="text-sm sm:col-span-2">
                <div className="text-xs text-neutral-500">Notes</div>
                <textarea
                  value={(statsDraft as any).notes ?? ""}
                  onChange={(e) => setStatsDraft((p) => ({ ...(p as any), notes: e.target.value }))}
                  className="mt-1 w-full rounded-2xl border px-3 py-2"
                  rows={3}
                />
              </label>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button className="rounded-2xl border px-4 py-2 text-sm hover:bg-neutral-50" onClick={() => setStatsConfirmOpen(false)}>
                Cancel
              </button>
              <button className="rounded-2xl bg-black px-5 py-2 text-sm text-white" onClick={submitStatsConfirm}>
                Save stats
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
