import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  IndianRupee,
  ShieldCheck,
  Siren,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { StatCard } from "@/components/dashboard/StatCard";
import { Card } from "@/components/ui/Card";
import { listGstRecordsForReconciliation } from "@/lib/gst-store";
import { buildReconciliationRun } from "@/lib/reconciliation-run";
import { normalizeInvoiceRecord } from "@/lib/normalize-invoice";
import { createServerSupabaseClient } from "@/lib/supabase-server";
import { supabaseServer } from "@/lib/supabase";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import type { RiskStatus } from "@/types/reconciliation";

type DashboardInvoice = ReturnType<typeof normalizeInvoiceRecord>;

const statusMeta: Record<
  RiskStatus | "UPLOADED",
  { icon: LucideIcon; label: string; className: string }
> = {
  SAFE: {
    icon: CheckCircle2,
    label: "Safe",
    className: "text-emerald-700",
  },
  RISK: {
    icon: AlertTriangle,
    label: "Risk",
    className: "text-amber-700",
  },
  CRITICAL: {
    icon: Siren,
    label: "Critical",
    className: "text-rose-700",
  },
  EXTRA: {
    icon: AlertTriangle,
    label: "Extra",
    className: "text-slate-700",
  },
  UPLOADED: {
    icon: Clock3,
    label: "Uploaded",
    className: "text-slate-600",
  },
};

