import { NextRequest, NextResponse } from "next/server";
import { findProfileByGstin, insertUserProfile } from "@/lib/profile-store";
import { supabaseServer } from "@/lib/supabase";
import { GSTIN_REGEX } from "@/lib/utils";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
    const companyName = typeof body.companyName === "string" ? body.companyName.trim() : "";
    const gstin = typeof body.gstin === "string" ? body.gstin.trim().toUpperCase() : "";

    if (!email || !password || !fullName || !companyName || !gstin) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    if (!GSTIN_REGEX.test(gstin)) {
      return NextResponse.json({ error: "Invalid GSTIN format" }, { status: 400 });
    }

    const existingGstin = await findProfileByGstin(supabaseServer, gstin);
    if (existingGstin) {
      return NextResponse.json(
        { error: "An account with this GSTIN already exists." },
        { status: 409 },
      );
    }

    // Step 1: Create auth user (service role auto-confirms email)
    const { data: authData, error: authError } = await supabaseServer.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });

    if (authError) {
      return NextResponse.json({ error: authError.message }, { status: 400 });
    }

    // Step 2: Insert profile using profile-store (supports both profiles and users tables)
    try {
      await insertUserProfile(supabaseServer, {
        id: authData.user.id,
        email,
        fullName,
        companyName,
        gstin,
      });
    } catch (userError) {
      await supabaseServer.auth.admin.deleteUser(authData.user.id);
      return NextResponse.json(
        {
          error:
            userError instanceof Error ? userError.message : "Unable to create user profile.",
        },
        { status: 400 },
      );
    }

    return NextResponse.json(
      {
        data: {
          id: authData.user.id,
          email,
          fullName,
          companyName,
          gstin,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Registration error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}