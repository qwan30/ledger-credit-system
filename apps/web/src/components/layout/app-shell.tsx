import Link from "next/link";
import type { Route } from "next";
import type { ReactNode } from "react";

import { BrandLedgerIcon } from "@/components/so-cai-sach/icons";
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
    <div className="min-h-dvh bg-page text-ink">
      <div className="mx-auto flex min-h-dvh max-w-[1520px] gap-5 px-4 py-4 sm:px-6 lg:px-8 min-[112.5rem]:max-w-[1640px]">
        <aside className="panel-surface hidden w-56 shrink-0 rounded-2xl p-4 lg:block">
          <div className="flex items-center gap-2.5 border-b border-line pb-3.5">
            <span className="inline-flex size-7 items-center justify-center rounded-lg bg-ink text-card">
              <BrandLedgerIcon className="size-4" />
            </span>
            <div>
              <p className="font-mono text-[11px] text-muted">Customer BFF</p>
              <h1 className="text-sm font-semibold text-ink">Ledger Credit</h1>
            </div>
          </div>

          <nav aria-label="Customer Shell Navigation" className="mt-4 space-y-1">
            {navigation.map((item) => (
              <Link
                className="tactile-control block rounded-lg px-3 py-2 text-xs font-medium text-ink-2 hover:bg-soft hover:text-ink"
                href={item.href}
                key={item.href}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </aside>

        <div className={cn("min-w-0 flex-1 space-y-5", className)}>
          {children}
        </div>
      </div>
    </div>
  );
}
