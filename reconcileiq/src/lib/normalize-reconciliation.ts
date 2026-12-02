import { normalizeInvoiceRecord } from "@/lib/normalize-invoice";
import type { Invoice } from "@/types/invoice";
import type { GstRecord, ReconciliationRecord, ReconciliationStatus } from "@/types/reconciliation";

type GstRecordLike = {
  id?: string;
  user_id?: string;
  vendor_name?: string | null;
  vendor_gstin?: string | null;
  invoice_number?: string | null;
  invoice_date?: string | null;
  amount?: number | string | null;
  filing_period?: string | null;
  document_type?: string | null;
  created_at?: string | null;
  supplier_name?: string | null;
  supplier_gstin?: string | null;
  total_value?: number | string | null;
  taxable_value?: number | string | null;
  period?: string | null;
};

type ReconciliationResultLike = {
  id?: string;
  user_id?: string;
  invoice_id?: string;
  gst_record_id?: string | null;
  gstr2a_id?: string | null;
  status?: string | null;
  matched_fields?: string[] | null;
  mismatched_fields?: string[] | string | null;
  mismatch_fields?: Record<string, unknown> | string[] | null;
  summary?: string | null;
  created_at?: string | null;
};

function toNumber(value: number | string | null | undefined) {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : 0;
  }

  if (typeof value === "string") {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  return 0;
}

export function normalizeInvoiceForReconciliation(invoice: Partial<Invoice>) {
  return normalizeInvoiceRecord(invoice);
}

export function normalizeGstRecord(record: GstRecordLike): GstRecord {
  return {
    id: record.id ?? "",
    user_id: record.user_id ?? "",
    vendor_name: record.vendor_name ?? record.supplier_name ?? "Unknown vendor",
    vendor_gstin: record.vendor_gstin ?? record.supplier_gstin ?? "",
    invoice_number: record.invoice_number ?? "",
    invoice_date: record.invoice_date ?? null,
    amount: toNumber(record.amount) || toNumber(record.total_value) || toNumber(record.taxable_value),
    filing_period: record.filing_period ?? record.period ?? null,
    document_type:
      record.document_type === "credit_note"
        ? "credit_note"
        : record.document_type === "debit_note"
          ? "debit_note"
          : "invoice",
    created_at: record.created_at ?? new Date(0).toISOString(),
  };
}

function normalizeStatus(status: string | null | undefined): ReconciliationStatus {
  switch ((status ?? "").toLowerCase()) {
    case "matched":
      return "matched";
    case "mismatched":
      return "mismatched";
    case "missing":
    case "missing_in_gstr":
      return "missing";
    default:
      return "missing";
  }
}

export function normalizeReconciliationResult(
  result: ReconciliationResultLike,
): ReconciliationRecord {
  return {
    id: result.id,
    user_id: result.user_id ?? "",
    invoice_id: result.invoice_id ?? "",
    gst_record_id: result.gst_record_id ?? result.gstr2a_id ?? null,
    status: normalizeStatus(result.status),
    matched_fields: result.matched_fields ?? [],
    mismatched_fields: Array.isArray(result.mismatched_fields)
      ? result.mismatched_fields
      : Array.isArray(result.mismatch_fields)
        ? result.mismatch_fields
        : [],
    summary: result.summary ?? "Reconciliation result generated.",
    created_at: result.created_at ?? undefined,
  };
}
