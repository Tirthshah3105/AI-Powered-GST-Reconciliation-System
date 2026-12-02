import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getUserProfile } from "@/lib/profile-store";
import {
  getBillingConfigStatus,
  getBillingPlan,
  getRazorpayKeyId,
  razorpayRequest,
  type BillingPlanCode,
} from "@/lib/razorpay";
import { upsertBillingSnapshot } from "@/lib/subscription-store";
import { supabaseServer } from "@/lib/supabase";
import { createRouteHandlerSupabaseClient } from "@/lib/supabase-server";

const subscribeSchema = z.object({
  plan: z.enum(["starter", "pro", "enterprise"]),
});

type RazorpaySubscriptionResponse = {
  id: string;
  status: string;
  customer_id?: string | null;
  current_end?: number | null;
};

export async function POST(request: NextRequest) {
  const { supabase } = createRouteHandlerSupabaseClient(request);
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const configStatus = getBillingConfigStatus();
    if (!configStatus.isConfigured) {
      return NextResponse.json(
        {
          error: `Billing is not configured yet. Missing: ${configStatus.missing.join(", ")}`,
        },
        { status: 400 },
      );
    }

    const payload = subscribeSchema.parse(await request.json());
    const plan = getBillingPlan(payload.plan as BillingPlanCode);
    const profile = await getUserProfile(supabaseServer, user.id);

    const subscription = await razorpayRequest<RazorpaySubscriptionResponse>("/subscriptions", {
      method: "POST",
      body: {
        plan_id: plan.planId,
        total_count: 12,
        quantity: 1,
        customer_notify: 1,
        notes: {
          user_id: user.id,
          plan_code: plan.code,
          company_name: profile?.company_name ?? "",
          gstin: profile?.gstin ?? "",
        },
      },
    });

    await upsertBillingSnapshot(supabaseServer, {
      userId: user.id,
      plan: plan.code,
      status: subscription.status,
      amount: plan.amount,
      currentPeriodEnd: subscription.current_end
        ? new Date(subscription.current_end * 1000).toISOString()
        : null,
      razorpaySubscriptionId: subscription.id,
      razorpayCustomerId: subscription.customer_id ?? null,
    });

    return NextResponse.json({
      success: true,
      key: getRazorpayKeyId(),
      subscriptionId: subscription.id,
      plan: {
        code: plan.code,
        name: plan.name,
        amount: plan.amount,
        intervalLabel: plan.intervalLabel,
      },
      customer: {
        name: profile?.full_name ?? user.email ?? "Nena user",
        email: user.email ?? "",
        contact: "",
      },
    });
  } catch (error) {
    console.error("Create subscription failed:", error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Unable to start subscription checkout.",
      },
      { status: 400 },
    );
  }
}
