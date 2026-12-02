# ReconcileIQ — Production Launch & Deployment Guide

This guide walks you through deploying **ReconcileIQ (by Nena)** to production in under 15 minutes.

---

## 1. Accounts & Prerequisites Checklist

Before beginning, ensure you have:
1. **GitHub Account** (with this repository pushed)
2. **Supabase Account** ([supabase.com](https://supabase.com))
3. **Vercel Account** ([vercel.com](https://vercel.com))
4. **Google AI Studio Key** ([aistudio.google.com](https://aistudio.google.com))
5. **Razorpay Account** ([dashboard.razorpay.com](https://dashboard.razorpay.com))
6. **Custom Domain Name** (e.g., `reconcileiq.in` or `reconcileiq.com`)

---

## 2. Step 1: Supabase Database & Storage Setup (3 Minutes)

1. Log into your **Supabase Dashboard** and select your project (or create a new one in the **South Asia (Mumbai)** region `ap-south-1` for lowest latency in India).
2. In the left navigation, click **SQL Editor** -> **New query**.
3. Open [`src/lib/db-migration.sql`](./src/lib/db-migration.sql), copy the entire SQL content, paste it into the editor, and click **Run**.
   - This creates all tables (`users`, `invoices`, `gstr2a_records`, `reconciliation_results`, `subscriptions`, `notifications`), applies complete Row-Level Security (RLS) data isolation, and creates indexes.
4. In the left navigation, click **Storage**.
   - If the `invoices` bucket does not exist, click **New Bucket**.
   - Name: `invoices`.
   - **Crucial:** Ensure **Public bucket** is turned **OFF (Private)** to protect confidential CA client bills.
5. In the left navigation, click **Project Settings** -> **API**.
   - Copy **Project URL** (`NEXT_PUBLIC_SUPABASE_URL`).
   - Copy **anon / public key** (`NEXT_PUBLIC_SUPABASE_ANON_KEY`).
   - Copy **service_role key** (`SUPABASE_SERVICE_ROLE_KEY`).

---

## 3. Step 2: Google Gemini AI Key (1 Minute)

1. Go to [Google AI Studio](https://aistudio.google.com/app/apikey).
2. Click **Create API key**.
3. Copy the key as `GOOGLE_API_KEY`. (Gemini 2.0 / 1.5 Flash provides high-speed invoice OCR).

---

## 4. Step 3: Razorpay Subscriptions & Webhook (4 Minutes)

1. Log into your [Razorpay Dashboard](https://dashboard.razorpay.com).
2. Go to **Settings** -> **API Keys** -> Generate Live Key ID and Key Secret.
   - `RAZORPAY_KEY_ID` (starts with `rzp_live_`)
   - `RAZORPAY_KEY_SECRET`
3. Go to **Subscriptions** -> **Plans** -> Click **Create Plan**:
   - **Starter / Pilot Plan:**
     - Name: `Starter Plan`
     - Billing Frequency: Monthly
     - Amount: `₹0` (or leave default for trial)
     - Copy Plan ID -> `RAZORPAY_PLAN_STARTER`
   - **Professional Plan:**
     - Name: `Professional Plan`
     - Billing Frequency: Monthly
     - Amount: `₹1,999`
     - Copy Plan ID -> `RAZORPAY_PLAN_PRO`
   - **Enterprise Plan:**
     - Name: `Enterprise Plan`
     - Billing Frequency: Monthly
     - Amount: `₹4,999`
     - Copy Plan ID -> `RAZORPAY_PLAN_ENTERPRISE`
4. Go to **Settings** -> **Webhooks** -> Click **Add New Webhook**:
   - Webhook URL: `https://your-domain.com/api/payments/webhook`
   - Secret: Enter a strong random secret (e.g. 32 chars) -> `RAZORPAY_WEBHOOK_SECRET`
   - Active Events to check:
     - `subscription.activated`
     - `subscription.charged`
     - `subscription.halted`
     - `subscription.cancelled`
     - `subscription.paused`
     - `subscription.resumed`

---

## 5. Step 4: Deploy to Vercel (4 Minutes)

1. Go to [Vercel Dashboard](https://vercel.com/new).
2. Click **Add New Project** and select your GitHub repository.
3. Keep default settings:
   - Framework Preset: **Next.js**
   - Root Directory: `./`
4. In **Environment Variables**, add the following keys (see `.env.example`):

| Variable Name | Value Description |
| :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Your Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Your Supabase public anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Your Supabase service_role key |
| `GOOGLE_API_KEY` | Google AI Studio API key |
| `RAZORPAY_KEY_ID` | `rzp_live_...` |
| `RAZORPAY_KEY_SECRET` | Razorpay Live Secret |
| `RAZORPAY_WEBHOOK_SECRET` | Razorpay Webhook Secret |
| `RAZORPAY_PLAN_STARTER` | Razorpay Starter Plan ID |
| `RAZORPAY_PLAN_PRO` | Razorpay Pro Plan ID |
| `RAZORPAY_PLAN_ENTERPRISE` | Razorpay Enterprise Plan ID |
| `WHATSAPP_TOKEN` | (Optional) Meta WhatsApp Bearer Token |
| `WHATSAPP_PHONE_ID` | (Optional) Meta Phone Number ID |
| `NEXT_PUBLIC_APP_URL` | `https://your-domain.com` |

5. Click **Deploy**.
6. Once deployed, go to **Settings** -> **Domains** in Vercel and connect your custom domain (e.g. `reconcileiq.in`).

---

## 6. Step 5: Post-Deployment Smoke Test (2 Minutes)

Perform this quick sanity check on your live production URL:

1. **Visit Landing Page:** Check that `https://your-domain.com` loads smoothly, shows features, pricing, and FAQ.
2. **Route Guard:** Try opening `https://your-domain.com/dashboard` directly in an incognito window. It must redirect you to `/login`.
3. **Register New User:** Register an account at `/register` using a real email and test GSTIN.
4. **GSTR-2B Import:** Go to `/gst-import`, upload an official GST portal GSTR-2B `.xlsx` or `.csv`. Confirm records import and summarize.
5. **Invoice Intake:** Go to `/invoices`, upload an invoice image or PDF. Confirm Gemini extracts the vendor and amounts.
6. **Reconciliation & Export:** Go to `/reconciliation`, review the SAFE / RISK / CRITICAL summary cards, filter by month, and click **Download Excel (5-Sheet Audit)** and **Download PDF Summary**.
7. **Billing Verification:** Go to `/billing` to confirm your plan status and Razorpay checkout triggers.

---

## Architecture & Compliance Highlights

- **Legal Compliance:** Section 16(2)(aa) CGST Act compliant; flags DRC-01C notice risks.
- **Multi-Rate Parsing:** Consolidates multi-rate GSTR-2B items without doubling invoice value.
- **Client Isolation:** PostgreSQL Row-Level Security ensures 100% data privacy between accounting firms.
- **Zero Lock-in:** Comprehensive 5-sheet Excel workbook export gives CAs full portability.
