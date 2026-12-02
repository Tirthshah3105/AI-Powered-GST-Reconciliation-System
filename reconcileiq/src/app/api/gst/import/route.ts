import { NextRequest, NextResponse } from "next/server";
import { parseGstWorkbook } from "@/services/gst.service";
import { insertGstRecords } from "@/lib/gst-store";
import { supabaseServer } from "@/lib/supabase";
import { createRouteHandlerSupabaseClient } from "@/lib/supabase-server";

const allowedMimeTypes = [
  "text/csv",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/octet-stream",
];

export async function PATCH(request: NextRequest) {
  const { supabase } = createRouteHandlerSupabaseClient(request);
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const recordId = new URL(request.url).searchParams.get("id");
  if (!recordId) {
    return NextResponse.json({ error: "GST record id is required." }, { status: 400 });
  }

  const body = await request.json();
  const vendorName = typeof body.vendorName === "string" ? body.vendorName.trim() : "";
  const vendorGstin = typeof body.vendorGstin === "string" ? body.vendorGstin.trim() : "";

  if (!vendorName) {
    return NextResponse.json({ error: "Vendor name is required." }, { status: 400 });
  }

  try {
    const { data: existingRecord, error: fetchError } = await supabaseServer
      .from("gst_records")
      .select("*")
      .eq("id", recordId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (fetchError) {
      throw new Error(fetchError.message);
    }

    if (!existingRecord) {
      const { data: legacyRecord, error: legacyFetchError } = await supabaseServer
        .from("gstr2a_records")
        .select("*")
        .eq("id", recordId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (legacyFetchError) {
        throw new Error(legacyFetchError.message);
      }

      if (!legacyRecord) {
        return NextResponse.json({ error: "GST record not found." }, { status: 404 });
      }

      const { error: updateError } = await supabaseServer
        .from("gstr2a_records")
        .update({
          supplier_name: vendorName,
          supplier_gstin: vendorGstin,
        })
        .eq("id", recordId)
        .eq("user_id", user.id);

      if (updateError) {
        throw new Error(updateError.message);
      }

      return NextResponse.json({ success: true, message: "GST record updated." });
    }

    const { error: updateError } = await supabaseServer
      .from("gst_records")
      .update({
        vendor_name: vendorName,
        vendor_gstin: vendorGstin,
      })
      .eq("id", recordId)
      .eq("user_id", user.id);

    if (updateError) {
      throw new Error(updateError.message);
    }

    return NextResponse.json({ success: true, message: "GST record updated." });
  } catch (error) {
    console.error("GST record update failed:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to update GST record." },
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
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "GST file is required." }, { status: 400 });
    }

    const lowerName = file.name.toLowerCase();
    const hasAllowedExt =
      lowerName.endsWith(".csv") || lowerName.endsWith(".xls") || lowerName.endsWith(".xlsx");

    if (!hasAllowedExt || (file.type && !allowedMimeTypes.includes(file.type))) {
      return NextResponse.json(
        { error: "Only CSV, XLS, and XLSX GSTR-2B files are supported." },
        { status: 400 },
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    let parsedWorkbook: ReturnType<typeof parseGstWorkbook>;
    try {
      parsedWorkbook = parseGstWorkbook(buffer);
    } catch (parseError) {
      return NextResponse.json(
        {
          error:
            parseError instanceof Error
              ? parseError.message
              : "Invalid or unsupported GSTR-2B file format.",
        },
        { status: 400 },
      );
    }

    const parsedRows = parsedWorkbook.rows;

    if (!parsedRows.length) {
      return NextResponse.json(
        {
          error:
            "No valid GST rows were found in the uploaded file. Ensure the sheet has Supplier GSTIN, Invoice/Note Number, and Invoice Value columns.",
        },
        { status: 400 },
      );
    }

    const result = await insertGstRecords(supabaseServer, user.id, parsedRows, {
      importFileName: file.name,
      importedAt: new Date().toISOString(),
      filingPeriod: parsedWorkbook.filingPeriod,
    });

    return NextResponse.json({
      success: true,
      inserted: result.inserted,
      skipped: result.skipped,
      skippedInvalidRows: parsedWorkbook.skippedInvalidRows,
      duplicatesInFile: parsedWorkbook.duplicatesInFile,
      filingPeriod: parsedWorkbook.filingPeriod,
      detectedSheets: parsedWorkbook.detectedSheets,
      documentTypes: Array.from(new Set(parsedRows.map((row) => row.documentType))),
    });
  } catch (error) {
    console.error("GST import failed:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to import GST records." },
      { status: 500 },
    );
  }
}

