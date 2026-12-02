"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Share, Smartphone, X } from "lucide-react";
import { Button } from "@/components/ui/button";

const DISMISS_STORAGE_KEY = "familyvault_install_tip_dismissed_v1";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type TipPlatform = "prompt" | "ios" | "android" | null;

function isStandaloneMode(): boolean {
  if (typeof window === "undefined") {
    return false;
  }

  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia?.("(display-mode: standalone)")?.matches === true ||
    nav.standalone === true
  );
}

export function InstallAppTip() {
  const [platform, setPlatform] = useState<TipPlatform>(null);
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const resolvedOrHiddenRef = useRef(false);

  useEffect(() => {
    try {
      if (
        isStandaloneMode() ||
        window.localStorage.getItem(DISMISS_STORAGE_KEY) === "true"
      ) {
        resolvedOrHiddenRef.current = true;
        return;
      }
    } catch {
      return;
    }

    const ua = window.navigator.userAgent ?? "";
    const isIosDevice =
      /iPad|iPhone|iPod/i.test(ua) ||
      (window.navigator.platform === "MacIntel" &&
        window.navigator.maxTouchPoints > 1);
    const isAndroidDevice = /Android/i.test(ua);

    const frameId = window.requestAnimationFrame(() => {
      if (resolvedOrHiddenRef.current) {
        return;
      }
      setPlatform((current) => {
        if (current) return current;
        if (isIosDevice) return "ios";
        if (isAndroidDevice) return "android";
        return null;
      });
    });

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      if (resolvedOrHiddenRef.current) {
        return;
      }
      window.cancelAnimationFrame(frameId);
      setDeferredPrompt(event as BeforeInstallPromptEvent);
      setPlatform("prompt");
    };

    const handleAppInstalled = () => {
      resolvedOrHiddenRef.current = true;
      window.cancelAnimationFrame(frameId);
      setPlatform(null);
      setDeferredPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.cancelAnimationFrame(frameId);
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt
      );
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  if (!platform) {
    return null;
  }

  const handleDismiss = () => {
    resolvedOrHiddenRef.current = true;
    try {
      window.localStorage.setItem(DISMISS_STORAGE_KEY, "true");
    } catch {
      // Ignore storage errors
    }
    setPlatform(null);
  };

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        resolvedOrHiddenRef.current = true;
        try {
          window.localStorage.setItem(DISMISS_STORAGE_KEY, "true");
        } catch {
          // Ignore storage errors
        }
        setPlatform(null);
      }
    } catch {
      // Ignore user cancellation
    } finally {
      setDeferredPrompt(null);
    }
  };

  return (
    <aside
      aria-label="Install FamilyVault app tip"
      className="md:hidden mb-4 flex items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white px-3.5 py-2.5 shadow-xs dark:border-[#2e2e2e] dark:bg-[#121212]"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-600/20 dark:text-blue-400">
          <Smartphone className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-900 dark:text-white">
            Install FamilyVault
          </p>
          <p className="text-xs text-slate-600 dark:text-zinc-400">
            {platform === "ios" ? (
              <span className="inline-flex items-center gap-1">
                Tap <Share className="inline size-3" aria-hidden="true" /> Share
                then Add to Home Screen.
              </span>
            ) : platform === "prompt" ? (
              "Add to your home screen for quick access."
            ) : (
              "Open browser menu and tap Install app."
            )}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {platform === "prompt" && deferredPrompt && (
          <Button
            type="button"
            size="sm"
            onClick={() => void handleInstallClick()}
            className="h-8 rounded-xl px-3 text-xs font-semibold"
          >
            <Download className="size-3.5" aria-hidden="true" />
            <span>Install</span>
          </Button>
        )}
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss install tip"
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-zinc-400 dark:hover:bg-[#1f1f1f] dark:hover:text-white"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}
