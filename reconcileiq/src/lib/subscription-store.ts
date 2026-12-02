import type { SupabaseClient } from "@supabase/supabase-js";

export type BillingSnapshot = {
  plan: string;
  status: string;
  amount: number | null;
  currentPeriodEnd: string | null;
  razorpaySubscriptionId: string | null;
};

type BillingUpdate = {
  userId: string;
  plan: string;
  status: string;
  amount: number | null;
  currentPeriodEnd?: string | null;
  razorpaySubscriptionId?: string | null;
  razorpayCustomerId?: string | null;
};

function isMissingTableError(message: string) {
  return (
    message.includes("Could not find the table") ||
    (message.includes("relation") && message.includes("does not exist"))
  );
}

function isMissingColumnError(message: string) {
  return message.includes("schema cache") || (message.includes("column") && message.includes("does not exist"));
}

export async function getBillingSnapshot(admin: SupabaseClient, userId: string): Promise<BillingSnapshot> {
  const subscriptionResult = await admin
    .from("subscriptions")
    .select("plan,status,amount,current_period_end,razorpay_subscription_id,created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!subscriptionResult.error && subscriptionResult.data) {
    return {
      plan: subscriptionResult.data.plan ?? "starter",
      status: subscriptionResult.data.status ?? "trial",
      amount:
        typeof subscriptionResult.data.amount === "number"
          ? subscriptionResult.data.amount
          : Number.parseFloat(String(subscriptionResult.data.amount ?? "")) || null,
      currentPeriodEnd: subscriptionResult.data.current_period_end ?? null,
      razorpaySubscriptionId: subscriptionResult.data.razorpay_subscription_id ?? null,
    };
  }

  // Handle missing column errors on subscriptions table
  if (subscriptionResult.error && isMissingColumnError(subscriptionResult.error.message)) {
    const subscriptionFallback = await admin
      .from("subscriptions")
      .select("plan,status,current_period_end,razorpay_subscription_id,created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!subscriptionFallback.error && subscriptionFallback.data) {
      return {
        plan: subscriptionFallback.data.plan ?? "starter",
        status: subscriptionFallback.data.status ?? "trial",
        amount: null,
        currentPeriodEnd: subscriptionFallback.data.current_period_end ?? null,
        razorpaySubscriptionId: subscriptionFallback.data.razorpay_subscription_id ?? null,
      };
    }

    const minimalSubscriptionFallback = await admin
      .from("subscriptions")
      .select("plan,status,created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!minimalSubscriptionFallback.error && minimalSubscriptionFallback.data) {
      return {
        plan: minimalSubscriptionFallback.data.plan ?? "starter",
        status: minimalSubscriptionFallback.data.status ?? "trial",
        amount: null,
        currentPeriodEnd: null,
        razorpaySubscriptionId: null,
      };
    }
  }

  if (subscriptionResult.error && !isMissingTableError(subscriptionResult.error.message) && !isMissingColumnError(subscriptionResult.error.message)) {
    throw new Error(subscriptionResult.error.message);
  }

  const legacyUser = await admin
    .from("users")
    .select("subscription_plan,subscription_status")
    .eq("id", userId)
    .maybeSingle();

  if (!legacyUser.error && legacyUser.data) {
    return {
      plan: legacyUser.data.subscription_plan ?? "starter",
      status: legacyUser.data.subscription_status ?? "trial",
      amount: null,
      currentPeriodEnd: null,
      razorpaySubscriptionId: null,
    };
  }

  if (legacyUser.error && isMissingColumnError(legacyUser.error.message)) {
    const minimalUser = await admin
      .from("users")
      .select("subscription_status")
      .eq("id", userId)
      .maybeSingle();

    if (!minimalUser.error && minimalUser.data) {
      return {
        plan: "starter",
        status: minimalUser.data.subscription_status ?? "trial",
        amount: null,
        currentPeriodEnd: null,
        razorpaySubscriptionId: null,
      };
    }
  }

  if (legacyUser.error && !isMissingTableError(legacyUser.error.message) && !isMissingColumnError(legacyUser.error.message)) {
    throw new Error(legacyUser.error.message);
  }

  return {
    plan: "starter",
    status: "trial",
    amount: null,
    currentPeriodEnd: null,
    razorpaySubscriptionId: null,
  };
}

