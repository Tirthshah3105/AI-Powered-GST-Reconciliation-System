import { NextRequest, NextResponse } from "next/server";
import { createMiddlewareSupabaseClient } from "@/lib/supabase-server";

const protectedRoutes = [
  "/dashboard",
  "/invoices",
  "/gst-import",
  "/reconciliation",
  "/billing",
];
const authRoutes = ["/login", "/register"];

export async function middleware(request: NextRequest) {
  const { supabase, response } = createMiddlewareSupabaseClient(request);
  const pathname = request.nextUrl.pathname;

  try {
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    // If there's an auth error (e.g., refresh token not found), treat as unauthenticated
    if (error || !user) {
      const isProtectedRoute = protectedRoutes.some((route) =>
        pathname.startsWith(route),
      );

      if (isProtectedRoute) {
        return NextResponse.redirect(new URL("/login", request.url));
      }

      return response;
    }

    if (protectedRoutes.some((route) => pathname.startsWith(route))) {
      return response;
    }

    if (authRoutes.includes(pathname)) {
      return NextResponse.redirect(new URL("/dashboard", request.url));
    }

    return response;
  } catch {
    // On any auth error, redirect to login if accessing protected route
    const isProtectedRoute = protectedRoutes.some((route) =>
      pathname.startsWith(route),
    );

    if (isProtectedRoute) {
      return NextResponse.redirect(new URL("/login", request.url));
    }

    return response;
  }
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
