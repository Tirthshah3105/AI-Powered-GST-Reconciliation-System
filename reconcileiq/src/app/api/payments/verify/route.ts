import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getBillingPlans,
  verifyRazorpayPaymentSignature,
} from "@/lib/razorpay";
import { upsertBillingSnapshot } from "@/lib/subscription-store";
import { supabaseServer } from "@/lib/supabase";
import { createRouteHandlerSupabaseClient } from "@/lib/supabase-server";

const verifySchema = z.object({
  razorpay_payment_id: z.string().trim().min(1),
  razorpay_subscription_id: z.string().trim().min(1),
  razorpay_signature: z.string().trim().min(1),
  plan: z.enum(["starter", "pro", "enterprise"]),
});

export async function POST(request: NextRequest) {
  const { supabase } = createRouteHandlerSupabaseClient(request);
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const payload = verifySchema.parse(await request.json());
    const isValid = verifyRazorpayPaymentSignature({
      paymentId: payload.razorpay_payment_id,
      subscriptionId: payload.razorpay_subscription_id,
      signature: payload.razorpay_signature,
    });

    if (!isValid) {
      return NextResponse.json(
        { error: "Invalid Razorpay payment signature." },
        { status: 400 },
      );
    }

    const plan = getBillingPlans().find((item) => item.code === payload.plan);

    await upsertBillingSnapshot(supabaseServer, {
      userId: user.id,
      plan: payload.plan,
      status: "active",
      amount: plan?.amount ?? null,
      razorpaySubscriptionId: payload.razorpay_subscription_id,
    });

    return NextResponse.json({
      success: true,
      plan: payload.plan,
      status: "active",
    });
  } catch (error) {
    console.error("Razorpay payment verification failed:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unable to verify subscription payment.",
      },
      { status: 400 },
    );
  }
}
