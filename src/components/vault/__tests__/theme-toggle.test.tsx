import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockSetTheme = vi.fn();
let currentTheme = "light";

vi.mock("next-themes", () => ({
  useTheme: () => ({
    resolvedTheme: currentTheme,
    setTheme: mockSetTheme,
  }),
}));

import { ThemeToggle } from "@/components/vault/theme-toggle";

describe("ThemeToggle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    currentTheme = "light";
  });

  it("switches from light mode to dark mode when clicked", () => {
    render(<ThemeToggle />);

    const button = screen.getByRole("button", { name: /switch to dark mode/i });
    fireEvent.click(button);

    expect(mockSetTheme).toHaveBeenCalledWith("dark");
  });

  it("switches from dark mode to light mode when currently dark", () => {
    currentTheme = "dark";
    render(<ThemeToggle />);

    const button = screen.getByRole("button", { name: /switch to light mode/i });
    fireEvent.click(button);

    expect(mockSetTheme).toHaveBeenCalledWith("light");
  });
});
