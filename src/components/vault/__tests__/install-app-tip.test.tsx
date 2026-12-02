import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InstallAppTip } from "@/components/vault/install-app-tip";

describe("InstallAppTip", () => {
  const originalMatchMedia = window.matchMedia;
  const originalUserAgent = navigator.userAgent;

  beforeEach(() => {
    window.localStorage.clear();
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation(() => ({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      value:
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36",
    });
  });

  afterEach(() => {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: originalMatchMedia,
    });
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      value: originalUserAgent,
    });
    vi.restoreAllMocks();
  });

  it("shows dismissible tip on mobile and stores dismissal in localStorage", async () => {
    render(<InstallAppTip />);

    await act(async () => {
      await new Promise((r) => setTimeout(r, 25));
    });

    expect(screen.getByText("Install FamilyVault")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /dismiss install tip/i }));
    expect(screen.queryByText("Install FamilyVault")).not.toBeInTheDocument();
    expect(
      window.localStorage.getItem("familyvault_install_tip_dismissed_v1")
    ).toBe("true");
  });

  it("exposes Install action when beforeinstallprompt fires", async () => {
    render(<InstallAppTip />);

    const promptSpy = vi.fn().mockResolvedValue(undefined);
    const fakeEvent = Object.assign(new Event("beforeinstallprompt"), {
      prompt: promptSpy,
      userChoice: Promise.resolve({ outcome: "accepted" as const }),
    });

    act(() => {
      window.dispatchEvent(fakeEvent);
    });

    const installBtn = screen.getByRole("button", { name: /^install$/i });
    fireEvent.click(installBtn);

    await waitFor(() => {
      expect(promptSpy).toHaveBeenCalledTimes(1);
      expect(screen.queryByText("Install FamilyVault")).not.toBeInTheDocument();
    });
  });
});
