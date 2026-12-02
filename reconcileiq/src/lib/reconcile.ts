import type { Invoice } from "@/types/invoice";
import type {
  GstRecord,
  ReconciliationRecord,
  ReconciliationStatus,
} from "@/types/reconciliation";

function normalize(value: string | null | undefined) {
  return (value ?? "").trim().toUpperCase();
}

function amountsMatch(invoiceAmount: number, gstAmount: number) {
  return Math.abs(invoiceAmount - gstAmount) < 0.5;
}

function findCandidate(
  invoice: Invoice,
  gstRecords: GstRecord[],
  usedGstIds?: Set<string>,
) {
  const invoiceNumber = normalize(invoice.invoice_number);
  const vendorGstin = normalize(invoice.vendor_gstin);
  const available = usedGstIds
    ? gstRecords.filter((record) => !usedGstIds.has(record.id))
    : gstRecords;

  return (
    available.find(
      (record) =>
        normalize(record.invoice_number) === invoiceNumber &&
        Boolean(vendorGstin) &&
        normalize(record.vendor_gstin) === vendorGstin,
    ) ??
    available.find((record) => normalize(record.invoice_number) === invoiceNumber) ??
    null
  );
}

export function reconcileInvoice(
  invoice: Invoice,
  gstRecords: GstRecord[],
  userId: string,
  usedGstIds?: Set<string>,
): ReconciliationRecord {
  const candidate = findCandidate(invoice, gstRecords, usedGstIds);

  if (!candidate) {
    return {
      user_id: userId,
      invoice_id: invoice.id,
      gst_record_id: null,
      status: "missing",
      matched_fields: [],
      mismatched_fields: ["invoice_number", "vendor_gstin"],
      summary: "No GST record found for this invoice (Pending supplier reporting).",
    };
  }

  usedGstIds?.add(candidate.id);

  const matchedFields: string[] = [];
  const mismatchedFields: string[] = [];

  if (normalize(invoice.invoice_number) === normalize(candidate.invoice_number)) {
    matchedFields.push("invoice_number");
  } else {
    mismatchedFields.push("invoice_number");
  }

  const invGstin = normalize(invoice.vendor_gstin);
  const candGstin = normalize(candidate.vendor_gstin);
  if (!invGstin || !candGstin || invGstin === candGstin) {
    matchedFields.push("vendor_gstin");
  } else {
    mismatchedFields.push("vendor_gstin");
  }

  if (amountsMatch(Number(invoice.amount), Number(candidate.amount))) {
    matchedFields.push("amount");
  } else {
    mismatchedFields.push("amount");
  }

  const status: ReconciliationStatus = mismatchedFields.length ? "mismatched" : "matched";

  return {
    user_id: userId,
    invoice_id: invoice.id,
    gst_record_id: candidate.id,
    status,
    matched_fields: matchedFields,
    mismatched_fields: mismatchedFields,
    summary:
      status === "matched"
        ? "Invoice matched successfully against GST records."
        : "Invoice found, but one or more fields do not match GST records.",
  };
}

export function reconcileInvoices(
  invoices: Invoice[],
  gstRecords: GstRecord[],
  userId: string,
) {
  const usedGstIds = new Set<string>();
  return invoices.map((invoice) => reconcileInvoice(invoice, gstRecords, userId, usedGstIds));
}

