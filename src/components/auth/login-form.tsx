"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertCircle, Eye, EyeOff, Info, Loader2, Lock } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  loginCredentialsSchema,
  sanitizeRedirectPath,
} from "@/lib/validation/auth";

interface LoginFormProps {
  isConfigured: boolean;
  nextPath?: string;
}

export function LoginForm({ isConfigured, nextPath = "/" }: LoginFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const safeNext = sanitizeRedirectPath(nextPath);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isConfigured || isSubmitting) return;

    const parsed = loginCredentialsSchema.safeParse({
      email,
      password,
      next: safeNext,
    });

    if (!parsed.success) {
      setErrorMessage(
        parsed.error.issues[0]?.message ??
          "Please enter your email and password."
      );
      return;
    }

    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        redirectTo?: string;
      };

      if (!response.ok) {
        setErrorMessage(
          payload.error ?? "Unable to sign in. Please try again."
        );
        setIsSubmitting(false);
        return;
      }

      router.replace(sanitizeRedirectPath(payload.redirectTo ?? safeNext));
      router.refresh();
    } catch {
      setErrorMessage(
        "Internet connection unavailable. Please check your connection and try again."
      );
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {!isConfigured && (
        <div className="flex items-start gap-3 rounded-2xl border border-blue-100 bg-blue-50/70 p-4 text-sm text-blue-900 dark:border-blue-500/30 dark:bg-[#1a1a1a] dark:text-zinc-200">
          <Info className="mt-0.5 size-4 shrink-0 text-blue-600 dark:text-blue-400" />
          <div className="space-y-1">
            <p className="font-medium text-blue-950 dark:text-white">Supabase configuration required</p>
            <p className="text-blue-800/90 dark:text-zinc-400">
              Add your Supabase credentials in{" "}
              <code className="rounded bg-white px-1 py-0.5 text-xs dark:bg-black dark:text-zinc-200">
                .env.local
              </code>{" "}
              (see{" "}
              <code className="rounded bg-white px-1 py-0.5 text-xs dark:bg-black dark:text-zinc-200">
                .env.local.example
              </code>
              ) to activate sign-in.
            </p>
          </div>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/60 dark:text-red-200"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0 text-red-600 dark:text-red-400" />
          <span>{errorMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="space-y-2">
          <Label htmlFor="login-email" className="text-base font-medium">
            Email Address
          </Label>
          <Input
            id="login-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
            disabled={!isConfigured || isSubmitting}
            className="h-12 rounded-xl text-base"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="login-password" className="text-base font-medium">
            Password
          </Label>
          <div className="relative">
            <Input
              id="login-password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              disabled={!isConfigured || isSubmitting}
              className="h-12 rounded-xl pr-12 text-base"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              disabled={!isConfigured || isSubmitting}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute top-1/2 right-2 -translate-y-1/2 rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50 dark:text-zinc-400 dark:hover:bg-[#1c1c1c] dark:hover:text-white"
            >
              {showPassword ? (
                <EyeOff className="size-4" aria-hidden="true" />
              ) : (
                <Eye className="size-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        <Button
          type="submit"
          size="lg"
          disabled={!isConfigured || isSubmitting}
          className="h-12 w-full rounded-xl text-base font-semibold"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              <span>Signing in...</span>
            </>
          ) : (
            <>
              <Lock className="size-4" aria-hidden="true" />
              <span>Sign In</span>
            </>
          )}
        </Button>
      </form>

      {!isConfigured && (
        <Link
          href="/"
          className={cn(
            buttonVariants({ variant: "outline", size: "lg" }),
            "h-11 w-full rounded-xl text-base font-medium"
          )}
        >
          Return to UI Preview
        </Link>
      )}
    </div>
  );
}
