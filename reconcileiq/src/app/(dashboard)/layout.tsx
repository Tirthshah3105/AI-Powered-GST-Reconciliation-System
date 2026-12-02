import type { ReactNode } from "react";
import Link from "next/link";
import { BarChart3, CreditCard, FileSpreadsheet, FileStack, SearchCheck } from "lucide-react";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { getUserProfile } from "@/lib/profile-store";
import { createServerSupabaseClient } from "@/lib/supabase-server";

const navigation = [
  { href: "/dashboard", label: "Dashboard", icon: BarChart3 },
  { href: "/invoices", label: "Invoices", icon: FileStack },
  { href: "/gst-import", label: "GST Import", icon: FileSpreadsheet },
  { href: "/reconciliation", label: "Reconciliation", icon: SearchCheck },
  { href: "/billing", label: "Billing", icon: CreditCard },
];

export default async function DashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const profile = await getUserProfile(supabase, user.id);

  return (
    <div className="min-h-screen px-4 py-4 sm:px-6">
      <div className="mx-auto grid min-h-[calc(100vh-2rem)] max-w-7xl gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside className="glass-panel rounded-[2rem] p-5">
          <div className="rounded-[1.75rem] border border-slate-200 bg-white/80 p-5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#163a63] text-lg font-bold text-white">
              N
            </div>
            <h1 className="mt-5 text-2xl font-semibold text-slate-900">Nena</h1>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              {profile?.company_name ?? "GST workspace"}
            </p>
            <p className="mt-1 text-xs uppercase tracking-[0.22em] text-slate-600">
              {profile?.gstin ?? "Session protected"}
            </p>
          </div>

          <nav className="mt-6 space-y-2">
            {navigation.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                className="flex items-center gap-3 rounded-2xl px-4 py-3 text-sm text-slate-600 transition hover:bg-white hover:text-slate-900"
              >
                <Icon className="h-4 w-4" />
                {label}
              </Link>
            ))}
          </nav>

          <Card className="mt-6 p-4">
            <p className="text-xs uppercase tracking-[0.22em] text-slate-600">Operator</p>
            <p className="mt-3 text-base font-medium text-slate-900">
              {profile?.full_name ?? user.email}
            </p>
            <p className="mt-1 text-sm text-slate-500">{user.email}</p>
          </Card>

          <form className="mt-6" action="/api/auth/logout" method="post">
            <Button className="w-full" variant="secondary">
              Switch account
            </Button>
          </form>
        </aside>

        <div className="glass-panel rounded-[2rem] p-5 sm:p-6">
          <div className="mb-8 flex flex-col gap-2 border-b border-slate-200 pb-6 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-sm uppercase tracking-[0.26em] text-slate-600">
                Finance operations
              </p>
              <h2 className="mt-2 text-3xl font-semibold text-slate-900">
                GST reconciliation command center
              </h2>
            </div>
            <p className="max-w-md text-sm leading-6 text-slate-500">
              Upload invoices, review extraction quality, and resolve GST mismatches from
              one secure workspace.
            </p>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}
