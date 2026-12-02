import type { SupabaseClient } from "@supabase/supabase-js";
import {
  normalizeGstRecordForEngine,
  normalizeGstRecordForUi,
  type ParsedGstRow,
} from "@/services/gst.service";
import type { GstImportRecord, GstRecord } from "@/types/reconciliation";

function isMissingTableError(message: string) {
  return (
    message.includes("Could not find the table") ||
    (message.includes("relation") && message.includes("does not exist"))
  );
}

function normalizeKey(
  invoiceNumber: string,
  vendorGstin: string,
  amount: number,
  documentType = "invoice",
) {
  return `${invoiceNumber.trim().toUpperCase()}::${vendorGstin.trim().toUpperCase()}::${Math.abs(amount).toFixed(2)}::${documentType}`;
}

export async function listGstRecords(
  admin: SupabaseClient,
  userId: string,
): Promise<GstImportRecord[]> {
  const modern = await admin
    .from("gst_records")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (!modern.error) {
    return (modern.data ?? []).map((record) => normalizeGstRecordForUi(record));
  }

  if (!isMissingTableError(modern.error.message)) {
    throw new Error(modern.error.message);
  }

  const gstr2b = await admin
    .from("gstr2b_records")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (!gstr2b.error) {
    return (gstr2b.data ?? []).map((record) => normalizeGstRecordForUi(record));
  }

  if (!isMissingTableError(gstr2b.error.message)) {
    throw new Error(gstr2b.error.message);
  }

  const legacy = await admin
    .from("gstr2a_records")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (legacy.error) {
    if (isMissingTableError(legacy.error.message)) {
      return [];
    }
    throw new Error(legacy.error.message);
  }

  return (legacy.data ?? []).map((record) => normalizeGstRecordForUi(record));
}

export async function listGstRecordsForReconciliation(
  admin: SupabaseClient,
  userId: string,
): Promise<GstRecord[]> {
  const records = await listGstRecords(admin, userId);
  return records.map((record) => normalizeGstRecordForEngine(record));
}

