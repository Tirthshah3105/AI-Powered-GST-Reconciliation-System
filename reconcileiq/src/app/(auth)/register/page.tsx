"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { createBrowserSupabaseClient } from "@/lib/supabase";

export default function RegisterPage() {
  const router = useRouter();
  const [supabase] = useState(() => createBrowserSupabaseClient());
  const [form, setForm] = useState({
    fullName: "",
    companyName: "",
    gstin: "",
    email: "",
    password: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);

    const response = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });

    const payload = await response.json();

    if (!response.ok) {
      setError(payload.error ?? "Unable to create your account.");
      setLoading(false);
      return;
    }

    await supabase.auth.signOut();
    const { error: loginError } = await supabase.auth.signInWithPassword({
      email: form.email,
      password: form.password,
    });

    if (loginError) {
      setError(loginError.message ?? "Account created, but automatic login failed.");
      setLoading(false);
      return;
    }

    router.push("/dashboard");
    router.refresh();
  }

  function updateField<K extends keyof typeof form>(key: K, value: string) {
    setForm((current) => ({
      ...current,
      [key]: key === "gstin" ? value.toUpperCase() : value,
    }));
  }

  return (
    <Card className="mx-auto w-full max-w-xl p-8">
      <div className="space-y-2">
        <p className="text-sm uppercase tracking-[0.26em] text-slate-600">Create workspace</p>
        <h2 className="text-3xl font-semibold text-slate-900">Register for Nena</h2>
        <p className="text-sm leading-6 text-slate-500">
          Set up your finance workspace and start reconciling GST invoices.
        </p>
      </div>

      <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
        <Input
          label="Full name"
          value={form.fullName}
          onChange={(event) => updateField("fullName", event.target.value)}
          placeholder="Aarav Mehta"
          required
        />
        <Input
          label="Company name"
          value={form.companyName}
          onChange={(event) => updateField("companyName", event.target.value)}
          placeholder="Nena Private Limited"
          required
        />
        <Input
          label="GSTIN"
          value={form.gstin}
          onChange={(event) => updateField("gstin", event.target.value)}
          placeholder="27ABCDE1234F1Z5"
          maxLength={15}
          required
        />
        <Input
          label="Work email"
          type="email"
          value={form.email}
          onChange={(event) => updateField("email", event.target.value)}
          placeholder="finance@company.in"
          required
        />
        <Input
          label="Password"
          type="password"
          value={form.password}
          onChange={(event) => updateField("password", event.target.value)}
          placeholder="Minimum 8 characters"
          required
        />

        {error ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        ) : null}

        <Button className="w-full" size="lg" disabled={loading}>
          {loading ? "Creating account..." : "Register"}
        </Button>
      </form>

      <p className="mt-6 text-sm text-slate-500">
        Already have an account?{" "}
        <Link href="/login" className="text-[#163a75] transition hover:text-[#E0E0E0]">
          Login
        </Link>
      </p>
    </Card>
  );
}
