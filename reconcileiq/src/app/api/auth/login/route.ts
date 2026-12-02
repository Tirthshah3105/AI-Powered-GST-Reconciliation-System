import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { applySupabaseCookies, createRouteHandlerSupabaseClient } from "@/lib/supabase-server";

const loginSchema = z.object({
  email: z.string().email("Enter a valid email address."),
  password: z.string().min(1, "Password is required."),
});

export async function POST(request: NextRequest) {
  const { supabase, response } = createRouteHandlerSupabaseClient(request);

  try {
    const payload = loginSchema.parse(await request.json());

    const { error } = await supabase.auth.signInWithPassword(payload);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }

    const json = NextResponse.json({
      success: true,
      message: "Logged in successfully.",
    });

    applySupabaseCookies(response, json);
    return json;
  } catch (error) {
    console.error("Login failed:", error);
    const message =
      error instanceof z.ZodError
        ? error.issues[0]?.message ?? "Invalid login request."
        : "Unable to login.";

    return NextResponse.json({ error: message }, { status: 400 });
  }
}
