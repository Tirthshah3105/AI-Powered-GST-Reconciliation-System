import { NextRequest, NextResponse } from "next/server";
import { listGstRecordsForReconciliation } from "@/lib/gst-store";
import {
  buildReconciliationRun,
  filterReconciliationByPeriod,
} from "@/lib/reconciliation-run";
import { supabaseServer } from "@/lib/supabase";
import { createServerSupabaseClient } from "@/lib/supabase-server";
import { normalizePeriodCode } from "@/lib/utils";

export async function GET(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const requestedPeriod =
      new URL(request.url).searchParams.get("period") ?? "ALL";
    const normalizedPeriod =
      requestedPeriod === "ALL"
        ? "ALL"
        : normalizePeriodCode(requestedPeriod) ?? requestedPeriod;

    const [invoiceResult, gstRecords] = await Promise.all([
      supabaseServer.from("invoices").select("*").eq("user_id", user.id),
      listGstRecordsForReconciliation(supabaseServer, user.id),
    ]);

    if (invoiceResult.error) {
      throw new Error(invoiceResult.error.message);
    }

    const fullRun = buildReconciliationRun(invoiceResult.data ?? [], gstRecords);
    const run =
      normalizedPeriod === "ALL"
        ? fullRun
        : filterReconciliationByPeriod(fullRun, normalizedPeriod);

    return NextResponse.json({
      months: fullRun.months,
      summary: run.summary,
      supplierGroups: run.supplierGroups,
    });
  } catch (error) {
    console.error("Reconciliation summary failed:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unable to load reconciliation summary.",
      },
      { status: 500 },
    );
  }
}

