import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockPush = vi.fn();
const mockRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    refresh: mockRefresh,
  }),
}));

import { UploadForm } from "@/components/vault/upload-form";
import { getPreviewWorkspaceState } from "@/lib/preview-data";

describe("UploadForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("shows private and all-family visibility options for individual accounts without a member dropdown", () => {
    const state = getPreviewWorkspaceState("individual");

    render(
      <UploadForm
        profile={state.profile}
        familyMembers={state.familyMembers}
        isPreviewMode={true}
        backHref="/documents"
      />
    );

    expect(screen.getByText("Only Me (Private)")).toBeInTheDocument();
    expect(screen.getByText("All Family Members")).toBeInTheDocument();
    expect(
      screen.queryByText(/who does this document belong to\?/i)
    ).not.toBeInTheDocument();
  });

  it("shows family member selector for common family account", () => {
    const state = getPreviewWorkspaceState("family");

    render(
      <UploadForm
        profile={state.profile}
        familyMembers={state.familyMembers}
        isPreviewMode={true}
        backHref="/documents"
      />
    );

    expect(
      screen.getByText(/who does this document belong to\?/i)
    ).toBeInTheDocument();
  });

  it("rejects unsupported file formats immediately in the UI", () => {
    const state = getPreviewWorkspaceState("individual");
    const { container } = render(
      <UploadForm
        profile={state.profile}
        familyMembers={state.familyMembers}
        isPreviewMode={false}
        backHref="/documents"
      />
    );

    const fileInput = container.querySelector(
      "#document-file-input"
    ) as HTMLInputElement;

    const badFile = new File(["hello"], "notes.txt", { type: "text/plain" });
    fireEvent.change(fileInput, { target: { files: [badFile] } });

    expect(screen.getByRole("alert")).toHaveTextContent(
      /unsupported file format/i
    );
  });

  it("submits multipart upload, prevents duplicate submissions, and redirects on success", async () => {
    const state = getPreviewWorkspaceState("individual");
    let sendCount = 0;
    let triggerLoad: (() => void) | null = null;

    class MockXMLHttpRequest {
      upload = {
        onprogress: null as ((ev: ProgressEvent) => void) | null,
      };
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onabort: (() => void) | null = null;
      status = 201;
      responseText = JSON.stringify({
        document: {
          id: "doc-1",
          display_name: "passport.pdf",
        },
      });
      open = vi.fn();
      send = vi.fn((body: FormData) => {
        sendCount += 1;
        // Individual account must never send ownerProfileId from frontend
        expect(body.get("ownerProfileId")).toBeNull();
        expect(body.get("file")).toBeTruthy();

        this.upload.onprogress?.({
          lengthComputable: true,
          loaded: 50,
          total: 100,
        } as ProgressEvent);

        triggerLoad = () => this.onload?.();
      });
    }

    vi.stubGlobal("XMLHttpRequest", MockXMLHttpRequest);

    const { container } = render(
      <UploadForm
        profile={state.profile}
        familyMembers={state.familyMembers}
        isPreviewMode={false}
        backHref="/documents"
      />
    );

    const fileInput = container.querySelector(
      "#document-file-input"
    ) as HTMLInputElement;
    const validFile = new File([new Uint8Array([1, 2, 3])], "passport.pdf", {
      type: "application/pdf",
    });
    fireEvent.change(fileInput, { target: { files: [validFile] } });

    const submitButton = screen.getByRole("button", { name: /save document/i });
    fireEvent.click(submitButton);
    fireEvent.click(submitButton); // Second click while uploading must be ignored

    expect(sendCount).toBe(1);
    expect(screen.getByRole("progressbar")).toBeInTheDocument();

    triggerLoad!();

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith("/documents");
      expect(mockRefresh).toHaveBeenCalled();
    });
  });

  it("displays a clear error message when upload fails on the server", async () => {
    const state = getPreviewWorkspaceState("family");

    class MockErrorXHR {
      upload = { onprogress: null };
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onabort: (() => void) | null = null;
      status = 502;
      responseText = JSON.stringify({
        error: "Unable to upload. Please try again.",
      });
      open = vi.fn();
      send = vi.fn(() => {
        this.onload?.();
      });
    }

    vi.stubGlobal("XMLHttpRequest", MockErrorXHR);

    const { container } = render(
      <UploadForm
        profile={state.profile}
        familyMembers={state.familyMembers}
        isPreviewMode={false}
        backHref="/documents"
      />
    );

    const fileInput = container.querySelector(
      "#document-file-input"
    ) as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: {
        files: [
          new File([new Uint8Array([1, 2])], "scan.jpg", {
            type: "image/jpeg",
          }),
        ],
      },
    });

    fireEvent.click(screen.getByRole("button", { name: /save document/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /unable to upload\. please try again\./i
    );
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("sends shareWithFamily=true when individual selects All Family Members", async () => {
    const state = getPreviewWorkspaceState("individual");
    let capturedBody: FormData | null = null;

    class MockSharedXHR {
      upload = { onprogress: null };
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onabort: (() => void) | null = null;
      status = 201;
      responseText = JSON.stringify({
        document: {
          id: "doc-shared",
          display_name: "family-policy.pdf",
        },
      });
      open = vi.fn();
      send = vi.fn((body: FormData) => {
        capturedBody = body;
        this.onload?.();
      });
    }

    vi.stubGlobal("XMLHttpRequest", MockSharedXHR);

    const { container } = render(
      <UploadForm
        profile={state.profile}
        familyMembers={state.familyMembers}
        isPreviewMode={false}
        backHref="/documents"
      />
    );

    const fileInput = container.querySelector(
      "#document-file-input"
    ) as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: {
        files: [
          new File([new Uint8Array([1, 2, 3])], "family-policy.pdf", {
            type: "application/pdf",
          }),
        ],
      },
    });

    fireEvent.click(
      screen.getByRole("radio", { name: /all family members/i })
    );
    fireEvent.click(screen.getByRole("button", { name: /save document/i }));

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith("/documents");
    });

    expect(capturedBody).not.toBeNull();
    expect(capturedBody!.get("shareWithFamily")).toBe("true");
    expect(capturedBody!.get("ownerProfileId")).toBeNull();
  });
});
