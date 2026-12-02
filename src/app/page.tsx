import Link from "next/link";
import { ArrowRight, Lock, Upload, User, Users } from "lucide-react";
import { AppShell } from "@/components/vault/app-shell";
import { DocumentBrowser } from "@/components/vault/document-browser";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getWorkspaceViewState } from "@/lib/workspace-state";

interface HomePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const resolvedSearchParams = await searchParams;
  const state = await getWorkspaceViewState(resolvedSearchParams);
  const isFamily = state.profile.role === "family";
  const viewQuery = state.isPreviewMode
    ? `view=${isFamily ? "family" : "individual"}`
    : "";
  const viewSuffix = viewQuery ? `?${viewQuery}` : "";
  const uploadHref = `/upload${viewSuffix}`;
  const documentsHref = `/documents${viewSuffix}`;

  const recentDocuments = state.documents.slice(0, 2);

  return (
    <AppShell
      profile={state.profile}
      familyName={state.family.name}
      isPreviewMode={state.isPreviewMode}
    >
      <div className="space-y-8">
        {/* Welcome & Prominent Upload CTA */}
        <section className="rounded-3xl border border-slate-200/90 bg-white p-6 sm:p-8 shadow-xs dark:border-[#2e2e2e] dark:bg-[#121212]">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-2">
              <p className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs sm:text-sm font-medium text-blue-700 dark:bg-blue-600/20 dark:text-blue-400">
                {isFamily ? (
                  <Users className="size-3.5" aria-hidden="true" />
                ) : (
                  <Lock className="size-3.5" aria-hidden="true" />
                )}
                <span>
                  {isFamily
                    ? `${state.family.name} · Shared Family Access`
                    : "Private Personal Vault"}
                </span>
              </p>
              <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
                {isFamily
                  ? `Welcome to ${state.family.name}`
                  : `Welcome back, ${state.profile.full_name}`}
              </h1>
              <p className="max-w-xl text-base text-slate-600 leading-relaxed dark:text-zinc-400">
                {isFamily
                  ? "Find, upload, and download important documents for every member of your family."
                  : "Your personal and family-shared documents are safely stored here, ready whenever you need them."}
              </p>
            </div>

            <Link
              href={uploadHref}
              className={cn(
                buttonVariants({ size: "lg" }),
                "h-12 sm:h-13 shrink-0 rounded-2xl px-6 text-base font-semibold shadow-xs"
              )}
            >
              <Upload className="size-5" aria-hidden="true" />
              <span>Upload Document</span>
            </Link>
          </div>
        </section>

        {/* Family Member Shortcuts (Common Account) or Personal Shortcut (Individual Account) */}
        <section aria-label="Profile shortcuts" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              {isFamily ? "Family Members" : "Your Account"}
            </h2>
            <Link
              href={documentsHref}
              className="inline-flex items-center gap-1 text-sm font-medium text-blue-700 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300"
            >
              <span>{isFamily ? "View all documents" : "Open My Documents"}</span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>

          {isFamily ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {state.familyMembers.map((member) => {
                const count = state.documents.filter(
                  (d) => d.owner_profile_id === member.id
                ).length;
                const memberDocsHref = `/documents?member=${encodeURIComponent(member.id)}${viewQuery ? `&${viewQuery}` : ""}`;

                return (
                  <Link
                    key={member.id}
                    href={memberDocsHref}
                    className="flex items-center gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs transition-all hover:border-blue-200 hover:bg-blue-50/40 dark:border-[#2e2e2e] dark:bg-[#121212] dark:hover:border-blue-500/60 dark:hover:bg-[#181818]"
                  >
                    <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700 font-semibold dark:bg-blue-600/20 dark:text-blue-400">
                      {member.full_name.slice(0, 1).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-base font-semibold text-slate-900 dark:text-white">
                        {member.full_name}
                      </p>
                      <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400">
                        {count} {count === 1 ? "file" : "files"}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          ) : (
            <Link
              href={`/profile${viewSuffix}`}
              className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs transition-all hover:border-blue-200 hover:bg-blue-50/30 dark:border-[#2e2e2e] dark:bg-[#121212] dark:hover:border-blue-500/60 dark:hover:bg-[#181818]"
            >
              <div className="flex items-center gap-3.5">
                <span className="inline-flex size-11 items-center justify-center rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-600/20 dark:text-blue-400">
                  <User className="size-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-base font-semibold text-slate-900 dark:text-white">
                    {state.profile.full_name}&apos;s Personal Locker
                  </p>
                  <p className="text-sm text-slate-600 dark:text-zinc-400">
                    {state.documents.length}{" "}
                    {state.documents.length === 1 ? "document" : "documents"} available
                  </p>
                </div>
              </div>
              <span className="text-sm font-medium text-blue-700 dark:text-blue-400">
                Profile →
              </span>
            </Link>
          )}
        </section>

        {/* Recent Documents Summary */}
        {recentDocuments.length > 0 && (
          <section aria-label="Recent documents" className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                Recently Added
              </h2>
              <Link
                href={documentsHref}
                className="text-sm font-medium text-blue-700 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300"
              >
                See all →
              </Link>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {recentDocuments.map((doc) => (
                <Link
                  key={doc.id}
                  href={documentsHref}
                  className="flex min-w-0 items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white px-4 py-3.5 shadow-xs hover:border-blue-200 transition-colors dark:border-[#2e2e2e] dark:bg-[#121212] dark:hover:border-blue-500/60"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-base font-medium text-slate-900 dark:text-white">
                      {doc.display_name}
                    </p>
                    <p className="truncate text-xs sm:text-sm text-slate-500 dark:text-zinc-400">
                      {doc.original_filename}
                      {doc.is_shared_with_family
                        ? " · All Family"
                        : isFamily
                          ? ` · ${doc.owner_name}`
                          : ""}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700 dark:bg-blue-600/20 dark:text-blue-400">
                    Open
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Search & Document Listing */}
        <DocumentBrowser
          documents={state.documents}
          viewerRole={state.profile.role}
          currentProfileId={state.profile.id}
          familyMembers={state.familyMembers}
          isPreviewMode={state.isPreviewMode}
          initialThumbnailUrls={state.initialThumbnailUrls}
          uploadHref={uploadHref}
        />
      </div>
    </AppShell>
  );
}
