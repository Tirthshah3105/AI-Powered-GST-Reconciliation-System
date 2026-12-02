import type { Invoice, InvoiceStatus } from "@/types/invoice";

type InvoiceLike = Partial<Invoice> & {
  status?: string | null;
  total_amount?: number | string | null;
  taxable_amount?: number | string | null;
  file_url?: string | null;
  invoice_date?: string | null;
  period?: string | null;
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

function normalizeStatus(status: string | null | undefined): InvoiceStatus {
  switch ((status ?? "").toLowerCase()) {
    case "matched":
      return "matched";
    case "mismatched":
      return "mismatched";
    case "missing":
    case "missing_in_gstr":
      return "missing";
    default:
      return "uploaded";
  }
}

export function normalizeInvoiceRecord(invoice: InvoiceLike): Invoice {
  const resolvedDate =
    typeof invoice.date === "string" && invoice.date
      ? invoice.date
      : typeof invoice.invoice_date === "string" && invoice.invoice_date
        ? invoice.invoice_date
        : null;

  return {
    id: invoice.id ?? "",
    user_id: invoice.user_id ?? "",
    file_name: invoice.file_name ?? "",
    storage_path: invoice.storage_path ?? invoice.file_url ?? "",
    vendor_name: invoice.vendor_name ?? "Unknown vendor",
    vendor_gstin: invoice.vendor_gstin ?? "",
    invoice_number: invoice.invoice_number ?? "Unknown invoice",
    date: resolvedDate,
    invoice_date: resolvedDate,
    period: typeof invoice.period === "string" && invoice.period ? invoice.period : null,
    amount:
      toNumber(invoice.amount) ||
      toNumber(invoice.total_amount) ||
      toNumber(invoice.taxable_amount),
    extracted_payload: invoice.extracted_payload ?? null,
    reconciliation_status: normalizeStatus(
      invoice.reconciliation_status ?? invoice.status ?? "uploaded",
    ),
    created_at: invoice.created_at ?? new Date(0).toISOString(),
  };
}

