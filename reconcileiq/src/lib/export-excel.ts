import * as XLSX from "xlsx";
import { formatPeriodLabel } from "@/lib/utils";
import type { ReconciliationExportPayload, ReconciliationRunItem } from "@/types/reconciliation";

function formatDate(value: string | null | undefined) {
  if (!value) {
    return "";
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return "";
  }

  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(parsed);
}

function formatAmount(value: number | null | undefined) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(value ?? 0));
}

function formatItcStatus(status: ReconciliationRunItem["itcStatus"]) {
  switch (status) {
    case "confirmed_eligible":
      return "Confirmed Eligible (GSTR-2B)";
    case "matched_pending_verification":
      return "Matched (Verify Tax & Sec 16)";
    case "pending_supplier_reporting":
      return "Pending Supplier Reporting";
    case "mismatched":
      return "Mismatched";
    case "reversal_required":
      return "Reversal Required (Credit Note)";
    case "ineligible":
      return "Ineligible (GSTR-2B)";
    case "unclaimed_in_books":
      return "Unclaimed in Books";
    default:
      return "Pending Verification";
  }
}

function buildCommonRow(item: ReconciliationRunItem, index: number) {
  return {
    "Sr No": index + 1,
    "Filing Period": item.period ? formatPeriodLabel(item.period) : "Unspecified",
    "Supplier Name": item.supplierName || "Unknown supplier",
    "Supplier GSTIN": item.supplierGstin || "N/A",
    "Invoice / Note No": item.invoiceNumber,
    "Document Date": formatDate(item.invoiceDate),
    "Document Type": item.documentType.replace("_", " "),
    "Reverse Charge": item.reverseCharge === null ? "N/A" : item.reverseCharge ? "Yes" : "No",
    "Invoice Amount (Books)": formatAmount(item.invoiceAmount),
    "GSTR-2B Amount": item.gstAmount !== null ? formatAmount(item.gstAmount) : "Not Filed",
    Difference: formatAmount(item.difference),
    Status: item.status,
    "ITC Classification": formatItcStatus(item.itcStatus),
    "ITC Risk Amount": formatAmount(item.riskAmount),
    Explanation: item.explanation,
    "Recommended Action": item.action,
  };
}

function applyWorksheetLayout(worksheet: XLSX.WorkSheet, range: string) {
  worksheet["!cols"] = [
    { wch: 8 },
    { wch: 16 },
    { wch: 26 },
    { wch: 20 },
    { wch: 20 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 18 },
    { wch: 18 },
    { wch: 16 },
    { wch: 12 },
    { wch: 26 },
    { wch: 16 },
    { wch: 44 },
    { wch: 44 },
  ];
  worksheet["!autofilter"] = { ref: range };
  (worksheet as XLSX.WorkSheet & { "!freeze"?: { xSplit: number; ySplit: number } })["!freeze"] = {
    xSplit: 0,
    ySplit: 1,
  };
}

