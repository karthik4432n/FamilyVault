import { ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";

interface BrandLogoProps {
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function BrandLogo({ size = "md", className }: BrandLogoProps) {
  const iconBoxSize =
    size === "lg" ? "size-12 rounded-2xl" : size === "sm" ? "size-8 rounded-lg" : "size-10 rounded-xl";
  const iconSize = size === "lg" ? "size-6" : size === "sm" ? "size-4" : "size-5";
  const textSize =
    size === "lg" ? "text-2xl" : size === "sm" ? "text-lg" : "text-xl";

  return (
    <div className={cn("inline-flex items-center gap-2.5", className)}>
      <span
        className={cn(
          "inline-flex shrink-0 items-center justify-center bg-blue-600 text-white shadow-xs",
          iconBoxSize
        )}
        aria-hidden="true"
      >
        <ShieldCheck className={iconSize} />
      </span>
      <span
        className={cn(
          "font-semibold tracking-tight text-slate-900 dark:text-slate-100",
          textSize
        )}
      >
        FamilyVault
      </span>
    </div>
  );
}
