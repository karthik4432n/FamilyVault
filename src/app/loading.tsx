import {
  DocumentBrowserSkeleton,
  ShellSkeleton,
} from "@/components/vault/loading-skeletons";
import { Skeleton } from "@/components/ui/skeleton";

export default function HomeLoading() {
  return (
    <ShellSkeleton>
      <div className="space-y-8">
        {/* Welcome Card Skeleton */}
        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 sm:p-8 shadow-xs dark:border-[#2e2e2e] dark:bg-[#121212]">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-3 flex-1">
              <Skeleton className="h-7 w-44 rounded-full" />
              <Skeleton className="h-9 w-72 max-w-full rounded-xl" />
              <Skeleton className="h-5 w-96 max-w-full rounded-lg" />
            </div>
            <Skeleton className="h-12 w-44 shrink-0 rounded-2xl" />
          </div>
        </div>

        {/* Account / Family Shortcuts Skeleton */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <Skeleton className="h-6 w-36 rounded-md" />
            <Skeleton className="h-5 w-32 rounded-md" />
          </div>
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs dark:border-[#2e2e2e] dark:bg-[#121212]">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <Skeleton className="size-11 rounded-xl" />
                <div className="space-y-2">
                  <Skeleton className="h-5 w-48 rounded-md" />
                  <Skeleton className="h-4 w-36 rounded-md" />
                </div>
              </div>
              <Skeleton className="h-5 w-16 rounded-md" />
            </div>
          </div>
        </div>

        <DocumentBrowserSkeleton cardCount={4} />
      </div>
    </ShellSkeleton>
  );
}
