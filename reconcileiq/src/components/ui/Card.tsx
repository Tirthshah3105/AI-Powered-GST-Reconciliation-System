import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Card({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "glass-panel surface-ring rounded-[1.75rem] p-6 shadow-[0_18px_50px_rgba(26,39,68,0.08)]",
        className,
      )}
    >
      {children}
    </div>
  );
}
