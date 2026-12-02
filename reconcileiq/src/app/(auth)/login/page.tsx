"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { FormEvent } from "react";
import { Suspense, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { createBrowserSupabaseClient } from "@/lib/supabase";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [supabase] = useState(() => createBrowserSupabaseClient());
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setError(searchParams.get("message"));
  }, [searchParams]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);

    try {
      await supabase.auth.signOut();
      const { data, error: loginError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (loginError) {
        setError(loginError.message || "Unable to sign in.");
        setLoading(false);
        return;
      }

      if (!data?.session) {
        setError("Session not established. Please try again.");
        setLoading(false);
        return;
      }

      // Give auth state time to update
      await new Promise(resolve => setTimeout(resolve, 500));
      
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError((err as Error)?.message || "An unexpected error occurred.");
      setLoading(false);
    }
  }

  return (
    <Card className="mx-auto w-full max-w-xl p-8">
      <div className="space-y-2">
        <p className="text-sm uppercase tracking-[0.26em] text-slate-600">Welcome back</p>
        <h2 className="text-3xl font-semibold text-slate-900">Login to Nena</h2>
        <p className="text-sm leading-6 text-slate-500">
          Access your GST reconciliation dashboard and invoice workspace.
        </p>
      </div>

      <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
        <Input
          label="Work email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="finance@company.in"
          required
        />
        <Input
          label="Password"
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="Enter your password"
          required
        />

        {error ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        ) : null}

        <Button className="w-full" size="lg" disabled={loading}>
          {loading ? "Signing in..." : "Login"}
        </Button>
      </form>

      <p className="mt-6 text-sm text-slate-500">
        New to Nena?{" "}
        <Link href="/register" className="text-[#163a63] transition hover:text-[#E0E0E0]">
          Create an account
        </Link>
      </p>
    </Card>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <Card className="mx-auto w-full max-w-xl p-8 text-sm text-slate-500">
          Loading sign-in workspace...
        </Card>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
