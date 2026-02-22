"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ReactNode, useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { cn } from "@/lib/cn";

function NavLink({ href, children }: { href: string; children: ReactNode }) {
  const pathname = usePathname();
  const active = pathname === href || (href !== "/" && pathname?.startsWith(href));
  return (
    <Link
      href={href}
      className={cn(
        "rounded-full px-3 py-1.5 text-sm font-medium transition",
        active
          ? "bg-zinc-900 text-white shadow-sm"
          : "text-zinc-700 hover:bg-zinc-100 hover:text-zinc-900"
      )}
    >
      {children}
    </Link>
  );
}

export function AppShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const router = useRouter();
  const [email, setEmail] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const { data } = await supabaseBrowser.auth.getUser();
      setEmail(data.user?.email ?? null);
    })();
  }, []);

  async function logout() {
    await supabaseBrowser.auth.signOut();
    router.push("/login");
  }

  return (
    <div className="min-h-dvh bg-gradient-to-b from-white to-zinc-50">
      <header className="sticky top-0 z-40 border-b border-zinc-200/70 bg-white/70 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <Link href="/properties" className="flex items-center gap-2">
              <div className="grid size-9 place-items-center rounded-xl bg-zinc-900 text-white shadow-sm">
                <span className="text-sm font-black">H</span>
              </div>
              <div className="leading-tight">
                <div className="text-sm font-black tracking-tight">HomeFinder</div>
                <div className="text-[11px] text-zinc-500">Rightmove → clarity</div>
              </div>
            </Link>

            <nav className="ml-2 hidden items-center gap-1 md:flex">
              <NavLink href="/properties">Properties</NavLink>
              <NavLink href="/preferences">Preferences</NavLink>
              <NavLink href="/account">Account</NavLink>
            </nav>
          </div>

          <div className="flex items-center gap-2">
            {actions}
            <div className="hidden items-center gap-2 rounded-full border border-zinc-200 bg-white px-3 py-1.5 text-xs text-zinc-600 md:flex">
              <span className="truncate max-w-[220px]">{email ?? ""}</span>
              <span className="text-zinc-300">•</span>
              <button onClick={logout} className="font-semibold text-zinc-800 hover:text-zinc-950">
                Logout
              </button>
            </div>
            <button
              onClick={logout}
              className="md:hidden rounded-full border border-zinc-200 bg-white px-3 py-2 text-sm font-semibold text-zinc-800"
            >
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 pb-10 pt-6">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-black tracking-tight md:text-3xl">{title}</h1>
          {subtitle ? <div className="text-sm text-zinc-600">{subtitle}</div> : null}
        </div>

        <div className="mt-6">{children}</div>
      </main>
    </div>
  );
}
