"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Search,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { exportReconciliationExcel } from "@/lib/export-excel";
import { exportReconciliationPDF } from "@/lib/export-pdf";
import { computeSummaryFromItems } from "@/lib/reconciliation-run";
import { formatCurrency, formatPeriodLabel } from "@/lib/utils";
import type {
  ReconciliationExportPayload,
  ReconciliationMonthSummary,
  ReconciliationRunItem,
  ReconciliationRunResponse,
  RiskStatus,
  SupplierRiskSummary,
} from "@/types/reconciliation";

const tabs = [
  { key: "all", label: "All Statuses" },
  { key: "safe", label: "Safe" },
  { key: "risk", label: "Risk" },
  { key: "critical", label: "Critical" },
  { key: "extra", label: "Extra" },
] as const;

const monthTone = {
  green: "border-emerald-200 bg-emerald-50 text-emerald-800",
  amber: "border-amber-200 bg-amber-50 text-amber-800",
  red: "border-rose-200 bg-rose-50 text-rose-800",
} as const;

const statusTone: Record<RiskStatus, string> = {
  SAFE: "text-emerald-700 bg-emerald-50 border-emerald-200",
  RISK: "text-amber-700 bg-amber-50 border-amber-200",
  CRITICAL: "text-rose-700 bg-rose-50 border-rose-200",
  EXTRA: "text-slate-700 bg-slate-50 border-slate-200",
};

const documentTypeTone = {
  invoice: "text-slate-700 bg-slate-100 border-slate-200",
  credit_note: "text-violet-700 bg-violet-50 border-violet-200",
  debit_note: "text-sky-700 bg-sky-50 border-sky-200",
} as const;

const itcBadgeMeta: Record<
  NonNullable<ReconciliationRunItem["itcStatus"]>,
  { label: string; className: string }
