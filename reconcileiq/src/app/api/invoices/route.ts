import { NextRequest, NextResponse } from "next/server";
import { extractInvoiceData, extractTextFromDocument } from "@/lib/ai";
import { checkInvoiceQuota } from "@/lib/subscription-store";
import { supabaseServer } from "@/lib/supabase";
import { createRouteHandlerSupabaseClient } from "@/lib/supabase-server";
import { sanitizeFileName } from "@/lib/utils";


const allowedMimeTypes = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
];

function normalize(value: string | null | undefined) {
  return (value ?? "").trim().toUpperCase();
}

function isMissingColumnError(message: string) {
  return (
    message.includes("schema cache") ||
    message.includes("Could not find the") ||
    message.includes("column") && message.includes("does not exist")
  );
}

async function findDuplicateInvoice(params: {
  userId: string;
  invoiceNumber: string;
  vendorGstin: string;
  vendorName: string;
}) {
  const { userId, invoiceNumber, vendorGstin, vendorName } = params;
  const { data, error } = await supabaseServer
    .from("invoices")
    .select("id,invoice_number,vendor_gstin,vendor_name")
    .eq("user_id", userId)
    .eq("invoice_number", invoiceNumber);

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []).find((invoice) => {
    const sameGstin =
      vendorGstin && normalize(invoice.vendor_gstin) === normalize(vendorGstin);
    const sameVendor =
      vendorName && normalize(invoice.vendor_name) === normalize(vendorName);

    return sameGstin || sameVendor;
  });
}

async function insertInvoiceRecord(params: {
  userId: string;
  fileName: string;
  fileType: string;
  storagePath: string;
  extracted: Awaited<ReturnType<typeof extractInvoiceData>>;
}) {
  const { userId, fileName, fileType, storagePath, extracted } = params;

  const modernInsert = await supabaseServer
    .from("invoices")
    .insert({
      user_id: userId,
      file_name: fileName,
      storage_path: storagePath,
      vendor_name: extracted.vendor_name,
      vendor_gstin: extracted.vendor_gstin,
      invoice_number: extracted.invoice_number,
      amount: extracted.amount,
      extracted_payload: extracted,
      reconciliation_status: "uploaded",
    })
    .select("*")
    .single();

  if (!modernInsert.error) {
    return modernInsert;
  }

  if (!isMissingColumnError(modernInsert.error.message)) {
    return modernInsert;
  }

  const compatibleInsert = await supabaseServer
    .from("invoices")
    .insert({
      user_id: userId,
      file_name: fileName,
      storage_path: storagePath,
      vendor_name: extracted.vendor_name,
      vendor_gstin: extracted.vendor_gstin,
      invoice_number: extracted.invoice_number,
      amount: extracted.amount,
      reconciliation_status: "uploaded",
      file_url: storagePath,
      file_type: fileType,
      total_amount: extracted.amount,
      status: "parsed",
    })
    .select("*")
    .single();

  if (!compatibleInsert.error) {
    return compatibleInsert;
  }

  if (!isMissingColumnError(compatibleInsert.error.message)) {
    return compatibleInsert;
  }

  const liveSchemaInsert = await supabaseServer
    .from("invoices")
    .insert({
      user_id: userId,
      file_name: fileName,
      file_url: storagePath,
      file_type: fileType,
      vendor_name: extracted.vendor_name,
      vendor_gstin: extracted.vendor_gstin,
      invoice_number: extracted.invoice_number,
      amount: extracted.amount,
      total_amount: extracted.amount,
      extracted_data: extracted,
      status: "parsed",
      reconciliation_status: "uploaded",
    })
    .select("*")
    .single();

  if (!liveSchemaInsert.error) {
    return liveSchemaInsert;
  }

  if (!isMissingColumnError(liveSchemaInsert.error.message)) {
    return liveSchemaInsert;
  }

  return await supabaseServer
    .from("invoices")
    .insert({
      user_id: userId,
      file_name: fileName,
      file_url: storagePath,
      file_type: fileType,
      vendor_name: extracted.vendor_name,
      vendor_gstin: extracted.vendor_gstin,
      invoice_number: extracted.invoice_number,
      total_amount: extracted.amount,
      status: "parsed",
    })
    .select("*")
    .single();
}

async function removeUploadedObject(storagePath: string) {
  const { error } = await supabaseServer.storage.from("invoices").remove([storagePath]);
  if (error) {
    console.error("Failed to remove uploaded invoice object:", error);
  }
}

