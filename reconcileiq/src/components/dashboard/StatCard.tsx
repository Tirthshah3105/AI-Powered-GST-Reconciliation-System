import type { LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { cn } from "@/lib/utils";

const accentClasses = {
  default: "bg-[#1b2742]/8 text-[#1b2742] shadow-[0_0_0_1px_rgba(27,39,66,0.08)]",
  success: "bg-emerald-500/10 text-emerald-700 shadow-[0_0_0_1px_rgba(16,185,129,0.1)]",
  warning: "bg-amber-500/10 text-amber-700 shadow-[0_0_0_1px_rgba(245,158,11,0.1)]",
  danger: "bg-rose-500/10 text-rose-700 shadow-[0_0_0_1px_rgba(244,63,94,0.1)]",
};

export function StatCard({
  title,
  value,
  description,
  icon: Icon,
  accent = "default",
}: {
  title: string;
  value: string;
  description: string;
  icon: LucideIcon;
  accent?: keyof typeof accentClasses;
}) {
  const isCurrencyValue = value.includes("₹");

  return (
    <Card className="relative overflow-hidden">
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-slate-300 to-transparent" />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 overflow-hidden">
          <p className="truncate text-sm tracking-[-0.01em] text-slate-500" title={title}>
            {title}
          </p>
          <p
            title={value}
            className={cn(
              "mt-4 min-w-0 max-w-full truncate font-semibold leading-tight tracking-[-0.03em] text-slate-900 tabular-nums",
              isCurrencyValue
                ? "text-[clamp(0.95rem,1.35vw,1.4rem)]"
                : "text-[clamp(1.625rem,3vw,2.25rem)]",
            )}
          >
            {value}
          </p>
          <p className="mt-3 max-w-xs text-sm leading-6 text-slate-500">{description}</p>
        </div>
        <div className={cn("flex-shrink-0 rounded-2xl p-3", accentClasses[accent])}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </Card>
  );
}