> = {
  confirmed_eligible: {
    label: "Confirmed Eligible (GSTR-2B)",
    className: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
  matched_pending_verification: {
    label: "Matched (Verify Tax & Sec 16)",
    className: "border-teal-200 bg-teal-50 text-teal-700",
  },
  pending_supplier_reporting: {
    label: "Pending Supplier Reporting",
    className: "border-rose-200 bg-rose-50 text-rose-700",
  },
  mismatched: {
    label: "Value / GSTIN Mismatch",
    className: "border-amber-200 bg-amber-50 text-amber-700",
  },
  reversal_required: {
    label: "ITC Reversal (Credit Note)",
    className: "border-violet-200 bg-violet-50 text-violet-700",
  },
  ineligible: {
    label: "Ineligible in GSTR-2B",
    className: "border-rose-200 bg-rose-50 text-rose-700",
  },
  unclaimed_in_books: {
    label: "Unclaimed in Books",
    className: "border-slate-200 bg-slate-100 text-slate-700",
  },
};

const pageSize = 50;

type TabKey = (typeof tabs)[number]["key"];
type SortKey = "supplier" | "gstin" | "invoice" | "date" | "amount" | "risk";
type SortDirection = "asc" | "desc";

function SummaryValue({
  value,
  className,
}: {
  value: string | number;
  className?: string;
}) {
  const text = String(value);
  const isCurrency = text.includes("₹");

  return (
    <p
      className={`mt-2 min-w-0 max-w-full truncate font-semibold leading-tight tabular-nums ${
        isCurrency
          ? "text-[clamp(0.95rem,1.35vw,1.35rem)]"
          : "text-[clamp(1.35rem,2.5vw,2rem)]"
      } ${className ?? ""}`}
      title={text}
    >
      {text}
    </p>
  );
}

function buildSupplierSummaries(items: ReconciliationRunItem[]): SupplierRiskSummary[] {
  const buckets = new Map<string, SupplierRiskSummary>();

  for (const item of items) {
    const key = `${item.supplierName}::${item.supplierGstin}`;
    const current = buckets.get(key) ?? {
      supplier: item.supplierName || "Unknown supplier",
      supplierGstin: item.supplierGstin,
      totalInvoices: 0,
      safe: 0,
      risk: 0,
      critical: 0,
      extra: 0,
      riskAmount: 0,
    };

    current.totalInvoices += 1;
    current.riskAmount += item.riskAmount;
    if (item.status === "SAFE") current.safe += 1;
    if (item.status === "RISK") current.risk += 1;
    if (item.status === "CRITICAL") current.critical += 1;
    if (item.status === "EXTRA") current.extra += 1;

    buckets.set(key, current);
  }

  return Array.from(buckets.values()).sort((left, right) => {
    if (right.riskAmount !== left.riskAmount) {
      return right.riskAmount - left.riskAmount;
    }

    return left.supplier.localeCompare(right.supplier);
  });
}

function ResultList({
  items,
  emptyLabel,
}: {
  items: ReconciliationRunItem[];
  emptyLabel: string;
}) {
  if (!items.length) {
    return (
      <div className="rounded-[1.5rem] border border-dashed border-slate-300 px-4 py-10 text-sm text-slate-600">
        {emptyLabel}
      </div>
    );
  }

  return (
    <div className="grid gap-3">
      {items.map((item) => {
        const itcMeta = item.itcStatus ? itcBadgeMeta[item.itcStatus] : null;
        return (
          <div
            key={`${item.invoiceId ?? "gst"}-${item.gstRecordId ?? "none"}-${item.invoiceNumber}`}
            className="rounded-[1.5rem] border border-slate-200 bg-white px-4 py-4"
          >
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div className="min-w-0 max-w-2xl flex-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <p className="text-base font-medium text-slate-900">{item.invoiceNumber}</p>
                  <span
                    className={`rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] ${documentTypeTone[item.documentType]}`}
                  >
                    {item.documentType.replace("_", " ")}
                  </span>
                  <span
                    className={`rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] ${statusTone[item.status]}`}
                  >
                    {item.status}
                  </span>
                  {itcMeta ? (
                    <span
                      className={`rounded-full border px-3 py-1 text-xs font-medium ${itcMeta.className}`}
                    >
                      {itcMeta.label}
                    </span>
                  ) : null}
                  {item.period ? (
                    <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600">
                      {formatPeriodLabel(item.period)}
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 text-sm text-slate-600">
                  {item.supplierName || "Unknown supplier"}
                </p>

                <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
                    {item.status === "SAFE" ? "ITC & Compliance Status" : "Discrepancy & GST Impact"}
                  </p>
                  <p className="mt-1 text-sm font-medium text-slate-900">{item.explanation}</p>
                  <p className="mt-2 text-sm text-[#163a63]">Action: {item.action}</p>
                  {item.riskAmount > 0 ? (
                    <p className="mt-2 text-sm font-medium text-rose-700">
                      ITC at risk: {formatCurrency(item.riskAmount)}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="grid gap-2.5 text-sm text-slate-600 lg:min-w-[320px] lg:text-right">
                <div className="flex items-center justify-between gap-3">
                  <span>Supplier GSTIN:</span>
                  <span className="truncate font-mono text-xs font-medium text-slate-900">
                    {item.supplierGstin || "N/A"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span>Invoice Amount (Books):</span>
                  <span className="whitespace-nowrap font-medium tabular-nums text-slate-900">
                    {formatCurrency(item.invoiceAmount)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span>GSTR-2B Amount:</span>
                  <span className="whitespace-nowrap font-medium tabular-nums text-slate-900">
                    {item.gstAmount !== null ? formatCurrency(item.gstAmount) : "Not Filed"}
                  </span>
                </div>
                {item.taxAmount !== null && item.taxAmount !== undefined ? (
                  <div className="flex items-center justify-between gap-3">
                    <span>GSTR-2B Tax (ITC):</span>
                    <span className="whitespace-nowrap font-medium tabular-nums text-slate-900">
                      {formatCurrency(item.taxAmount)}
                    </span>
                  </div>
                ) : null}
                <div className="flex items-center justify-between gap-3">
                  <span>Difference:</span>
                  <span className="whitespace-nowrap font-medium tabular-nums text-slate-900">
                    {formatCurrency(item.difference)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span>Reverse charge:</span>
                  <span className="whitespace-nowrap font-medium text-slate-900">
                    {item.reverseCharge === null ? "N/A" : item.reverseCharge ? "Yes" : "No"}
                  </span>
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function ReconciliationWorkspace({
  initialData,
  invoiceCount,
  gstCount,
  companyName,
  gstin,
  period,
  initialSelectedPeriod = "ALL",
}: {
  initialData: ReconciliationRunResponse | null;
  invoiceCount: number;
  gstCount: number;
  companyName: string;
  gstin: string;
  period: string;
  initialSelectedPeriod?: string;
}) {
  const [activeTab, setActiveTab] = useState<TabKey>("all");
  const [data, setData] = useState<ReconciliationRunResponse | null>(initialData);
  const [running, setRunning] = useState(false);
  const [selectedPeriod, setSelectedPeriod] = useState<string>(initialSelectedPeriod);
  const [search, setSearch] = useState("");
  const [supplierFilter, setSupplierFilter] = useState("ALL");
  const [documentFilter, setDocumentFilter] = useState<
    "ALL" | "invoice" | "credit_note" | "debit_note"
  >("ALL");
  const [reverseChargeFilter, setReverseChargeFilter] = useState<"ALL" | "YES" | "NO">("ALL");
  const [minAmount, setMinAmount] = useState("");
  const [maxAmount, setMaxAmount] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("date");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const [page, setPage] = useState(1);

  async function runReconciliation() {
    setRunning(true);

    try {
      const response = await fetch("/api/reconciliation/run", { method: "POST" });
      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to run reconciliation.");
      }

      setData(payload);
      toast.success("Risk analysis completed successfully.");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Unable to run reconciliation.",
      );
    } finally {
      setRunning(false);
    }
  }

  const baseData = useMemo(
    () =>
      data ?? {
        safe: [],
        risk: [],
        critical: [],
        extra: [],
        supplierGroups: [],
        months: [],
        summary: {
          totalInvoices: invoiceCount,
          safeCount: 0,
          riskCount: 0,
          criticalCount: 0,
          extraCount: 0,
          totalRiskAmount: 0,
          matchedItcAmount: 0,
          confirmedEligibleItcAmount: 0,
          pendingReportingAmount: 0,
          mismatchAmount: 0,
          potentialReversalAmount: 0,
          ineligibleItcAmount: 0,
          unclaimedGstAmount: 0,
          hasConfirmedEligibilityData: false,
        },
      },
    [data, invoiceCount],
  );

  const allItems = useMemo(
    () => [...baseData.safe, ...baseData.risk, ...baseData.critical, ...baseData.extra],
    [baseData],
  );

  const periodScopedItems = useMemo(
    () =>
      selectedPeriod === "ALL"
        ? allItems
        : allItems.filter((item) => item.period === selectedPeriod),
    [allItems, selectedPeriod],
  );

  const activeSummary = useMemo(() => {
    if (selectedPeriod === "ALL") {
      return baseData.summary;
    }
    const scopedInvoicesCount = periodScopedItems.filter(
      (item) => item.status !== "EXTRA",
    ).length;
    return computeSummaryFromItems(periodScopedItems, scopedInvoicesCount);
  }, [baseData.summary, periodScopedItems, selectedPeriod]);

  const monthRows = baseData.months;
  const selectedMonth = useMemo(
    () => monthRows.find((month) => month.period === selectedPeriod) ?? null,
    [monthRows, selectedPeriod],
  );

  const effectiveExportPeriod = useMemo(() => {
    if (selectedPeriod !== "ALL") {
      return formatPeriodLabel(selectedPeriod);
    }
    return period;
  }, [period, selectedPeriod]);

  const supplierGroups = useMemo(
    () => buildSupplierSummaries(periodScopedItems),
    [periodScopedItems],
  );

  const exportPayload: ReconciliationExportPayload = useMemo(
    () => ({
      companyName,
      gstin,
      period: effectiveExportPeriod,
      summary: activeSummary,
      results: periodScopedItems,
      supplierGroups,
      months: monthRows,
    }),
    [companyName, effectiveExportPeriod, gstin, monthRows, periodScopedItems, activeSummary, supplierGroups],
  );

  const supplierOptions = useMemo(
    () =>
      Array.from(
        new Set(
          periodScopedItems.map((item) => item.supplierName).filter(Boolean),
        ),
      ).sort((left, right) => left.localeCompare(right)),
    [periodScopedItems],
  );

  const tabItems = useMemo(() => {
    if (activeTab === "all") return allItems;
    if (activeTab === "safe") return baseData.safe;
    if (activeTab === "risk") return baseData.risk;
    if (activeTab === "critical") return baseData.critical;
    return baseData.extra;
  }, [activeTab, allItems, baseData]);

  const tabCounts = useMemo(
    () => ({
      all: periodScopedItems.length,
      safe: activeSummary.safeCount,
      risk: activeSummary.riskCount,
      critical: activeSummary.criticalCount,
      extra: activeSummary.extraCount,
    }),
    [activeSummary, periodScopedItems.length],
  );

  const filteredItems = useMemo(() => {
    const searchValue = search.trim().toLowerCase();
    const cleanNumericSearch = searchValue.replace(/[,₹\s]/g, "");
    const min = minAmount ? Number.parseFloat(minAmount) : Number.NaN;
    const max = maxAmount ? Number.parseFloat(maxAmount) : Number.NaN;

    const scoped = tabItems
      .filter((item) => selectedPeriod === "ALL" || item.period === selectedPeriod)
      .filter((item) => {
        if (!searchValue) {
          return true;
        }

        const effectiveAmount = item.invoiceAmount || item.gstAmount || 0;
        const haystack = [
          item.supplierName,
          item.supplierGstin,
          item.invoiceNumber,
          item.invoiceAmount.toLocaleString("en-IN"),
          String(item.invoiceAmount),
          item.gstAmount !== null ? item.gstAmount.toLocaleString("en-IN") : "",
          item.gstAmount !== null ? String(item.gstAmount) : "",
          String(effectiveAmount),
        ]
          .join(" ")
          .toLowerCase();

        return (
          haystack.includes(searchValue) ||
          (cleanNumericSearch.length > 0 && haystack.includes(cleanNumericSearch))
        );
      })
      .filter((item) => supplierFilter === "ALL" || item.supplierName === supplierFilter)
      .filter((item) => documentFilter === "ALL" || item.documentType === documentFilter)
      .filter((item) => {
        if (reverseChargeFilter === "ALL") {
          return true;
        }

        if (item.reverseCharge === null) {
          return reverseChargeFilter === "NO";
        }

        return reverseChargeFilter === "YES" ? item.reverseCharge : !item.reverseCharge;
      })
      .filter((item) => {
        const effectiveAmount = item.invoiceAmount || item.gstAmount || 0;
        return Number.isNaN(min) ? true : effectiveAmount >= min;
      })
      .filter((item) => {
        const effectiveAmount = item.invoiceAmount || item.gstAmount || 0;
        return Number.isNaN(max) ? true : effectiveAmount <= max;
      });

    return [...scoped].sort((left, right) => {
      let comparison = 0;

      if (sortKey === "supplier") {
        comparison = left.supplierName.localeCompare(right.supplierName);
      } else if (sortKey === "gstin") {
        comparison = (left.supplierGstin || "").localeCompare(right.supplierGstin || "");
      } else if (sortKey === "invoice") {
        comparison = left.invoiceNumber.localeCompare(right.invoiceNumber, undefined, {
          numeric: true,
        });
      } else if (sortKey === "date") {
        comparison =
          new Date(left.invoiceDate ?? 0).getTime() -
          new Date(right.invoiceDate ?? 0).getTime();
      } else if (sortKey === "amount") {
        const leftAmt = left.invoiceAmount || left.gstAmount || 0;
        const rightAmt = right.invoiceAmount || right.gstAmount || 0;
        comparison = leftAmt - rightAmt;
      } else if (sortKey === "risk") {
        comparison = left.riskAmount - right.riskAmount;
      }

      return sortDirection === "asc" ? comparison : comparison * -1;
    });
  }, [
    documentFilter,
    maxAmount,
    minAmount,
    reverseChargeFilter,
    search,
    selectedPeriod,
    sortDirection,
    sortKey,
    supplierFilter,
    tabItems,
  ]);

  useEffect(() => {
    setPage(1);
  }, [
    activeTab,
    search,
    supplierFilter,
    documentFilter,
    reverseChargeFilter,
    minAmount,
    maxAmount,
    sortKey,
    sortDirection,
    selectedPeriod,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedItems = filteredItems.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize,
  );
  const rangeStart = filteredItems.length ? (safePage - 1) * pageSize + 1 : 0;
  const rangeEnd = Math.min(safePage * pageSize, filteredItems.length);

  const totalsRow: ReconciliationMonthSummary = {
    period: "TOTAL",
    label: "All periods total",
    totalInvoices: baseData.summary.totalInvoices,
    safeCount: baseData.summary.safeCount,
    riskCount: baseData.summary.riskCount,
    criticalCount: baseData.summary.criticalCount,
    extraCount: baseData.summary.extraCount,
    totalRiskAmount: baseData.summary.totalRiskAmount,
    tone:
      baseData.summary.criticalCount > 0
        ? "red"
        : baseData.summary.riskCount > 0 || baseData.summary.extraCount > 0
          ? "amber"
          : "green",
  };

  function clearFilters() {
    setSearch("");
    setSupplierFilter("ALL");
    setDocumentFilter("ALL");
    setReverseChargeFilter("ALL");
    setMinAmount("");
    setMaxAmount("");
    setSortKey("date");
    setSortDirection("desc");
    setSelectedPeriod("ALL");
    setActiveTab("all");
  }

  function handleExportPdf() {
    if (!exportPayload.results.length) {
      toast.error("No reconciliation results available to export.");
      return;
    }

    try {
      exportReconciliationPDF(exportPayload);
      toast.success(
        `PDF report downloaded (${
          selectedPeriod === "ALL" ? "All periods" : formatPeriodLabel(selectedPeriod)
        }).`,
      );
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to generate PDF report.",
      );
    }
  }

  function handleExportExcel() {
    if (!exportPayload.results.length) {
      toast.error("No reconciliation results available to export.");
      return;
    }

    try {
      exportReconciliationExcel(exportPayload);
      toast.success(
        `Excel report downloaded (${
          selectedPeriod === "ALL" ? "All periods" : formatPeriodLabel(selectedPeriod)
        }).`,
      );
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to generate Excel report.",
      );
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-sm uppercase tracking-[0.22em] text-slate-600">
              Risk intelligence engine
            </p>
            <h3 className="mt-3 text-2xl font-semibold text-slate-900">
              Run ITC risk analysis
            </h3>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
              Detect supplier filing gaps, amount mismatches, credit note reversals, and
              extra GSTR-2B records to protect Input Tax Credit under GST rules.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button
              size="lg"
              variant="secondary"
              onClick={handleExportPdf}
              disabled={!exportPayload.results.length}
            >
              <Download className="h-4 w-4" />
              Export PDF
            </Button>
            <Button
              size="lg"
              variant="secondary"
              onClick={handleExportExcel}
              disabled={!exportPayload.results.length}
            >
              <FileSpreadsheet className="h-4 w-4" />
              Export Excel
            </Button>
            <Button
              size="lg"
              onClick={runReconciliation}
              disabled={running || (!invoiceCount && !gstCount)}
            >
              {running ? "Running..." : "Run risk analysis"}
            </Button>
          </div>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <div className="min-w-0 rounded-2xl border border-slate-200 bg-white px-4 py-4">
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-slate-500">
              Books Invoices
            </p>
            <SummaryValue value={activeSummary.totalInvoices} className="text-slate-900" />
          </div>
          <div className="min-w-0 rounded-2xl border border-slate-200 bg-white px-4 py-4">
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-slate-500">
              Safe (Matched)
            </p>
            <SummaryValue value={activeSummary.safeCount} className="text-emerald-700" />
          </div>
          <div className="min-w-0 rounded-2xl border border-slate-200 bg-white px-4 py-4">
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-slate-500">
              Risk (Mismatch)
            </p>
            <SummaryValue value={activeSummary.riskCount} className="text-amber-700" />
          </div>
          <div className="min-w-0 rounded-2xl border border-slate-200 bg-white px-4 py-4">
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-slate-500">
              Critical (Unfiled)
            </p>
            <SummaryValue value={activeSummary.criticalCount} className="text-rose-700" />
          </div>
          <div className="min-w-0 rounded-2xl border border-slate-200 bg-white px-4 py-4">
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-slate-500">
              Extra in GSTR-2B
            </p>
            <SummaryValue value={activeSummary.extraCount} className="text-slate-700" />
          </div>
          <div className="min-w-0 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-4">
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-amber-800">
              ITC Exposure
            </p>
            <SummaryValue
              value={formatCurrency(activeSummary.totalRiskAmount)}
              className="text-amber-900"
            />
          </div>
        </div>
      </Card>

      <Card>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-[#163a63]" />
            <div>
              <p className="text-sm font-medium text-slate-900">
                GST Rule 36(4) & Section 16(2)(aa) ITC Classification{" "}
                {selectedMonth ? `(${selectedMonth.label})` : "(All Periods)"}
              </p>
              <p className="mt-1 text-xs leading-5 text-slate-600">
                Definitive ITC eligibility requires GSTR-2B reflection, valid tax invoice, receipt
                of goods/services, and non-blocked status under Section 17(5).
              </p>
            </div>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <div className="min-w-0 rounded-2xl border border-emerald-200 bg-emerald-50/60 px-4 py-3">
            <p className="text-xs font-medium text-emerald-800">Matched in GSTR-2B</p>
            <SummaryValue
              value={formatCurrency(activeSummary.matchedItcAmount ?? 0)}
              className="text-emerald-900"
            />
            <p className="mt-1 text-xs text-emerald-700">
              {activeSummary.hasConfirmedEligibilityData
                ? `Confirmed tax: ${formatCurrency(activeSummary.confirmedEligibleItcAmount ?? 0)}`
                : "Verify tax breakup & Sec 16 before final claim"}
            </p>
          </div>

          <div className="min-w-0 rounded-2xl border border-rose-200 bg-rose-50/60 px-4 py-3">
            <p className="text-xs font-medium text-rose-800">Pending Supplier Reporting</p>
            <SummaryValue
              value={formatCurrency(activeSummary.pendingReportingAmount ?? 0)}
              className="text-rose-900"
            />
            <p className="mt-1 text-xs text-rose-700">
              Missing in GSTR-2B — hold ITC claim
            </p>
          </div>

          <div className="min-w-0 rounded-2xl border border-amber-200 bg-amber-50/60 px-4 py-3">
            <p className="text-xs font-medium text-amber-800">Mismatches & Discrepancies</p>
            <SummaryValue
              value={formatCurrency(activeSummary.mismatchAmount ?? 0)}
              className="text-amber-900"
            />
            <p className="mt-1 text-xs text-amber-700">
              Amount or GSTIN difference requiring amendment
            </p>
          </div>

          <div className="min-w-0 rounded-2xl border border-violet-200 bg-violet-50/60 px-4 py-3">
            <p className="text-xs font-medium text-violet-800">Potential Reversals (CDNR)</p>
            <SummaryValue
              value={formatCurrency(activeSummary.potentialReversalAmount ?? 0)}
              className="text-violet-900"
            />
            <p className="mt-1 text-xs text-violet-700">
              Credit notes reducing net claimable ITC
            </p>
          </div>

          <div className="min-w-0 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
            <p className="text-xs font-medium text-slate-700">Unclaimed in Books (Extra)</p>
            <SummaryValue
              value={formatCurrency(activeSummary.unclaimedGstAmount ?? 0)}
              className="text-slate-900"
            />
            <p className="mt-1 text-xs text-slate-600">
              In GSTR-2B but missing from uploaded invoices
            </p>
          </div>
        </div>
      </Card>

      <Card>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm uppercase tracking-[0.22em] text-slate-600">
              Month-wise view
            </p>
            <h3 className="mt-2 text-xl font-semibold text-slate-900">
              Filing period summary
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by GST filing period"
              value={selectedPeriod}
              onChange={(event) => setSelectedPeriod(event.target.value)}
              className="h-11 rounded-2xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none"
            >
              <option value="ALL">All filing periods</option>
              {monthRows.map((month) => (
                <option key={month.period} value={month.period}>
                  {month.label} ({month.period})
                </option>
              ))}
            </select>
            {selectedPeriod !== "ALL" ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => setSelectedPeriod("ALL")}
              >
                Reset period
              </Button>
            ) : null}
          </div>
        </div>

        <div className="mt-5 overflow-x-auto">
          <table className="min-w-full border-separate border-spacing-y-2">
            <thead>
              <tr className="text-left text-xs uppercase tracking-[0.18em] text-slate-500">
                <th className="px-3 py-2">Month</th>
                <th className="px-3 py-2">Invoices</th>
                <th className="px-3 py-2">Safe</th>
                <th className="px-3 py-2">Risk</th>
                <th className="px-3 py-2">Critical</th>
                <th className="px-3 py-2">Extra</th>
                <th className="px-3 py-2">ITC at risk</th>
              </tr>
            </thead>
            <tbody>
              {monthRows.map((month) => (
                <tr
                  key={month.period}
                  className={`cursor-pointer rounded-2xl border transition ${
                    selectedPeriod === month.period
                      ? "border-[#163a63] bg-[#f3f7fb] font-medium"
                      : monthTone[month.tone]
                  }`}
                  onClick={() => setSelectedPeriod(month.period)}
                >
                  <td className="rounded-l-2xl px-3 py-3 font-medium">{month.label}</td>
                  <td className="px-3 py-3">{month.totalInvoices}</td>
                  <td className="px-3 py-3">{month.safeCount}</td>
                  <td className="px-3 py-3">{month.riskCount}</td>
                  <td className="px-3 py-3">{month.criticalCount}</td>
                  <td className="px-3 py-3">{month.extraCount}</td>
                  <td className="rounded-r-2xl px-3 py-3 font-semibold tabular-nums">
                    {formatCurrency(month.totalRiskAmount)}
                  </td>
                </tr>
              ))}
              <tr
                className={`cursor-pointer border ${
                  selectedPeriod === "ALL"
                    ? "border-[#163a63] bg-[#f3f7fb]"
                    : monthTone[totalsRow.tone]
                }`}
                onClick={() => setSelectedPeriod("ALL")}
              >
                <td className="rounded-l-2xl px-3 py-3 font-semibold">{totalsRow.label}</td>
                <td className="px-3 py-3 font-semibold">{totalsRow.totalInvoices}</td>
                <td className="px-3 py-3 font-semibold">{totalsRow.safeCount}</td>
                <td className="px-3 py-3 font-semibold">{totalsRow.riskCount}</td>
                <td className="px-3 py-3 font-semibold">{totalsRow.criticalCount}</td>
                <td className="px-3 py-3 font-semibold">{totalsRow.extraCount}</td>
                <td className="rounded-r-2xl px-3 py-3 font-semibold tabular-nums">
                  {formatCurrency(totalsRow.totalRiskAmount)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      {supplierGroups.length > 0 ? (
        <Card>
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <ShieldAlert className="h-5 w-5 text-[#163a63]" />
              <div>
                <p className="text-sm uppercase tracking-[0.22em] text-slate-600">
                  Supplier compliance
                </p>
                <h3 className="mt-1 text-xl font-semibold text-slate-900">
                  Supplier risk summary
                </h3>
              </div>
            </div>
            {supplierFilter !== "ALL" ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => setSupplierFilter("ALL")}
              >
                Show all suppliers
              </Button>
            ) : null}
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full border-separate border-spacing-y-2 text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-[0.18em] text-slate-500">
                  <th className="px-3 py-2">Supplier</th>
                  <th className="px-3 py-2">GSTIN</th>
                  <th className="px-3 py-2">Docs</th>
                  <th className="px-3 py-2">Safe</th>
                  <th className="px-3 py-2">Risk</th>
                  <th className="px-3 py-2">Critical</th>
                  <th className="px-3 py-2">Extra</th>
                  <th className="px-3 py-2 text-right">Risk Exposure</th>
                </tr>
              </thead>
              <tbody>
                {supplierGroups.slice(0, 8).map((group) => (
                  <tr
                    key={`${group.supplier}-${group.supplierGstin}`}
                    onClick={() => setSupplierFilter(group.supplier)}
                    className={`cursor-pointer rounded-2xl border transition ${
                      supplierFilter === group.supplier
                        ? "border-[#163a63] bg-[#f3f7fb]"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                    }`}
                  >
                    <td className="rounded-l-2xl px-3 py-2.5 font-medium text-slate-900">
                      {group.supplier}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-xs text-slate-600">
                      {group.supplierGstin || "N/A"}
                    </td>
                    <td className="px-3 py-2.5">{group.totalInvoices}</td>
                    <td className="px-3 py-2.5 text-emerald-700">{group.safe}</td>
                    <td className="px-3 py-2.5 text-amber-700">{group.risk}</td>
                    <td className="px-3 py-2.5 text-rose-700">{group.critical}</td>
                    <td className="px-3 py-2.5 text-slate-600">{group.extra}</td>
                    <td className="rounded-r-2xl px-3 py-2.5 text-right font-semibold tabular-nums text-slate-900">
                      {formatCurrency(group.riskAmount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      <Card>
        <div className="flex flex-wrap items-center gap-2" role="tablist">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2 text-sm font-medium transition ${
                activeTab === tab.key
                  ? "bg-[#163a63] text-white"
                  : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-xs ${
                  activeTab === tab.key
                    ? "bg-white/20 text-white"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {tabCounts[tab.key]}
              </span>
            </button>
          ))}
        </div>

        <div className="mt-6 grid gap-4 xl:grid-cols-6">
          <label className="xl:col-span-2">
            <span className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
              Search
            </span>
            <div className="mt-2 flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3">
              <Search className="h-4 w-4 text-slate-400" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Supplier, GSTIN, invoice no, amount"
                className="h-11 w-full bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400"
              />
            </div>
          </label>

          <label>
            <span className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
              Supplier
            </span>
            <select
              value={supplierFilter}
              onChange={(event) => setSupplierFilter(event.target.value)}
              className="mt-2 h-11 w-full rounded-2xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none"
            >
              <option value="ALL">All suppliers</option>
              {supplierOptions.map((supplier) => (
                <option key={supplier} value={supplier}>
                  {supplier}
                </option>
              ))}
            </select>
          </label>

          <label>
            <span className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
              Document
            </span>
            <select
              value={documentFilter}
              onChange={(event) =>
                setDocumentFilter(
                  event.target.value as "ALL" | "invoice" | "credit_note" | "debit_note",
                )
              }
              className="mt-2 h-11 w-full rounded-2xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none"
            >
              <option value="ALL">All documents</option>
              <option value="invoice">Invoices</option>
              <option value="credit_note">Credit notes</option>
              <option value="debit_note">Debit notes</option>
            </select>
          </label>

          <label>
            <span className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
              Reverse charge
            </span>
            <select
              value={reverseChargeFilter}
              onChange={(event) =>
                setReverseChargeFilter(event.target.value as "ALL" | "YES" | "NO")
              }
              className="mt-2 h-11 w-full rounded-2xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none"
            >
              <option value="ALL">All</option>
              <option value="YES">Yes</option>
              <option value="NO">No / unavailable</option>
            </select>
          </label>

          <div className="grid gap-4 sm:grid-cols-2 xl:col-span-2">
            <label>
              <span className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
                Min amount
              </span>
              <input
                value={minAmount}
                onChange={(event) => setMinAmount(event.target.value)}
                placeholder="0"
                inputMode="decimal"
                className="mt-2 h-11 w-full rounded-2xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none"
              />
            </label>
            <label>
              <span className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
                Max amount
              </span>
              <input
                value={maxAmount}
                onChange={(event) => setMaxAmount(event.target.value)}
                placeholder="100000"
                inputMode="decimal"
                className="mt-2 h-11 w-full rounded-2xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none"
              />
            </label>
          </div>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-[1fr_auto_auto_auto] md:items-end">
          <label>
            <span className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
              Sort by
            </span>
            <select
              value={sortKey}
              onChange={(event) => setSortKey(event.target.value as SortKey)}
              className="mt-2 h-11 w-full rounded-2xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none"
            >
              <option value="date">Document date</option>
              <option value="supplier">Supplier name</option>
              <option value="gstin">Supplier GSTIN</option>
              <option value="invoice">Invoice / Note number</option>
              <option value="amount">Amount</option>
              <option value="risk">ITC risk impact</option>
            </select>
          </label>

          <label>
            <span className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
              Direction
            </span>
            <select
              value={sortDirection}
              onChange={(event) => setSortDirection(event.target.value as SortDirection)}
              className="mt-2 h-11 w-full rounded-2xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none"
            >
              <option value="desc">Descending</option>
              <option value="asc">Ascending</option>
            </select>
          </label>

          <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
            Showing {rangeStart}-{rangeEnd} of {filteredItems.length} results
          </div>

          <Button type="button" variant="secondary" onClick={clearFilters}>
            Clear all filters
          </Button>
        </div>

        <div className="mt-6">
          {running ? (
            <div className="space-y-3">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : (
            <ResultList
              items={paginatedItems}
              emptyLabel={
                activeTab === "safe"
                  ? "No matched safe invoices found for the current filter."
                  : activeTab === "risk"
                    ? "No amount or GSTIN mismatch risks were found."
                    : activeTab === "critical"
                      ? "No critical ITC filing gaps were found."
                      : activeTab === "extra"
                        ? "No extra GSTR-2B records were found."
                        : "No reconciliation records match the current filters."
              }
            />
          )}
        </div>

        <div className="mt-6 flex items-center justify-between gap-4">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setPage((current) => Math.max(1, current - 1))}
            disabled={safePage === 1}
          >
            <ChevronLeft className="h-4 w-4" />
            Previous
          </Button>
          <p className="text-sm text-slate-600">
            Page {safePage} of {totalPages}
          </p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
            disabled={safePage === totalPages}
          >
            Next
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </Card>
    </div>
  );
}

