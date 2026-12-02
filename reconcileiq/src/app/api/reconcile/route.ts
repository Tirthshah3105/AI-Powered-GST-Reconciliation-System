import { NextRequest, NextResponse } from "next/server";
import {
  normalizeGstRecord,
  normalizeInvoiceForReconciliation,
  normalizeReconciliationResult,
} from "@/lib/normalize-reconciliation";
import { reconcileInvoices } from "@/lib/reconcile";
import { supabaseServer } from "@/lib/supabase";
import { createRouteHandlerSupabaseClient } from "@/lib/supabase-server";

function wantsRedirect(request: NextRequest) {
  const contentType = request.headers.get("content-type") ?? "";
  const accept = request.headers.get("accept") ?? "";
  return contentType.includes("application/x-www-form-urlencoded") || accept.includes("text/html");
}

function isMissingTableError(message: string) {
  return (
    message.includes("Could not find the table") ||
    (message.includes("relation") && message.includes("does not exist"))
  );
}

async function loadGstRecords(userId: string) {
  const modern = await supabaseServer.from("gst_records").select("*").eq("user_id", userId);

  if (!modern.error) {
    return (modern.data ?? []).map((record) => normalizeGstRecord(record));
  }

  if (!isMissingTableError(modern.error.message)) {
    throw new Error(modern.error.message);
  }

  const legacy = await supabaseServer.from("gstr2a_records").select("*").eq("user_id", userId);
  if (legacy.error) {
    if (isMissingTableError(legacy.error.message)) {
      return [];
    }
    throw new Error(legacy.error.message);
  }

  return (legacy.data ?? []).map((record) => normalizeGstRecord(record));
}

async function loadReconciliationResults(userId: string) {
  const modern = await supabaseServer
    .from("reconciliations")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (!modern.error) {
    return (modern.data ?? []).map((result) => normalizeReconciliationResult(result));
  }

  if (!isMissingTableError(modern.error.message)) {
    throw new Error(modern.error.message);
  }

  const legacy = await supabaseServer
    .from("reconciliation_results")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (!legacy.error) {
    return (legacy.data ?? []).map((result) => normalizeReconciliationResult(result));
  }

  if (!isMissingTableError(legacy.error.message)) {
    throw new Error(legacy.error.message);
  }

  const [invoiceRes, gstRecords] = await Promise.all([
    supabaseServer
      .from("invoices")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
    loadGstRecords(userId),
  ]);

  if (invoiceRes.error) {
    throw new Error(invoiceRes.error.message);
  }

  const normalizedInvoices = (invoiceRes.data ?? []).map((inv) =>
    normalizeInvoiceForReconciliation(inv),
  );
  return reconcileInvoices(normalizedInvoices, gstRecords, userId);
}

async function saveReconciliationResults(userId: string, results: ReturnType<typeof reconcileInvoices>) {
  const modernDelete = await supabaseServer.from("reconciliations").delete().eq("user_id", userId);

  if (!modernDelete.error) {
    if (results.length) {
      const insertPayload = results.map((result) => ({
        user_id: result.user_id,
        invoice_id: result.invoice_id,
        gst_record_id: result.gst_record_id,
        status: result.status,
        matched_fields: result.matched_fields,
        mismatched_fields: result.mismatched_fields,
        summary: result.summary,
      }));

      const insertResult = await supabaseServer.from("reconciliations").insert(insertPayload);
      if (insertResult.error) {
        throw new Error(insertResult.error.message);
      }
    }
    return;
  }

  if (!isMissingTableError(modernDelete.error.message)) {
    throw new Error(modernDelete.error.message);
  }

  const legacyDelete = await supabaseServer
    .from("reconciliation_results")
    .delete()
    .eq("user_id", userId);

  if (legacyDelete.error) {
    if (isMissingTableError(legacyDelete.error.message)) {
      return;
    }
    throw new Error(legacyDelete.error.message);
  }

  if (results.length) {
    const legacyPayload = results.map((result) => ({
      user_id: result.user_id,
      invoice_id: result.invoice_id,
      gstr2a_id: result.gst_record_id,
      status: result.status === "missing" ? "missing_in_gstr" : result.status,
      mismatch_fields: result.mismatched_fields,
      confidence_score: result.status === "matched" ? 100 : 70,
    }));

    const legacyInsert = await supabaseServer.from("reconciliation_results").insert(legacyPayload);
    if (legacyInsert.error && !isMissingTableError(legacyInsert.error.message)) {
      throw new Error(legacyInsert.error.message);
    }
  }
}

async function updateInvoiceStatuses(userId: string, results: ReturnType<typeof reconcileInvoices>) {
  await Promise.all(
    results.map(async (result) => {
      const modernUpdate = await supabaseServer
        .from("invoices")
        .update({ reconciliation_status: result.status })
        .eq("id", result.invoice_id)
        .eq("user_id", userId);

      if (!modernUpdate.error) {
        return;
      }

      const legacyStatus = result.status === "missing" ? "mismatched" : result.status;
      const legacyUpdate = await supabaseServer
        .from("invoices")
        .update({ status: legacyStatus })
        .eq("id", result.invoice_id)
        .eq("user_id", userId);

      if (legacyUpdate.error) {
        throw new Error(legacyUpdate.error.message);
      }
    }),
  );
}

export async function GET(request: NextRequest) {
  const { supabase } = createRouteHandlerSupabaseClient(request);
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const data = await loadReconciliationResults(user.id);
    return NextResponse.json({ data });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to load reconciliation results." },
      { status: 500 },
    );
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
    let invoiceId: string | undefined;
    const contentType = request.headers.get("content-type") ?? "";

    if (contentType.includes("application/json")) {
      const payload = (await request.json()) as { invoiceId?: string };
      invoiceId = payload.invoiceId;
    } else if (contentType.includes("application/x-www-form-urlencoded")) {
      const formData = await request.formData();
      invoiceId = formData.get("invoiceId")?.toString();
    }

    const invoicesQuery = supabaseServer
      .from("invoices")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    const { data: invoiceData, error: invoiceError } = invoiceId
      ? await invoicesQuery.eq("id", invoiceId)
      : await invoicesQuery;

    if (invoiceError) {
      throw new Error(invoiceError.message);
    }

    const normalizedInvoices = (invoiceData ?? []).map((invoice) =>
      normalizeInvoiceForReconciliation(invoice),
    );
    const gstRecordData = await loadGstRecords(user.id);

    if (!gstRecordData.length) {
      const message = "No GST records found. Import GST data before running reconciliation.";

      if (wantsRedirect(request)) {
        return NextResponse.redirect(
          new URL(`/reconciliation?message=${encodeURIComponent(message)}`, request.url),
          { status: 303 },
        );
      }

      return NextResponse.json({ error: message }, { status: 400 });
    }

    const results = reconcileInvoices(normalizedInvoices, gstRecordData, user.id);

    await saveReconciliationResults(user.id, results);
    await updateInvoiceStatuses(user.id, results);

    if (wantsRedirect(request)) {
      return NextResponse.redirect(new URL("/reconciliation", request.url), { status: 303 });
    }

    return NextResponse.json({
      success: true,
      data: results,
    });
  } catch (error) {
    console.error("Reconciliation failed:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Unable to run reconciliation.",
      },
      { status: 500 },
    );
  }
}
