import type { Metadata } from "next";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";

export const metadata: Metadata = {
  title: "FamilyVault — Your Family's Documents, Always Within Reach",
  description:
    "A private, simple, and secure cloud locker for your family's important documents.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-background text-foreground font-sans">
        {children}
        <Toaster position="top-center" theme="light" richColors closeButton />
      </body>
    </html>
  );
}
