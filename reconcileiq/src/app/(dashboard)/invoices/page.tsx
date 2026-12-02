import { redirect } from "next/navigation";
import { InvoiceList } from "@/components/invoices/InvoiceList";
import { UploadBox } from "@/components/invoices/UploadBox";
import { Card } from "@/components/ui/Card";
import { normalizeInvoiceRecord } from "@/lib/normalize-invoice";
import { createServerSupabaseClient } from "@/lib/supabase-server";
import type { Invoice } from "@/types/invoice";

export default async function InvoicesPage() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const invoiceResponse = await supabase
    .from("invoices")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  const invoices = (invoiceResponse.data ?? []).map((invoice) =>
    normalizeInvoiceRecord(invoice as Invoice),
  );

  return (
    <div className="space-y-6">
      <Card>
        <p className="text-sm uppercase tracking-[0.22em] text-slate-600">Invoice intake</p>
        <h3 className="mt-3 text-2xl font-semibold text-slate-900">Upload supplier invoices</h3>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
          PDFs and images are uploaded to Supabase Storage, then Gemini extracts invoice
          metadata for downstream GST comparison.
        </p>
        <div className="mt-6">
          <UploadBox />
        </div>
      </Card>

      <InvoiceList invoices={invoices as Invoice[]} />
    </div>
  );
}
