"use client";

import { Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import type { GstImportRecord } from "@/types/reconciliation";

export function GstRecordsTable({
  records,
  loading = false,
}: {
  records: GstImportRecord[];
  loading?: boolean;
}) {
  const router = useRouter();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [vendorName, setVendorName] = useState("");
  const [vendorGstin, setVendorGstin] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  function beginEditing(record: GstImportRecord) {
    setEditingId(record.id);
    setVendorName(record.vendor_name === "Unknown vendor" ? "" : record.vendor_name);
    setVendorGstin(record.vendor_gstin ?? "");
    setErrorMessage(null);
  }

  function cancelEditing() {
    setEditingId(null);
    setVendorName("");
    setVendorGstin("");
    setErrorMessage(null);
  }

  async function handleSave(record: GstImportRecord) {
    if (!vendorName.trim()) {
      setErrorMessage("Vendor name is required.");
      return;
    }

    setSavingId(record.id);
    setErrorMessage(null);

    const response = await fetch(`/api/gst/import?id=${record.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ vendorName: vendorName.trim(), vendorGstin: vendorGstin.trim() }),
    });

    setSavingId(null);

    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      setErrorMessage(payload?.error ?? "Unable to save record.");
      return;
    }

    cancelEditing();
    router.refresh();
  }

  return (
    <Card>
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-sm uppercase tracking-[0.22em] text-slate-600">Imported GST data</p>
          <h3 className="mt-3 text-2xl font-semibold text-slate-900">GSTR-2B records</h3>
        </div>
        <p className="text-sm text-slate-500">{records.length} records available</p>
      </div>

      {loading ? (
        <div className="mt-6 space-y-3">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : records.length ? (
        <div className="mt-6 overflow-hidden rounded-[1.5rem] border border-slate-200">
          <div className="grid grid-cols-[1fr_1fr_0.9fr_0.8fr_0.9fr] gap-4 bg-slate-50 px-4 py-3 text-xs font-medium uppercase tracking-[0.18em] text-slate-500">
            <p>GSTIN</p>
            <p>Invoice number</p>
            <p>Document</p>
            <p>Date</p>
            <p>Amount</p>
          </div>
          <div className="divide-y divide-slate-200 bg-white">
            {records.map((record) => (
              <div
                key={record.id}
                className="grid grid-cols-[1fr_1fr_0.9fr_0.8fr_0.9fr] gap-4 px-4 py-4 text-sm"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-slate-900">{record.vendor_gstin || "Not extracted"}</p>
                  {editingId === record.id ? (
                    <div className="mt-2 space-y-3">
                      <input
                        value={vendorName}
                        onChange={(event) => setVendorName(event.target.value)}
                        placeholder="Vendor name"
                        className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-slate-400 focus:ring-2 focus:ring-slate-200"
                      />
                      <input
                        value={vendorGstin}
                        onChange={(event) => setVendorGstin(event.target.value)}
                        placeholder="GSTIN"
                        className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-slate-400 focus:ring-2 focus:ring-slate-200"
                      />
                      {errorMessage ? (
                        <p className="text-sm text-rose-700">{errorMessage}</p>
                      ) : null}
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          onClick={() => handleSave(record)}
                          disabled={savingId === record.id}
                        >
                          {savingId === record.id ? "Saving..." : "Save"}
                        </Button>
                        <Button type="button" variant="secondary" onClick={cancelEditing}>
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-1 flex items-center justify-between gap-3">
                      <p className="truncate text-slate-500">{record.vendor_name}</p>
                      {record.vendor_name === "Unknown vendor" ? (
                        <Button
                          type="button"
                          variant="ghost"
                          className="h-9 px-0 text-slate-500 hover:bg-transparent hover:text-slate-700"
                          onClick={() => beginEditing(record)}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                      ) : null}
                    </div>
                  )}
                  {record.filing_period ? (
                    <p className="mt-1 text-xs text-slate-400">Period: {record.filing_period}</p>
                  ) : null}
                </div>
                <p className="truncate font-medium text-slate-800">{record.invoice_number}</p>
                <div className="min-w-0">
                  <p className="capitalize text-slate-700">{record.document_type.replace("_", " ")}</p>
                  {record.source_sheet ? (
                    <p className="mt-1 text-xs text-slate-400">Sheet: {record.source_sheet}</p>
                  ) : null}
                </div>
                <p className="text-slate-600">
                  {record.invoice_date ? formatDateTime(record.invoice_date) : "Not available"}
                </p>
                <p className="whitespace-nowrap text-right font-medium text-slate-900">{formatCurrency(record.amount)}</p>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="mt-6 rounded-[1.5rem] border border-dashed border-slate-300 px-4 py-10 text-sm text-slate-600">
          No GST records imported yet. Upload a GSTR-2B CSV or XLSX file to begin reconciliation.
        </div>
      )}
    </Card>
  );
}
