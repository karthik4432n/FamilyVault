import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";

export const metadata: Metadata = {
  title: "FamilyVault — Your Family's Documents, Always Within Reach",
  description:
    "A private, simple, and secure cloud locker for your family's important documents.",
  applicationName: "FamilyVault",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      {
        url: "/FamilyVault-logo-pack/favicon-32.png",
        sizes: "32x32",
        type: "image/png",
      },
      {
        url: "/FamilyVault-logo-pack/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        url: "/FamilyVault-logo-pack/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
    shortcut: "/FamilyVault-logo-pack/favicon-32.png",
    apple: [
      {
        url: "/FamilyVault-logo-pack/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
  appleWebApp: {
    capable: true,
    title: "FamilyVault",
    statusBarStyle: "black-translucent",
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  themeColor: "#242424",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <body className="min-h-full flex flex-col bg-background text-foreground font-sans">
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem
          disableTransitionOnChange
        >
          {children}
          <Toaster position="top-center" richColors closeButton />
        </ThemeProvider>
      </body>
    </html>
  );
}
