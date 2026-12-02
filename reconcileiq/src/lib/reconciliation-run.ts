import { normalizeInvoiceRecord } from "@/lib/normalize-invoice";
import { formatPeriodLabel, normalizePeriodCode } from "@/lib/utils";
import type {
  GstRecord,
  ItcEligibilityStatus,
  ReconciliationMonthSummary,
  ReconciliationRunItem,
  ReconciliationRunResponse,
  ReconciliationRunSummary,
  RiskStatus,
  SupplierRiskSummary,
} from "@/types/reconciliation";

type InvoiceRecordLike = Parameters<typeof normalizeInvoiceRecord>[0];

function normalize(value: string | null | undefined) {
  return (value ?? "").trim().toUpperCase();
}

function normalizeInvoiceKey(value: string | null | undefined) {
  return (value ?? "").trim().toUpperCase().replace(/[\s/_-]+/g, "");
}

function amountsMatch(left: number, right: number) {
  return Math.abs(left - right) < 1;
}

function isItcExplicitlyIneligible(record: GstRecord) {
  const availability = normalize(record.itc_availability);
  const sheet = normalize(record.source_sheet);
  if (
    availability === "N" ||
    availability === "NO" ||
    availability.includes("NOT AVAILABLE") ||
    availability.includes("INELIGIBLE")
  ) {
    return true;
  }
  if (sheet.includes("ITC NOT AVAILABLE") || sheet.includes("REJECTED")) {
    return true;
  }
  return false;
}

function isItcExplicitlyConfirmed(record: GstRecord) {
  const availability = normalize(record.itc_availability);
  return (
    (availability === "Y" ||
      availability === "YES" ||
      availability.includes("AVAILABLE")) &&
    !availability.includes("NOT")
  );
}

export function derivePeriod(primaryDate: string | null | undefined, fallbackPeriod?: string | null) {
  const normalizedFallback = normalizePeriodCode(fallbackPeriod);
  if (normalizedFallback) {
    return normalizedFallback;
  }

  if (!primaryDate) {
    return null;
  }

  const parsed = new Date(primaryDate);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  return `${String(parsed.getUTCMonth() + 1).padStart(2, "0")}${parsed.getUTCFullYear()}`;
}

function buildSupplierKey(supplierName: string, supplierGstin: string) {
  return `${normalize(supplierName)}::${normalize(supplierGstin)}`;
}

