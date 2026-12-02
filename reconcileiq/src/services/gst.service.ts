import * as XLSX from "xlsx";
import { normalizePeriodCode } from "@/lib/utils";
import type { GstImportRecord, GstRecord } from "@/types/reconciliation";

export type GstDocumentType = "invoice" | "credit_note" | "debit_note";

export type ParsedGstRow = {
  vendorGstin: string;
  vendorName: string;
  invoiceNumber: string;
  invoiceDate: string | null;
  amount: number;
  taxableValue: number | null;
  igst: number | null;
  cgst: number | null;
  sgst: number | null;
  cess: number | null;
  totalTax: number | null;
  reverseCharge: boolean | null;
  itcAvailability: string | null;
  reason: string | null;
  filingPeriod: string | null;
  documentType: GstDocumentType;
  sourceSheet: string;
};

export type ParsedGstWorkbook = {
  rows: ParsedGstRow[];
  filingPeriod: string | null;
  detectedSheets: string[];
  skippedInvalidRows: number;
  duplicatesInFile: number;
};

const ignoredSheetKeywords = [
  "readme",
  "read me",
  "help",
  "instruction",
  "master",
  "itc available",
  "itc not available",
  "itc reversal",
  "itc rejected",
  "summary",
  "overview",
];

const headerAliases = {
  vendorGstin: [
    "gstin of supplier",
    "gstin/uin of supplier",
    "supplier gstin",
    "supplier gstin/uin",
    "gstin/uin of recipient",
    "gstin",
    "gstin uin",
    "gstin/uim",
    "ctin",
  ],
  vendorName: [
    "trade/legal name",
    "trade/legal name of supplier",
    "supplier name",
    "trade name",
    "legal name",
    "vendor name",
    "name of supplier",
    "name",
  ],
  invoiceNumber: [
    "invoice number",
    "invoice no",
    "invoice no.",
    "invoice details invoice number",
    "invoice number of reg recipient",
    "inv no",
    "inv no.",
    "document number",
    "bill no",
    "note number",
    "note/refund voucher number",
    "note/refund voucher details note number",
    "cdn note number",
    "credit/debit note number",
    "bill of entry number",
    "boe number",
  ],
  invoiceDate: [
    "invoice date",
    "invoice details invoice date",
    "inv date",
    "document date",
    "bill date",
    "note date",
    "note/refund voucher date",
    "note/refund voucher details note date",
    "credit/debit note date",
    "bill of entry date",
  ],
  amount: [
    "invoice value",
    "invoice value (₹)",
    "invoice details invoice value",
    "invoice details invoice value (₹)",
    "total value",
    "total invoice value",
    "total amount",
    "note value",
    "note value (₹)",
    "note/refund voucher value",
    "note/refund voucher details note value (₹)",
    "note/refund voucher details note value",
    "credit/debit note value",
  ],
  taxableValue: [
    "taxable value",
    "taxable value (₹)",
    "taxable amount",
    "assessable value",
  ],
  igst: [
    "integrated tax",
    "integrated tax (₹)",
    "tax amount integrated tax",
    "tax amount integrated tax (₹)",
    "igst",
    "igst amount",
  ],
  cgst: [
    "central tax",
    "central tax (₹)",
    "tax amount central tax",
    "tax amount central tax (₹)",
    "cgst",
    "cgst amount",
  ],
  sgst: [
    "state/ut tax",
    "state/ut tax (₹)",
    "tax amount state/ut tax",
    "tax amount state/ut tax (₹)",
    "state tax",
    "sgst",
    "sgst/utgst",
    "sgst amount",
  ],
  cess: [
    "cess",
    "cess (₹)",
    "tax amount cess",
    "tax amount cess (₹)",
    "cess amount",
  ],
  filingPeriod: [
    "filing period",
    "return period",
    "gstr-1/iff/gstr-5 period",
    "gstr-1/5 period",
    "period",
    "tax period",
  ],
  documentType: [
    "document type",
    "note type",
    "note/refund voucher details note type",
    "cdn type",
    "invoice type",
  ],
  reverseCharge: [
    "supply attract reverse charge",
    "reverse charge",
    "attract reverse charge",
    "rchrg",
  ],
  itcAvailability: [
    "itc availability",
    "itc available",
    "eligibility",
  ],
  reason: [
    "reason",
    "reason for non-availability",
  ],
} as const;

