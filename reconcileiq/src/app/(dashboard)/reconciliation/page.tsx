import { redirect } from "next/navigation";
import { ReconciliationWorkspace } from "@/components/reconciliation/ReconciliationWorkspace";
import { listGstRecordsForReconciliation } from "@/lib/gst-store";
import { getUserProfile } from "@/lib/profile-store";
import { buildReconciliationRun } from "@/lib/reconciliation-run";
import { createServerSupabaseClient } from "@/lib/supabase-server";
import { supabaseServer } from "@/lib/supabase";
import { normalizePeriodCode } from "@/lib/utils";
import type { ReconciliationRunResponse } from "@/types/reconciliation";

export default async function ReconciliationPage({
  searchParams,
}: {
  searchParams?: Promise<{ period?: string }>;
}) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const resolvedParams = searchParams ? await searchParams : {};
  const requestedPeriod =
    resolvedParams.period && resolvedParams.period !== "ALL"
      ? normalizePeriodCode(resolvedParams.period) ?? "ALL"
      : "ALL";

  const [invoiceResponse, gstRecords, profile] = await Promise.all([
    supabaseServer.from("invoices").select("*").eq("user_id", user.id),
    listGstRecordsForReconciliation(supabaseServer, user.id),
    getUserProfile(supabaseServer, user.id),
  ]);

  const invoices = invoiceResponse.data ?? [];
  const initialData: ReconciliationRunResponse | null =
    invoices.length > 0 || gstRecords.length > 0
      ? buildReconciliationRun(invoices, gstRecords)
      : null;

  const periodSet = Array.from(
    new Set(gstRecords.map((record) => record.filing_period).filter(Boolean)),
  ) as string[];
  const period =
    periodSet.length === 1
      ? periodSet[0]
      : periodSet.length > 1
        ? "MULTI-PERIOD"
        : "UNSPECIFIED";

  return (
    <ReconciliationWorkspace
      initialData={initialData}
      invoiceCount={invoices.length}
      gstCount={gstRecords.length}
      companyName={profile?.company_name ?? "Nena Workspace"}
      gstin={profile?.gstin ?? ""}
      period={period}
      initialSelectedPeriod={requestedPeriod}
    />
  );
}

