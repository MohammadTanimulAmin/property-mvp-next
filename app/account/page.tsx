"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { AppShell } from "@/components/AppShell";

type BillingInfo = {
  plan: string;
  status: string;
  next_renewal: string | null;
  portal_url?: string | null;
};

type UsageCounters = {
  id: string;
  user_id: string;
  extract_used: number;
  extract_limit: number;
  stats_used: number;
  stats_limit: number;
  evaluate_used: number;
  evaluate_limit: number;
  video_used: number;
  video_limit: number;
  updated_at: string;
};

type PurchaseRow = {
  id: string;
  created_at: string;
  amount_pence: number;
  currency: string;
  provider: string | null;
  provider_ref: string | null;
  extract_credits: number;
  stats_credits: number;
  evaluate_credits: number;
  video_credits: number;
};

type LedgerRow = {
  id: string;
  created_at: string;
  direction: "debit" | "credit";
  action_type: string;
  delta: number;
  reason: string;
  note: string | null;
  related_session_id: string | null;
  related_purchase_id: string | null;
};

type AccountResponse = {
  billing: BillingInfo;
  counters: UsageCounters;
  purchases: PurchaseRow[];
  ledger: LedgerRow[];
};

function pct(used: number, limit: number) {
  if (!limit || limit <= 0) return 0;
  const p = Math.round((used / limit) * 100);
  return Math.max(0, Math.min(100, p));
}