function addSupplierRisk(
  buckets: Map<string, SupplierRiskSummary>,
  item: ReconciliationRunItem,
) {
  const key = buildSupplierKey(item.supplierName, item.supplierGstin);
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

function addMonthSummary(
  buckets: Map<string, ReconciliationMonthSummary>,
  item: ReconciliationRunItem,
) {
  if (!item.period) {
    return;
  }

  const current = buckets.get(item.period) ?? {
    period: item.period,
    label: formatPeriodLabel(item.period),
    totalInvoices: 0,
    safeCount: 0,
    riskCount: 0,
    criticalCount: 0,
    extraCount: 0,
    totalRiskAmount: 0,
    matchedItcAmount: 0,
    potentialReversalAmount: 0,
    tone: "green" as const,
  };

  if (item.status !== "EXTRA") {
    current.totalInvoices += 1;
  }
  current.totalRiskAmount += item.riskAmount;

  if (item.status === "SAFE") {
    current.safeCount += 1;
    if (item.documentType === "credit_note") {
      current.potentialReversalAmount = (current.potentialReversalAmount ?? 0) + (item.gstAmount ?? item.invoiceAmount);
    } else {
      current.matchedItcAmount = (current.matchedItcAmount ?? 0) + (item.gstAmount ?? item.invoiceAmount);
    }
  }
  if (item.status === "RISK") {
    current.riskCount += 1;
    if (item.documentType === "credit_note") {
      current.potentialReversalAmount = (current.potentialReversalAmount ?? 0) + (item.gstAmount ?? item.invoiceAmount);
    }
  }
  if (item.status === "CRITICAL") current.criticalCount += 1;
  if (item.status === "EXTRA") {
    current.extraCount += 1;
    if (item.documentType === "credit_note") {
      current.potentialReversalAmount = (current.potentialReversalAmount ?? 0) + (item.gstAmount ?? 0);
    }
  }

  buckets.set(item.period, current);
}

function createItem(input: {
  status: RiskStatus;
  itcStatus: ItcEligibilityStatus;
  documentType: "invoice" | "credit_note" | "debit_note";
  period: string | null;
  supplierName: string;
  supplierGstin: string;
  invoiceId: string | null;
  gstRecordId: string | null;
  invoiceNumber: string;
  invoiceAmount: number;
  gstAmount: number | null;
  taxAmount?: number | null;
  reverseCharge: boolean | null;
  itcAvailability?: string | null;
  explanation: string;
  action: string;
  invoiceDate?: string | null;
  overrideRiskAmount?: number;
}): ReconciliationRunItem {
  const difference =
    input.gstAmount === null
      ? input.invoiceAmount
      : Math.abs(input.invoiceAmount - input.gstAmount);

  const riskAmount =
    typeof input.overrideRiskAmount === "number"
      ? input.overrideRiskAmount
      : input.status === "CRITICAL"
        ? input.invoiceAmount
        : input.status === "RISK"
          ? difference
          : 0;

  const { overrideRiskAmount: _unused, ...rest } = input;
  void _unused;

  return {
    ...rest,
    difference,
    riskAmount,
  };
}

export function computeSummaryFromItems(
  items: ReconciliationRunItem[],
  explicitInvoiceCount?: number,
): ReconciliationRunSummary {
  const safe = items.filter((item) => item.status === "SAFE");
  const risk = items.filter((item) => item.status === "RISK");
  const critical = items.filter((item) => item.status === "CRITICAL");
  const extra = items.filter((item) => item.status === "EXTRA");

  const matchedItcAmount = safe
    .filter((item) => item.documentType !== "credit_note")
    .reduce((sum, item) => sum + (item.gstAmount ?? item.invoiceAmount), 0);

  const confirmedEligibleItems = safe.filter(
    (item) => item.itcStatus === "confirmed_eligible" && item.documentType !== "credit_note",
  );
  const confirmedEligibleItcAmount = confirmedEligibleItems.reduce(
    (sum, item) => sum + (item.taxAmount ?? item.gstAmount ?? item.invoiceAmount),
    0,
  );

  const pendingReportingAmount = critical.reduce((sum, item) => sum + item.riskAmount, 0);
  const mismatchAmount = risk
    .filter((item) => item.itcStatus !== "ineligible")
    .reduce((sum, item) => sum + item.riskAmount, 0);

  const potentialReversalAmount = items
    .filter((item) => item.documentType === "credit_note")
    .reduce((sum, item) => sum + (item.gstAmount ?? item.invoiceAmount), 0);

  const ineligibleItcAmount = risk
    .filter((item) => item.itcStatus === "ineligible")
    .reduce((sum, item) => sum + item.riskAmount, 0);

  const unclaimedGstAmount = extra
    .filter((item) => item.documentType !== "credit_note")
    .reduce((sum, item) => sum + (item.gstAmount ?? 0), 0);

  const totalInvoices =
    typeof explicitInvoiceCount === "number"
      ? explicitInvoiceCount
      : safe.length + risk.length + critical.length;

  return {
    totalInvoices,
    safeCount: safe.length,
    riskCount: risk.length,
    criticalCount: critical.length,
    extraCount: extra.length,
    totalRiskAmount: [...risk, ...critical].reduce((sum, item) => sum + item.riskAmount, 0),
    matchedItcAmount,
    confirmedEligibleItcAmount,
    pendingReportingAmount,
    mismatchAmount,
    potentialReversalAmount,
    ineligibleItcAmount,
    unclaimedGstAmount,
    hasConfirmedEligibilityData: confirmedEligibleItems.length > 0,
  };
}

export function filterReconciliationByPeriod(
  run: ReconciliationRunResponse,
  period: string,
): ReconciliationRunResponse {
  if (!period || period === "ALL") {
    return run;
  }

  const safe = run.safe.filter((item) => item.period === period);
  const risk = run.risk.filter((item) => item.period === period);
  const critical = run.critical.filter((item) => item.period === period);
  const extra = run.extra.filter((item) => item.period === period);
  const allScoped = [...safe, ...risk, ...critical, ...extra];

  const supplierGroupsMap = new Map<string, SupplierRiskSummary>();
  for (const item of allScoped) {
    addSupplierRisk(supplierGroupsMap, item);
  }

  const supplierGroups = Array.from(supplierGroupsMap.values()).sort((left, right) => {
    if (right.riskAmount !== left.riskAmount) {
      return right.riskAmount - left.riskAmount;
    }
    return left.supplier.localeCompare(right.supplier);
  });

  return {
    safe,
    risk,
    critical,
    extra,
    supplierGroups,
    months: run.months,
    summary: computeSummaryFromItems(allScoped, safe.length + risk.length + critical.length),
  };
}

export function buildReconciliationRun(
  rawInvoices: InvoiceRecordLike[],
  gstRecords: GstRecord[],
): ReconciliationRunResponse {
  const invoices = rawInvoices.map((invoice) => normalizeInvoiceRecord(invoice));
  const usedGstIds = new Set<string>();
  const safe: ReconciliationRunItem[] = [];
  const risk: ReconciliationRunItem[] = [];
  const critical: ReconciliationRunItem[] = [];
  const extra: ReconciliationRunItem[] = [];

  for (const invoice of invoices) {
    const invNum = normalizeInvoiceKey(invoice.invoice_number);
    const invGstin = normalize(invoice.vendor_gstin);

    const exactCandidate =
      invGstin
        ? gstRecords.find(
            (record) =>
              !usedGstIds.has(record.id) &&
              normalizeInvoiceKey(record.invoice_number) === invNum &&
              normalize(record.vendor_gstin) === invGstin,
          )
        : undefined;

    const candidate =
      exactCandidate ??
      gstRecords.find(
        (record) =>
          !usedGstIds.has(record.id) &&
          normalizeInvoiceKey(record.invoice_number) === invNum,
      );

    if (!candidate) {
      critical.push(
        createItem({
          status: "CRITICAL",
          itcStatus: "pending_supplier_reporting",
          documentType: "invoice",
          period: derivePeriod(invoice.date ?? invoice.created_at, invoice.period),
          supplierName: invoice.vendor_name,
          supplierGstin: invoice.vendor_gstin,
          invoiceId: invoice.id,
          gstRecordId: null,
          invoiceNumber: invoice.invoice_number,
          invoiceAmount: invoice.amount,
          gstAmount: null,
          taxAmount: null,
          reverseCharge: null,
          itcAvailability: null,
          explanation:
            "Supplier has not reported this invoice in GSTR-2B (Pending supplier reporting). Provisional ITC cannot be claimed under Section 16(2)(aa).",
          action: "Follow up with supplier to report this invoice in GSTR-1/IFF and hold ITC claim until reflected in GSTR-2B.",
          invoiceDate: invoice.date ?? invoice.created_at,
        }),
      );
      continue;
    }

    usedGstIds.add(candidate.id);

    const gstinMismatch =
      Boolean(invGstin) &&
      Boolean(normalize(candidate.vendor_gstin)) &&
      invGstin !== normalize(candidate.vendor_gstin);

    const ineligible = isItcExplicitlyIneligible(candidate);
    const confirmedEligible =
      isItcExplicitlyConfirmed(candidate) &&
      (candidate.total_tax ?? 0) > 0 &&
      !gstinMismatch &&
      !ineligible;

    const resolvedPeriod = derivePeriod(
      candidate.invoice_date ?? invoice.date ?? invoice.created_at,
      candidate.filing_period ?? invoice.period,
    );

    if (ineligible) {
      risk.push(
        createItem({
          status: "RISK",
          itcStatus: "ineligible",
          documentType: candidate.document_type,
          period: resolvedPeriod,
          supplierName: invoice.vendor_name || candidate.vendor_name,
          supplierGstin: invoice.vendor_gstin || candidate.vendor_gstin,
          invoiceId: invoice.id,
          gstRecordId: candidate.id,
          invoiceNumber: invoice.invoice_number,
          invoiceAmount: invoice.amount,
          gstAmount: candidate.amount,
          taxAmount: candidate.total_tax ?? null,
          reverseCharge: candidate.reverse_charge ?? null,
          itcAvailability: candidate.itc_availability ?? "No",
          overrideRiskAmount: candidate.amount || invoice.amount,
          explanation: `GSTR-2B marks ITC as Not Available${
            candidate.reason ? ` (${candidate.reason})` : ""
          }. ITC cannot be claimed even though the invoice is present.`,
          action: "Do not claim ITC in GSTR-3B (or move to Table 4(D)(2) ineligible ITC).",
          invoiceDate: candidate.invoice_date ?? invoice.date ?? invoice.created_at,
        }),
      );
      continue;
    }

    if (gstinMismatch) {
      risk.push(
        createItem({
          status: "RISK",
          itcStatus: "mismatched",
          documentType: candidate.document_type,
          period: resolvedPeriod,
          supplierName: invoice.vendor_name || candidate.vendor_name,
          supplierGstin: invoice.vendor_gstin || candidate.vendor_gstin,
          invoiceId: invoice.id,
          gstRecordId: candidate.id,
          invoiceNumber: invoice.invoice_number,
          invoiceAmount: invoice.amount,
          gstAmount: candidate.amount,
          taxAmount: candidate.total_tax ?? null,
          reverseCharge: candidate.reverse_charge ?? null,
          itcAvailability: candidate.itc_availability ?? null,
          overrideRiskAmount: Math.max(
            Math.abs(invoice.amount - candidate.amount),
            invoice.amount,
          ),
          explanation: `Invoice number matches, but Supplier GSTIN on invoice (${invoice.vendor_gstin}) differs from GSTR-2B (${candidate.vendor_gstin}).`,
          action: "Verify supplier GSTIN on the purchase invoice before claiming ITC.",
          invoiceDate: candidate.invoice_date ?? invoice.date ?? invoice.created_at,
        }),
      );
      continue;
    }

    if (amountsMatch(invoice.amount, candidate.amount)) {
      const rcmNote = candidate.reverse_charge
        ? " Supply attracts Reverse Charge (RCM): recipient must discharge tax liability in cash before claiming ITC."
        : "";
      const eligibilityNote =
        candidate.document_type === "credit_note"
          ? "Credit note matches GSTR-2B record. Ensure corresponding ITC reversal is recorded in GSTR-3B."
          : candidate.document_type === "debit_note"
            ? confirmedEligible
              ? `Debit note matches GSTR-2B with confirmed ITC availability.${rcmNote}`
              : `Debit note matches GSTR-2B record. Verify Section 16 conditions for additional ITC.${rcmNote}`
            : confirmedEligible
              ? `Invoice matches GSTR-2B with confirmed ITC availability.${rcmNote}`
              : `Invoice matches GSTR-2B record (Matched ITC; verify tax components & Section 16 eligibility before final claim).${rcmNote}`;

      safe.push(
        createItem({
          status: "SAFE",
          itcStatus:
            candidate.document_type === "credit_note"
              ? "reversal_required"
              : confirmedEligible
                ? "confirmed_eligible"
                : "matched_pending_verification",
          documentType: candidate.document_type,
          period: resolvedPeriod,
          supplierName: invoice.vendor_name || candidate.vendor_name,
          supplierGstin: invoice.vendor_gstin || candidate.vendor_gstin,
          invoiceId: invoice.id,
          gstRecordId: candidate.id,
          invoiceNumber: invoice.invoice_number,
          invoiceAmount: invoice.amount,
          gstAmount: candidate.amount,
          taxAmount: candidate.total_tax ?? null,
          reverseCharge: candidate.reverse_charge ?? null,
          itcAvailability: candidate.itc_availability ?? null,
          explanation: eligibilityNote,
          action:
            candidate.document_type === "credit_note"
              ? "Reduce/reverse ITC in GSTR-3B Table 4(B) as per credit note value."
              : candidate.reverse_charge
                ? "Pay RCM liability in GSTR-3B Table 3.1(d) to claim eligible ITC."
                : "No supplier follow-up needed.",
          invoiceDate: candidate.invoice_date ?? invoice.date ?? invoice.created_at,
        }),
      );
      continue;
    }

    const formattedDiff = new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2,
    }).format(Math.abs(invoice.amount - candidate.amount));

    risk.push(
      createItem({
        status: "RISK",
        itcStatus:
          candidate.document_type === "credit_note" ? "reversal_required" : "mismatched",
        documentType: candidate.document_type,
        period: resolvedPeriod,
        supplierName: invoice.vendor_name || candidate.vendor_name,
        supplierGstin: invoice.vendor_gstin || candidate.vendor_gstin,
        invoiceId: invoice.id,
        gstRecordId: candidate.id,
        invoiceNumber: invoice.invoice_number,
        invoiceAmount: invoice.amount,
        gstAmount: candidate.amount,
        taxAmount: candidate.total_tax ?? null,
        reverseCharge: candidate.reverse_charge ?? null,
        itcAvailability: candidate.itc_availability ?? null,
        explanation: `${
          candidate.document_type === "credit_note"
            ? "Credit note"
            : candidate.document_type === "debit_note"
              ? "Debit note"
              : "Invoice"
        } amount differs by ${formattedDiff} between purchase register and GSTR-2B. ${
          invoice.amount > candidate.amount
            ? "Supplier reported a lower value in GSTR-1 (potential short-reporting)."
            : "GSTR-2B value exceeds uploaded invoice amount."
        }`,
        action:
          candidate.document_type === "credit_note"
            ? "Verify credit note value and ensure accurate ITC reversal with supplier."
            : candidate.document_type === "debit_note"
              ? "Verify debit note value and tax differential with supplier."
              : "Restrict ITC claim to GSTR-2B reported tax and ask supplier to amend GSTR-1 for the difference.",
        invoiceDate: candidate.invoice_date ?? invoice.date ?? invoice.created_at,
      }),
    );
  }

  for (const record of gstRecords) {
    if (usedGstIds.has(record.id)) {
      continue;
    }

    extra.push(
      createItem({
        status: "EXTRA",
        itcStatus:
          record.document_type === "credit_note"
            ? "reversal_required"
            : "unclaimed_in_books",
        documentType: record.document_type,
        period: derivePeriod(record.invoice_date, record.filing_period),
        supplierName: record.vendor_name,
        supplierGstin: record.vendor_gstin,
        invoiceId: null,
        gstRecordId: record.id,
        invoiceNumber: record.invoice_number,
        invoiceAmount: 0,
        gstAmount: record.amount,
        taxAmount: record.total_tax ?? null,
        reverseCharge: record.reverse_charge ?? null,
        itcAvailability: record.itc_availability ?? null,
        explanation:
          record.document_type === "credit_note"
            ? "GSTR-2B contains a supplier credit note not uploaded in Nena. Unrecorded credit notes can cause excess ITC claims and interest penalties."
            : record.document_type === "debit_note"
              ? "GSTR-2B contains a supplier debit note not uploaded in Nena."
              : "GSTR-2B record exists, but no matching purchase invoice was uploaded in Nena (unclaimed in books or invoice number typo).",
        action:
          record.document_type === "credit_note"
            ? "Verify supplier credit note and record ITC reversal in books and GSTR-3B."
            : record.document_type === "debit_note"
              ? "Check whether the supplier debit note was missed during upload."
              : "Upload the missing purchase invoice or verify if the invoice number was recorded differently.",
        invoiceDate: record.invoice_date,
      }),
    );
  }

  const supplierGroupsMap = new Map<string, SupplierRiskSummary>();
  const monthBuckets = new Map<string, ReconciliationMonthSummary>();
  const allItems = [...safe, ...risk, ...critical, ...extra];

  for (const item of allItems) {
    addSupplierRisk(supplierGroupsMap, item);
    addMonthSummary(monthBuckets, item);
  }

  const supplierGroups = Array.from(supplierGroupsMap.values()).sort((left, right) => {
    if (right.riskAmount !== left.riskAmount) {
      return right.riskAmount - left.riskAmount;
    }
    return left.supplier.localeCompare(right.supplier);
  });

  const months = Array.from(monthBuckets.values())
    .map((month): ReconciliationMonthSummary => {
      const tone: ReconciliationMonthSummary["tone"] =
        month.criticalCount > 0
          ? "red"
          : month.riskCount > 0 || month.extraCount > 0
            ? "amber"
            : "green";

      return {
        ...month,
        tone,
      };
    })
    .sort((left, right) => {
      const leftYearMonth = `${left.period.slice(2)}${left.period.slice(0, 2)}`;
      const rightYearMonth = `${right.period.slice(2)}${right.period.slice(0, 2)}`;
      return rightYearMonth.localeCompare(leftYearMonth);
    });

  return {
    safe,
    risk,
    critical,
    extra,
    supplierGroups,
    months,
    summary: computeSummaryFromItems(allItems, invoices.length),
  };
}