function normalizeHeader(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/\([^)]*\)/g, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeGstin(value: string) {
  return value.trim().toUpperCase().replace(/\s+/g, "");
}

function parseAmount(value: unknown): number {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : 0;
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) {
      return 0;
    }
    const isParenthesizedNegative = /^\([\d,.\s₹rsinr]+\)$/i.test(trimmed);
    const cleaned = trimmed.replace(/[, ]+/g, "").replace(/[^\d.-]/g, "");
    const parsed = Number.parseFloat(cleaned);
    if (!Number.isFinite(parsed)) {
      return 0;
    }
    return isParenthesizedNegative ? -Math.abs(parsed) : parsed;
  }

  return 0;
}

function parseOptionalAmount(value: unknown): number | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  const parsed = parseAmount(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseReverseCharge(value: unknown, sheetName: string): boolean | null {
  const normalizedSheet = sheetName.trim().toLowerCase();
  if (normalizedSheet.includes("isr") || normalizedSheet.includes("impg")) {
    return true;
  }

  if (value === null || value === undefined || value === "") {
    return null;
  }

  const normalized = String(value).trim().toLowerCase();
  if (["y", "yes", "true", "1", "reverse charge"].includes(normalized)) {
    return true;
  }
  if (["n", "no", "false", "0", "regular"].includes(normalized)) {
    return false;
  }
  return null;
}

function parseDate(value: unknown) {
  if (!value) {
    return null;
  }

  if (typeof value === "number") {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (!parsed || !parsed.y || !parsed.m || !parsed.d) {
      return null;
    }
    return new Date(Date.UTC(parsed.y, parsed.m - 1, parsed.d)).toISOString();
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) {
      return null;
    }

    const dmyMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
    if (dmyMatch) {
      const day = Number.parseInt(dmyMatch[1], 10);
      const month = Number.parseInt(dmyMatch[2], 10);
      const year = Number.parseInt(dmyMatch[3], 10);
      const resolvedYear = year < 100 ? 2000 + year : year;
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        return new Date(Date.UTC(resolvedYear, month - 1, day)).toISOString();
      }
    }

    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }

  return null;
}

function parseFilingPeriod(value: unknown) {
  if (!value) {
    return null;
  }

  const raw = String(value).trim();
  if (!raw) {
    return null;
  }

  const fyMonthMatch = raw.match(/^(?:\d{4}\s*-\s*\d{2,4}\s+)?([A-Za-z]{3,9})[\s/-]*(\d{2,4})?$/);
  if (fyMonthMatch && !fyMonthMatch[2]) {
    const fyYearMatch = raw.match(/^(\d{4})\s*-\s*(\d{2,4})\s+([A-Za-z]{3,9})$/);
    if (fyYearMatch) {
      const startYear = Number.parseInt(fyYearMatch[1], 10);
      const monthPart = fyYearMatch[3].slice(0, 3).toLowerCase();
      const janToMar = ["jan", "feb", "mar"].includes(monthPart);
      const resolvedYear = janToMar ? startYear + 1 : startYear;
      return normalizePeriodCode(`${monthPart} ${resolvedYear}`);
    }
  }

  const normalized = normalizePeriodCode(raw);
  if (normalized) {
    return normalized;
  }

  return null;
}

function matchHeaderAlias(cellText: string, aliases: readonly string[], field?: string) {
  if (!cellText) {
    return false;
  }
  if (
    (field === "invoiceNumber" || field === "invoiceDate" || field === "documentType") &&
    cellText.startsWith("original ")
  ) {
    return false;
  }
  return aliases.some(
    (alias) =>
      cellText === alias ||
      cellText.endsWith(` ${alias}`) ||
      (alias.length >= 6 && cellText.includes(alias)),
  );
}

