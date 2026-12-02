"use client";

import { useRouter } from "next/navigation";
import type { ChangeEvent } from "react";
import { useRef, useState } from "react";
import { UploadCloud } from "lucide-react";
import { Button } from "@/components/ui/Button";

export function UploadBox() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    setLoading(true);
    setMessage(null);
    setError(null);

    const formData = new FormData();
    formData.append("file", file);

    const response = await fetch("/api/invoices", {
      method: "POST",
      body: formData,
    });

    const payload = await response.json();

    if (!response.ok) {
      setError(payload.error ?? "Upload failed.");
      setLoading(false);
      return;
    }

    setMessage(payload.message ?? "Invoice uploaded successfully.");
    setLoading(false);
    router.refresh();
  }

  async function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    await upload(file);
    event.target.value = "";
  }

  return (
    <div className="rounded-[1.75rem] border border-dashed border-slate-300 bg-slate-50/50 p-6">
      <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-4">
          <div className="rounded-2xl bg-slate-100 p-3 text-slate-700">
            <UploadCloud className="h-5 w-5" />
          </div>
          <div>
            <p className="text-base font-medium text-slate-900">Drop in supplier invoices</p>
            <p className="mt-1 text-sm text-slate-600">
              Supports PDF, JPG, PNG, and WEBP up to 10 MB.
            </p>
          </div>
        </div>
        <Button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={loading}
        >
          {loading ? "Uploading..." : "Choose file"}
        </Button>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={handleInputChange}
      />

      {message ? (
        <p className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {message}
        </p>
      ) : null}
      {error ? (
        <p className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}