function CompactAmount({
  value,
  className = "text-slate-900",
}: {
  value: string;
  className?: string;
}) {
  const isCurrency = value.includes("₹");

  return (
    <p
      title={value}
      className={`mt-2 min-w-0 max-w-full truncate font-semibold leading-tight tracking-[-0.03em] tabular-nums ${
        isCurrency
          ? "text-[clamp(0.875rem,1.2vw,1.2rem)]"
          : "text-[clamp(1.25rem,2.2vw,1.65rem)]"
      } ${className}`}
    >
      {value}
    </p>
  );
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams?: Promise<{ period?: string }>;
}) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const resolvedParams = searchParams ? await searchParams : {};
  const selectedPeriod =
    resolvedParams.period && resolvedParams.period !== "ALL"
      ? resolvedParams.period
      : "ALL";

  const [invoiceResponse, gstRecords] = await Promise.all([
    supabaseServer
      .from("invoices")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false }),
    listGstRecordsForReconciliation(supabaseServer, user.id),
  ]);

  if (invoiceResponse.error) {
    console.error("Dashboard invoice query failed:", invoiceResponse.error);
  }

  const allInvoices: DashboardInvoice[] = (invoiceResponse.data ?? []).map((invoice) =>
    normalizeInvoiceRecord(invoice),
  );
  const fullReconciliation = buildReconciliationRun(invoiceResponse.data ?? [], gstRecords);
  const availableMonths = fullReconciliation.months;

  const reconciliation =
    selectedPeriod === "ALL"
      ? fullReconciliation
      : {
          ...fullReconciliation,
          safe: fullReconciliation.safe.filter((item) => item.period === selectedPeriod),
          risk: fullReconciliation.risk.filter((item) => item.period === selectedPeriod),
          critical: fullReconciliation.critical.filter((item) => item.period === selectedPeriod),
          extra: fullReconciliation.extra.filter((item) => item.period === selectedPeriod),
        };

  const riskLookup = new Map(
    [...fullReconciliation.safe, ...fullReconciliation.risk, ...fullReconciliation.critical]
      .filter((item) => item.invoiceId)
      .map((item) => [item.invoiceId as string, item]),
  );

  const scopedInvoices =
    selectedPeriod === "ALL"
      ? allInvoices
      : allInvoices.filter((invoice) => {
          const item = riskLookup.get(invoice.id);
          return item?.period === selectedPeriod;
        });

  const activeMonthSummary =
    selectedPeriod === "ALL"
      ? null
      : availableMonths.find((month) => month.period === selectedPeriod) ?? null;

  const summaryStats = activeMonthSummary
    ? {
        totalInvoices: activeMonthSummary.totalInvoices,
        safeCount: activeMonthSummary.safeCount,
        riskCount: activeMonthSummary.riskCount,
        criticalCount: activeMonthSummary.criticalCount,
        extraCount: activeMonthSummary.extraCount,
        totalRiskAmount: activeMonthSummary.totalRiskAmount,
        matchedItcAmount:
          activeMonthSummary.matchedItcAmount ??
          reconciliation.safe
            .filter((item) => item.documentType !== "credit_note")
            .reduce((sum, item) => sum + (item.gstAmount ?? item.invoiceAmount), 0),
        potentialReversalAmount:
          activeMonthSummary.potentialReversalAmount ??
          [...reconciliation.safe, ...reconciliation.risk, ...reconciliation.extra]
            .filter((item) => item.documentType === "credit_note")
            .reduce((sum, item) => sum + (item.gstAmount ?? item.invoiceAmount), 0),
      }
    : {
        totalInvoices: fullReconciliation.summary.totalInvoices,
        safeCount: fullReconciliation.summary.safeCount,
        riskCount: fullReconciliation.summary.riskCount,
        criticalCount: fullReconciliation.summary.criticalCount,
        extraCount: fullReconciliation.summary.extraCount,
        totalRiskAmount: fullReconciliation.summary.totalRiskAmount,
        matchedItcAmount: fullReconciliation.summary.matchedItcAmount ?? 0,
        potentialReversalAmount: fullReconciliation.summary.potentialReversalAmount ?? 0,
      };

  const totalValue = scopedInvoices.reduce(
    (sum, invoice) => sum + Number(invoice.amount ?? 0),
    0,
  );
  const topSuppliers = fullReconciliation.supplierGroups.slice(0, 4);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 rounded-[1.5rem] border border-slate-200 bg-white/90 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">
            GST Filing Period Filter
          </p>
          <p className="mt-1 text-sm text-slate-600">
            {activeMonthSummary
              ? `Showing metrics for ${activeMonthSummary.label} (${activeMonthSummary.period})`
              : "Showing cumulative metrics across all GST filing periods"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/dashboard"
            className={`rounded-2xl px-3.5 py-2 text-xs font-medium transition ${
              selectedPeriod === "ALL"
                ? "bg-[#163a63] text-white"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            All Periods
          </Link>
          {availableMonths.map((month) => (
            <Link
              key={month.period}
              href={`/dashboard?period=${encodeURIComponent(month.period)}`}
              className={`rounded-2xl px-3.5 py-2 text-xs font-medium transition ${
                selectedPeriod === month.period
                  ? "bg-[#163a63] text-white"
                  : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {month.label}
            </Link>
          ))}
        </div>
      </div>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        <StatCard
          title="Total invoices"
          value={summaryStats.totalInvoices.toString()}
          description="Uploaded supplier invoices"
          icon={ShieldCheck}
        />
        <StatCard
          title="Safe"
          value={summaryStats.safeCount.toString()}
          description="Invoices aligned with GSTR-2B"
          icon={CheckCircle2}
          accent="success"
        />
        <StatCard
          title="Risk"
          value={summaryStats.riskCount.toString()}
          description="Amount or GSTIN mismatches"
          icon={AlertTriangle}
          accent="warning"
        />
        <StatCard
          title="Critical"
          value={summaryStats.criticalCount.toString()}
          description="Pending supplier GSTR-1 filing"
          icon={Siren}
          accent="danger"
        />
        <StatCard
          title="ITC at risk"
          value={formatCurrency(summaryStats.totalRiskAmount)}
          description="Potential credit exposure"
          icon={IndianRupee}
          accent="warning"
        />
      </section>

      <section className="grid gap-4 xl:grid-cols-[1.05fr_0.95fr]">
        <Card>
          <p className="text-sm uppercase tracking-[0.22em] text-slate-600">
            Risk & ITC summary
          </p>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="min-w-0 rounded-2xl border border-slate-200 bg-white px-4 py-3">
              <p className="text-xs font-medium text-slate-500">Books Invoice Value</p>
              <CompactAmount value={formatCurrency(totalValue)} />
            </div>
            <div className="min-w-0 rounded-2xl border border-emerald-200 bg-emerald-50/60 px-4 py-3">
              <p className="text-xs font-medium text-emerald-800">Matched in GSTR-2B</p>
              <CompactAmount
                value={formatCurrency(summaryStats.matchedItcAmount)}
                className="text-emerald-900"
              />
            </div>
            <div className="min-w-0 rounded-2xl border border-violet-200 bg-violet-50/60 px-4 py-3">
              <p className="text-xs font-medium text-violet-800">Credit Note Reversals</p>
              <CompactAmount
                value={formatCurrency(summaryStats.potentialReversalAmount)}
                className="text-violet-900"
              />
            </div>
            <div className="min-w-0 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3">
              <p className="text-xs font-medium text-amber-800">ITC at risk</p>
              <CompactAmount
                value={formatCurrency(summaryStats.totalRiskAmount)}
                className="text-amber-900"
              />
            </div>
          </div>

          <div className="mt-6 rounded-[1.5rem] border border-slate-200 bg-white p-4">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-medium text-slate-900">Financial intelligence</p>
                <p className="mt-1 text-sm text-slate-600">
                  Review matched ITC, pending supplier reporting, value mismatches, and credit
                  note reversals before filing GSTR-3B.
                </p>
              </div>
              <Link
                href={
                  selectedPeriod === "ALL"
                    ? "/reconciliation"
                    : `/reconciliation?period=${encodeURIComponent(selectedPeriod)}`
                }
                className="shrink-0 rounded-2xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-[#163a63] transition hover:bg-slate-50"
              >
                Review risks
              </Link>
            </div>
          </div>

          {topSuppliers.length > 0 ? (
            <div className="mt-6">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
                Top Supplier Risk Exposure
              </p>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                {topSuppliers.map((supplier) => (
                  <div
                    key={`${supplier.supplier}-${supplier.supplierGstin}`}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900">{supplier.supplier}</p>
                      <p className="truncate text-xs text-slate-500">
                        {supplier.critical} critical · {supplier.risk} mismatch
                      </p>
                    </div>
                    <p className="shrink-0 font-semibold tabular-nums text-rose-700">
                      {formatCurrency(supplier.riskAmount)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </Card>

        <Card>
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm uppercase tracking-[0.22em] text-slate-600">Recent activity</p>
            <p className="text-xs text-slate-500">
              {allInvoices[0]?.created_at
                ? `Latest: ${formatDateTime(allInvoices[0].created_at)}`
                : "No uploads yet"}
            </p>
          </div>
          <div className="mt-5 space-y-4">
            {scopedInvoices.slice(0, 5).map((invoice) => {
              const riskItem = riskLookup.get(invoice.id);
              const status = riskItem?.status ?? "UPLOADED";
              const StatusIcon = statusMeta[status].icon;

              return (
                <div
                  key={invoice.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-900">{invoice.invoice_number}</p>
                    <p className="truncate text-sm text-slate-600">{invoice.vendor_name}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p
                      className={`inline-flex items-center gap-1 text-sm font-medium ${statusMeta[status].className}`}
                    >
                      <StatusIcon className="h-4 w-4" />
                      {statusMeta[status].label}
                    </p>
                    <p className="mt-1 whitespace-nowrap text-xs font-medium tabular-nums text-slate-500">
                      {formatCurrency(invoice.amount)}
                    </p>
                  </div>
                </div>
              );
            })}
            {!scopedInvoices.length ? (
              <p className="rounded-2xl border border-dashed border-slate-300 px-4 py-6 text-sm text-slate-600">
                {selectedPeriod === "ALL"
                  ? "Upload your first invoice from the invoices tab to start populating the dashboard."
                  : "No uploaded invoices found for the selected GST filing period."}
              </p>
            ) : null}
          </div>
        </Card>
      </section>
    </div>
  );
}

