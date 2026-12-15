"use client";

import Link from "next/link";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { BrandLogo } from "@/components/vault/brand-logo";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface GlobalSegmentErrorProps {
  error: unknown;
  retry?: () => void;
  reset?: () => void;
}

export default function AppError({
  error,
  retry,
  reset,
}: GlobalSegmentErrorProps) {
  void error;

  const handleRetry = () => {
    if (typeof retry === "function") {
      retry();
      return;
    }
    reset?.();
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50/70 px-4 py-10 text-slate-900 dark:bg-[#242424] dark:text-white">
      <div className="w-full max-w-md space-y-6">
        <div className="flex justify-center">
          <BrandLogo size="lg" />
        </div>

        <section
          role="alert"
          className="rounded-3xl border border-slate-200/90 bg-white p-6 sm:p-8 text-center shadow-xs dark:border-[#2e2e2e] dark:bg-[#121212]"
        >
          <div className="mx-auto mb-4 inline-flex size-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
            <AlertTriangle className="size-7" aria-hidden="true" />
          </div>

          <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
            Unable to Load Vault
          </h1>

          <p className="mt-2 text-sm sm:text-base leading-relaxed text-slate-600 dark:text-zinc-400">
            Couldn&apos;t load FamilyVault. Please check your connection and try
            again.
          </p>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
            <Button
              type="button"
              size="lg"
              onClick={handleRetry}
              className="h-11 rounded-xl px-6 text-base font-semibold"
            >
              <RefreshCw className="size-4" aria-hidden="true" />
              <span>Retry</span>
            </Button>

            <Link
              href="/"
              className={cn(
                buttonVariants({ variant: "outline", size: "lg" }),
                "h-11 rounded-xl px-5 text-base font-medium"
              )}
            >
              Back to Home
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
