import { CreditCard, ShieldCheck } from "lucide-react";
import { redirect } from "next/navigation";
import { BillingPlans } from "@/components/billing/BillingPlans";
import { Card } from "@/components/ui/Card";
import { getUserProfile } from "@/lib/profile-store";
import { getBillingConfigStatus, getBillingPlans } from "@/lib/razorpay";
import { getBillingSnapshot } from "@/lib/subscription-store";
import { createServerSupabaseClient } from "@/lib/supabase-server";
import { supabaseServer } from "@/lib/supabase";

export default async function BillingPage() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const [profile, billing] = await Promise.all([
    getUserProfile(supabaseServer, user.id),
    getBillingSnapshot(supabaseServer, user.id),
  ]);

  const billingConfig = getBillingConfigStatus();
  const plans = getBillingPlans().map((plan) => ({
    code: plan.code,
    name: plan.name,
    description: plan.description,
    amount: plan.amount,
    intervalLabel: plan.intervalLabel,
    features: plan.features,
  }));

  return (
    <div className="space-y-6">
      <Card>
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-sm uppercase tracking-[0.22em] text-slate-600">Billing</p>
            <h3 className="mt-3 text-2xl font-semibold text-slate-900">
              Manage subscription payments
            </h3>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
              Start a Razorpay subscription to unlock paid Nena plans for your GST
              reconciliation workspace.
            </p>
          </div>
          <div className="flex gap-3">
            <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
              <CreditCard className="mb-2 h-4 w-4 text-[#163a63]" />
              Secure recurring billing
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
              <ShieldCheck className="mb-2 h-4 w-4 text-emerald-600" />
              Webhook-verified status sync
            </div>
          </div>
        </div>
      </Card>

      {billingConfig.isConfigured ? (
        <BillingPlans
          plans={plans}
          billing={billing}
          customerName={profile?.full_name ?? user.email ?? "Nena user"}
          customerEmail={user.email ?? ""}
        />
      ) : (
        <Card>
          <p className="text-sm uppercase tracking-[0.22em] text-slate-600">Setup required</p>
          <h3 className="mt-3 text-2xl font-semibold text-slate-900">
            Razorpay billing is not configured yet
          </h3>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Add the missing environment variables below, restart the app, and billing
            checkout will become available.
          </p>
          <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-4 text-sm text-slate-700">
            {billingConfig.missing.join(", ")}
          </div>
        </Card>
      )}
    </div>
  );
}