function resolveHeaderIndexes(primaryRow: unknown[], secondaryRow?: unknown[]) {
  const maxCols = Math.max(primaryRow.length, secondaryRow?.length ?? 0);
  const combinedCells: string[] = [];
  let carriedParent = "";

  for (let col = 0; col < maxCols; col += 1) {
    const rawParent = normalizeHeader(String(primaryRow[col] ?? ""));
    if (rawParent) {
      carriedParent = rawParent;
    }
    const rawChild = secondaryRow ? normalizeHeader(String(secondaryRow[col] ?? "")) : "";

    if (rawChild && rawParent && rawChild !== rawParent) {
      combinedCells.push(`${rawParent} ${rawChild}`);
    } else if (rawChild && carriedParent && rawChild !== carriedParent) {
      combinedCells.push(`${carriedParent} ${rawChild}`);
    } else if (rawChild) {
      combinedCells.push(rawChild);
    } else if (rawParent) {
      combinedCells.push(rawParent);
    } else {
      combinedCells.push("");
    }
  }

  return Object.entries(headerAliases).reduce<Record<string, number>>((acc, [field, aliases]) => {
    const normalizedAliases = aliases.map((alias) => normalizeHeader(alias));
    const index = combinedCells.findIndex((cell) => matchHeaderAlias(cell, normalizedAliases, field));
    if (index >= 0) {
      acc[field] = index;
    }
    return acc;
  }, {});
}

function inferDocumentType(
  sheetName: string,
  rawType: unknown,
  rawAmount?: number,
): GstDocumentType {
  const normalizedSheet = sheetName.trim().toLowerCase();
  const normalizedType = String(rawType ?? "").trim().toLowerCase();

  if (
    normalizedType === "d" ||
    normalizedType === "dn" ||
    normalizedType.includes("debit")
  ) {
    return "debit_note";
  }

  if (
    normalizedType === "c" ||
    normalizedType === "cn" ||
    normalizedType.includes("credit") ||
    normalizedSheet.includes("cdn")
  ) {
    return "credit_note";
  }

  if (typeof rawAmount === "number" && rawAmount < 0) {
    return "credit_note";
  }

  return "invoice";
}

function isTotalsOrNoticeRow(row: unknown[], invoiceColIndex: number) {
  const invoiceCell = String(row[invoiceColIndex] ?? "").trim().toLowerCase();
  if (
    invoiceCell === "total" ||
    invoiceCell === "grand total" ||
    invoiceCell.startsWith("total ") ||
    invoiceCell.includes("amendment")
  ) {
    return true;
  }

  const firstNonEmpty = row
    .map((cell) => String(cell ?? "").trim().toLowerCase())
    .find(Boolean);

  if (
    firstNonEmpty &&
    (firstNonEmpty === "total" ||
      firstNonEmpty === "grand total" ||
      firstNonEmpty.startsWith("total "))
  ) {
    return true;
  }

  return false;
}

function inferWorkbookPeriod(
  rowsBySheet: Array<{ sheetName: string; rows: unknown[][] }>,
): string | null {
  for (const { rows } of rowsBySheet) {
    for (const row of rows.slice(0, 15)) {
      const joined = row.map((cell) => String(cell ?? "").trim()).filter(Boolean);
      for (let index = 0; index < joined.length; index += 1) {
        const label = normalizeHeader(joined[index]);
        if (
          label.includes("return period") ||
          label.includes("filing period") ||
          label.includes("tax period") ||
          label.includes("period")
        ) {
          const directMatch = joined[index].match(/(?:period)\s*[:=-]\s*(.+)$/i);
          if (directMatch?.[1]) {
            const parsedDirect = parseFilingPeriod(directMatch[1]);
            if (parsedDirect) {
              return parsedDirect;
            }
          }

          const current = parseFilingPeriod(joined[index + 1] ?? "");
          if (current) {
            return current;
          }
        }
      }
    }
  }

  return null;
}

function shouldSkipSheet(sheetName: string) {
  const normalized = sheetName.trim().toLowerCase();
  return ignoredSheetKeywords.some((keyword) => normalized === keyword || normalized.startsWith(`${keyword} `));
}

