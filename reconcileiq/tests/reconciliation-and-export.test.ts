import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";

import {
  parseGstWorkbook,
  normalizeGstRecordForUi,
} from "@/services/gst.service";
import {
  buildReconciliationRun,
  filterReconciliationByPeriod,
} from "@/lib/reconciliation-run";
import { buildReconciliationWorkbook } from "@/lib/export-excel";
import { buildReconciliationPdfDoc } from "@/lib/export-pdf";
import {
  verifyRazorpayWebhookSignature,
  verifyRazorpayPaymentSignature,
} from "@/lib/razorpay";
import { createHmac } from "node:crypto";
import type { Invoice } from "@/types/invoice";
import type { GstRecord } from "@/types/reconciliation";

describe("GSTR-2B Workbook Parser", () => {
  it("parses official multi-row header GSTR-2B workbooks across B2B and B2B-CDNR sheets", () => {
    const workbook = XLSX.utils.book_new();

    // 1. Read me sheet (should be ignored)
    const readmeSheet = XLSX.utils.aoa_to_sheet([
      ["Goods and Services Tax - GSTR-2B"],
      ["Filing Period", "112024"],
    ]);
    XLSX.utils.book_append_sheet(workbook, readmeSheet, "Read me");

    // 2. B2B sheet with official 2-row merged header layout
    const b2bRows = [
      ["Return Period: Nov 2024", "", "", "", "", "", "", "", "", "", "", ""],
      [
        "GSTIN of supplier",
        "Trade/Legal name",
        "Invoice details",
        "",
        "",
        "Place of supply",
        "Supply Attract Reverse Charge",
        "Taxable Value (₹)",
        "Tax Amount",
        "",
        "",
        "ITC Availability",
      ],
      [
        "",
        "",
        "Invoice number",
        "Invoice type",
        "Invoice Date",
        "",
        "",
        "",
        "Integrated Tax(₹)",
        "Central Tax(₹)",
        "State/UT Tax(₹)",
        "",
      ],
      [
        "27AAACB1234F1Z5",
        "Bharat Industrial Supplies",
        "INV-2024-001",
        "Regular",
        "14/11/2024",
        "27-Maharashtra",
        "N",
        100000,
        0,
        9000,
        9000,
        "Yes",
      ],
      // Duplicate row in same file - should be deduplicated and counted
      [
        "27AAACB1234F1Z5",
        "Bharat Industrial Supplies",
        "INV-2024-001",
        "Regular",
        "14/11/2024",
        "27-Maharashtra",
        "N",
        100000,
        0,
        9000,
        9000,
        "Yes",
      ],
      // Row with ITC Availability = No
      [
        "27AADCS9999K1Z2",
        "Restricted Vendor Pvt Ltd",
        "INV-BLOCKED-01",
        "Regular",
        "18/11/2024",
        "27-Maharashtra",
        "N",
        50000,
        9000,
        0,
        0,
        "No",
      ],
      // Subtotal row - should be skipped automatically
      ["Total", "", "", "", "", "", "", 150000, 9000, 9000, 9000, ""],
    ];
    const b2bSheet = XLSX.utils.aoa_to_sheet(b2bRows);
    XLSX.utils.book_append_sheet(workbook, b2bSheet, "B2B");

    // 3. B2B-CDNR sheet with Credit Note (parenthesized/positive amount converted to negative) and Debit Note
    const cdnrRows = [
      [
        "GSTIN of supplier",
        "Trade/Legal name",
        "Note number",
        "Note type",
        "Note date",
        "Note Value (₹)",
        "Taxable Value (₹)",
        "Integrated Tax(₹)",
        "Central Tax(₹)",
        "State/UT Tax(₹)",
        "ITC Availability",
      ],
      [
        "27AAACB1234F1Z5",
        "Bharat Industrial Supplies",
        "CN-2024-09",
        "Credit Note",
        "20/11/2024",
        "(11,800.00)",
        10000,
        0,
        900,
        900,
        "Yes",
      ],
      [
        "27AAACB1234F1Z5",
        "Bharat Industrial Supplies",
        "DN-2024-02",
        "Debit Note",
        "22/11/2024",
        "5900",
        5000,
        900,
        0,
        0,
        "Yes",
      ],
    ];
    const cdnrSheet = XLSX.utils.aoa_to_sheet(cdnrRows);
    XLSX.utils.book_append_sheet(workbook, cdnrSheet, "B2B-CDNR");

    const buffer = XLSX.write(workbook, { type: "array", bookType: "xlsx" });
    const parsed = parseGstWorkbook(buffer);

    assert.equal(parsed.duplicatesInFile, 1);
    assert.equal(parsed.rows.length, 4);
    assert.deepEqual(parsed.detectedSheets, ["B2B", "B2B-CDNR"]);

    const regularInvoice = parsed.rows.find(
      (r) => r.invoiceNumber === "INV-2024-001",
    );
    assert.ok(regularInvoice);
    assert.equal(regularInvoice.amount, 118000); // 100000 + 9000 + 9000
    assert.equal(regularInvoice.totalTax, 18000);
    assert.equal(regularInvoice.filingPeriod, "112024");
    assert.equal(regularInvoice.itcAvailability, "Yes");

    const creditNote = parsed.rows.find(
      (r) => r.invoiceNumber === "CN-2024-09",
    );
    assert.ok(creditNote);
    assert.equal(creditNote.documentType, "credit_note");
    assert.equal(creditNote.amount, 11800);
    assert.equal(creditNote.totalTax, 1800);

    const debitNote = parsed.rows.find(
      (r) => r.invoiceNumber === "DN-2024-02",
    );
    assert.ok(debitNote);
    assert.equal(debitNote.documentType, "debit_note");
    assert.equal(debitNote.amount, 5900);
  });

  it("rejects unsupported workbooks that do not contain recognizable GSTR-2B columns", () => {
    const workbook = XLSX.utils.book_new();
    const randomSheet = XLSX.utils.aoa_to_sheet([
      ["Employee Name", "Department", "Salary"],
      ["Alice", "Finance", 85000],
    ]);
    XLSX.utils.book_append_sheet(workbook, randomSheet, "Payroll");
    const buffer = XLSX.write(workbook, { type: "array", bookType: "xlsx" });

    assert.throws(
      () => parseGstWorkbook(buffer),
      /Unsupported file format/,
    );
  });
});

