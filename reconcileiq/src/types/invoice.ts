export type InvoiceStatus =
  | "uploaded"
  | "matched"
  | "mismatched"
  | "missing";

export type ExtractedInvoiceData = {
  vendor_name: string;
  vendor_gstin: string;
  invoice_number: string;
  amount: number;
};

export type Invoice = {
  id: string;
  user_id: string;
  file_name: string;
  storage_path: string;
  vendor_name: string;
  vendor_gstin: string;
  invoice_number: string;
  date?: string | null;
  invoice_date?: string | null;
  period?: string | null;
  amount: number;
  extracted_payload?: ExtractedInvoiceData | null;
  reconciliation_status: InvoiceStatus;
  created_at: string;
};