export function parseGstWorkbook(fileBuffer: Buffer): ParsedGstWorkbook {
  if (!fileBuffer || fileBuffer.length === 0) {
    throw new Error("The uploaded GST file is empty.");
  }

  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(fileBuffer, { type: "buffer" });
  } catch {
    throw new Error("Unable to read the uploaded file. Please upload a valid GSTR-2B XLSX, XLS, or CSV file.");
  }

  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new Error("The uploaded GST file does not contain any sheets.");
  }

  const candidateSheets = workbook.SheetNames.filter((sheetName) => !shouldSkipSheet(sheetName));
  const allSheetRows = workbook.SheetNames.map((sheetName) => ({
    sheetName,
    rows: XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[sheetName], {
      header: 1,
      defval: "",
      raw: true,
    }),
  }));

  const workbookPeriod = inferWorkbookPeriod(allSheetRows);
  const rowsBySheet = allSheetRows.filter(({ sheetName }) => candidateSheets.includes(sheetName));

  const parsedRows: ParsedGstRow[] = [];
  const detectedSheets = new Set<string>();
  let skippedInvalidRows = 0;

  for (const { sheetName, rows } of rowsBySheet) {
    if (!rows.length) {
      continue;
    }

    let headerIndexes: Record<string, number> | null = null;
    let dataStartIndex = -1;

    for (let index = 0; index < Math.min(rows.length, 25); index += 1) {
      const singleIndexes = resolveHeaderIndexes(rows[index]);
      const hasSingleInvoice = typeof singleIndexes.invoiceNumber === "number";
      const hasSingleAmount =
        typeof singleIndexes.amount === "number" || typeof singleIndexes.taxableValue === "number";
      const hasSingleSupplier =
        typeof singleIndexes.vendorGstin === "number" || typeof singleIndexes.vendorName === "number";

      if (hasSingleInvoice && hasSingleAmount && hasSingleSupplier) {
        const mergedWithNext =
          index + 1 < rows.length ? resolveHeaderIndexes(rows[index], rows[index + 1]) : singleIndexes;
        const usedNextRow =
          Object.keys(mergedWithNext).length > Object.keys(singleIndexes).length;
        headerIndexes = usedNextRow ? mergedWithNext : singleIndexes;
        dataStartIndex = usedNextRow ? index + 2 : index + 1;
        detectedSheets.add(sheetName);
        break;
      }

      if (index + 1 < rows.length) {
        const multiIndexes = resolveHeaderIndexes(rows[index], rows[index + 1]);
        const hasMultiInvoice = typeof multiIndexes.invoiceNumber === "number";
        const hasMultiAmount =
          typeof multiIndexes.amount === "number" || typeof multiIndexes.taxableValue === "number";
        const hasMultiSupplier =
          typeof multiIndexes.vendorGstin === "number" || typeof multiIndexes.vendorName === "number";

        if (hasMultiInvoice && hasMultiAmount && hasMultiSupplier) {
          headerIndexes = multiIndexes;
          dataStartIndex = index + 2;
          detectedSheets.add(sheetName);
          break;
        }
      }
    }

    if (!headerIndexes) {
      continue;
    }

    for (let index = dataStartIndex; index < rows.length; index += 1) {
      const row = rows[index];
      const nonEmptyCells = row.filter((cell) => String(cell ?? "").trim() !== "");
      if (nonEmptyCells.length === 0) {
        continue;
      }

      if (isTotalsOrNoticeRow(row, headerIndexes.invoiceNumber)) {
        continue;
      }

      const invoiceNumber = String(row[headerIndexes.invoiceNumber] ?? "").trim();
      const vendorGstin = normalizeGstin(
        String(
          typeof headerIndexes.vendorGstin === "number" ? row[headerIndexes.vendorGstin] ?? "" : "",
        ),
      );
      const vendorName = String(
        typeof headerIndexes.vendorName === "number" ? row[headerIndexes.vendorName] ?? "" : "",
      ).trim();

      const taxableValue =
        typeof headerIndexes.taxableValue === "number"
          ? parseOptionalAmount(row[headerIndexes.taxableValue])
          : null;
      const igst =
        typeof headerIndexes.igst === "number"
          ? parseOptionalAmount(row[headerIndexes.igst])
          : null;
      const cgst =
        typeof headerIndexes.cgst === "number"
          ? parseOptionalAmount(row[headerIndexes.cgst])
          : null;
      const sgst =
        typeof headerIndexes.sgst === "number"
          ? parseOptionalAmount(row[headerIndexes.sgst])
          : null;
      const cess =
        typeof headerIndexes.cess === "number"
          ? parseOptionalAmount(row[headerIndexes.cess])
          : null;

      const hasTaxColumns = igst !== null || cgst !== null || sgst !== null || cess !== null;
      const computedTax = hasTaxColumns
        ? Math.abs(igst ?? 0) + Math.abs(cgst ?? 0) + Math.abs(sgst ?? 0) + Math.abs(cess ?? 0)
        : null;

      const rawPrimaryAmount =
        typeof headerIndexes.amount === "number" ? parseAmount(row[headerIndexes.amount]) : 0;
      const fallbackConstructedAmount =
        taxableValue !== null ? Math.abs(taxableValue) + (computedTax ?? 0) : 0;
      const signedAmount = rawPrimaryAmount !== 0 ? rawPrimaryAmount : fallbackConstructedAmount;
      const amount = Math.abs(signedAmount);

      if (!invoiceNumber && !vendorGstin && !vendorName && amount === 0) {
        continue;
      }

      if (!invoiceNumber || amount <= 0) {
        skippedInvalidRows += 1;
        continue;
      }

      const invoiceDate =
        typeof headerIndexes.invoiceDate === "number"
          ? parseDate(row[headerIndexes.invoiceDate])
          : null;

      const rowPeriod =
        typeof headerIndexes.filingPeriod === "number"
          ? parseFilingPeriod(row[headerIndexes.filingPeriod])
          : null;

      const derivedDatePeriod = invoiceDate
        ? (() => {
            const d = new Date(invoiceDate);
            return Number.isNaN(d.getTime())
              ? null
              : `${String(d.getUTCMonth() + 1).padStart(2, "0")}${d.getUTCFullYear()}`;
          })()
        : null;

      const documentType =
        typeof headerIndexes.documentType === "number"
          ? inferDocumentType(sheetName, row[headerIndexes.documentType], signedAmount)
          : inferDocumentType(sheetName, null, signedAmount);

      const reverseCharge =
        typeof headerIndexes.reverseCharge === "number"
          ? parseReverseCharge(row[headerIndexes.reverseCharge], sheetName)
          : parseReverseCharge(null, sheetName);

      const explicitItcAvailability =
        typeof headerIndexes.itcAvailability === "number"
          ? String(row[headerIndexes.itcAvailability] ?? "").trim() || null
          : null;
      const normalizedSheetLower = sheetName.trim().toLowerCase();
      const isBlockedSheet =
        normalizedSheetLower.includes("not available") ||
        normalizedSheetLower.includes("rejected") ||
        normalizedSheetLower.includes("ineligible");
      const itcAvailability = explicitItcAvailability ?? (isBlockedSheet ? "No" : null);

      const reason =
        typeof headerIndexes.reason === "number"
          ? String(row[headerIndexes.reason] ?? "").trim() || null
          : null;

      parsedRows.push({
        vendorGstin,
        vendorName: vendorName || "Unknown vendor",
        invoiceNumber,
        invoiceDate,
        amount,
        taxableValue: taxableValue !== null ? Math.abs(taxableValue) : null,
        igst: igst !== null ? Math.abs(igst) : null,
        cgst: cgst !== null ? Math.abs(cgst) : null,
        sgst: sgst !== null ? Math.abs(sgst) : null,
        cess: cess !== null ? Math.abs(cess) : null,
        totalTax: computedTax,
        reverseCharge,
        itcAvailability,
        reason,
        filingPeriod: rowPeriod ?? workbookPeriod ?? derivedDatePeriod,
        documentType,
        sourceSheet: sheetName,
      });
    }
  }

  if (detectedSheets.size === 0) {
    throw new Error(
      "Unsupported file format: No valid GSTR-2B sheets or column headers (Supplier GSTIN, Invoice/Note Number, Invoice Value) were detected.",
    );
  }

  const exactRowKeys = new Set<string>();
  const consolidatedMap = new Map<string, ParsedGstRow>();
  let duplicatesInFile = 0;

  for (const row of parsedRows) {
    const exactKey = [
      row.invoiceNumber.toUpperCase(),
      row.vendorGstin.toUpperCase(),
      row.documentType,
      row.amount.toFixed(2),
      (row.taxableValue ?? 0).toFixed(2),
      (row.igst ?? 0).toFixed(2),
      (row.cgst ?? 0).toFixed(2),
      (row.sgst ?? 0).toFixed(2),
      (row.cess ?? 0).toFixed(2),
    ].join("::");

    if (exactRowKeys.has(exactKey)) {
      duplicatesInFile += 1;
      continue;
    }
    exactRowKeys.add(exactKey);

    const docKey = `${row.invoiceNumber.toUpperCase()}::${row.vendorGstin.toUpperCase()}::${row.documentType}`;
    const existing = consolidatedMap.get(docKey);
    if (!existing) {
      consolidatedMap.set(docKey, { ...row });
      continue;
    }

    // Multi-rate GSTR-2B rows for the same invoice/note: sum taxable value and tax components
    const nextTaxable =
      existing.taxableValue !== null || row.taxableValue !== null
        ? (existing.taxableValue ?? 0) + (row.taxableValue ?? 0)
        : null;
    const nextIgst =
      existing.igst !== null || row.igst !== null
        ? (existing.igst ?? 0) + (row.igst ?? 0)
        : null;
    const nextCgst =
      existing.cgst !== null || row.cgst !== null
        ? (existing.cgst ?? 0) + (row.cgst ?? 0)
        : null;
    const nextSgst =
      existing.sgst !== null || row.sgst !== null
        ? (existing.sgst ?? 0) + (row.sgst ?? 0)
        : null;
    const nextCess =
      existing.cess !== null || row.cess !== null
        ? (existing.cess ?? 0) + (row.cess ?? 0)
        : null;
    const nextTotalTax =
      existing.totalTax !== null || row.totalTax !== null
        ? (existing.totalTax ?? 0) + (row.totalTax ?? 0)
        : null;

    // In official GSTR-2B Excel, Invoice Value (₹) is repeated on each tax-rate row of the same invoice.
    // If both rows report the same document total, preserve it; otherwise sum line-item amounts.
    const sameReportedInvoiceTotal = Math.abs(existing.amount - row.amount) < 0.01;
    const nextAmount = sameReportedInvoiceTotal
      ? existing.amount
      : existing.amount + row.amount;

    consolidatedMap.set(docKey, {
      ...existing,
      amount: nextAmount,
      taxableValue: nextTaxable,
      igst: nextIgst,
      cgst: nextCgst,
      sgst: nextSgst,
      cess: nextCess,
      totalTax: nextTotalTax,
    });
  }

  const deduped = Array.from(consolidatedMap.values());

  return {
    rows: deduped,
    filingPeriod: workbookPeriod ?? deduped.find((r) => r.filingPeriod)?.filingPeriod ?? null,
    detectedSheets: Array.from(detectedSheets),
    skippedInvalidRows,
    duplicatesInFile,
  };
}

