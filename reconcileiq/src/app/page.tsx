import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  FileSearch,
  FileSpreadsheet,
  FileText,
  HelpCircle,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { createServerSupabaseClient } from "@/lib/supabase-server";

const features = [
  {
    title: "Official GSTR-2B Excel & CSV Parser",
    description:
      "Directly ingest multi-row merged header workbooks from the GST portal, covering B2B, B2BA amendments, and B2B-CDNR credit/debit notes.",
    icon: FileSpreadsheet,
  },
  {
    title: "Multi-Rate Invoice Consolidation",
    description:
      "Handles split-rate invoices (e.g. 18% & 12% on the same invoice) without inflating the document value or triggering false mismatches.",
    icon: Zap,
  },
  {
    title: "Section 16(2)(aa) ITC Risk Engine",
    description:
      "Classifies invoices into SAFE, RISK, CRITICAL, and EXTRA with clear monetary risk breakdowns to stop DRC-01C tax notices before filing.",
    icon: ShieldCheck,
  },
  {
    title: "Gemini AI Document Extraction",
    description:
      "Upload physical paper scans or supplier PDFs. Google Gemini extracts GSTIN, invoice number, dates, and amounts in seconds.",
    icon: Sparkles,
  },
  {
    title: "1-Click CA Audit Reports",
    description:
      "Download a 5-sheet comprehensive Excel workbook and executive PDF summary ready for management review and tax audits.",
    icon: FileText,
  },
  {
    title: "Supplier Notification via WhatsApp",
    description:
      "Export missing invoice lists or send WhatsApp reminders to defaulting vendors before the 11th of the month GSTR-1 cutoff.",
    icon: MessageSquare,
  },
];

const pricingPlans = [
  {
    name: "Starter / Pilot",
    price: "₹0",
    period: "14-day free trial",
    description: "Ideal for testing with a small CA client portfolio or individual firm.",
    features: [
      "Up to 500 invoices per month",
      "Full GSTR-2B multi-sheet reconciliation",
      "AI OCR invoice extraction",
      "Audit-ready Excel & PDF exports",
      "Month-wise GST period filtering",
      "Standard email support",
    ],
    cta: "Start Free Trial",
    popular: false,
  },
  {
    name: "Professional",
    price: "₹1,999",
    period: "per month (billed monthly)",
    description: "Built for active Chartered Accountants and growing SME finance teams.",
    features: [
      "Up to 2,000 invoices per month",
      "Multi-client workspace support",
      "Advanced ITC risk classification & Section 16 alerts",
      "Consolidated multi-month reconciliation",
      "Priority customer & WhatsApp support",
      "Automated vendor mismatch reports",
    ],
    cta: "Subscribe to Pro",
    popular: true,
  },
  {
    name: "Enterprise",
    price: "₹4,999",
    period: "per month",
    description: "For high-volume distributors, manufacturing hubs, and large CA firms.",
    features: [
      "Unlimited invoices per month",
      "Dedicated account manager",
      "Custom ERP & Tally data mapping",
      "Multi-user team permissions & role management",
      "99.9% uptime SLA & bank-grade data isolation",
      "Direct API integrations on request",
    ],
    cta: "Contact Enterprise",
    popular: false,
  },
];

const faqs = [
  {
    q: "Why do I need ReconcileIQ when I already use Tally or Excel?",
    a: "Tally records what you entered, but it cannot know what your suppliers actually filed on the GST Portal. Under Section 16(2)(aa), claiming ITC for an unfiled invoice leads to automated DRC-01C notices with 18% annual interest. Doing this in Excel requires hours of manual VLOOKUPs and is prone to errors like differing invoice number separators ('INV/01' vs 'INV-01'). ReconcileIQ automates this entire process in seconds.",
  },
  {
    q: "Does ReconcileIQ support real GSTR-2B Excel workbooks downloaded from the GST portal?",
    a: "Yes. ReconcileIQ natively parses official GST Portal 2-row merged header workbooks, including B2B, B2BA (Amendments with Revised Details), B2B-CDNR (Credit & Debit Notes), and B2B - ITC Not Available sheets. It also automatically consolidates multi-rate items under the same invoice.",
  },
  {
    q: "How does ReconcileIQ classify Input Tax Credit (ITC)?",
    a: "We adhere strictly to GST compliance principles. Invoices are categorized as SAFE (matched and verified), RISK (GSTIN mismatch, value discrepancy > ₹1, or vendor marked ineligible), CRITICAL (in books but missing in GSTR-2B), and EXTRA (in GSTR-2B but missing in your books, including potential credit note reversals). We never claim legally confirmed eligibility without full rate breakups and explicit portal availability.",
  },
  {
    q: "Is client financial data secure and isolated?",
    a: "Yes. Every client workspace uses strict Supabase Row-Level Security (RLS). Invoices and financial records are cryptographically tied to authenticated user IDs, ensuring complete data isolation between different clients and CA practices.",
  },
];