export async function insertGstRecords(
  admin: SupabaseClient,
  userId: string,
  rows: ParsedGstRow[],
  metadata?: {
    importFileName?: string | null;
    importedAt?: string | null;
    filingPeriod?: string | null;
  },
) {
  const existingRecords = await listGstRecords(admin, userId);
  const existingKeys = new Set(
    existingRecords.map((record) =>
      normalizeKey(
        record.invoice_number,
        record.vendor_gstin,
        record.amount,
        record.document_type,
      ),
    ),
  );

  const uniqueRows = rows.filter((row) => {
    const key = normalizeKey(row.invoiceNumber, row.vendorGstin, row.amount, row.documentType);
    if (existingKeys.has(key)) {
      return false;
    }
    existingKeys.add(key);
    return true;
  });

  if (!uniqueRows.length) {
    return { inserted: 0, skipped: rows.length };
  }

  const fullModernPayload = uniqueRows.map((row) => ({
    user_id: userId,
    vendor_name: row.vendorName,
    vendor_gstin: row.vendorGstin,
    invoice_number: row.invoiceNumber,
    amount: row.amount,
    taxable_value: row.taxableValue,
    igst: row.igst,
    cgst: row.cgst,
    sgst: row.sgst,
    cess: row.cess,
    reverse_charge: row.reverseCharge,
    itc_availability: row.itcAvailability,
    filing_period: row.filingPeriod ?? metadata?.filingPeriod ?? null,
    invoice_date: row.invoiceDate,
    document_type: row.documentType,
    source_sheet: row.sourceSheet,
    import_file_name: metadata?.importFileName ?? null,
    imported_at: metadata?.importedAt ?? null,
  }));

  const fullModernInsert = await admin.from("gst_records").insert(fullModernPayload);
  if (!fullModernInsert.error) {
    return { inserted: uniqueRows.length, skipped: rows.length - uniqueRows.length };
  }

  if (!isMissingTableError(fullModernInsert.error.message)) {
    const modernPayload = uniqueRows.map((row) => ({
      user_id: userId,
      vendor_name: row.vendorName,
      vendor_gstin: row.vendorGstin,
      invoice_number: row.invoiceNumber,
      amount: row.amount,
      filing_period: row.filingPeriod ?? metadata?.filingPeriod ?? null,
      invoice_date: row.invoiceDate,
      document_type: row.documentType,
      source_sheet: row.sourceSheet,
      import_file_name: metadata?.importFileName ?? null,
      imported_at: metadata?.importedAt ?? null,
    }));

    const modernInsert = await admin.from("gst_records").insert(modernPayload);
    if (!modernInsert.error) {
      return { inserted: uniqueRows.length, skipped: rows.length - uniqueRows.length };
    }

    const fallbackModernPayload = uniqueRows.map((row) => ({
      user_id: userId,
      vendor_name: row.vendorName,
      vendor_gstin: row.vendorGstin,
      invoice_number: row.invoiceNumber,
      amount: row.amount,
      filing_period: row.filingPeriod ?? metadata?.filingPeriod ?? null,
    }));

    const fallbackModernInsert = await admin.from("gst_records").insert(fallbackModernPayload);
    if (!fallbackModernInsert.error) {
      return { inserted: uniqueRows.length, skipped: rows.length - uniqueRows.length };
    }

    throw new Error(fallbackModernInsert.error.message);
  }

  const legacyPayload = uniqueRows.map((row) => ({
    user_id: userId,
    supplier_name: row.vendorName,
    supplier_gstin: row.vendorGstin,
    invoice_number: row.invoiceNumber,
    invoice_date: row.invoiceDate ? row.invoiceDate.slice(0, 10) : null,
    total_value: row.documentType === "credit_note" ? -Math.abs(row.amount) : row.amount,
    taxable_value:
      row.documentType === "credit_note"
        ? -Math.abs(row.taxableValue ?? row.amount)
        : (row.taxableValue ?? row.amount),
    igst: row.igst,
    cgst: row.cgst,
    sgst: row.sgst,
    period: row.filingPeriod ?? metadata?.filingPeriod ?? null,
    document_type: row.documentType,
    source_sheet: row.sourceSheet,
    import_file_name: metadata?.importFileName ?? null,
    imported_at: metadata?.importedAt ?? null,
  }));

  const legacyInsert = await admin.from("gstr2a_records").insert(legacyPayload);
  if (!legacyInsert.error) {
    return { inserted: uniqueRows.length, skipped: rows.length - uniqueRows.length };
  }

  const liveGstr2aPayload = uniqueRows.map((row) => {
    const sign = row.documentType === "credit_note" ? -1 : 1;
    const signedAmount = sign * Math.abs(row.amount);
    const signedTaxable =
      row.taxableValue !== null ? sign * Math.abs(row.taxableValue) : signedAmount;
    const signedTax = row.totalTax !== null ? sign * Math.abs(row.totalTax) : null;

    return {
      user_id: userId,
      gstin: row.vendorGstin || null,
      supplier_gstin: row.vendorGstin,
      vendor_name: row.vendorName,
      supplier_name: row.vendorName,
      invoice_number: row.invoiceNumber,
      invoice_date: row.invoiceDate ? row.invoiceDate.slice(0, 10) : null,
      taxable_value: signedTaxable,
      igst: row.igst !== null ? sign * Math.abs(row.igst) : null,
      cgst: row.cgst !== null ? sign * Math.abs(row.cgst) : null,
      sgst: row.sgst !== null ? sign * Math.abs(row.sgst) : null,
      cess: row.cess !== null ? sign * Math.abs(row.cess) : null,
      tax_amount: signedTax,
      total_amount: signedAmount,
      total_value: signedAmount,
      period: row.filingPeriod ?? metadata?.filingPeriod ?? null,
    };
  });

  const liveGstr2aInsert = await admin.from("gstr2a_records").insert(liveGstr2aPayload);
  if (!liveGstr2aInsert.error) {
    return { inserted: uniqueRows.length, skipped: rows.length - uniqueRows.length };
  }

  const fallbackLegacyPayload = uniqueRows.map((row) => {
    const sign = row.documentType === "credit_note" ? -1 : 1;
    return {
      user_id: userId,
      supplier_name: row.vendorName,
      supplier_gstin: row.vendorGstin,
      invoice_number: row.invoiceNumber,
      invoice_date: row.invoiceDate ? row.invoiceDate.slice(0, 10) : null,
      total_value: sign * Math.abs(row.amount),
      taxable_value: sign * Math.abs(row.taxableValue ?? row.amount),
      period: row.filingPeriod ?? metadata?.filingPeriod ?? null,
    };
  });

  const fallbackLegacyInsert = await admin.from("gstr2a_records").insert(fallbackLegacyPayload);
  if (fallbackLegacyInsert.error) {
    throw new Error(fallbackLegacyInsert.error.message);
  }

  return { inserted: uniqueRows.length, skipped: rows.length - uniqueRows.length };
}