export async function upsertBillingSnapshot(admin: SupabaseClient, update: BillingUpdate) {
  let existingId: string | null = null;

  if (update.razorpaySubscriptionId) {
    const bySubId = await admin
      .from("subscriptions")
      .select("id")
      .eq("razorpay_subscription_id", update.razorpaySubscriptionId)
      .maybeSingle();

    if (!bySubId.error && bySubId.data?.id) {
      existingId = bySubId.data.id;
    } else if (bySubId.error && !isMissingTableError(bySubId.error.message) && !isMissingColumnError(bySubId.error.message)) {
      throw new Error(bySubId.error.message);
    }
  }

  if (!existingId) {
    const byUserId = await admin
      .from("subscriptions")
      .select("id")
      .eq("user_id", update.userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!byUserId.error && byUserId.data?.id) {
      existingId = byUserId.data.id;
    }
  }

  const fullPayload = {
    user_id: update.userId,
    razorpay_subscription_id: update.razorpaySubscriptionId ?? null,
    plan: update.plan,
    amount: update.amount ?? 0,
    status: update.status,
    current_period_end: update.currentPeriodEnd ?? null,
  };

  const fullMutation = existingId
    ? await admin.from("subscriptions").update(fullPayload).eq("id", existingId)
    : await admin.from("subscriptions").insert(fullPayload);

  if (fullMutation.error && isMissingColumnError(fullMutation.error.message)) {
    const minimalPayload = {
      user_id: update.userId,
      plan: update.plan,
      status: update.status,
    };

    const minimalMutation = existingId
      ? await admin.from("subscriptions").update(minimalPayload).eq("id", existingId)
      : await admin.from("subscriptions").insert(minimalPayload);

    if (minimalMutation.error && !isMissingTableError(minimalMutation.error.message)) {
      throw new Error(minimalMutation.error.message);
    }
  } else if (fullMutation.error && !isMissingTableError(fullMutation.error.message)) {
    throw new Error(fullMutation.error.message);
  }

  // Only update users.subscription_status when the status is verified/active/cancelled, not merely 'created'
  if (update.status !== "created") {
    const legacyUpdate = await admin
      .from("users")
      .update({
        subscription_plan: update.plan,
        subscription_status: update.status,
        ...(update.razorpayCustomerId ? { razorpay_customer_id: update.razorpayCustomerId } : {}),
      })
      .eq("id", update.userId);

    if (legacyUpdate.error && isMissingColumnError(legacyUpdate.error.message)) {
      const minimalUserUpdate = await admin
        .from("users")
        .update({
          subscription_status: update.status,
        })
        .eq("id", update.userId);

      if (minimalUserUpdate.error && !isMissingTableError(minimalUserUpdate.error.message) && !isMissingColumnError(minimalUserUpdate.error.message)) {
        throw new Error(minimalUserUpdate.error.message);
      }
    } else if (legacyUpdate.error && !isMissingTableError(legacyUpdate.error.message)) {
      throw new Error(legacyUpdate.error.message);
    }
  }
}

export function getPlanInvoiceLimit(plan: string): number | null {
  switch ((plan || "starter").toLowerCase()) {
    case "starter":
      return 500;
    case "pro":
      return 2500;
    case "enterprise":
      return null;
    default:
      return 500;
  }
}

export async function checkInvoiceQuota(
  admin: SupabaseClient,
  userId: string,
): Promise<{
  allowed: boolean;
  reason?: string;
  plan: string;
  status: string;
  limit: number | null;
  usedThisMonth: number;
}> {
  const billing = await getBillingSnapshot(admin, userId);
  const normalizedStatus = (billing.status || "trial").toLowerCase();

  if (["cancelled", "halted", "expired", "paused"].includes(normalizedStatus)) {
    return {
      allowed: false,
      reason: `Your subscription is currently ${billing.status}. Please renew your plan on the Billing page to continue uploading invoices.`,
      plan: billing.plan,
      status: billing.status,
      limit: getPlanInvoiceLimit(billing.plan),
      usedThisMonth: 0,
    };
  }

  // Do not grant Pro/Enterprise plan limits for an unpaid subscription still in 'created' status
  const isVerifiedPaidStatus = ["active", "authenticated"].includes(normalizedStatus);
  const effectivePlan = isVerifiedPaidStatus ? billing.plan : "starter";
  const limit = getPlanInvoiceLimit(effectivePlan);

  if (limit === null) {
    return {
      allowed: true,
      plan: effectivePlan,
      status: billing.status,
      limit: null,
      usedThisMonth: 0,
    };
  }

  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const { count, error } = await admin
    .from("invoices")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .gte("created_at", monthStart);

  if (error) {
    return {
      allowed: true,
      plan: effectivePlan,
      status: billing.status,
      limit,
      usedThisMonth: 0,
    };
  }

  const usedThisMonth = count ?? 0;
  if (usedThisMonth >= limit) {
    return {
      allowed: false,
      reason: `Monthly invoice limit reached (${usedThisMonth}/${limit} for the ${effectivePlan.toUpperCase()} plan). Upgrade your plan on the Billing page to upload more invoices.`,
      plan: effectivePlan,
      status: billing.status,
      limit,
      usedThisMonth,
    };
  }

  return {
    allowed: true,
    plan: effectivePlan,
    status: billing.status,
    limit,
    usedThisMonth,
  };
}

export async function findUserIdBySubscriptionId(
  admin: SupabaseClient,
  razorpaySubscriptionId: string,
) {
  const result = await admin
    .from("subscriptions")
    .select("user_id")
    .eq("razorpay_subscription_id", razorpaySubscriptionId)
    .maybeSingle();

  if (result.error) {
    if (isMissingTableError(result.error.message) || isMissingColumnError(result.error.message)) {
      return null;
    }
    throw new Error(result.error.message);
  }

  return result.data?.user_id ?? null;
}