function formatMoneyPence(amountPence: number, currency: string) {
  const amount = amountPence / 100;
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

export default function AccountPage() {
  const router = useRouter();
  const [data, setData] = useState<AccountResponse | null>(null);
  const [status, setStatus] = useState("Loading…");
  const [showAllLedger, setShowAllLedger] = useState(false);

  async function getToken() {
    // supabaseBrowser is a client instance (not a factory function)
    const { data } = await supabaseBrowser.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error("Not signed in");
    return token;
  }

  async function load() {
    setStatus("Loading…");
    try {
      const token = await getToken();
      const res = await fetch("/api/account", { headers: { Authorization: `Bearer ${token}` } });
      const json = (await res.json()) as any;
      if (!res.ok) throw new Error(json?.error || "Failed to load account");
      setData(json);
      setStatus("OK");
    } catch (e: any) {
      setStatus(`Error: ${e?.message || String(e)}`);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const usageTiles = useMemo(() => {
    if (!data) return [];
    const c = data.counters;
    return [
      { key: "extract", label: "Extract", used: c.extract_used, limit: c.extract_limit },
      { key: "stats", label: "Stats", used: c.stats_used, limit: c.stats_limit },
      { key: "evaluate", label: "Evaluate", used: c.evaluate_used, limit: c.evaluate_limit },
      { key: "video", label: "Video", used: c.video_used, limit: c.video_limit },
    ] as const;
  }, [data]);

  const counters = data?.counters;
  const ledgerRows = data?.ledger ?? [];
  const purchaseRows = data?.purchases ?? [];
  const ledgerVisible = showAllLedger ? ledgerRows : ledgerRows.slice(0, 8);

  return (
    <AppShell
      title="Account"
      subtitle="Credits, usage and billing (Stripe-ready)"
      actions={
        <button
          onClick={load}
          className="hidden md:inline-flex rounded-full border border-zinc-200 bg-white px-4 py-2 text-sm font-semibold text-zinc-900 hover:bg-zinc-50"
        >
          Refresh
        </button>
      }
    >
      {!data ? (
        <div className="rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm">
          <div className="text-sm text-zinc-600">{status}</div>
        </div>
      ) : (
        <>
          {status.startsWith("Error") ? (
            <div className="mb-4 rounded-3xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{status}</div>
          ) : null}

          {/* Billing + primary actions */}
          <section className="rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div>
                <div className="text-lg font-black tracking-tight">Billing</div>
                <div className="mt-1 text-sm text-zinc-600">
                  Plan <span className="font-semibold text-zinc-900">{data.billing.plan}</span> • Status{" "}
                  <span className="font-semibold text-zinc-900">{data.billing.status}</span>
                  {data.billing.next_renewal ? (
                    <span className="text-zinc-500"> • Next renewal {new Date(data.billing.next_renewal).toLocaleDateString()}</span>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {data.billing.portal_url ? (
                  <a
                    href={data.billing.portal_url}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-full border border-zinc-200 bg-white px-4 py-2 text-sm font-semibold text-zinc-900 hover:bg-zinc-50"
                  >
                    Manage billing
                  </a>
                ) : (
                  <button
                    disabled
                    title="Coming soon"
                    className="rounded-full border border-zinc-200 bg-white px-4 py-2 text-sm font-semibold text-zinc-900 opacity-60"
                  >
                    Manage billing (soon)
                  </button>
                )}

                <button
                  disabled
                  title="Coming soon"
                  className="rounded-full bg-zinc-900 px-4 py-2 text-sm font-semibold text-white opacity-60"
                >
                  Buy credits (soon)
                </button>

                <button
                  onClick={() => router.push("/properties")}
                  className="rounded-full border border-zinc-200 bg-white px-4 py-2 text-sm font-semibold text-zinc-900 hover:bg-zinc-50"
                >
                  Back to properties
                </button>
              </div>
            </div>
          </section>

          {/* Credit usage */}
          <section className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {usageTiles.map((t) => (
              <div key={t.key} className="rounded-3xl border border-zinc-200 bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between gap-3">
                  <div className="text-sm font-extrabold tracking-tight">{t.label}</div>
                  <div className="text-xs font-semibold text-zinc-600">
                    {t.used}/{t.limit}
                  </div>
                </div>
                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-zinc-100">
                  <div className="h-full bg-zinc-900" style={{ width: `${pct(t.used, t.limit)}%` }} />
                </div>
                <div className="mt-2 text-xs text-zinc-600">{pct(t.used, t.limit)}% used</div>
              </div>
            ))}
          </section>

          {/* Usage ledger (compact) */}
          <section className="mt-4 rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-lg font-black tracking-tight">Usage ledger</div>
                <div className="mt-1 text-sm text-zinc-600">Most recent credits/debits.</div>
              </div>
              <button
                onClick={() => setShowAllLedger((v) => !v)}
                className="rounded-full border border-zinc-200 bg-white px-4 py-2 text-sm font-semibold text-zinc-900 hover:bg-zinc-50"
              >
                {showAllLedger ? "Show less" : "Show all"}
              </button>
            </div>

            {ledgerRows.length === 0 ? (
              <div className="mt-4 text-sm text-zinc-600">No ledger entries yet.</div>
            ) : (
              <div className="mt-4 overflow-hidden rounded-2xl border border-zinc-200">
                <table className="w-full text-left text-sm">
                  <thead className="bg-zinc-50 text-xs text-zinc-600">
                    <tr>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Action</th>
                      <th className="px-4 py-3">Delta</th>
                      <th className="px-4 py-3">Reason</th>
                      <th className="px-4 py-3">Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ledgerVisible.map((r) => (
                      <tr key={r.id} className="border-t">
                        <td className="px-4 py-3 text-xs text-zinc-600">{new Date(r.created_at).toLocaleString()}</td>
                        <td className="px-4 py-3 font-semibold text-zinc-900">{String(r.action_type).toUpperCase()}</td>
                        <td className="px-4 py-3">
                          <span className={r.direction === "credit" ? "font-semibold text-emerald-700" : "font-semibold text-zinc-900"}>
                            {r.delta > 0 ? `+${r.delta}` : `${r.delta}`}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-zinc-700">{r.reason}</td>
                        <td className="px-4 py-3 text-zinc-600">
                          {r.note
                            ? r.note
                            : r.related_session_id
                              ? `Session ${r.related_session_id}`
                              : r.related_purchase_id
                                ? `Purchase ${r.related_purchase_id}`
                                : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {counters ? (
              <div className="mt-3 text-xs text-zinc-500">Counters last updated: {new Date(counters.updated_at).toLocaleString()}</div>
            ) : null}
          </section>

          {/* Purchases */}
          <section className="mt-4 rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm">
            <div className="text-lg font-black tracking-tight">Purchase history</div>
            <div className="mt-1 text-sm text-zinc-600">Stripe/webhooks will write into this later.</div>

            {purchaseRows.length === 0 ? (
              <div className="mt-4 text-sm text-zinc-600">No purchases yet.</div>
            ) : (
              <div className="mt-4 overflow-hidden rounded-2xl border border-zinc-200">
                <table className="w-full text-left text-sm">
                  <thead className="bg-zinc-50 text-xs text-zinc-600">
                    <tr>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Amount</th>
                      <th className="px-4 py-3">Credits</th>
                      <th className="px-4 py-3">Provider</th>
                    </tr>
                  </thead>
                  <tbody>
                    {purchaseRows.map((p) => (
                      <tr key={p.id} className="border-t">
                        <td className="px-4 py-3 text-xs text-zinc-600">{new Date(p.created_at).toLocaleString()}</td>
                        <td className="px-4 py-3 font-semibold text-zinc-900">{formatMoneyPence(p.amount_pence, p.currency)}</td>
                        <td className="px-4 py-3 text-zinc-700">
                          +{p.extract_credits} extract • +{p.stats_credits} stats • +{p.evaluate_credits} eval • +{p.video_credits} video
                        </td>
                        <td className="px-4 py-3 text-zinc-600">
                          {p.provider ? p.provider : "—"}
                          {p.provider_ref ? ` • ${p.provider_ref}` : ""}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </AppShell>
  );
}
