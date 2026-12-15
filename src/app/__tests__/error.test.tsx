import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AppError from "@/app/error";

describe("AppError boundary", () => {
  it("shows safe retryable message without leaking raw error details and invokes retry", () => {
    const retry = vi.fn();
    const reset = vi.fn();
    const rawError = new Error(
      "postgresql://postgres:secret@db.supabase.co:5432 failure"
    );

    render(<AppError error={rawError} retry={retry} reset={reset} />);

    expect(
      screen.getByText(
        "Couldn't load FamilyVault. Please check your connection and try again."
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/secret/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/postgres/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(reset).not.toHaveBeenCalled();
  });
});
