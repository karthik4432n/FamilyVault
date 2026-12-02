import Link from "next/link";
import { Upload } from "lucide-react";
import { AppShell } from "@/components/vault/app-shell";
import { DocumentBrowser } from "@/components/vault/document-browser";
import { buttonVariants } from "@/components/ui/button";
import { ALL_FAMILY_OWNER_OPTION } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { getWorkspaceViewState } from "@/lib/workspace-state";

interface DocumentsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function DocumentsPage({
  searchParams,
}: DocumentsPageProps) {
  const resolvedSearchParams = await searchParams;
  const state = await getWorkspaceViewState(resolvedSearchParams);
  const isFamily = state.profile.role === "family";
  const viewSuffix = state.isPreviewMode
    ? `?view=${isFamily ? "family" : "individual"}`
    : "";

  const memberParam =
    typeof resolvedSearchParams.member === "string"
      ? resolvedSearchParams.member
      : "all";
  const validInitialMember =
    isFamily &&
    (memberParam === ALL_FAMILY_OWNER_OPTION ||
      state.familyMembers.some((m) => m.id === memberParam))
      ? memberParam
      : "all";

  return (
    <AppShell
      profile={state.profile}
      familyName={state.family.name}
      isPreviewMode={state.isPreviewMode}
    >
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
              {isFamily ? "All Family Documents" : "My Documents"}
            </h1>
            <p className="mt-1 text-base text-slate-600 dark:text-zinc-400">
              {isFamily
                ? "Browse, search, preview, rename, and download documents across your family."
                : "Your private files and documents shared with all family members."}
            </p>
          </div>

          <Link
            href={`/upload${viewSuffix}`}
            className={cn(
              buttonVariants({ size: "lg" }),
              "h-11 shrink-0 rounded-xl px-5 text-base font-semibold"
            )}
          >
            <Upload className="size-4" aria-hidden="true" />
            <span>Upload Document</span>
          </Link>
        </div>

        <DocumentBrowser
          documents={state.documents}
          viewerRole={state.profile.role}
          currentProfileId={state.profile.id}
          familyMembers={state.familyMembers}
          isPreviewMode={state.isPreviewMode}
          initialThumbnailUrls={state.initialThumbnailUrls}
          initialMemberFilter={validInitialMember}
          sectionTitle="Documents"
          uploadHref={`/upload${viewSuffix}`}
        />
      </div>
    </AppShell>
  );
}
