import { createServerClient } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error("NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY must be configured.");
}

const resolvedSupabaseUrl = supabaseUrl;
const resolvedSupabaseAnonKey = supabaseAnonKey;

export async function createServerSupabaseClient() {
  const { cookies } = await import("next/headers");
  const cookieStore = await cookies();

  return createServerClient(resolvedSupabaseUrl, resolvedSupabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Server components may be read-only.
        }
      },
    },
  });
}

export function createRouteHandlerSupabaseClient(request: NextRequest) {
  let response: NextResponse | null = null;

  const supabase = createServerClient(resolvedSupabaseUrl, resolvedSupabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        if (!response) {
          response = NextResponse.next({
            request: {
              headers: request.headers,
            },
          });
        }

        cookiesToSet.forEach(({ name, value, options }) => {
          request.cookies.set(name, value);
          response!.cookies.set(name, value, options);
        });
      },
    },
    auth: {
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  });

  return { supabase, response };
}

export function createMiddlewareSupabaseClient(request: NextRequest) {
  const response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabase = createServerClient(resolvedSupabaseUrl, resolvedSupabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          request.cookies.set(name, value);
          response.cookies.set(name, value, options);
        });
      },
    },
    auth: {
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  });

  return { supabase, response };
}

export function applySupabaseCookies(source: NextResponse | null, target: NextResponse) {
  source?.cookies.getAll().forEach((cookie) => {
    target.cookies.set(cookie);
  });
}