export function normalizeGstRecordForUi(record: Record<string, unknown>): GstImportRecord {
  const igst = parseOptionalAmount(record.igst);
  const cgst = parseOptionalAmount(record.cgst);
  const sgst = parseOptionalAmount(record.sgst);
  const cess = parseOptionalAmount(record.cess);
  const explicitTotalTax = parseOptionalAmount(record.total_tax ?? record.tax_amount);
  const hasComponentTax = igst !== null || cgst !== null || sgst !== null || cess !== null;
  const totalTax =
    explicitTotalTax !== null
      ? Math.abs(explicitTotalTax)
      : hasComponentTax
        ? Math.abs(igst ?? 0) + Math.abs(cgst ?? 0) + Math.abs(sgst ?? 0) + Math.abs(cess ?? 0)
        : null;

  const rawReverseCharge = record.reverse_charge;
  const reverseCharge =
    typeof rawReverseCharge === "boolean"
      ? rawReverseCharge
      : typeof rawReverseCharge === "string"
        ? parseReverseCharge(rawReverseCharge, String(record.source_sheet ?? ""))
        : null;

  const rawPeriod = String(record.filing_period ?? record.period ?? "").trim() || null;
  const rawSignedAmount =
    parseAmount(record.amount) ||
    parseAmount(record.total_value) ||
    parseAmount(record.total_amount) ||
    parseAmount(record.taxable_value);

  const rawDocType = String(record.document_type ?? record.note_type ?? "").trim().toLowerCase();
  const resolvedDocType: GstDocumentType =
    rawDocType === "credit_note" || rawDocType === "c" || rawDocType === "cn" || rawDocType.includes("credit")
      ? "credit_note"
      : rawDocType === "debit_note" || rawDocType === "d" || rawDocType === "dn" || rawDocType.includes("debit")
        ? "debit_note"
        : rawSignedAmount < 0
          ? "credit_note"
          : "invoice";

  return {
    id: String(record.id ?? ""),
    user_id: String(record.user_id ?? ""),
    vendor_gstin: normalizeGstin(
      String(record.vendor_gstin ?? record.supplier_gstin ?? record.gstin ?? ""),
    ),
    vendor_name: String(record.vendor_name ?? record.supplier_name ?? "Unknown vendor"),
    invoice_number: String(record.invoice_number ?? ""),
    invoice_date:
      typeof record.invoice_date === "string" && record.invoice_date ? record.invoice_date : null,
    amount: Math.abs(rawSignedAmount),
    taxable_value:
      record.taxable_value !== null && record.taxable_value !== undefined && record.taxable_value !== ""
        ? Math.abs(parseAmount(record.taxable_value))
        : null,
    igst: igst !== null ? Math.abs(igst) : null,
    cgst: cgst !== null ? Math.abs(cgst) : null,
    sgst: sgst !== null ? Math.abs(sgst) : null,
    cess: cess !== null ? Math.abs(cess) : null,
    total_tax: totalTax,
    itc_availability:
      typeof record.itc_availability === "string" && record.itc_availability.trim()
        ? record.itc_availability.trim()
        : null,
    reason:
      typeof record.reason === "string" && record.reason.trim() ? record.reason.trim() : null,
    filing_period: normalizePeriodCode(rawPeriod) ?? rawPeriod,
    document_type: resolvedDocType,
    reverse_charge: reverseCharge,
    source_sheet: String(record.source_sheet ?? "").trim() || null,
    import_file_name: String(record.import_file_name ?? "").trim() || null,
    imported_at:
      typeof record.imported_at === "string" && record.imported_at ? record.imported_at : null,
    created_at: String(record.created_at ?? new Date(0).toISOString()),
  };
}

export function normalizeGstRecordForEngine(record: Record<string, unknown>): GstRecord {
  const normalized = normalizeGstRecordForUi(record);
  return {
    id: normalized.id,
    user_id: normalized.user_id,
    vendor_name: normalized.vendor_name,
    vendor_gstin: normalized.vendor_gstin,
    invoice_number: normalized.invoice_number,
    amount: normalized.amount,
    taxable_value: normalized.taxable_value,
    igst: normalized.igst,
    cgst: normalized.cgst,
    sgst: normalized.sgst,
    cess: normalized.cess,
    total_tax: normalized.total_tax,
    itc_availability: normalized.itc_availability,
    reason: normalized.reason,
    filing_period: normalized.filing_period,
    document_type: normalized.document_type,
    invoice_date: normalized.invoice_date,
    reverse_charge: normalized.reverse_charge,
    source_sheet: normalized.source_sheet,
    created_at: normalized.created_at,
  };
}

