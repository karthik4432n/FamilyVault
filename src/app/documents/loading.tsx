import {
  DocumentBrowserSkeleton,
  ShellSkeleton,
} from "@/components/vault/loading-skeletons";
import { Skeleton } from "@/components/ui/skeleton";

export default function DocumentsLoading() {
  return (
    <ShellSkeleton>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2">
            <Skeleton className="h-9 w-52 rounded-xl" />
            <Skeleton className="h-5 w-80 max-w-full rounded-lg" />
          </div>
          <Skeleton className="h-11 w-44 shrink-0 rounded-xl" />
        </div>

        <DocumentBrowserSkeleton cardCount={4} />
      </div>
    </ShellSkeleton>
  );
}
