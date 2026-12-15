import Image from "next/image";
import { cn } from "@/lib/utils";

interface BrandLogoProps {
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function BrandLogo({ size = "md", className }: BrandLogoProps) {
  const iconBoxSize =
    size === "lg" ? "size-12 rounded-2xl" : size === "sm" ? "size-8 rounded-lg" : "size-10 rounded-xl";
  const pxSize = size === "lg" ? 48 : size === "sm" ? 32 : 40;
  const textSize =
    size === "lg" ? "text-2xl" : size === "sm" ? "text-lg" : "text-xl";

  return (
    <div className={cn("inline-flex items-center gap-2.5", className)}>
      <Image
        src="/FamilyVault-logo-pack/icon-192.png"
        alt=""
        width={pxSize}
        height={pxSize}
        priority
        aria-hidden="true"
        className={cn("shrink-0 object-cover shadow-xs", iconBoxSize)}
      />
      <span
        className={cn(
          "font-semibold tracking-tight text-slate-900 dark:text-white",
          textSize
        )}
      >
        FamilyVault
      </span>
    </div>
  );
}
