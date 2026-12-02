export type RiskStatus = "SAFE" | "RISK" | "CRITICAL" | "EXTRA";

export type ReconciliationStatus = "matched" | "mismatched" | "missing";

export type ItcEligibilityStatus =
  | "confirmed_eligible"
  | "matched_pending_verification"
  | "pending_supplier_reporting"
  | "mismatched"
  | "reversal_required"
  | "ineligible"
  | "unclaimed_in_books";

export type GstRecord = {
  id: string;
  user_id: string;
  vendor_name: string;
  vendor_gstin: string;
  invoice_number: string;
  amount: number;
  taxable_value?: number | null;
  igst?: number | null;
  cgst?: number | null;
  sgst?: number | null;
  cess?: number | null;
  total_tax?: number | null;
  itc_availability?: string | null;
  reason?: string | null;
  filing_period: string | null;
  document_type: "invoice" | "credit_note" | "debit_note";
  invoice_date: string | null;
  reverse_charge?: boolean | null;
  source_sheet?: string | null;
  created_at: string;
};

export type ReconciliationRecord = {
  id?: string;
  user_id: string;
  invoice_id: string;
  gst_record_id: string | null;
  status: ReconciliationStatus;
  matched_fields: string[];
  mismatched_fields: string[];
  summary: string;
  created_at?: string;
};

export type GstImportRecord = {
  id: string;
  user_id: string;
  vendor_gstin: string;
  vendor_name: string;
  invoice_number: string;
  invoice_date: string | null;
  amount: number;
  taxable_value?: number | null;
  igst?: number | null;
  cgst?: number | null;
  sgst?: number | null;
  cess?: number | null;
  total_tax?: number | null;
  itc_availability?: string | null;
  reason?: string | null;
  filing_period: string | null;
  document_type: "invoice" | "credit_note" | "debit_note";
  reverse_charge?: boolean | null;
  source_sheet: string | null;
  import_file_name: string | null;
  imported_at: string | null;
  created_at: string;
};

export type ReconciliationRunItem = {
  status: RiskStatus;
  itcStatus?: ItcEligibilityStatus;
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
  difference: number;
  riskAmount: number;
  reverseCharge: boolean | null;
  itcAvailability?: string | null;
  explanation: string;
  action: string;
  invoiceDate?: string | null;
};

export type SupplierRiskSummary = {
  supplier: string;
  supplierGstin: string;
  totalInvoices: number;
  safe: number;
  risk: number;
  critical: number;
  extra: number;
  riskAmount: number;
};

export type ReconciliationRunSummary = {
  totalInvoices: number;
  safeCount: number;
  riskCount: number;
  criticalCount: number;
  extraCount: number;
  totalRiskAmount: number;
  matchedItcAmount?: number;
  confirmedEligibleItcAmount?: number;
  pendingReportingAmount?: number;
  mismatchAmount?: number;
  potentialReversalAmount?: number;
  ineligibleItcAmount?: number;
  unclaimedGstAmount?: number;
  hasConfirmedEligibilityData?: boolean;
};

export type ReconciliationMonthSummary = {
  period: string;
  label: string;
  totalInvoices: number;
  safeCount: number;
  riskCount: number;
  criticalCount: number;
  extraCount: number;
  totalRiskAmount: number;
  matchedItcAmount?: number;
  potentialReversalAmount?: number;
  tone: "green" | "amber" | "red";
};

export type ReconciliationRunResponse = {
  safe: ReconciliationRunItem[];
  risk: ReconciliationRunItem[];
  critical: ReconciliationRunItem[];
  extra: ReconciliationRunItem[];
  supplierGroups: SupplierRiskSummary[];
  months: ReconciliationMonthSummary[];
  summary: ReconciliationRunSummary;
};

export type ReconciliationExportPayload = {
  companyName: string;
  gstin: string;
  period: string;
  summary: ReconciliationRunSummary;
  results: ReconciliationRunItem[];
  supplierGroups?: SupplierRiskSummary[];
  months?: ReconciliationMonthSummary[];
};

