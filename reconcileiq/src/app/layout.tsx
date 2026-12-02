import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Toaster } from "sonner";
import "./globals.css";

export const metadata: Metadata = {
  title: "ReconcileIQ | Automated GST & ITC Reconciliation for Indian CAs & SMEs",
  description:
    "ReconcileIQ matches purchase registers with official GST Portal GSTR-2B data, flags Section 16(2)(aa) ITC risks, handles multi-rate invoices & credit notes, and prevents DRC-01C notices.",
  keywords: [
    "GST reconciliation software",
    "GSTR-2B reconciliation",
    "Input Tax Credit automation",
    "DRC-01C notice prevention",
    "CA audit tools India",
    "Tally GST reconciliation",
    "Invoice OCR India",
    "Section 16 CGST compliance",
  ],
  authors: [{ name: "ReconcileIQ Team" }],
  openGraph: {
    title: "ReconcileIQ | Automated GST & ITC Reconciliation",
    description:
      "Save 4 days every month. Match purchase invoices against GSTR-2B, catch missing bills, and export audit-ready CA reports instantly.",
    type: "website",
    locale: "en_IN",
    siteName: "ReconcileIQ",
  },
  twitter: {
    card: "summary_large_image",
    title: "ReconcileIQ | Automated GST & ITC Reconciliation",
    description:
      "Automated GST & GSTR-2B reconciliation platform built for Indian Chartered Accountants and finance teams.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased" data-scroll-behavior="smooth">
      <body className="min-h-full bg-background text-foreground">
        <div className="page-shell min-h-screen">{children}</div>
        <Toaster position="top-right" richColors closeButton />
      </body>
    </html>
  );
}
