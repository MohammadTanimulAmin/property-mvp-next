"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";

export default function LoginPage() {
  const router = useRouter();

  const [mode, setMode] = useState<"signin" | "signup" | "reset">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<string>("");

  const canSubmit = useMemo(() => {
    if (!email.trim()) return false;
    if (mode === "reset") return true;
    return password.length >= 6;
  }, [email, password, mode]);

  useEffect(() => {
    (async () => {
      const { data } = await supabaseBrowser.auth.getSession();
      if (data.session) router.replace("/properties");
    })();
  }, [router]);

  async function signIn() {
    setStatus("Signing in…");
    const { error } = await supabaseBrowser.auth.signInWithPassword({ email, password });
    if (error) return setStatus(`Error: ${error.message}`);
    router.push("/properties");
  }

  async function signUp() {
    setStatus("Creating your account…");
    const { error } = await supabaseBrowser.auth.signUp({ email, password });
    if (error) return setStatus(`Error: ${error.message}`);
    setStatus("Signed up. If email confirmation is enabled, confirm your email, then sign in.");
    setMode("signin");
  }

  async function resetPassword() {
    setStatus("Sending reset email…");
    const redirectTo = `${window.location.origin}/reset-password`;
    const { error } = await supabaseBrowser.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) return setStatus(`Error: ${error.message}`);
    setStatus("Reset email sent. Check your inbox.");
  }

  async function onSubmit() {
    if (!canSubmit) return;
    if (mode === "signin") return signIn();
    if (mode === "signup") return signUp();
    return resetPassword();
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
            <div className="text-[11px] text-zinc-500">Login</div>
          </div>
        </Link>

        <Link href="/" className="text-sm font-semibold text-zinc-700 hover:text-zinc-900">
          Back to home
        </Link>
      </header>

      <main className="mx-auto max-w-md px-4 pb-16 pt-6">
        <div className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-lg font-black tracking-tight">
              {mode === "signin" ? "Sign in" : mode === "signup" ? "Create account" : "Reset password"}
            </h1>
            <div className="flex rounded-full border border-zinc-200 bg-zinc-50 p-1 text-xs">
              <button
                onClick={() => setMode("signin")}
                className={`rounded-full px-3 py-1.5 font-semibold ${mode === "signin" ? "bg-white shadow-sm" : "text-zinc-600"}`}
              >
                Sign in
              </button>
              <button
                onClick={() => setMode("signup")}
                className={`rounded-full px-3 py-1.5 font-semibold ${mode === "signup" ? "bg-white shadow-sm" : "text-zinc-600"}`}
              >
                Sign up
              </button>
            </div>
          </div>

          <p className="mt-2 text-sm text-zinc-600">
            {mode === "reset"
              ? "Enter your email and we’ll send you a reset link."
              : "Use the same email/password as your Supabase Auth user."}
          </p>

          <div className="mt-5 space-y-3">
            <div>
              <label className="text-xs font-semibold text-zinc-700">Email</label>
              <input
                className="mt-1 w-full rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-sm outline-none ring-0 placeholder:text-zinc-400 focus:border-zinc-300"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
              />
            </div>

            {mode !== "reset" ? (
              <div>
                <label className="text-xs font-semibold text-zinc-700">Password</label>
                <input
                  className="mt-1 w-full rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-sm outline-none ring-0 placeholder:text-zinc-400 focus:border-zinc-300"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  type="password"
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                />
              </div>
            ) : null}

            <button
              onClick={onSubmit}
              disabled={!canSubmit}
              className="w-full rounded-2xl bg-zinc-900 px-4 py-3 text-sm font-semibold text-white shadow-sm disabled:cursor-not-allowed disabled:opacity-50 hover:bg-zinc-800"
            >
              {mode === "signin" ? "Sign in" : mode === "signup" ? "Create account" : "Send reset link"}
            </button>

            {mode !== "reset" ? (
              <button
                onClick={() => setMode("reset")}
                className="w-full rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-sm font-semibold text-zinc-900 hover:bg-zinc-50"
              >
                Forgot password?
              </button>
            ) : (
              <button
                onClick={() => setMode("signin")}
                className="w-full rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-sm font-semibold text-zinc-900 hover:bg-zinc-50"
              >
                Back to sign in
              </button>
            )}
          </div>

          {status ? (
            <div className="mt-4 rounded-2xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm text-zinc-700">
              {status}
            </div>
          ) : null}

          <div className="mt-5 text-xs text-zinc-500">
            By continuing, you agree to verify details independently. This app is a decision support tool.
          </div>
        </div>
      </main>
    </div>
  );
}
