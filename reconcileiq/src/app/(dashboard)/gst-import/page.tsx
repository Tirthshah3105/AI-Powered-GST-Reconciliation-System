import { redirect } from "next/navigation";
import { GstImportBox } from "@/components/gst/GstImportBox";
import { GstRecordsTable } from "@/components/gst/GstRecordsTable";
import { Card } from "@/components/ui/Card";
import { listGstRecords } from "@/lib/gst-store";
import { createServerSupabaseClient } from "@/lib/supabase-server";
import { supabaseServer } from "@/lib/supabase";

export default async function GstImportPage() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const records = await listGstRecords(supabaseServer, user.id);

  return (
    <div className="space-y-6">
      <Card>
        <p className="text-sm uppercase tracking-[0.22em] text-slate-600">GST import</p>
        <h3 className="mt-3 text-2xl font-semibold text-slate-900">Bring GST records into Nena</h3>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
          Upload your GSTR-2B CSV or spreadsheet export so Nena can match portal invoices
          against GST-side entries.
        </p>
        <div className="mt-6">
          <GstImportBox />
        </div>
      </Card>

      <GstRecordsTable records={records} />
    </div>
  );
}
