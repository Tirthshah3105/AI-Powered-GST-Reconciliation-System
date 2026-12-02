import { NextRequest, NextResponse } from "next/server";
import { applySupabaseCookies, createRouteHandlerSupabaseClient } from "@/lib/supabase-server";

export async function POST(request: NextRequest) {
  const { supabase, response } = createRouteHandlerSupabaseClient(request);

  await supabase.auth.signOut();

  const redirectResponse = NextResponse.redirect(new URL("/login", request.url), {
    status: 303,
  });

  applySupabaseCookies(response, redirectResponse);
  return redirectResponse;
}
