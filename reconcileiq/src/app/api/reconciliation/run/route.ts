import { NextRequest, NextResponse } from "next/server";
import { listGstRecordsForReconciliation } from "@/lib/gst-store";
import {
  buildReconciliationRun,
  filterReconciliationByPeriod,
} from "@/lib/reconciliation-run";
import { supabaseServer } from "@/lib/supabase";
import { createRouteHandlerSupabaseClient } from "@/lib/supabase-server";
import { normalizePeriodCode } from "@/lib/utils";
import type { InvoiceStatus } from "@/types/invoice";

async function updateInvoiceStatus(userId: string, invoiceId: string, status: InvoiceStatus) {
  const primary = await supabaseServer
    .from("invoices")
    .update({ reconciliation_status: status })
    .eq("user_id", userId)
    .eq("id", invoiceId);

  if (!primary.error) {
    return;
  }

  if (!primary.error.message.toLowerCase().includes("reconciliation_status")) {
    throw new Error(primary.error.message);
  }

  const legacy = await supabaseServer
    .from("invoices")
    .update({ status })
    .eq("user_id", userId)
    .eq("id", invoiceId);

  if (legacy.error) {
    throw new Error(legacy.error.message);
  }
}

export async function POST(request: NextRequest) {
  const { supabase } = createRouteHandlerSupabaseClient(request);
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

    if (!gstRecords.length && !(invoiceResult.data ?? []).length) {
      return NextResponse.json(
        { error: "No invoices or GST records found. Upload invoices or import GST data before running reconciliation." },
        { status: 400 },
      );
    }

    const fullRun = buildReconciliationRun(invoiceResult.data ?? [], gstRecords);

    await Promise.all([
      ...fullRun.safe
        .filter((item) => item.invoiceId)
        .map((item) => updateInvoiceStatus(user.id, item.invoiceId as string, "matched")),
      ...fullRun.risk
        .filter((item) => item.invoiceId)
        .map((item) => updateInvoiceStatus(user.id, item.invoiceId as string, "mismatched")),
      ...fullRun.critical
        .filter((item) => item.invoiceId)
        .map((item) => updateInvoiceStatus(user.id, item.invoiceId as string, "missing")),
    ]);

    const response =
      normalizedPeriod === "ALL"
        ? fullRun
        : filterReconciliationByPeriod(fullRun, normalizedPeriod);

    return NextResponse.json(response);
  } catch (error) {
    console.error("Reconciliation run failed:", error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Unable to run reconciliation.",
      },
      { status: 500 },
    );
  }
}

