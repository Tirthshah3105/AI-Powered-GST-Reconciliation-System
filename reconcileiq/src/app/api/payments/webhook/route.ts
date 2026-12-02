import { NextRequest, NextResponse } from "next/server";
import { getBillingPlans, verifyRazorpayWebhookSignature } from "@/lib/razorpay";
import { findUserIdBySubscriptionId, upsertBillingSnapshot } from "@/lib/subscription-store";
import { supabaseServer } from "@/lib/supabase";

type SubscriptionEntity = {
  id: string;
  status: string;
  plan_id?: string | null;
  customer_id?: string | null;
  current_end?: number | null;
  notes?: Record<string, string | undefined> | null;
};

function resolvePlanCode(planId: string | null | undefined) {
  const plan = getBillingPlans().find((item) => item.planId === planId);
  return plan?.code ?? "starter";
}

function extractSubscriptionEntity(payload: unknown) {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const eventPayload = payload as {
    payload?: {
      subscription?: {
        entity?: SubscriptionEntity;
      };
    };
  };

  return eventPayload.payload?.subscription?.entity ?? null;
}

export async function POST(request: NextRequest) {
  const signature = request.headers.get("x-razorpay-signature");
  const rawBody = await request.text();

  if (!signature) {
    return NextResponse.json({ error: "Missing webhook signature." }, { status: 400 });
  }

  if (!verifyRazorpayWebhookSignature(rawBody, signature)) {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 400 });
  }

  try {
    const payload = JSON.parse(rawBody) as unknown;
    const subscription = extractSubscriptionEntity(payload);

    if (!subscription?.id) {
      return NextResponse.json({ received: true });
    }

    const userId =
      subscription.notes?.user_id ??
      (await findUserIdBySubscriptionId(supabaseServer, subscription.id));

    if (!userId) {
      console.warn("Webhook received without a resolvable user_id.", subscription.id);
      return NextResponse.json({ received: true });
    }

    const planCode =
      subscription.notes?.plan_code ?? resolvePlanCode(subscription.plan_id ?? null);
    const amount = getBillingPlans().find((plan) => plan.code === planCode)?.amount ?? null;

    await upsertBillingSnapshot(supabaseServer, {
      userId,
      plan: planCode,
      status: subscription.status ?? "created",
      amount,
      currentPeriodEnd: subscription.current_end
        ? new Date(subscription.current_end * 1000).toISOString()
        : null,
      razorpaySubscriptionId: subscription.id,
      razorpayCustomerId: subscription.customer_id ?? null,
    });

    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("Razorpay webhook failed:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Webhook processing failed." },
      { status: 500 },
    );
  }
}
