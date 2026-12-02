import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AppShell } from "@/components/vault/app-shell";
import { UploadForm } from "@/components/vault/upload-form";
import { getWorkspaceViewState } from "@/lib/workspace-state";

interface UploadPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function UploadPage({ searchParams }: UploadPageProps) {
  const resolvedSearchParams = await searchParams;
  const state = await getWorkspaceViewState(resolvedSearchParams, {
    includeDocuments: false,
    includeThumbnails: false,
  });
  const isFamily = state.profile.role === "family";
  const viewSuffix = state.isPreviewMode
    ? `?view=${isFamily ? "family" : "individual"}`
    : "";
  const backHref = `/documents${viewSuffix}`;

  return (
    <AppShell
      profile={state.profile}
      familyName={state.family.name}
      isPreviewMode={state.isPreviewMode}
    >
      <div className="mx-auto max-w-2xl space-y-5">
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>Back to {isFamily ? "All Documents" : "My Documents"}</span>
        </Link>

        <UploadForm
          profile={state.profile}
          familyMembers={state.familyMembers}
          isPreviewMode={state.isPreviewMode}
          backHref={backHref}
        />
      </div>
    </AppShell>
  );
}
