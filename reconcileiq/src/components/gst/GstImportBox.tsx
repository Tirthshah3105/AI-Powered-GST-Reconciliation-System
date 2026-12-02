"use client";

import { FileSpreadsheet, UploadCloud } from "lucide-react";
import { useRouter } from "next/navigation";
import type { ChangeEvent } from "react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";

export function GstImportBox() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [fileInfo, setFileInfo] = useState<{
    fileName: string;
    importTime: Date;
    recordsCount: number;
    filingPeriod: string | null;
    documentTypes: string[];
    detectedSheets: string[];
  } | null>(null);

  async function upload(file: File) {
    setUploading(true);
    const formData = new FormData();
    formData.append("file", file);

    try {
      const response = await fetch("/api/gst/import", {
        method: "POST",
        body: formData,
      });

      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to import GST records.");
      }

      const recordsCount = payload.inserted;
      
      toast.success(`GSTR-2B imported successfully (${recordsCount} records)`);
      
      setFileInfo({
        fileName: file.name,
        importTime: new Date(),
        recordsCount,
        filingPeriod: payload.filingPeriod ?? null,
        documentTypes: Array.isArray(payload.documentTypes) ? payload.documentTypes : [],
        detectedSheets: Array.isArray(payload.detectedSheets) ? payload.detectedSheets : [],
      });
      
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to import GST records.");
    } finally {
      setUploading(false);
    }
  }

  async function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    await upload(file);
    event.target.value = "";
  }

  return (
    <div className="rounded-[1.75rem] border border-dashed border-slate-300 bg-slate-50/60 p-6">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-4">
          <div className="rounded-2xl bg-slate-100 p-3 text-[#163a63]">
            <FileSpreadsheet className="h-5 w-5" />
          </div>
          <div>
            <p className="text-base font-medium text-slate-900">Import GST export file</p>
            <p className="mt-1 text-sm leading-6 text-slate-600">
              Upload CSV or XLSX files from GSTR-2B or related GST export downloads.
              Only GSTR-2B files are supported for accurate ITC reconciliation.
            </p>
          </div>
        </div>

        <Button type="button" onClick={() => inputRef.current?.click()} disabled={uploading}>
          <UploadCloud className="h-4 w-4" />
          {uploading ? "Importing..." : "Choose file"}
        </Button>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept=".csv,.xlsx,.xls"
        className="hidden"
        onChange={handleChange}
      />

      {fileInfo && (
        <div className="mt-5 rounded-lg border border-slate-200 bg-white p-4">
          <div className="space-y-2">
            <p className="text-sm text-slate-500">
              <span className="font-medium text-slate-700">File:</span> {fileInfo.fileName}
            </p>
            <p className="text-sm text-slate-500">
              <span className="font-medium text-slate-700">Imported:</span> {fileInfo.importTime.toLocaleDateString()}, {fileInfo.importTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </p>
            <p className="text-sm text-slate-500">
              <span className="font-medium text-slate-700">Records:</span> {fileInfo.recordsCount}
            </p>
            {fileInfo.filingPeriod ? (
              <p className="text-sm text-slate-500">
                <span className="font-medium text-slate-700">GST period:</span> {fileInfo.filingPeriod}
              </p>
            ) : null}
            {!!fileInfo.documentTypes.length ? (
              <p className="text-sm text-slate-500">
                <span className="font-medium text-slate-700">Document types:</span>{" "}
                {fileInfo.documentTypes.join(", ")}
              </p>
            ) : null}
            {!!fileInfo.detectedSheets.length ? (
              <p className="text-sm text-slate-500">
                <span className="font-medium text-slate-700">Detected sheets:</span>{" "}
                {fileInfo.detectedSheets.join(", ")}
              </p>
            ) : null}
          </div>
        </div>
      )}

      {uploading ? (
        <div className="mt-5 grid gap-3">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-10/12" />
          <Skeleton className="h-12 w-9/12" />
        </div>
      ) : null}
    </div>
  );
}