export async function GET(request: NextRequest) {
  const { supabase } = createRouteHandlerSupabaseClient(request);
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data, error } = await supabaseServer
    .from("invoices")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ data });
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
    const quota = await checkInvoiceQuota(supabaseServer, user.id);
    if (!quota.allowed) {
      return NextResponse.json(
        { error: quota.reason ?? "Subscription plan limit reached." },
        { status: 403 },
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");


    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Invoice file is required." }, { status: 400 });
    }

    if (!allowedMimeTypes.includes(file.type)) {
      return NextResponse.json(
        { error: "Only PDF, JPG, PNG, and WEBP files are supported." },
        { status: 400 },
      );
    }

    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json(
        { error: "File size must be 10 MB or smaller." },
        { status: 400 },
      );
    }

    const storagePath = `${user.id}/${Date.now()}-${sanitizeFileName(file.name)}`;
    const uploadResult = await supabaseServer.storage.from("invoices").upload(storagePath, file, {
      contentType: file.type,
      upsert: false,
    });

    if (uploadResult.error) {
      throw new Error(uploadResult.error.message);
    }

    const arrayBuffer = await file.arrayBuffer();
    const base64 = Buffer.from(arrayBuffer).toString("base64");
    const invoiceText = await extractTextFromDocument({
      base64,
      fileName: file.name,
      mimeType: file.type,
    });

    const extracted = await extractInvoiceData(invoiceText);
    const duplicateInvoice = await findDuplicateInvoice({
      userId: user.id,
      invoiceNumber: extracted.invoice_number,
      vendorGstin: extracted.vendor_gstin,
      vendorName: extracted.vendor_name,
    });

    if (duplicateInvoice) {
      await removeUploadedObject(storagePath);
      return NextResponse.json(
        {
          error: "This invoice has already been uploaded.",
        },
        { status: 409 },
      );
    }

    const { data, error } = await insertInvoiceRecord({
      userId: user.id,
      fileName: file.name,
      fileType: file.type,
      storagePath,
      extracted,
    });

    if (error) {
      await removeUploadedObject(storagePath);
      throw new Error(error.message);
    }

    return NextResponse.json({
      success: true,
      message: "Invoice uploaded and extracted successfully.",
      data,
    });
  } catch (error) {
    console.error("Invoice upload failed:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unable to process the invoice upload.",
      },
      { status: 500 },
    );
  }
}

export async function PATCH(request: NextRequest) {
  const { supabase } = createRouteHandlerSupabaseClient(request);
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const invoiceId = new URL(request.url).searchParams.get("id");
  if (!invoiceId) {
    return NextResponse.json({ error: "Invoice id is required." }, { status: 400 });
  }

  const body = await request.json();
  const vendorName = typeof body.vendorName === "string" ? body.vendorName.trim() : "";
  const vendorGstin = typeof body.vendorGstin === "string" ? body.vendorGstin.trim() : "";

  if (!vendorName) {
    return NextResponse.json({ error: "Vendor name is required." }, { status: 400 });
  }

  try {
    const { data: existingInvoice, error: fetchError } = await supabaseServer
      .from("invoices")
      .select("*")
      .eq("id", invoiceId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (fetchError) {
      throw new Error(fetchError.message);
    }

    if (!existingInvoice) {
      return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
    }

    const { error: updateError } = await supabaseServer
      .from("invoices")
      .update({
        vendor_name: vendorName,
        vendor_gstin: vendorGstin,
      })
      .eq("id", invoiceId)
      .eq("user_id", user.id);

    if (updateError) {
      throw new Error(updateError.message);
    }

    return NextResponse.json({ success: true, message: "Invoice vendor details updated." });
  } catch (error) {
    console.error("Invoice update failed:", error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Unable to update invoice.",
      },
      { status: 500 },
    );
  }
}

export async function DELETE(request: NextRequest) {
  const { supabase } = createRouteHandlerSupabaseClient(request);
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const invoiceId = new URL(request.url).searchParams.get("id");
  if (!invoiceId) {
    return NextResponse.json({ error: "Invoice id is required." }, { status: 400 });
  }

  try {
    const { data: invoice, error: fetchError } = await supabaseServer
      .from("invoices")
      .select("*")
      .eq("id", invoiceId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (fetchError) {
      throw new Error(fetchError.message);
    }

    if (!invoice) {
      return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
    }

    await supabaseServer.from("reconciliations").delete().eq("invoice_id", invoiceId);

    const { error: deleteError } = await supabaseServer
      .from("invoices")
      .delete()
      .eq("id", invoiceId)
      .eq("user_id", user.id);

    if (deleteError) {
      throw new Error(deleteError.message);
    }

    const storageTarget =
      typeof invoice.storage_path === "string" && invoice.storage_path
        ? invoice.storage_path
        : typeof invoice.file_url === "string"
          ? invoice.file_url
          : "";

    if (storageTarget) {
      await removeUploadedObject(storageTarget);
    }

    return NextResponse.json({ success: true, message: "Invoice deleted successfully." });
  } catch (error) {
    console.error("Invoice deletion failed:", error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Unable to delete invoice.",
      },
      { status: 500 },
    );
  }
}
