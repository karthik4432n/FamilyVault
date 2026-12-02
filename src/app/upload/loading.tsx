import { ShellSkeleton } from "@/components/vault/loading-skeletons";
import { Skeleton } from "@/components/ui/skeleton";

export default function UploadLoading() {
  return (
    <ShellSkeleton>
      <div className="mx-auto max-w-2xl space-y-5">
        <Skeleton className="h-5 w-40 rounded-md" />
        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs space-y-6 dark:border-[#2e2e2e] dark:bg-[#121212]">
          <div className="space-y-2">
            <Skeleton className="h-7 w-48 rounded-lg" />
            <Skeleton className="h-5 w-80 max-w-full rounded-md" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-5 w-52 rounded-md" />
            <Skeleton className="h-44 w-full rounded-2xl" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-5 w-44 rounded-md" />
            <Skeleton className="h-12 w-full rounded-xl" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-5 w-56 rounded-md" />
            <Skeleton className="h-16 w-full rounded-xl" />
          </div>
          <div className="flex justify-between gap-3 pt-2">
            <Skeleton className="h-12 w-28 rounded-xl" />
            <Skeleton className="h-12 w-40 rounded-xl" />
          </div>
        </div>
      </div>
    </ShellSkeleton>
  );
}
