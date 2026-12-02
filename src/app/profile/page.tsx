import Link from "next/link";
import { Check, Info, LogOut, Shield, User, Users, X } from "lucide-react";
import { AppShell } from "@/components/vault/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { getWorkspaceViewState } from "@/lib/workspace-state";

interface ProfilePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function ProfilePage({ searchParams }: ProfilePageProps) {
  const resolvedSearchParams = await searchParams;
  const state = await getWorkspaceViewState(resolvedSearchParams, {
    includeDocuments: false,
    includeMembers: false,
    includeThumbnails: false,
  });
  const isFamily = state.profile.role === "family";
  const viewSuffix = state.isPreviewMode
    ? `?view=${isFamily ? "family" : "individual"}`
    : "";

  const permissions = isFamily
    ? [
        { allowed: true, label: "View all family documents" },
        {
          allowed: true,
          label: "Upload documents for any member or all family members",
        },
        { allowed: true, label: "Download original files" },
        { allowed: true, label: "Rename any family document" },
        {
          allowed: false,
          label: "Delete documents (protected for family safety)",
        },
      ]
    : [
        {
          allowed: true,
          label: "Upload private documents or share them with all family members",
        },
        {
          allowed: true,
          label: "View your private documents and family-shared documents",
        },
        { allowed: true, label: "Download original files" },
        { allowed: true, label: "Rename your own documents" },
        { allowed: true, label: "Delete your own documents" },
      ];

  return (
    <AppShell
      profile={state.profile}
      familyName={state.family.name}
      isPreviewMode={state.isPreviewMode}
    >
      <div className="mx-auto max-w-2xl space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Account Profile
          </h1>
          <p className="mt-1 text-base text-slate-600 dark:text-zinc-400">
            Simple overview of your FamilyVault account and permissions.
          </p>
        </div>

        <Card className="rounded-2xl border-slate-200/90 bg-white shadow-xs dark:border-[#2e2e2e] dark:bg-[#121212]">
          <CardHeader className="flex flex-row items-center gap-4 pb-2">
            <span className="inline-flex size-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-700 dark:bg-blue-600/20 dark:text-blue-400">
              {isFamily ? (
                <Users className="size-7" aria-hidden="true" />
              ) : (
                <User className="size-7" aria-hidden="true" />
              )}
            </span>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-xl font-semibold text-slate-900 dark:text-white">
                  {state.profile.full_name}
                </CardTitle>
                <Badge className="bg-blue-100 text-blue-800 hover:bg-blue-100 dark:bg-blue-600/20 dark:text-blue-300">
                  {isFamily ? "Common Family Account" : "Individual Account"}
                </Badge>
              </div>
              <p className="text-sm text-slate-600 dark:text-zinc-400">
                {state.family.name}
              </p>
            </div>
          </CardHeader>

          <CardContent className="space-y-5 pt-4">
            <div className="space-y-3">
              <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
                <Shield className="size-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <span>What this account can do</span>
              </h2>
              <ul className="space-y-2.5">
                {permissions.map((perm) => (
                  <li
                    key={perm.label}
                    className="flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50/70 px-4 py-3 text-sm sm:text-base text-slate-800 dark:border-[#2a2a2a] dark:bg-[#181818] dark:text-zinc-200"
                  >
                    {perm.allowed ? (
                      <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                        <Check className="size-3.5" aria-hidden="true" />
                      </span>
                    ) : (
                      <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-slate-200 text-slate-600 dark:bg-[#2a2a2a] dark:text-zinc-400">
                        <X className="size-3.5" aria-hidden="true" />
                      </span>
                    )}
                    <span>{perm.label}</span>
                  </li>
                ))}
              </ul>
            </div>

            {state.isPreviewMode && (
              <div className="flex items-start gap-3 rounded-xl border border-blue-100 bg-blue-50/60 p-4 text-sm text-blue-900 dark:border-blue-500/30 dark:bg-[#1a1a1a] dark:text-zinc-300">
                <Info className="mt-0.5 size-4 shrink-0 text-blue-600 dark:text-blue-400" />
                <p>
                  Supabase authentication is not connected yet. Sign-in and live
                  account sessions will be enabled once configured.
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <Link
                href={`/documents${viewSuffix}`}
                className={cn(
                  buttonVariants({ variant: "outline", size: "lg" }),
                  "h-11 rounded-xl px-5 text-base font-medium"
                )}
              >
                {isFamily ? "Go to All Documents" : "Go to My Documents"}
              </Link>
              {state.isPreviewMode ? (
                <Link
                  href="/login"
                  className={cn(
                    buttonVariants({ variant: "secondary", size: "lg" }),
                    "h-11 rounded-xl px-5 text-base font-medium"
                  )}
                >
                  View Sign-In Screen
                </Link>
              ) : (
                <form action="/api/auth/logout" method="post">
                  <Button
                    type="submit"
                    variant="secondary"
                    size="lg"
                    className="h-11 rounded-xl px-5 text-base font-medium"
                  >
                    <LogOut className="size-4" aria-hidden="true" />
                    <span>Sign Out</span>
                  </Button>
                </form>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
