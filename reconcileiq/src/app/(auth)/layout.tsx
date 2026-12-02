import type { ReactNode } from "react";
import Link from "next/link";

export default function AuthLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-br from-slate-50 to-slate-100 px-6 py-14">
      <div className="absolute inset-0 opacity-40">
        <div className="absolute top-0 right-0 w-96 h-96 bg-blue-100 rounded-full blur-3xl" />
        <div className="absolute bottom-0 left-0 w-96 h-96 bg-slate-200 rounded-full blur-3xl" />
      </div>
      <div className="relative z-10 mx-auto flex w-full max-w-5xl flex-col gap-8 lg:grid lg:grid-cols-[1fr_1fr] lg:items-center">
        <div className="space-y-8">
          <Link href="/" className="inline-block">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-[#163a63] to-[#1e4a7a] font-bold text-white shadow-lg">
                N
              </div>
              <div>
                <p className="text-sm font-bold uppercase tracking-[0.15em] text-slate-900">Nena</p>
                <p className="text-xs text-slate-500 font-medium">GST RECONCILIATION</p>
              </div>
            </div>
          </Link>
          <div className="space-y-4">
            <h1 className="max-w-md text-4xl font-bold tracking-tight text-slate-900 leading-tight">
              Financial clarity, faster reconciliation.
            </h1>
            <p className="max-w-md text-base text-slate-600 leading-7">
              Upload invoices, extract data with AI, and reconcile GST records in a secure workspace built for finance teams.
            </p>
          </div>
          <div className="flex flex-col gap-3 pt-4">
            <div className="flex items-center gap-3 text-sm text-slate-700">
              <div className="w-5 h-5 rounded-full bg-green-100 flex items-center justify-center">
                <svg className="w-3 h-3 text-green-600" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                </svg>
              </div>
              Secure, session-based access
            </div>
            <div className="flex items-center gap-3 text-sm text-slate-700">
              <div className="w-5 h-5 rounded-full bg-green-100 flex items-center justify-center">
                <svg className="w-3 h-3 text-green-600" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                </svg>
              </div>
              AI-powered invoice extraction
            </div>
          </div>
        </div>
        <div className="rounded-2xl bg-white shadow-2xl p-8 border border-slate-200">
          {children}
        </div>
      </div>
    </div>
  );
}
