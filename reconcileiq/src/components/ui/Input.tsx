import type { InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
};

export function Input({ className, label, ...props }: InputProps) {
  return (
    <label className="block space-y-2">
      {label ? (
        <span className="text-sm font-medium tracking-[-0.01em] text-slate-700">{label}</span>
      ) : null}
      <input
        className={cn(
          "w-full rounded-2xl border border-slate-200 bg-white/90 px-4 py-3 text-sm text-slate-900 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] outline-none transition-all duration-200 placeholder:text-slate-400 focus:border-[#9d5c44]/35 focus:bg-white focus:shadow-[0_0_0_4px_rgba(157,92,68,0.08)]",
          className,
        )}
        suppressHydrationWarning
        {...props}
      />
    </label>
  );
}
