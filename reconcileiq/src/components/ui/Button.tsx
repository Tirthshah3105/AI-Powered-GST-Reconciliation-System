import type { ButtonHTMLAttributes } from "react";
import { Slot } from "@radix-ui/react-slot";
import { cn } from "@/lib/utils";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  asChild?: boolean;
  variant?: "primary" | "secondary" | "ghost";
  size?: "md" | "lg";
};

const variants = {
  primary:
    "bg-[#163a63] !text-white shadow-[0_10px_24px_rgba(22,58,99,0.12)] hover:-translate-y-0.5 hover:bg-[#E0E0E0] hover:!text-slate-900 focus-visible:ring-2 focus-visible:ring-[#163a63]/18",
  secondary:
    "border border-slate-200 bg-white text-slate-700 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] hover:-translate-y-0.5 hover:border-slate-300 hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-slate-200",
  ghost:
    "text-slate-500 hover:bg-slate-100/70 hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-slate-200",
};

const sizes = {
  md: "h-11 px-4 text-sm",
  lg: "h-12 px-6 text-sm",
};

export function Button({
  className,
  variant = "primary",
  size = "md",
  asChild = false,
  ...props
}: ButtonProps) {
  const Component = asChild ? Slot : "button";

  return (
    <Component
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-2xl font-medium tracking-[-0.01em] transition-all duration-200 ease-out outline-none disabled:cursor-not-allowed disabled:opacity-60",
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    />
  );
}