export default async function HomePage() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    redirect("/dashboard");
  }

  return (
    <main className="px-4 pb-20 pt-4 sm:px-6 sm:pb-28 sm:pt-6">
      <div className="mx-auto flex max-w-7xl flex-col gap-12 sm:gap-20">
        {/* Navigation Header */}
        <header className="glass-panel surface-ring sticky top-4 z-20 flex items-center justify-between rounded-[1.75rem] border-b border-slate-200 px-5 py-4 sm:px-6">
          <Link href="/" className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#163a63] text-sm font-bold text-white shadow-[0_8px_18px_rgba(22,58,99,0.12)]">
              R
            </div>
            <div>
              <p className="text-lg font-bold tracking-[-0.03em] text-slate-900">ReconcileIQ</p>
              <p className="text-[10px] uppercase font-semibold tracking-[0.24em] text-slate-500">
                by Nena
              </p>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#features" className="hover:text-slate-900 transition">Features</a>
            <a href="#workflow" className="hover:text-slate-900 transition">How It Works</a>
            <a href="#pricing" className="hover:text-slate-900 transition">Pricing</a>
            <a href="#faq" className="hover:text-slate-900 transition">FAQ</a>
          </nav>

          <div className="flex items-center gap-2 sm:gap-3">
            <Link
              href="/login"
              className="rounded-2xl px-4 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
            >
              Sign In
            </Link>
            <Button asChild>
              <Link href="/register">Start Free Trial</Link>
            </Button>
          </div>
        </header>

        {/* Hero Section */}
        <section className="grid gap-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(360px,0.8fr)] lg:items-center">
          <div className="space-y-8">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50/80 px-4 py-1.5 text-xs font-semibold text-emerald-800 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]">
              <BadgeCheck className="h-4 w-4 text-emerald-600" />
              Section 16(2)(aa) Compliant • Built for Indian CAs & Finance Teams
            </div>

            <div className="space-y-5">
              <h1 className="max-w-5xl text-4xl font-extrabold tracking-[-0.05em] text-slate-900 sm:text-5xl lg:text-6xl leading-[1.12]">
                Automate GST & GSTR-2B reconciliation in 30 seconds.
              </h1>
              <p className="max-w-2xl text-base leading-8 text-slate-600 sm:text-lg">
                Stop wasting days on manual Excel VLOOKUPs. ReconcileIQ matches purchase registers against official GSTR-2B data, flags blocked ITC risks, and protects your business from automated DRC-01C notices.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button asChild size="lg" className="h-12 px-6 text-base">
                <Link href="/register">
                  Start 14-Day Free Trial
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
              <Button asChild variant="secondary" size="lg" className="h-12 px-6 text-base">
                <Link href="/login">Live Client Login</Link>
              </Button>
            </div>

            <div className="grid gap-4 sm:grid-cols-3 pt-2">
              {[
                { label: "VLOOKUP Time Saved", val: "95%", note: "Down from 4 days to 30 seconds" },
                { label: "DRC-01C Notices", val: "Zero", note: "Catch unfiled vendor bills early" },
                { label: "Multi-Rate Accuracy", val: "100%", note: "B2B, B2BA, CDNR & multi-rate" },
              ].map((s) => (
                <div
                  key={s.label}
                  className="glass-panel surface-ring rounded-[1.5rem] px-5 py-4 transition-transform duration-200 hover:-translate-y-1"
                >
                  <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-500">
                    {s.label}
                  </p>
                  <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
                    {s.val}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">{s.note}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Visual Showcase Card */}
          <Card className="relative overflow-hidden p-0 border border-slate-200 shadow-xl">
            <div className="border-b border-slate-200 bg-slate-50/80 px-6 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="h-3 w-3 rounded-full bg-rose-400" />
                <div className="h-3 w-3 rounded-full bg-amber-400" />
                <div className="h-3 w-3 rounded-full bg-emerald-400" />
                <span className="ml-2 text-xs font-mono font-medium text-slate-600">Reconciliation Run: 112024</span>
              </div>
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                Active Filing Period
              </span>
            </div>

            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800">SAFE</p>
                  <p className="mt-1 text-xl font-bold text-emerald-900">₹8,45,200</p>
                  <p className="text-[10px] text-emerald-700">Eligible ITC</p>
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-800">RISK</p>
                  <p className="mt-1 text-xl font-bold text-amber-900">₹42,500</p>
                  <p className="text-[10px] text-amber-700">Value mismatch</p>
                </div>
                <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-800">CRITICAL</p>
                  <p className="mt-1 text-xl font-bold text-rose-900">₹1,18,000</p>
                  <p className="text-[10px] text-rose-700">Missing in 2B</p>
                </div>
                <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-800">EXTRA (2B)</p>
                  <p className="mt-1 text-xl font-bold text-sky-900">₹24,000</p>
                  <p className="text-[10px] text-sky-700">Credit notes/Unrecorded</p>
                </div>
              </div>

              <div className="space-y-2 pt-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Live Exception Actions</p>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 flex items-start gap-3">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-rose-100 font-bold text-rose-700">!</span>
                  <div>
                    <p className="font-semibold text-slate-900">Sharma Logistics (GSTIN: 27AABCS1429B1Z1)</p>
                    <p className="mt-0.5 text-slate-600">Invoice #INV-2024-889 for ₹1,18,000 not uploaded by vendor. Send WhatsApp reminder before the 11th cutoff.</p>
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 flex items-start gap-3">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-100 font-bold text-amber-700">~</span>
                  <div>
                    <p className="font-semibold text-slate-900">Apex Steel Corp (GSTIN: 24AAACA9921E1Z0)</p>
                    <p className="mt-0.5 text-slate-600">Purchase entry is ₹50,000, but GSTR-2B shows ₹45,000 (tax diff ₹900). Requires rate reconciliation.</p>
                  </div>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-between border-t border-slate-200 text-xs text-slate-500">
                <span>Exports: Comprehensive 5-Sheet Excel & PDF</span>
                <span className="font-medium text-emerald-600">Ready to File</span>
              </div>
            </div>
          </Card>
        </section>

        {/* Features Section */}
        <section id="features" className="space-y-8 scroll-mt-24">
          <div className="text-center max-w-3xl mx-auto space-y-3">
            <p className="text-xs font-bold uppercase tracking-[0.24em] text-[#163a63]">
              End-to-End Compliance Technology
            </p>
            <h2 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
              Engineered specifically for Indian GST compliance.
            </h2>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              Generic spreadsheets fail when dealing with multi-rate invoices, amended bills, and complex credit notes. ReconcileIQ handles every Indian GST edge case out of the box.
            </p>
          </div>

          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {features.map(({ title, description, icon: Icon }) => (
              <Card
                key={title}
                className="group relative overflow-hidden transition-all duration-200 hover:-translate-y-1 hover:shadow-lg border-slate-200 bg-white"
              >
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#163a63]/8 text-[#163a63]">
                  <Icon className="h-6 w-6" />
                </div>
                <h3 className="mt-5 text-lg font-bold text-slate-900">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">{description}</p>
              </Card>
            ))}
          </div>
        </section>

        {/* How It Works Section */}
        <section id="workflow" className="glass-panel surface-ring rounded-[2rem] p-8 sm:p-12 scroll-mt-24 space-y-8">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-bold uppercase tracking-[0.24em] text-[#163a63]">
              Simple 4-Step Process
            </p>
            <h2 className="text-3xl font-extrabold tracking-tight text-slate-900">
              From raw documents to audit report in minutes.
            </h2>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                step: "01",
                title: "Upload Invoices",
                desc: "Upload PDFs, photos, or purchase records. Gemini extracts vendor metadata automatically.",
              },
              {
                step: "02",
                title: "Import GSTR-2B",
                desc: "Upload the official GSTR-2B Excel or CSV workbook downloaded from the GST Portal.",
              },
              {
                step: "03",
                title: "Auto-Reconcile",
                desc: "Engine normalizes invoice numbers, matches GSTINs, and categorizes ITC risk in seconds.",
              },
              {
                step: "04",
                title: "Export & File",
                desc: "Download complete CA audit workbooks (Excel/PDF) and notify vendors with 1-click reminders.",
              },
            ].map((st) => (
              <div key={st.step} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2">
                <span className="text-xs font-mono font-bold text-[#163a63] bg-[#163a63]/10 px-2 py-1 rounded-md">
                  Step {st.step}
                </span>
                <h4 className="text-base font-bold text-slate-900 pt-2">{st.title}</h4>
                <p className="text-xs text-slate-600 leading-relaxed">{st.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Pricing Section */}
        <section id="pricing" className="space-y-8 scroll-mt-24">
          <div className="text-center max-w-2xl mx-auto space-y-3">
            <p className="text-xs font-bold uppercase tracking-[0.24em] text-[#163a63]">
              Transparent Pricing
            </p>
            <h2 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
              Priced for Indian CAs & SMEs.
            </h2>
            <p className="text-sm sm:text-base text-slate-600">
              No bloated enterprise contracts. Pay for what you use, cancel anytime.
            </p>
          </div>

          <div className="grid gap-6 lg:grid-cols-3 items-stretch">
            {pricingPlans.map((plan) => (
              <Card
                key={plan.name}
                className={`relative flex flex-col justify-between p-6 sm:p-8 rounded-[1.75rem] ${
                  plan.popular
                    ? "border-2 border-[#163a63] shadow-2xl ring-4 ring-[#163a63]/10"
                    : "border-slate-200"
                }`}
              >
                {plan.popular ? (
                  <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 rounded-full bg-[#163a63] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white shadow-sm">
                    Most Popular for CAs
                  </div>
                ) : null}

                <div>
                  <h3 className="text-xl font-bold text-slate-900">{plan.name}</h3>
                  <p className="mt-1 text-xs text-slate-500">{plan.description}</p>

                  <div className="mt-6 flex items-baseline gap-1">
                    <span className="text-4xl font-extrabold text-slate-900">{plan.price}</span>
                    <span className="text-xs font-medium text-slate-500">/{plan.period}</span>
                  </div>

                  <ul className="mt-6 space-y-3 border-t border-slate-200 pt-6 text-sm text-slate-600">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2.5">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-8 pt-6 border-t border-slate-200">
                  <Button
                    asChild
                    variant={plan.popular ? "primary" : "secondary"}
                    className="w-full h-11 text-sm font-semibold"
                  >
                    <Link href="/register">{plan.cta}</Link>
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </section>

        {/* FAQ Section */}
        <section id="faq" className="space-y-8 scroll-mt-24">
          <div className="text-center max-w-2xl mx-auto space-y-3">
            <p className="text-xs font-bold uppercase tracking-[0.24em] text-[#163a63]">
              Frequently Asked Questions
            </p>
            <h2 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
              Answers for Chartered Accountants.
            </h2>
          </div>

          <div className="max-w-3xl mx-auto space-y-4">
            {faqs.map(({ q, a }) => (
              <div
                key={q}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-2"
              >
                <div className="flex items-start gap-3">
                  <HelpCircle className="h-5 w-5 shrink-0 text-[#163a63] mt-0.5" />
                  <div>
                    <h4 className="text-base font-bold text-slate-900">{q}</h4>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600">{a}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Final CTA Banner */}
        <section className="glass-panel surface-ring overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#163a63] to-[#0f2844] text-white p-8 sm:p-12">
          <div className="max-w-3xl space-y-4">
            <h2 className="text-3xl font-extrabold sm:text-4xl text-white">
              Ready to eliminate manual GST reconciliation?
            </h2>
            <p className="text-sm sm:text-base text-slate-200 leading-relaxed">
              Join Indian CAs and finance leaders who save up to 4 days every monthly filing cycle while protecting their business from tax penalties.
            </p>
            <div className="flex flex-wrap gap-3 pt-4">
              <Button asChild size="lg" className="bg-white text-[#163a63] hover:bg-slate-100 font-bold">
                <Link href="/register">
                  Start Your Free Trial
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
              <Button asChild variant="secondary" size="lg" className="border-slate-300 text-slate-800 hover:bg-white/90">
                <Link href="/login">Sign In</Link>
              </Button>
            </div>
          </div>
        </section>

        {/* Footer */}
        <footer className="border-t border-slate-200 pt-8 pb-12 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-900">ReconcileIQ</span>
            <span>•</span>
            <span>Automated GST Reconciliation by Nena</span>
          </div>
          <div className="flex items-center gap-6">
            <Link href="/login" className="hover:text-slate-900">Login</Link>
            <Link href="/register" className="hover:text-slate-900">Register</Link>
            <a href="#features" className="hover:text-slate-900">Features</a>
            <a href="#pricing" className="hover:text-slate-900">Pricing</a>
          </div>
        </footer>
      </div>
    </main>
  );
}
