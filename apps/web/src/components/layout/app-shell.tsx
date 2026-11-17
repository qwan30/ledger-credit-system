import Link from "next/link";
import type { Route } from "next";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

const navigation: Array<{ href: Route; label: string }> = [
  { href: "/", label: "Sổ Cái Sạch 2026" },
  { href: "/dashboard", label: "Overview" },
  { href: "/transfers/new", label: "New transfer" },
  { href: "/credit-assessments/new", label: "Credit request" },
];

interface AppShellProps {
  children: ReactNode;
  className?: string;
}

export function AppShell({ children, className }: AppShellProps) {
  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto flex min-h-screen max-w-[1520px] gap-6 px-4 py-6 sm:px-6">
        <aside className="hidden w-60 shrink-0 rounded-3xl border border-border bg-surface p-5 lg:block">
          <div className="space-y-1">
            <p className="font-mono text-xs uppercase tracking-[0.25em] text-muted-foreground">
              Customer BFF
            </p>
            <h1 className="text-xl font-bold">Ledger Credit</h1>
          </div>
          <nav className="mt-8 space-y-1.5">
            {navigation.map((item) => (
              <Link
                className="block rounded-xl px-3.5 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground"
                href={item.href}
                key={item.href}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </aside>

        <div className={cn("min-w-0 flex-1 space-y-6", className)}>
          {children}
        </div>
      </div>
    </div>
  );
}
