import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/login-form";
import { BrandLogo } from "@/components/vault/brand-logo";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getAuthenticatedContext } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/env";
import { sanitizeRedirectPath } from "@/lib/validation/auth";

interface LoginPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const configured = isSupabaseConfigured();
  const resolvedSearchParams = await searchParams;
  const rawNext =
    typeof resolvedSearchParams.next === "string"
      ? resolvedSearchParams.next
      : "/";
  const safeNext = sanitizeRedirectPath(rawNext);

  if (configured) {
    const auth = await getAuthenticatedContext();
    if (auth.status === "authenticated") {
      redirect(safeNext);
    }
    if (auth.status === "missing_profile") {
      redirect("/setup?reason=profile-missing");
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center space-y-2">
          <BrandLogo size="lg" />
          <p className="text-base text-slate-600">
            Your Family&apos;s Documents, Always Within Reach.
          </p>
        </div>

        <Card className="rounded-3xl border-slate-200/90 bg-white p-2 shadow-sm">
          <CardHeader className="space-y-1 text-center">
            <CardTitle className="text-xl font-semibold text-slate-900">
              Sign in to FamilyVault
            </CardTitle>
            <p className="text-sm text-slate-600">
              Use your personal account or the shared family account.
            </p>
          </CardHeader>

          <CardContent>
            <LoginForm isConfigured={configured} nextPath={safeNext} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
