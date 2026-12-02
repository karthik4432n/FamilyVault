"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  FileText,
  Home,
  LogOut,
  Upload,
  User,
  Users,
} from "lucide-react";
import { BrandLogo } from "@/components/vault/brand-logo";
import { InstallAppTip } from "@/components/vault/install-app-tip";
import { ThemeToggle } from "@/components/vault/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ProfileRecord } from "@/types/database";

interface AppShellProps {
  profile: ProfileRecord;
  familyName: string;
  isPreviewMode: boolean;
  children: React.ReactNode;
}

export function AppShell({
  profile,
  familyName,
  isPreviewMode,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const isFamilyAccount = profile.role === "family";
  const viewSuffix = isPreviewMode
    ? `?view=${isFamilyAccount ? "family" : "individual"}`
    : "";

  const navItems = [
    {
      href: `/${viewSuffix}`,
      matchPath: "/",
      label: "Home",
      mobileLabel: "Home",
      icon: Home,
    },
    {
      href: `/documents${viewSuffix}`,
      matchPath: "/documents",
      label: isFamilyAccount ? "All Documents" : "My Documents",
      mobileLabel: isFamilyAccount ? "All Docs" : "My Docs",
      icon: FileText,
    },
    {
      href: `/upload${viewSuffix}`,
      matchPath: "/upload",
      label: "Upload",
      mobileLabel: "Upload",
      icon: Upload,
    },
    {
      href: `/profile${viewSuffix}`,
      matchPath: "/profile",
      label: "Profile",
      mobileLabel: "Profile",
      icon: User,
    },
  ];

  const isNavActive = (matchPath: string) => {
    if (matchPath === "/") {
      return pathname === "/";
    }
    return pathname.startsWith(matchPath);
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50/70 text-slate-900 dark:bg-[#242424] dark:text-white">
      {isPreviewMode && (
        <div className="bg-blue-50 border-b border-blue-100 px-4 py-2 text-xs sm:text-sm text-blue-900 dark:bg-[#1a1a1a] dark:border-[#333333] dark:text-zinc-200">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
            <p className="font-medium">
              Phase 2 UI Preview — Sample data shown until Supabase is connected.
            </p>
            <div className="flex items-center gap-1.5" role="group" aria-label="Preview account mode">
              <Link
                href={`${pathname}?view=individual`}
                className={cn(
                  "rounded-lg px-2.5 py-1 text-xs font-medium transition-colors",
                  !isFamilyAccount
                    ? "bg-blue-600 text-white shadow-xs"
                    : "bg-white text-slate-700 border border-blue-200 hover:bg-blue-100/60 dark:bg-black dark:text-white dark:border-[#3a3a3a] dark:hover:bg-[#181818]"
                )}
              >
                Individual View (Dad)
              </Link>
              <Link
                href={`${pathname}?view=family`}
                className={cn(
                  "rounded-lg px-2.5 py-1 text-xs font-medium transition-colors",
                  isFamilyAccount
                    ? "bg-blue-600 text-white shadow-xs"
                    : "bg-white text-slate-700 border border-blue-200 hover:bg-blue-100/60 dark:bg-black dark:text-white dark:border-[#3a3a3a] dark:hover:bg-[#181818]"
                )}
              >
                Common Family View
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Top Navigation Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur-xs dark:border-[#333333] dark:bg-[#242424]/95">
        <div className="mx-auto flex h-16 sm:h-[72px] max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link
            href={`/${viewSuffix}`}
            className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <BrandLogo size="md" />
          </Link>

          {/* Desktop 4-item navigation */}
          <nav
            aria-label="Main navigation"
            className="hidden md:flex items-center gap-1 lg:gap-1.5"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = isNavActive(item.matchPath);
              return (
                <Link
                  key={item.matchPath}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "inline-flex items-center gap-2 rounded-xl px-3 py-2 lg:px-4 lg:py-2.5 text-sm font-medium whitespace-nowrap transition-colors",
                    active
                      ? "bg-blue-50 text-blue-700 dark:bg-blue-600/20 dark:text-blue-400"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-300 dark:hover:bg-[#181818] dark:hover:text-white"
                  )}
                >
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Account Pill + Theme Toggle + Sign Out */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <Link
              href={`/profile${viewSuffix}`}
              className="hidden lg:inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 transition-colors dark:border-[#3a3a3a] dark:bg-[#121212] dark:text-white dark:hover:bg-[#1c1c1c]"
              title={`${profile.full_name} — ${familyName}`}
            >
              {isFamilyAccount ? (
                <Users className="size-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              ) : (
                <User className="size-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              )}
              <span>{profile.full_name}</span>
              <Badge
                variant="secondary"
                className="bg-blue-100/80 text-blue-800 text-[11px] font-medium dark:bg-blue-600/20 dark:text-blue-300"
              >
                {isFamilyAccount ? "Shared" : "Private"}
              </Badge>
            </Link>

            <Link
              href={`/upload${viewSuffix}`}
              className={cn(
                buttonVariants({ size: "default" }),
                "hidden sm:inline-flex md:hidden h-10 rounded-xl px-4 text-sm font-medium"
              )}
            >
              <Upload className="size-4" aria-hidden="true" />
              <span>Upload</span>
            </Link>

            <ThemeToggle />

            {!isPreviewMode && (
              <form action="/api/auth/logout" method="post">
                <Button
                  type="submit"
                  variant="ghost"
                  size="default"
                  className="h-10 rounded-xl px-3 text-slate-600 hover:text-slate-900 dark:text-zinc-300 dark:hover:bg-[#181818] dark:hover:text-white"
                  aria-label="Sign out"
                >
                  <LogOut className="size-4" aria-hidden="true" />
                  <span className="hidden lg:inline">Sign Out</span>
                </Button>
              </form>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 pb-28 sm:px-6 sm:py-8 md:pb-12">
        <InstallAppTip />
        {children}
      </main>

      {/* Mobile Bottom 4-item Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-xs dark:border-[#333333] dark:bg-[#242424]/95"
      >
        <div className="mx-auto grid max-w-lg grid-cols-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isNavActive(item.matchPath);
            return (
              <Link
                key={item.matchPath}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-[64px] flex-col items-center justify-center gap-1 px-2 py-2 text-xs font-medium transition-colors",
                  active
                    ? "text-blue-600 dark:text-blue-400"
                    : "text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white"
                )}
              >
                <span
                  className={cn(
                    "inline-flex items-center justify-center rounded-full px-3 py-1 transition-colors",
                    active ? "bg-blue-50 dark:bg-blue-600/20" : "bg-transparent"
                  )}
                >
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <span className="truncate">{item.mobileLabel}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
