export type LifecycleStage =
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

export type Facts = {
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

export type StatsRaw = {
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
  gym_distance_m?: number | null;
  gym_name?: string | null;
  school_distance_m?: number | null;
  school_name?: string | null;
  religious_building_distance_m?: number | null;
  religious_building_name?: string | null;
  green_space_distance_m: number | null;
  green_space_name: string | null;
  safety_score: number | null;
  cleanliness_score: number | null;
  transport_convenience_score: number | null;
  service_charge_estimate_annual?: number | null;
  ground_rent_estimate_annual?: number | null;
  running_costs_confidence?: string | null;
  running_costs_notes?: string | null;
  required_confidence: Record<string, string> | null;
  required_source: Record<string, string[]> | null;
  optional_confidence: Record<string, string> | null;
  optional_source: Record<string, string[]> | null;
};

export type StatsConfirmed = {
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

export type EvaluationRaw = {
  rank_score: number | null;
  overall_score: number | null;
  executive_summary: string | null;
  estate_agent_snippet?: string | null;
  per_preference?: Record<string, any> | null;
  warnings?: string[] | null;
  assumptions?: string[] | null;
  model_info?: any;
  evaluated_at: string | null;
};

export type SessionRow = {
  id: string;
  created_at: string;
  last_extracted_at: string | null;
  rightmove_url: string;
  rightmove_listing_id: string | null;
  status: LifecycleStage;
  listing_facts_raw: Facts | Facts[] | null;
  listing_facts_confirmed:
    | (Facts & { confirmed_at: string })
    | (Facts & { confirmed_at: string })[]
    | null;
  listing_stats_raw: StatsRaw | StatsRaw[] | null;
  listing_stats_confirmed: StatsConfirmed | StatsConfirmed[] | null;
  listing_evaluation_raw: EvaluationRaw | EvaluationRaw[] | null;
};

export function getOne<T>(v: T | T[] | null | undefined): T | null {
  if (!v) return null;
  return Array.isArray(v) ? (v[0] ?? null) : v;
}

export function titleForSession(s: SessionRow) {
  const conf = getOne(s.listing_facts_confirmed);
  const raw = getOne(s.listing_facts_raw);
  const postcode = conf?.postcode ?? raw?.postcode ?? null;
  const addr = conf?.address ?? raw?.address ?? null;
  if (postcode && addr) return `${postcode} — ${addr}`;
  if (postcode) return postcode;
  return "Listing";
}

export function evalState(s: SessionRow): "missing" | "fresh" | "stale" {
  const statsC = getOne(s.listing_stats_confirmed);
  const evalR = getOne(s.listing_evaluation_raw);
  if (!evalR?.evaluated_at) return "missing";
  const tEval = new Date(evalR.evaluated_at).getTime();
  const tStats = statsC?.confirmed_at
    ? new Date(statsC.confirmed_at).getTime()
    : null;
  if (tStats !== null && tEval < tStats) return "stale";
  return "fresh";
}

export function statusToSteps(status: LifecycleStage) {
  // Four user-facing steps: Extract → Confirm → Stats → Evaluate
  // We treat any post-extract status as Extract complete.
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

export function nextPrimaryAction(status: LifecycleStage) {
  if (status === "NEEDS_CONFIRMATION") return { key: "confirm", label: "Confirm facts" } as const;
  if (status === "CONFIRMED" || status === "STATS_FAILED") return { key: "stats", label: "Run stats" } as const;
  if (status === "STATS_NEEDS_CONFIRMATION") return { key: "review_stats", label: "Review stats" } as const;
  if (status === "STATS_READY" || status === "EVAL_FAILED") return { key: "evaluate", label: "Run evaluation" } as const;
  if (status === "AI_READY" || status === "VIDEO_READY") return { key: "view", label: "View report" } as const;
  if (status === "STATS_RUNNING") return { key: "none", label: "Stats running" } as const;
  if (status === "EVAL_RUNNING") return { key: "none", label: "Evaluating" } as const;
  return { key: "none", label: status } as const;
}
