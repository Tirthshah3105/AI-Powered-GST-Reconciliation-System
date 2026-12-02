import { createHmac, timingSafeEqual } from "node:crypto";

export type BillingPlanCode = "starter" | "pro" | "enterprise";

export type BillingPlan = {
  code: BillingPlanCode;
  name: string;
  description: string;
  amount: number;
  intervalLabel: string;
  features: string[];
  planId?: string;
};

function getEnv(name: string) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not configured.`);
  }
  return value;
}

function getOptionalEnv(name: string) {
  return process.env[name]?.trim() ?? "";
}

export function getBillingConfigStatus() {
  const missing = [
    "RAZORPAY_KEY_ID",
    "RAZORPAY_KEY_SECRET",
    "RAZORPAY_WEBHOOK_SECRET",
    "RAZORPAY_PLAN_STARTER",
    "RAZORPAY_PLAN_PRO",
    "RAZORPAY_PLAN_ENTERPRISE",
  ].filter((name) => !process.env[name]);

  return {
    isConfigured: missing.length === 0,
    missing,
  };
}

export function getRazorpayKeyId() {
  return getEnv("RAZORPAY_KEY_ID");
}

function getRazorpayKeySecret() {
  return getEnv("RAZORPAY_KEY_SECRET");
}

function getRazorpayWebhookSecret() {
  return getEnv("RAZORPAY_WEBHOOK_SECRET");
}

export function getBillingPlans(options?: { requirePlanIds?: boolean }): BillingPlan[] {
  const requirePlanIds = options?.requirePlanIds ?? false;

  return [
    {
      code: "starter",
      name: "Starter",
      description: "For smaller finance teams beginning GST reconciliation workflows.",
      amount: 149900,
      intervalLabel: "month",
      features: [
        "Up to 500 invoices per month",
        "AI invoice extraction with Gemini",
        "GST mismatch dashboard",
      ],
      planId: requirePlanIds
        ? getEnv("RAZORPAY_PLAN_STARTER")
        : getOptionalEnv("RAZORPAY_PLAN_STARTER"),
    },
    {
      code: "pro",
      name: "Pro",
      description: "For growing operations teams that need faster month-end closure.",
      amount: 399900,
      intervalLabel: "month",
      features: [
        "Up to 2,500 invoices per month",
        "Priority reconciliation workflows",
        "Advanced billing and subscription support",
      ],
      planId: requirePlanIds
        ? getEnv("RAZORPAY_PLAN_PRO")
        : getOptionalEnv("RAZORPAY_PLAN_PRO"),
    },
    {
      code: "enterprise",
      name: "Enterprise",
      description: "For larger distributors and finance teams managing multiple entities.",
      amount: 999900,
      intervalLabel: "month",
      features: [
        "Unlimited invoice ingestion",
        "Dedicated onboarding support",
        "Priority issue resolution",
      ],
      planId: requirePlanIds
        ? getEnv("RAZORPAY_PLAN_ENTERPRISE")
        : getOptionalEnv("RAZORPAY_PLAN_ENTERPRISE"),
    },
  ];
}

export function getBillingPlan(planCode: BillingPlanCode) {
  const plan = getBillingPlans({ requirePlanIds: true }).find((item) => item.code === planCode);
  if (!plan) {
    throw new Error(`Unknown billing plan: ${planCode}`);
  }
  return plan;
}

function getAuthorizationHeader() {
  const token = Buffer.from(`${getRazorpayKeyId()}:${getRazorpayKeySecret()}`).toString("base64");
  return `Basic ${token}`;
}

export async function razorpayRequest<T>(
  path: string,
  options?: {
    method?: "GET" | "POST" | "PATCH";
    body?: Record<string, unknown>;
  },
): Promise<T> {
  const response = await fetch(`https://api.razorpay.com/v1${path}`, {
    method: options?.method ?? "GET",
    headers: {
      Authorization: getAuthorizationHeader(),
      "Content-Type": "application/json",
    },
    body: options?.body ? JSON.stringify(options.body) : undefined,
    cache: "no-store",
  });

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const reason =
      payload && typeof payload === "object" && "error" in payload
        ? (payload.error as { description?: string })?.description
        : response.statusText;
    throw new Error(reason || "Razorpay request failed.");
  }

  return payload as T;
}

export function verifyRazorpayWebhookSignature(rawBody: string, signature: string) {
  if (!signature || !process.env.RAZORPAY_WEBHOOK_SECRET) {
    return false;
  }
  const expected = createHmac("sha256", getRazorpayWebhookSecret()).update(rawBody).digest("hex");
  const expectedBuffer = Buffer.from(expected, "utf8");
  const signatureBuffer = Buffer.from(signature.trim(), "utf8");
  if (expectedBuffer.length !== signatureBuffer.length) {
    return false;
  }
  return timingSafeEqual(expectedBuffer, signatureBuffer);
}

export function verifyRazorpayPaymentSignature(params: {
  paymentId: string;
  subscriptionId: string;
  signature: string;
}) {
  const { paymentId, subscriptionId, signature } = params;
  if (!paymentId || !subscriptionId || !signature || !process.env.RAZORPAY_KEY_SECRET) {
    return false;
  }
  const payload = `${paymentId}|${subscriptionId}`;
  const expected = createHmac("sha256", getRazorpayKeySecret()).update(payload).digest("hex");
  const expectedBuffer = Buffer.from(expected, "utf8");
  const signatureBuffer = Buffer.from(signature.trim(), "utf8");
  if (expectedBuffer.length !== signatureBuffer.length) {
    return false;
  }
  return timingSafeEqual(expectedBuffer, signatureBuffer);
}
