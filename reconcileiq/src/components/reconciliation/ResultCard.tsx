import { Card } from "@/components/ui/Card";
import type { ReconciliationRecord } from "@/types/reconciliation";

const toneMap = {
  matched: "border-emerald-200 bg-emerald-50 text-emerald-700",
  mismatched: "border-amber-200 bg-amber-50 text-amber-700",
  missing: "border-rose-200 bg-rose-50 text-rose-700",
};

export function ResultCard({ result }: { result: ReconciliationRecord }) {
  return (
    <Card>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-sm uppercase tracking-[0.22em] text-slate-600">
            Invoice {result.invoice_id}
          </p>
          <p className="mt-3 text-lg font-semibold text-slate-900">{result.summary}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {(result.matched_fields ?? []).map((field) => (
              <span
                key={field}
                className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs text-emerald-700"
              >
                {field}
              </span>
            ))}
            {(result.mismatched_fields ?? []).map((field) => (
              <span
                key={field}
                className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs text-amber-700"
              >
                {field}
              </span>
            ))}
          </div>
        </div>
        <div
          className={`rounded-2xl border px-4 py-3 text-sm font-medium capitalize ${toneMap[result.status]}`}
        >
          {result.status}
        </div>
      </div>
    </Card>
  );
}