export function buildReconciliationWorkbook(data: ReconciliationExportPayload): XLSX.WorkBook {
  const workbook = XLSX.utils.book_new();
  const generatedAt = new Date().toLocaleString("en-IN");

  const matchedAmount =
    data.summary.matchedItcAmount ??
    data.results
      .filter((item) => item.status === "SAFE" && item.documentType !== "credit_note")
      .reduce((sum, item) => sum + (item.gstAmount ?? item.invoiceAmount), 0);

  const pendingReportingAmount =
    data.summary.pendingReportingAmount ??
    data.results
      .filter((item) => item.status === "CRITICAL")
      .reduce((sum, item) => sum + item.riskAmount, 0);

  const mismatchAmount =
    data.summary.mismatchAmount ??
    data.results
      .filter((item) => item.status === "RISK" && item.itcStatus !== "ineligible")
      .reduce((sum, item) => sum + item.riskAmount, 0);

  const potentialReversalAmount =
    data.summary.potentialReversalAmount ??
    data.results
      .filter((item) => item.documentType === "credit_note")
      .reduce((sum, item) => sum + (item.gstAmount ?? item.invoiceAmount), 0);

  const confirmedText = data.summary.hasConfirmedEligibilityData
    ? formatAmount(data.summary.confirmedEligibleItcAmount ?? 0)
    : "Subject to tax breakup & Section 16 verification";

  const summaryRows = [
    { Metric: "Company Name", Value: data.companyName },
    { Metric: "GSTIN", Value: data.gstin || "-" },
    { Metric: "Filing Period", Value: data.period },
    { Metric: "Generated At", Value: generatedAt },
    { Metric: "Total Invoices (Books)", Value: data.summary.totalInvoices },
    { Metric: "Safe / Matched Count", Value: data.summary.safeCount },
    { Metric: "Risk / Mismatched Count", Value: data.summary.riskCount },
    { Metric: "Critical (Missing in GSTR-2B)", Value: data.summary.criticalCount },
    { Metric: "Extra in GSTR-2B (Unclaimed)", Value: data.summary.extraCount },
    { Metric: "Matched Value in GSTR-2B", Value: formatAmount(matchedAmount) },
    { Metric: "Confirmed Eligible ITC", Value: confirmedText },
    { Metric: "Pending Supplier Reporting (Blocked)", Value: formatAmount(pendingReportingAmount) },
    { Metric: "Value / GSTIN Mismatch Exposure", Value: formatAmount(mismatchAmount) },
    { Metric: "Potential ITC Reversals (Credit Notes)", Value: formatAmount(potentialReversalAmount) },
    { Metric: "Total ITC at Risk", Value: formatAmount(data.summary.totalRiskAmount) },
  ];

  const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
  summarySheet["!cols"] = [{ wch: 34 }, { wch: 42 }];
  XLSX.utils.book_append_sheet(workbook, summarySheet, "Summary");

  const allRows = data.results.map((item, index) => buildCommonRow(item, index));
  const safeRows = data.results
    .filter((item) => item.status === "SAFE")
    .map((item, index) => buildCommonRow(item, index));
  const riskRows = data.results
    .filter((item) => item.status === "RISK")
    .map((item, index) => buildCommonRow(item, index));
  const criticalRows = data.results
    .filter((item) => item.status === "CRITICAL")
    .map((item, index) => buildCommonRow(item, index));
  const extraRows = data.results
    .filter((item) => item.status === "EXTRA")
    .map((item, index) => buildCommonRow(item, index));
  const noteRows = data.results
    .filter((item) => item.documentType === "credit_note" || item.documentType === "debit_note")
    .map((item, index) => buildCommonRow(item, index));

  const sheets = [
    { name: "All Reconciled Items", rows: allRows },
    { name: "Matched (Safe)", rows: safeRows },
    { name: "Mismatched (Risk)", rows: riskRows },
    { name: "Missing in GSTR", rows: criticalRows },
    { name: "Extra in GSTR-2B", rows: extraRows },
    { name: "Credit & Debit Notes", rows: noteRows },
  ] as const;

  for (const sheet of sheets) {
    const worksheet = XLSX.utils.json_to_sheet(
      sheet.rows.length ? sheet.rows : [{ Notice: "No records available for this category" }],
    );
    const range = XLSX.utils.decode_range(worksheet["!ref"] ?? "A1");
    const ref = XLSX.utils.encode_range(range);
    applyWorksheetLayout(worksheet, ref);
    XLSX.utils.book_append_sheet(workbook, worksheet, sheet.name);
  }

  return workbook;
}

export function exportReconciliationExcel(data: ReconciliationExportPayload) {
  const workbook = buildReconciliationWorkbook(data);
  const safeCompany = data.companyName.replace(/[^a-zA-Z0-9-_]/g, "_");
  const filePeriod = data.period.replace(/[^a-zA-Z0-9-]/g, "_");
  XLSX.writeFile(workbook, `Reconciliation_${safeCompany}_${filePeriod}.xlsx`);
}

