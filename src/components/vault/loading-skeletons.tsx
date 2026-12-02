import { BrandLogo } from "@/components/vault/brand-logo";
import { Skeleton } from "@/components/ui/skeleton";

export function ShellSkeleton({ children }: { children: React.ReactNode }) {
  return (
    <div
      aria-busy="true"
      aria-label="Loading page content"
      className="min-h-screen flex flex-col bg-slate-50/70 text-slate-900 dark:bg-[#242424] dark:text-white"
    >
      {/* Top Navigation Header Skeleton */}
      <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur-xs dark:border-[#333333] dark:bg-[#242424]/95">
        <div className="mx-auto flex h-16 sm:h-[72px] max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <BrandLogo size="md" />
          <div className="hidden md:flex items-center gap-2">
            <Skeleton className="h-9 w-20 rounded-xl" />
            <Skeleton className="h-9 w-28 rounded-xl" />
            <Skeleton className="h-9 w-24 rounded-xl" />
            <Skeleton className="h-9 w-20 rounded-xl" />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="hidden lg:block h-8 w-36 rounded-full" />
            <Skeleton className="size-10 rounded-xl" />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 pb-28 sm:px-6 sm:py-8 md:pb-12">
        {children}
      </main>

      {/* Mobile Bottom Navigation Skeleton */}
      <nav
        aria-hidden="true"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-xs dark:border-[#333333] dark:bg-[#242424]/95"
      >
        <div className="mx-auto grid max-w-lg grid-cols-4 px-4 py-3 gap-4">
          <Skeleton className="mx-auto h-10 w-12 rounded-xl" />
          <Skeleton className="mx-auto h-10 w-12 rounded-xl" />
          <Skeleton className="mx-auto h-10 w-12 rounded-xl" />
          <Skeleton className="mx-auto h-10 w-12 rounded-xl" />
        </div>
      </nav>
    </div>
  );
}

export function DocumentCardSkeleton() {
  return (
    <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs dark:border-[#2e2e2e] dark:bg-[#121212]">
      <div className="flex items-start gap-3.5">
        <Skeleton className="size-12 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1 space-y-2">
          <Skeleton className="h-5 w-3/4 rounded-md" />
          <Skeleton className="h-3.5 w-1/2 rounded-md" />
          <div className="flex items-center gap-2 pt-1">
            <Skeleton className="h-4 w-20 rounded-md" />
            <Skeleton className="h-5 w-12 rounded-full" />
            <Skeleton className="h-5 w-16 rounded-full" />
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-[#262626]">
        <Skeleton className="h-10 w-32 rounded-xl" />
        <div className="flex items-center gap-1.5">
          <Skeleton className="h-10 w-24 rounded-xl" />
          <Skeleton className="size-10 rounded-xl" />
        </div>
      </div>
    </div>
  );
}

export function DocumentBrowserSkeleton({
  cardCount = 4,
}: {
  cardCount?: number;
}) {
  return (
    <div className="space-y-5">
      <Skeleton className="h-12 w-full rounded-2xl" />
      <div className="flex flex-wrap items-center gap-2">
        <Skeleton className="h-9 w-24 rounded-full" />
        <Skeleton className="h-9 w-16 rounded-full" />
        <Skeleton className="h-9 w-20 rounded-full" />
        <Skeleton className="h-9 w-24 rounded-full" />
        <Skeleton className="h-9 w-28 rounded-full" />
      </div>
      <div className="flex items-center justify-between pt-1">
        <Skeleton className="h-6 w-44 rounded-md" />
        <Skeleton className="h-4 w-24 rounded-md" />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {Array.from({ length: cardCount }).map((_, index) => (
          <DocumentCardSkeleton key={index} />
        ))}
      </div>
    </div>
  );
}
