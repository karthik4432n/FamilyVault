import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockReplace = vi.fn();
const mockRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: mockReplace,
    refresh: mockRefresh,
  }),
}));

import { LoginForm } from "@/components/auth/login-form";

describe("LoginForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("disables inputs and shows configuration notice when Supabase is not configured", () => {
    render(<LoginForm isConfigured={false} />);
    expect(
      screen.getByText(/supabase configuration required/i)
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Email Address")).toBeDisabled();
    expect(screen.getByRole("button", { name: /sign in/i })).toBeDisabled();
  });

  it("validates email/password before sending request and toggles password visibility", () => {
    render(<LoginForm isConfigured={true} />);

    const passwordInput = screen.getByLabelText("Password");
    expect(passwordInput).toHaveAttribute("type", "password");

    fireEvent.click(screen.getByRole("button", { name: /show password/i }));
    expect(passwordInput).toHaveAttribute("type", "text");

    fireEvent.click(screen.getByRole("button", { name: /sign in/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      /please enter your email address/i
    );
  });

  it("shows server error on invalid login and navigates on valid login", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        json: async () => ({
          error: "Invalid email or password. Please check and try again.",
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          ok: true,
          redirectTo: "/documents",
        }),
      });
    vi.stubGlobal("fetch", fetchMock);

    render(<LoginForm isConfigured={true} nextPath="/documents" />);

    fireEvent.change(screen.getByLabelText("Email Address"), {
      target: { value: "dad@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "wrong" },
    });
    fireEvent.click(screen.getByRole("button", { name: /sign in/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /invalid email or password/i
    );

    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "correct-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/documents");
      expect(mockRefresh).toHaveBeenCalled();
    });
  });
});
