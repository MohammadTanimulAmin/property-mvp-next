"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<string>("Checking recovery link…");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    (async () => {
      // When coming from Supabase recovery email, the session is in the URL.
      // Calling getSession() will hydrate it into the client.
      const { data, error } = await supabaseBrowser.auth.getSession();
      if (error) {
        setStatus(`Error: ${error.message}`);
        return;
      }
      if (!data.session) {
        setStatus("No recovery session found. Please use the reset link from your email.");
        return;
      }
      setReady(true);
      setStatus("");
    })();
  }, []);

  async function updatePassword() {
    if (password.length < 6) {
      setStatus("Password must be at least 6 characters.");
      return;
    }
    setStatus("Updating password…");
    const { error } = await supabaseBrowser.auth.updateUser({ password });
    if (error) return setStatus(`Error: ${error.message}`);
    setStatus("Password updated. Redirecting…");
    router.replace("/properties");
  }

  return (
    <div className="min-h-dvh bg-gradient-to-b from-white via-white to-zinc-50">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5">
        <Link href="/" className="flex items-center gap-3">
          <div className="grid size-10 place-items-center rounded-2xl bg-zinc-900 text-white shadow-sm">
            <span className="text-sm font-black">H</span>
          </div>
          <div className="leading-tight">
            <div className="text-sm font-black tracking-tight">HomeFinder</div>
            <div className="text-[11px] text-zinc-500">Reset password</div>
          </div>
        </Link>
        <Link href="/login" className="text-sm font-semibold text-zinc-700 hover:text-zinc-900">
          Back to login
        </Link>
      </header>

      <main className="mx-auto max-w-md px-4 pb-16 pt-6">
        <div className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
          <h1 className="text-lg font-black tracking-tight">Set a new password</h1>
          <p className="mt-2 text-sm text-zinc-600">
            Choose a new password for your account.
          </p>

          <div className="mt-5">
            <label className="text-xs font-semibold text-zinc-700">New password</label>
            <input
              className="mt-1 w-full rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-sm outline-none placeholder:text-zinc-400 focus:border-zinc-300"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 6 characters"
              type="password"
              autoComplete="new-password"
              disabled={!ready}
            />
          </div>

          <button
            onClick={updatePassword}
            disabled={!ready || password.length < 6}
            className="mt-4 w-full rounded-2xl bg-zinc-900 px-4 py-3 text-sm font-semibold text-white shadow-sm disabled:cursor-not-allowed disabled:opacity-50 hover:bg-zinc-800"
          >
            Update password
          </button>

          {status ? (
            <div className="mt-4 rounded-2xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm text-zinc-700">
              {status}
            </div>
          ) : null}
        </div>
      </main>
    </div>
  );
}
