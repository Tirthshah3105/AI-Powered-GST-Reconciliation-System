# AI-Powered GST Reconciliation System (ReconcileIQ / Project Nena)

Automated GST & GSTR-2B invoice reconciliation platform built with **Next.js 15**, **TypeScript**, **Tailwind CSS**, **Supabase**, and **Google Gemini AI**.

## Demo Video

- [Watch Demo Walkthrough (3:38)](./demo/reconcileiq-demo.mp4)

## Screenshots

### GST Reconciliation Command Center (Dashboard)
![GST Reconciliation Command Center Dashboard](./demo/screenshots/dashboard.jpg)

### Supplier Invoice Upload & Gemini AI Extraction
![AI Invoice Upload and Extraction](./demo/screenshots/invoices.jpg)

### ITC Risk Analysis & Reconciliation Engine
![ITC Risk Analysis and Reconciliation](./demo/screenshots/reconciliation.jpg)

## Repository Structure

- [`reconcileiq/`](./reconcileiq) — Main Next.js application (invoice AI extraction, GSTR-2B parser, ITC risk classification, Excel/PDF exports, and Razorpay billing).
- [`GSTR2/`](./GSTR2) — Sample GST invoice PDFs/images and GSTR-2B Excel workbook template for testing.
