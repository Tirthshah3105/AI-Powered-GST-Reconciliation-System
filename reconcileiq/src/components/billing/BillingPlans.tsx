"use client";

import Script from "next/script";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { cn, formatCurrency } from "@/lib/utils";

type BillingPagePlan = {
  code: "starter" | "pro" | "enterprise";
  name: string;
  description: string;
  amount: number;
  intervalLabel: string;
  features: string[];
};

type BillingSnapshot = {
  plan: string;
  status: string;
  amount: number | null;
  currentPeriodEnd: string | null;
  razorpaySubscriptionId: string | null;
};

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
    };
  }
}

export function BillingPlans({
  plans,
  billing,
  customerName,
  customerEmail,
}: {
  plans: BillingPagePlan[];
  billing: BillingSnapshot;
  customerName: string;
  customerEmail: string;
}) {
  const router = useRouter();
  const [loadingPlan, setLoadingPlan] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function startCheckout(planCode: BillingPagePlan["code"]) {
    setLoadingPlan(planCode);
    setError(null);

    try {
      const response = await fetch("/api/payments/subscribe", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ plan: planCode }),
      });

      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to start billing checkout.");
      }

      if (!window.Razorpay) {
        throw new Error("Razorpay checkout did not load. Please refresh and try again.");
      }

      const checkout = new window.Razorpay({
        key: payload.key,
        subscription_id: payload.subscriptionId,
        name: "Nena",
        description: `${payload.plan.name} plan`,
        handler: async (paymentResponse: Record<string, string>) => {
          try {
            const verifyRes = await fetch("/api/payments/verify", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                razorpay_payment_id: paymentResponse.razorpay_payment_id,
                razorpay_subscription_id:
                  paymentResponse.razorpay_subscription_id ?? payload.subscriptionId,
                razorpay_signature: paymentResponse.razorpay_signature,
                plan: planCode,
              }),
            });

            if (!verifyRes.ok) {
              const verifyErr = await verifyRes.json().catch(() => ({}));
              setError(verifyErr.error ?? "Payment signature verification failed.");
              return;
            }

            router.refresh();
          } catch (verifyError) {
            setError(
              verifyError instanceof Error
                ? verifyError.message
                : "Unable to verify payment.",
            );
          }
        },
        modal: {
          ondismiss: () => {
            setLoadingPlan(null);
          },
        },
        prefill: {
          name: customerName,
          email: customerEmail,
        },
        theme: {
          color: "#163a63",
        },
      });

      checkout.open();
    } catch (checkoutError) {
      setError(
        checkoutError instanceof Error
          ? checkoutError.message
          : "Unable to start payment checkout.",
      );
    } finally {
      setLoadingPlan(null);
    }
  }

  return (
    <>
      <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="afterInteractive" />

      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <Card>
          <p className="text-sm uppercase tracking-[0.22em] text-slate-600">Current plan</p>
          <h3 className="mt-3 text-2xl font-semibold text-slate-900">
            {billing.plan.charAt(0).toUpperCase() + billing.plan.slice(1)}
          </h3>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Status: <span className="font-medium text-slate-900 capitalize">{billing.status}</span>
          </p>
          <div className="mt-2 flex flex-col gap-1">
            <p className="text-sm text-slate-600">Amount:</p>
            <p className="whitespace-nowrap text-[clamp(1rem,2vw,1.5rem)] font-medium text-slate-900">
              {billing.amount ? `${formatCurrency(billing.amount / 100)}` : "Not billed yet"}
            </p>
            {billing.amount && <p className="text-xs text-slate-500">/month</p>}
          </div>
          <p className="mt-1 text-sm leading-6 text-slate-600">
            Renewal:{" "}
            <span className="font-medium text-slate-900">
              {billing.currentPeriodEnd
                ? new Date(billing.currentPeriodEnd).toLocaleDateString("en-IN", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })
                : "Pending activation"}
            </span>
          </p>
          {billing.razorpaySubscriptionId ? (
            <p className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
              Razorpay subscription:{" "}
              <span className="font-medium text-slate-900">{billing.razorpaySubscriptionId}</span>
            </p>
          ) : null}
        </Card>

        <div className="grid gap-4 md:grid-cols-3">
          {plans.map((plan) => {
            const isCurrent = billing.plan === plan.code;

            return (
              <Card
                key={plan.code}
                className={cn(
                  "flex h-full flex-col",
                  isCurrent ? "border-[#163a63]/20 shadow-[0_16px_40px_rgba(22,58,99,0.08)]" : "",
                )}
              >
                <p className="text-sm uppercase tracking-[0.22em] text-slate-600">{plan.name}</p>
                <p className="mt-3 whitespace-nowrap text-[clamp(1.5rem,2.5vw,2rem)] font-semibold text-slate-900">
                  {formatCurrency(plan.amount / 100)}
                </p>
                <p className="mt-1 text-sm text-slate-500">per {plan.intervalLabel}</p>
                <p className="mt-4 text-sm leading-6 text-slate-600">{plan.description}</p>
                <div className="mt-5 space-y-3">
                  {plan.features.map((feature) => (
                    <div key={feature} className="flex items-start gap-2 text-sm text-slate-700">
                      <Check className="mt-0.5 h-4 w-4 text-emerald-600" />
                      <span>{feature}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-6">
                  <Button
                    className="w-full"
                    variant={isCurrent ? "secondary" : "primary"}
                    disabled={loadingPlan === plan.code}
                    onClick={() => startCheckout(plan.code)}
                  >
                    {loadingPlan === plan.code
                      ? "Starting..."
                      : isCurrent
                        ? "Renew / change"
                        : `Choose ${plan.name}`}
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      </div>

      {error ? (
        <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      ) : null}
    </>
  );
}
