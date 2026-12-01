import { z } from "zod";

export const loginCredentialsSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Please enter your email address.")
    .email("Please enter a valid email address."),
  password: z
    .string()
    .min(1, "Please enter your password.")
    .max(200, "Password is too long."),
  next: z.string().optional(),
});

/**
 * Sanitizes a post-login redirect path to prevent open-redirect attacks.
 * Only relative same-origin paths starting with a single "/" are permitted.
 */
export function sanitizeRedirectPath(
  rawPath: string | null | undefined
): string {
  if (!rawPath) return "/";
  const trimmed = rawPath.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\")
  ) {
    return "/";
  }
  return trimmed;
}