describe("Reconciliation Engine & GST ITC Rules", () => {
  const sampleInvoices: Invoice[] = [
    // 1. Exact match with confirmed ITC eligibility in Nov 2024
    {
      id: "inv-1",
      user_id: "user-1",
      file_name: "inv1.pdf",
      storage_path: "user-1/inv1.pdf",
      vendor_name: "Bharat Industrial Supplies",
      vendor_gstin: "27AAACB1234F1Z5",
      invoice_number: "INV/2024/001",
      date: "2024-11-14",
      amount: 118000,
      reconciliation_status: "uploaded",
      created_at: "2024-11-15T10:00:00Z",
    },
    // 2. Amount mismatch (> ₹1) in Nov 2024
    {
      id: "inv-2",
      user_id: "user-1",
      file_name: "inv2.pdf",
      storage_path: "user-1/inv2.pdf",
      vendor_name: "Apex Logistics",
      vendor_gstin: "27AABCA5555D1Z1",
      invoice_number: "APX-88",
      date: "2024-11-16",
      amount: 55000,
      reconciliation_status: "uploaded",
      created_at: "2024-11-16T10:00:00Z",
    },
    // 3. Supplier GSTIN mismatch even though invoice number and amount match
    {
      id: "inv-3",
      user_id: "user-1",
      file_name: "inv3.pdf",
      storage_path: "user-1/inv3.pdf",
      vendor_name: "Metro Traders",
      vendor_gstin: "27AAACM1111A1Z9",
      invoice_number: "MTR-500",
      date: "2024-11-19",
      amount: 23600,
      reconciliation_status: "uploaded",
      created_at: "2024-11-19T10:00:00Z",
    },
    // 4. Missing in GSTR-2B (CRITICAL) in Oct 2024
    {
      id: "inv-4",
      user_id: "user-1",
      file_name: "inv4.pdf",
      storage_path: "user-1/inv4.pdf",
      vendor_name: "Unfiled Supplier Co",
      vendor_gstin: "27AAACU7777B1Z3",
      invoice_number: "USC-909",
      date: "2024-10-10",
      amount: 40000,
      reconciliation_status: "uploaded",
      created_at: "2024-10-12T10:00:00Z",
    },
    // 5. Matched in GSTR-2B, but GSTR-2B says ITC Availability = "No"
    {
      id: "inv-5",
      user_id: "user-1",
      file_name: "inv5.pdf",
      storage_path: "user-1/inv5.pdf",
      vendor_name: "Restricted Vendor Pvt Ltd",
      vendor_gstin: "27AADCS9999K1Z2",
      invoice_number: "BLK-10",
      date: "2024-11-21",
      amount: 59000,
      reconciliation_status: "uploaded",
      created_at: "2024-11-21T10:00:00Z",
    },
  ];

  const sampleGstr: GstRecord[] = [
    {
      id: "gst-1",
      user_id: "user-1",
      vendor_name: "Bharat Industrial Supplies",
      vendor_gstin: "27AAACB1234F1Z5",
      invoice_number: "INV-2024-001", // normalized matches INV/2024/001
      invoice_date: "2024-11-14",
      amount: 118000,
      taxable_value: 100000,
      cgst: 9000,
      sgst: 9000,
      igst: 0,
      total_tax: 18000,
      itc_availability: "Yes",
      filing_period: "112024",
      document_type: "invoice",
      created_at: "2024-11-25T10:00:00Z",
    },
    {
      id: "gst-2",
      user_id: "user-1",
      vendor_name: "Apex Logistics",
      vendor_gstin: "27AABCA5555D1Z1",
      invoice_number: "APX-88",
      invoice_date: "2024-11-16",
      amount: 50000, // ₹5,000 lower than books
      taxable_value: 42372.88,
      igst: 7627.12,
      total_tax: 7627.12,
      itc_availability: "Yes",
      filing_period: "112024",
      document_type: "invoice",
      created_at: "2024-11-25T10:00:00Z",
    },
    {
      id: "gst-3",
      user_id: "user-1",
      vendor_name: "Metro Traders",
      vendor_gstin: "29AAACM1111A1Z5", // Different state GSTIN!
      invoice_number: "MTR-500",
      invoice_date: "2024-11-19",
      amount: 23600,
      taxable_value: 20000,
      igst: 3600,
      total_tax: 3600,
      itc_availability: "Yes",
      filing_period: "112024",
      document_type: "invoice",
      created_at: "2024-11-25T10:00:00Z",
    },
    {
      id: "gst-5",
      user_id: "user-1",
      vendor_name: "Restricted Vendor Pvt Ltd",
      vendor_gstin: "27AADCS9999K1Z2",
      invoice_number: "BLK-10",
      invoice_date: "2024-11-21",
      amount: 59000,
      taxable_value: 50000,
      igst: 9000,
      total_tax: 9000,
      itc_availability: "No",
      reason: "POS and Supplier State are same but recipient is in another state",
      filing_period: "112024",
      document_type: "invoice",
      created_at: "2024-11-25T10:00:00Z",
    },
    // Extra Credit Note in GSTR-2B requiring ITC reversal
    {
      id: "gst-6",
      user_id: "user-1",
      vendor_name: "Bharat Industrial Supplies",
      vendor_gstin: "27AAACB1234F1Z5",
      invoice_number: "CN-2024-09",
      invoice_date: "2024-11-22",
      amount: 11800,
      taxable_value: 10000,
      cgst: 900,
      sgst: 900,
      total_tax: 1800,
      itc_availability: "Yes",
      filing_period: "112024",
      document_type: "credit_note",
      created_at: "2024-11-25T10:00:00Z",
    },
    // Extra Regular Invoice in GSTR-2B (unclaimed in books)
    {
      id: "gst-7",
      user_id: "user-1",
      vendor_name: "New Supplier LLP",
      vendor_gstin: "27AAACN8888E1Z7",
      invoice_number: "NS-700",
      invoice_date: "2024-11-23",
      amount: 15000,
      taxable_value: 12711.86,
      igst: 2288.14,
      total_tax: 2288.14,
      itc_availability: "Yes",
      filing_period: "112024",
      document_type: "invoice",
      created_at: "2024-11-25T10:00:00Z",
    },
  ];

  it("correctly classifies SAFE, RISK (amount/GSTIN/ineligible), CRITICAL, and EXTRA (unclaimed vs credit note reversal)", () => {
    const result = buildReconciliationRun(sampleInvoices, sampleGstr);

    assert.equal(result.summary.totalInvoices, 5);
    assert.equal(result.summary.safeCount, 1);
    assert.equal(result.summary.riskCount, 3); // amount mismatch + GSTIN mismatch + ineligible ITC
    assert.equal(result.summary.criticalCount, 1); // missing in GSTR-2B
    assert.equal(result.summary.extraCount, 2); // 1 credit note + 1 unclaimed invoice

    // Verify GST ITC rule distinctions
    assert.equal(result.summary.hasConfirmedEligibilityData, true);
    assert.equal(result.summary.confirmedEligibleItcAmount, 18000); // actual tax on inv-1
    assert.equal(result.summary.matchedItcAmount, 118000);
    assert.equal(result.summary.pendingReportingAmount, 40000); // inv-4
    assert.equal(result.summary.mismatchAmount, 5000 + 23600); // ₹5,000 diff on inv-2 + ₹23,600 GSTIN mismatch on inv-3
    assert.equal(result.summary.ineligibleItcAmount, 59000); // inv-5
    assert.equal(result.summary.potentialReversalAmount, 11800); // gst-6 credit note
    assert.equal(result.summary.unclaimedGstAmount, 15000); // gst-7 extra invoice

    // Verify chronological month ordering (latest first: 112024 before 102024)
    assert.deepEqual(
      result.months.map((m) => m.period),
      ["112024", "102024"],
    );

    // Verify period filtering
    const octFiltered = filterReconciliationByPeriod(result, "102024");
    assert.equal(octFiltered.summary.totalInvoices, 1);
    assert.equal(octFiltered.summary.criticalCount, 1);
    assert.equal(octFiltered.summary.pendingReportingAmount, 40000);

    const novFiltered = filterReconciliationByPeriod(result, "112024");
    assert.equal(novFiltered.summary.totalInvoices, 4);
    assert.equal(novFiltered.summary.safeCount, 1);
    assert.equal(novFiltered.summary.riskCount, 3);
    assert.equal(novFiltered.summary.extraCount, 2);
  });

  it("generates complete Excel and PDF exports with all sheets, credit notes, and ITC metrics", () => {
    const result = buildReconciliationRun(sampleInvoices, sampleGstr);
    const payload = {
      companyName: "Test Distributors Pvt Ltd",
      gstin: "27AAACT0000A1Z5",
      period: "Nov 2024",
      summary: result.summary,
      results: [...result.safe, ...result.risk, ...result.critical, ...result.extra],
    };

    // 1. Excel Workbook generation
    const workbook = buildReconciliationWorkbook(payload);

    assert.deepEqual(workbook.SheetNames, [
      "Summary",
      "All Reconciled Items",
      "Matched (Safe)",
      "Mismatched (Risk)",
      "Missing in GSTR",
      "Extra in GSTR-2B",
      "Credit & Debit Notes",
    ]);

    const cdnrSheet = workbook.Sheets["Credit & Debit Notes"];
    const cdnrJson = XLSX.utils.sheet_to_json<Record<string, unknown>>(cdnrSheet);
    assert.equal(cdnrJson.length, 1);
    assert.equal(cdnrJson[0]["Invoice / Note No"], "CN-2024-09");
    assert.equal(cdnrJson[0]["ITC Classification"], "Reversal Required (Credit Note)");

    // 2. PDF Document generation
    const pdfDoc = buildReconciliationPdfDoc(payload);

    assert.ok(pdfDoc.getNumberOfPages() >= 1);
    const pdfBytes = pdfDoc.output("arraybuffer");
    assert.ok(pdfBytes.byteLength > 1000);
  });

  it("does not claim confirmed ITC eligibility when tax breakup or GSTR-2B availability is absent, and prioritizes exact GSTIN+Invoice matching", () => {
    const invoices: Invoice[] = [
      {
        id: "dup-1",
        user_id: "user-1",
        file_name: "dup1.pdf",
        storage_path: "user-1/dup1.pdf",
        vendor_name: "Supplier Alpha",
        vendor_gstin: "27AAAAA0000A1Z5",
        invoice_number: "INV-100",
        date: "2024-11-10",
        amount: 10000,
        reconciliation_status: "uploaded",
        created_at: "2024-11-10T10:00:00Z",
      },
      {
        id: "dup-2",
        user_id: "user-1",
        file_name: "dup2.pdf",
        storage_path: "user-1/dup2.pdf",
        vendor_name: "Supplier Beta",
        vendor_gstin: "27BBBBB0000B1Z5",
        invoice_number: "INV-100",
        date: "2024-11-10",
        amount: 25000,
        reconciliation_status: "uploaded",
        created_at: "2024-11-10T10:00:00Z",
      },
    ];

    // GSTR records in reverse order with same invoice number INV-100 and no explicit tax breakup
    const gstr: GstRecord[] = [
      {
        id: "gstr-beta",
        user_id: "user-1",
        vendor_name: "Supplier Beta",
        vendor_gstin: "27BBBBB0000B1Z5",
        invoice_number: "INV-100",
        invoice_date: "2024-11-10",
        amount: 25000,
        filing_period: "112024",
        document_type: "invoice",
        created_at: "2024-11-20T10:00:00Z",
      },
      {
        id: "gstr-alpha",
        user_id: "user-1",
        vendor_name: "Supplier Alpha",
        vendor_gstin: "27AAAAA0000A1Z5",
        invoice_number: "INV-100",
        invoice_date: "2024-11-10",
        amount: 10000,
        filing_period: "112024",
        document_type: "invoice",
        created_at: "2024-11-20T10:00:00Z",
      },
    ];

    const run = buildReconciliationRun(invoices, gstr);
    assert.equal(run.summary.safeCount, 2);
    assert.equal(run.summary.riskCount, 0);
    assert.equal(run.summary.hasConfirmedEligibilityData, false);
    assert.equal(run.summary.confirmedEligibleItcAmount, 0);
    assert.equal(run.summary.matchedItcAmount, 35000);
    assert.ok(
      run.safe.every((item) => item.itcStatus === "matched_pending_verification"),
    );
  });

  it("consolidates multi-rate GSTR-2B invoices, resolves B2BA Revised Details, and infers sheet-level ITC Not Available", () => {
    const wb = XLSX.utils.book_new();

    // Summary sheets that must be skipped
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([["Summary of ITC Available"], ["Part A", 100000]]),
      "ITC Available",
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([["Summary of ITC not available"], ["Part B", 5000]]),
      "ITC not available",
    );

    // Official B2B sheet with a multi-rate invoice (12% + 18% slabs on INV-MULTI-2024)
    const b2bMultiRate = [
      ["Return Period: 112024"],
      [
        "GSTIN of supplier",
        "Trade/Legal name",
        "Invoice details",
        "",
        "",
        "",
        "Place of supply",
        "Supply Attract Reverse Charge",
        "Rate (%)",
        "Taxable Value (₹)",
        "Tax Amount",
        "",
        "",
        "",
        "ITC Availability",
      ],
      [
        "",
        "",
        "Invoice number",
        "Invoice type",
        "Invoice Date",
        "Invoice Value (₹)",
        "",
        "",
        "",
        "",
        "Integrated Tax (₹)",
        "Central Tax (₹)",
        "State/UT Tax (₹)",
        "Cess (₹)",
        "",
      ],
      // Slab 1: 12% on ₹50,000 = ₹6,000 tax; Invoice Value = ₹1,74,000
      [
        "27AAACB1234F1Z5",
        "Bharat Industrial Supplies",
        "INV-MULTI-2024",
        "Regular",
        "10/11/2024",
        174000,
        "27-Maharashtra",
        "N",
        12,
        50000,
        0,
        3000,
        3000,
        0,
        "Yes",
      ],
      // Slab 2: 18% on ₹1,00,000 = ₹18,000 tax; Invoice Value repeated as ₹1,74,000
      [
        "27AAACB1234F1Z5",
        "Bharat Industrial Supplies",
        "INV-MULTI-2024",
        "Regular",
        "10/11/2024",
        174000,
        "27-Maharashtra",
        "N",
        18,
        100000,
        0,
        9000,
        9000,
        0,
        "Yes",
      ],
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(b2bMultiRate), "B2B");

    // B2BA amendment sheet with Original Details vs Revised Details
    const b2baRows = [
      [
        "Original Details",
        "",
        "GSTIN of supplier",
        "Trade/Legal name",
        "Revised Details",
        "",
        "",
        "",
        "Taxable Value (₹)",
        "Integrated Tax (₹)",
        "ITC Availability",
      ],
      [
        "Invoice number",
        "Invoice Date",
        "",
        "",
        "Invoice number",
        "Invoice type",
        "Invoice Date",
        "Invoice Value (₹)",
        "",
        "",
        "",
      ],
      [
        "OLD-INV-01",
        "01/10/2024",
        "27AAACB1234F1Z5",
        "Bharat Industrial Supplies",
        "REV-INV-01",
        "Regular",
        "12/11/2024",
        59000,
        50000,
        9000,
        "Yes",
      ],
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(b2baRows), "B2BA");

    // B2B - ITC Not Available sheet without an explicit ITC Availability column
    const blockedSheetRows = [
      [
        "GSTIN of supplier",
        "Trade/Legal name",
        "Invoice number",
        "Invoice Date",
        "Invoice Value (₹)",
        "Taxable Value (₹)",
        "Integrated Tax (₹)",
      ],
      [
        "27AADCS9999K1Z2",
        "Blocked Supplier Co",
        "BLK-SHEET-99",
        "15/11/2024",
        29500,
        25000,
        4500,
      ],
    ];
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet(blockedSheetRows),
      "B2B - ITC Not Available",
    );

    const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
    const parsed = parseGstWorkbook(buffer);

    assert.equal(parsed.duplicatesInFile, 0);
    assert.equal(parsed.rows.length, 3);

    const multiRate = parsed.rows.find((r) => r.invoiceNumber === "INV-MULTI-2024");
    assert.ok(multiRate);
    assert.equal(multiRate.amount, 174000); // preserved, NOT doubled to 348000
    assert.equal(multiRate.taxableValue, 150000); // 50000 + 100000
    assert.equal(multiRate.totalTax, 24000); // 6000 + 18000

    const amended = parsed.rows.find((r) => r.invoiceNumber === "REV-INV-01");
    assert.ok(amended, "Should extract Revised Invoice number REV-INV-01, not OLD-INV-01");
    assert.equal(amended.amount, 59000);

    const blockedRow = parsed.rows.find((r) => r.invoiceNumber === "BLK-SHEET-99");
    assert.ok(blockedRow);
    assert.equal(blockedRow.itcAvailability, "No");
  });

  it("handles empty states and large datasets (1,200+ invoices and GSTR-2B rows) cleanly", () => {
    // 1. Empty state
    const emptyRun = buildReconciliationRun([], []);
    assert.equal(emptyRun.summary.totalInvoices, 0);
    assert.equal(emptyRun.summary.totalRiskAmount, 0);
    const emptyWb = buildReconciliationWorkbook({
      companyName: "Empty Co",
      gstin: "27AAACE0000A1Z5",
      period: "All Periods",
      summary: emptyRun.summary,
      results: [],
    });
    assert.equal(emptyWb.SheetNames.length, 7);
    const emptyPdf = buildReconciliationPdfDoc({
      companyName: "Empty Co",
      gstin: "27AAACE0000A1Z5",
      period: "All Periods",
      summary: emptyRun.summary,
      results: [],
    });
    assert.ok(emptyPdf.getNumberOfPages() >= 1);

    // 2. Large dataset (1,200 invoices + 1,200 GSTR-2B rows)
    const largeInvoices: Invoice[] = Array.from({ length: 1200 }, (_, i) => ({
      id: `inv-lg-${i}`,
      user_id: "user-1",
      file_name: `inv-${i}.pdf`,
      storage_path: `user-1/inv-${i}.pdf`,
      vendor_name: `Vendor ${i % 40}`,
      vendor_gstin: `27AAACV${String(1000 + (i % 40))}A1Z5`,
      invoice_number: `LG-INV-${i}`,
      date: "2024-11-15",
      amount: 10000 + (i % 5 === 0 ? 500 : 0),
      reconciliation_status: "uploaded",
      created_at: "2024-11-15T10:00:00Z",
    }));

    const largeGstr: GstRecord[] = Array.from({ length: 1200 }, (_, i) => ({
      id: `gst-lg-${i}`,
      user_id: "user-1",
      vendor_name: `Vendor ${i % 40}`,
      vendor_gstin: `27AAACV${String(1000 + (i % 40))}A1Z5`,
      invoice_number: `LG-INV-${i}`,
      invoice_date: "2024-11-15",
      amount: 10000,
      taxable_value: 8474.58,
      igst: 1525.42,
      total_tax: 1525.42,
      itc_availability: "Yes",
      filing_period: "112024",
      document_type: "invoice",
      created_at: "2024-11-20T10:00:00Z",
    }));

    const startMs = Date.now();
    const largeRun = buildReconciliationRun(largeInvoices, largeGstr);
    const elapsedMs = Date.now() - startMs;

    assert.equal(largeRun.summary.totalInvoices, 1200);
    assert.equal(largeRun.summary.safeCount, 960);
    assert.equal(largeRun.summary.riskCount, 240);
    assert.ok(elapsedMs < 2000, `Expected <2000ms for 1,200 invoices, took ${elapsedMs}ms`);
  });

  it("preserves credit notes, tax_amount, and total_amount from live gstr2a_records schema and verifies Razorpay signatures safely", () => {
    const liveCreditNoteRow = normalizeGstRecordForUi({
      id: "cn-live-1",
      user_id: "user-1",
      gstin: "27AAACB1234F1Z5",
      supplier_gstin: null,
      vendor_name: "Bharat Industrial Supplies",
      supplier_name: null,
      invoice_number: "CN-LIVE-88",
      invoice_date: "2024-11-18",
      taxable_value: -10000,
      igst: -1800,
      tax_amount: -1800,
      total_amount: -11800,
      total_value: -11800,
      period: "112024",
    });

    assert.equal(liveCreditNoteRow.vendor_gstin, "27AAACB1234F1Z5");
    assert.equal(liveCreditNoteRow.document_type, "credit_note");
    assert.equal(liveCreditNoteRow.amount, 11800);
    assert.equal(liveCreditNoteRow.total_tax, 1800);

    // Razorpay signature verification safety (no RangeError on short/invalid signatures)
    process.env.RAZORPAY_WEBHOOK_SECRET = "test_webhook_secret";
    process.env.RAZORPAY_KEY_SECRET = "test_key_secret";

    assert.equal(verifyRazorpayWebhookSignature('{"event":"subscription.charged"}', "short_sig"), false);

    const validBody = '{"event":"subscription.charged"}';
    const validWebhookSig = createHmac("sha256", "test_webhook_secret").update(validBody).digest("hex");
    assert.equal(verifyRazorpayWebhookSignature(validBody, validWebhookSig), true);

    const validPaymentSig = createHmac("sha256", "test_key_secret")
      .update("pay_12345|sub_67890")
      .digest("hex");
    assert.equal(
      verifyRazorpayPaymentSignature({
        paymentId: "pay_12345",
        subscriptionId: "sub_67890",
        signature: validPaymentSig,
      }),
      true,
    );
    assert.equal(
      verifyRazorpayPaymentSignature({
        paymentId: "pay_12345",
        subscriptionId: "sub_67890",
        signature: "tampered_sig",
      }),
      false,
    );
  });
});


