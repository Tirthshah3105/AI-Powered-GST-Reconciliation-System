 "use client";

import { Pencil, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import type { Invoice } from "@/types/invoice";

export function InvoiceList({ invoices }: { invoices: Invoice[] }) {
  const router = useRouter();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [vendorName, setVendorName] = useState("");
  const [vendorGstin, setVendorGstin] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleDelete(invoiceId: string) {
    setDeletingId(invoiceId);

    const response = await fetch(`/api/invoices?id=${invoiceId}`, {
      method: "DELETE",
    });

    setDeletingId(null);

    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      window.alert(payload?.error ?? "Unable to delete invoice.");
      return;
    }

    router.refresh();
  }

  function beginEditing(invoice: Invoice) {
    setEditingId(invoice.id);
    setVendorName(invoice.vendor_name === "Unknown vendor" ? "" : invoice.vendor_name);
    setVendorGstin(invoice.vendor_gstin ?? "");
    setErrorMessage(null);
  }

  function cancelEditing() {
    setEditingId(null);
    setVendorName("");
    setVendorGstin("");
    setErrorMessage(null);
  }

  async function handleSave(invoice: Invoice) {
    if (!vendorName.trim()) {
      setErrorMessage("Vendor name is required.");
      return;
    }

    setSavingId(invoice.id);
    setErrorMessage(null);

    const response = await fetch(`/api/invoices?id=${invoice.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        vendorName: vendorName.trim(),
        vendorGstin: vendorGstin.trim(),
      }),
    });

    setSavingId(null);

    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      setErrorMessage(payload?.error ?? "Unable to save vendor details.");
      return;
    }

    cancelEditing();
    router.refresh();
  }

  return (
    <Card>
      <p className="text-sm uppercase tracking-[0.22em] text-slate-600">Uploaded invoices</p>
      <div className="mt-5 space-y-3">
        {invoices.length ? (
          invoices.map((invoice) => (
            <div
              key={invoice.id}
              className="grid gap-3 rounded-[1.5rem] border border-slate-200 bg-white px-4 py-4 md:grid-cols-[1.3fr_1fr_0.8fr_0.8fr]"
            >
              <div>
                <div className="flex items-center gap-2">
                  {editingId === invoice.id ? (
                    <input
                      value={vendorName}
                      onChange={(event) => setVendorName(event.target.value)}
                      placeholder="Vendor name"
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-slate-400 focus:ring-2 focus:ring-slate-200"
                    />
                  ) : (
                    <p className="text-base font-medium text-slate-900">{invoice.vendor_name}</p>
                  )}

                  {invoice.vendor_name === "Unknown vendor" && editingId !== invoice.id ? (
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-9 px-0 text-slate-500 hover:bg-transparent hover:text-slate-700"
                      onClick={() => beginEditing(invoice)}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                  ) : null}
                </div>

                {editingId === invoice.id ? (
                  <div className="mt-3 space-y-3">
                    <div>
                      <label className="text-sm text-slate-600">GSTIN</label>
                      <input
                        value={vendorGstin}
                        onChange={(event) => setVendorGstin(event.target.value)}
                        placeholder="Optional GSTIN"
                        className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-slate-400 focus:ring-2 focus:ring-slate-200"
                      />
                    </div>
                    {errorMessage ? (
                      <p className="text-sm text-rose-700">{errorMessage}</p>
                    ) : null}
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        onClick={() => handleSave(invoice)}
                        disabled={savingId === invoice.id}
                      >
                        {savingId === invoice.id ? "Saving..." : "Save vendor"}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={cancelEditing}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-1 text-sm text-slate-600">{invoice.invoice_number}</p>
                )}

                <Button
                  type="button"
                  variant="ghost"
                  className="mt-3 h-9 px-0 text-rose-700 hover:bg-transparent hover:text-rose-800"
                  onClick={() => handleDelete(invoice.id)}
                  disabled={deletingId === invoice.id}
                >
                  <Trash2 className="h-4 w-4" />
                  {deletingId === invoice.id ? "Deleting..." : "Delete invoice"}
                </Button>
              </div>
              <div>
                <p className="text-sm text-slate-600">GSTIN</p>
                <p className="mt-1 text-sm font-medium text-slate-800">
                  {invoice.vendor_gstin || "Not extracted"}
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-sm text-slate-600">Amount</p>
                <p className="mt-1 whitespace-nowrap text-[clamp(0.875rem,1.5vw,1.125rem)] font-medium text-slate-800">
                  {formatCurrency(invoice.amount)}
                </p>
              </div>
              <div>
                <p className="text-sm text-slate-600">Status</p>
                <p className="mt-1 text-sm font-medium capitalize text-slate-800">
                  {invoice.reconciliation_status}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {formatDateTime(invoice.created_at)}
                </p>
              </div>
            </div>
          ))
        ) : (
          <div className="rounded-[1.5rem] border border-dashed border-slate-300 px-4 py-10 text-sm text-slate-600">
            No invoices uploaded yet. Add your first PDF or image above.
          </div>
        )}
      </div>
    </Card>
  );
}
