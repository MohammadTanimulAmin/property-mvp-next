"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabaseBrowser";

export default function LandingPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    (async () => {
      const { data } = await supabaseBrowser.auth.getSession();
      if (data.session) router.replace("/properties");
      else setChecking(false);
    })();
  }, [router]);

  if (checking) return null;

  return (
    <div className="min-h-dvh bg-[radial-gradient(1000px_circle_at_20%_10%,rgba(59,130,246,0.18),transparent_55%),radial-gradient(900px_circle_at_80%_15%,rgba(16,185,129,0.18),transparent_55%),radial-gradient(900px_circle_at_60%_80%,rgba(168,85,247,0.12),transparent_55%),linear-gradient(to_bottom,#fff,#fafafa)]">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5">
        <div className="flex items-center gap-3">
          <div className="grid size-10 place-items-center rounded-2xl bg-gradient-to-br from-zinc-900 to-zinc-700 text-white shadow-sm">
            <span className="text-sm font-black tracking-tight">HF</span>
          </div>
          <div className="leading-tight">
            <div className="text-sm font-black tracking-tight">HomeFinder</div>
            <div className="text-[11px] text-zinc-600">Rank Rightmove listings using your preferences</div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/login"
            className="rounded-full border border-zinc-200 bg-white/70 px-4 py-2 text-sm font-semibold text-zinc-900 backdrop-blur hover:bg-white"
          >
            Login
          </Link>
          <Link
            href="/login"
            className="rounded-full bg-zinc-900 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-zinc-800"
          >
            Get started
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-16 pt-8">
        <section className="grid gap-10 md:grid-cols-2 md:items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white/70 px-3 py-1 text-xs font-semibold text-zinc-700 backdrop-blur">
              <span className="text-emerald-600">●</span>
              Private MVP • UK buyers
            </div>

            <h1 className="mt-4 text-4xl font-black tracking-tight md:text-5xl">
              Set preferences once.
              <span className="block bg-gradient-to-r from-blue-600 via-emerald-600 to-violet-600 bg-clip-text text-transparent">
                Get a ranked shortlist as you browse.
              </span>
            </h1>

            <p className="mt-4 text-base leading-relaxed text-zinc-700">
              Keep doing your normal Rightmove search. Paste links here. HomeFinder scores and explains each listing against{" "}
              <span className="font-semibold text-zinc-900">your</span> priorities—so you can decide faster with fewer tabs.
            </p>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <Link
                href="/login"
                className="inline-flex items-center justify-center rounded-2xl bg-zinc-900 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-zinc-800"
              >
                Start evaluating
              </Link>
              <Link
                href="#how"
                className="inline-flex items-center justify-center rounded-2xl border border-zinc-200 bg-white/70 px-5 py-3 text-sm font-semibold text-zinc-900 backdrop-blur hover:bg-white"
              >
                How it works
              </Link>
            </div>

            <div className="mt-6 grid grid-cols-3 gap-3">
              <Stat label="Setup" value="Once" />
              <Stat label="Output" value="Rank + why" />
              <Stat label="Compare" value="2–3" />
            </div>
          </div>

          <div className="rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="text-sm font-black">What you get</div>
              <div className="text-xs text-zinc-500">Example</div>
            </div>

            <div className="mt-4 space-y-3">
              <MiniCard title="Executive summary" body="A clear verdict, key risks, and the next actions to verify." />
              <MiniCard title="Commute & essentials" body="Commute time plus stations, supermarkets, parks and more." />
              <MiniCard title="Preference fit" body="A breakdown of what matches (and what doesn’t), explained." />
              <MiniCard title="Compare" body="Quick side‑by‑side compare so you can shortlist confidently." />
            </div>
          </div>
        </section>

        <section id="how" className="mt-14">
          <h2 className="text-xl font-black tracking-tight">How it works (the buyer version)</h2>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            <Step
              n={1}
              title="Set your buying profile"
              desc="Do it once: budget, commute, must‑haves and deal‑breakers."
              accent="from-blue-600 to-blue-500"
            />
            <Step
              n={2}
              title="Save links as you browse"
              desc="Keep using Rightmove. Paste links in seconds—no spreadsheets."
              accent="from-emerald-600 to-emerald-500"
            />
            <Step
              n={3}
              title="Get ranked + explained"
              desc="Scores, maps, risks, and a clear shortlist you can act on."
              accent="from-violet-600 to-violet-500"
            />
          </div>

          <div className="mt-4 rounded-3xl border border-zinc-200 bg-white/70 p-5 text-sm text-zinc-700 shadow-sm backdrop-blur">
            <span className="font-semibold text-zinc-900">Note:</span> some listings may need a quick facts check (e.g. tenure/postcode). When available, the bulk run will auto‑accept AI facts and continue.
          </div>
        </section>

        <section className="mt-14 rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
          <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
            <div>
              <div className="text-lg font-black">Ready to build your shortlist?</div>
              <div className="text-sm text-zinc-600">Login to start saving links and ranking properties.</div>
            </div>
            <Link
              href="/login"
              className="mt-2 inline-flex items-center justify-center rounded-2xl bg-zinc-900 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-zinc-800 md:mt-0"
            >
              Continue
            </Link>
          </div>
        </section>

        <footer className="mt-10 text-xs text-zinc-500">
          HomeFinder is an evaluation helper. Always verify details with the estate agent and official sources.
        </footer>
      </main>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white/70 p-3 shadow-sm backdrop-blur">
      <div className="text-xs font-semibold text-zinc-500">{label}</div>
      <div className="mt-1 text-sm font-black text-zinc-900">{value}</div>
    </div>
  );
}

function Step({
  n,
  title,
  desc,
  accent,
}: {
  n: number;
  title: string;
  desc: string;
  accent: string;
}) {
  return (
    <div className="rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm">
      <div className="flex items-center gap-2">
        <div className={`grid size-8 place-items-center rounded-xl bg-gradient-to-br ${accent} text-xs font-black text-white`}>
          {n}
        </div>
        <div className="text-sm font-black">{title}</div>
      </div>
      <div className="mt-3 text-sm text-zinc-600">{desc}</div>
    </div>
  );
}

function MiniCard({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-4">
      <div className="text-sm font-black">{title}</div>
      <div className="mt-1 text-sm text-zinc-600">{body}</div>
    </div>
  );
}
