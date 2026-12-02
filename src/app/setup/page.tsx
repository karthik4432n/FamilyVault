import Link from "next/link";
import { AlertTriangle, LogOut } from "lucide-react";
import { BrandLogo } from "@/components/vault/brand-logo";
import { ThemeToggle } from "@/components/vault/theme-toggle";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { isSupabaseConfigured } from "@/lib/env";
import { cn } from "@/lib/utils";

interface SetupPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function SetupPage({ searchParams }: SetupPageProps) {
  const resolved = await searchParams;
  const reason =
    typeof resolved.reason === "string" ? resolved.reason : "configuration";
  const configured = isSupabaseConfigured();
  const isMissingProfile = reason === "profile-missing";

  return (
    <div className="relative min-h-screen flex flex-col items-center justify-center bg-slate-50 px-4 py-10 dark:bg-slate-950">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>

      <div className="w-full max-w-lg space-y-6">
        <div className="flex justify-center">
          <BrandLogo size="lg" />
        </div>

        <Card className="rounded-3xl border-slate-200/90 bg-white p-2 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <CardHeader className="space-y-2 text-center">
            <div className="mx-auto inline-flex size-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-400">
              <AlertTriangle className="size-6" aria-hidden="true" />
            </div>
            <CardTitle className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              {isMissingProfile
                ? "Family Profile Setup Needed"
                : "Supabase Setup Required"}
            </CardTitle>
          </CardHeader>

          <CardContent className="space-y-5 text-sm sm:text-base text-slate-600 dark:text-slate-400">
            {isMissingProfile ? (
              <p className="leading-relaxed">
                You are signed in, but your account has not been linked to a
                family member profile in{" "}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                  public.profiles
                </code>{" "}
                yet. Please run{" "}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                  supabase/seed.example.sql
                </code>{" "}
                with your user ID in the Supabase SQL Editor.
              </p>
            ) : (
              <p className="leading-relaxed">
                Copy{" "}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                  .env.local.example
                </code>{" "}
                to{" "}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                  .env.local
                </code>{" "}
                and fill in your Supabase URL, anon key, and service role key.
              </p>
            )}

            <div className="flex flex-col gap-3 sm:flex-row sm:justify-between">
              <Link
                href="/"
                className={cn(
                  buttonVariants({ variant: "outline", size: "lg" }),
                  "h-11 rounded-xl px-5 text-base font-medium"
                )}
              >
                Back to Home
              </Link>

              {configured && (
                <form action="/api/auth/logout" method="post">
                  <Button
                    type="submit"
                    size="lg"
                    className="h-11 w-full sm:w-auto rounded-xl px-5 text-base font-semibold"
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
    </div>
  );
}
