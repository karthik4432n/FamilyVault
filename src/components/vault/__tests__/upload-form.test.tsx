import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockPush = vi.fn();
const mockRefresh = vi.fn();
const mockUploadToSignedUrl = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    refresh: mockRefresh,
  }),
}));

vi.mock("@/lib/supabase/client", () => ({
  createSupabaseBrowserClient: () => ({
    storage: {
      from: () => ({
        uploadToSignedUrl: mockUploadToSignedUrl,
      }),
    },
  }),
}));

import { UploadForm } from "@/components/vault/upload-form";
import { MAX_FILE_SIZE_BYTES } from "@/lib/constants";
import { getPreviewWorkspaceState } from "@/lib/preview-data";

const VALID_PDF_HEADER = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
const VALID_JPG_HEADER = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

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

  it("rejects unsupported formats and files over 25 MB immediately in the UI", () => {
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

    const hugeFile = {
      name: "too-big.jpg",
      type: "image/jpeg",
      size: MAX_FILE_SIZE_BYTES + 1,
    } as File;
    Object.defineProperty(fileInput, "files", {
      configurable: true,
      value: [hugeFile],
    });
    fireEvent.change(fileInput);
    expect(screen.getByRole("alert")).toHaveTextContent(
      /maximum allowed size is 25 mb/i
    );
  });

  it("uploads a 5.26 MB JPG directly via signed upload URL without sending bytes through Next.js API", async () => {
    const state = getPreviewWorkspaceState("individual");
    const jpgBytes = new Uint8Array(5_515_510);
    jpgBytes.set(VALID_JPG_HEADER, 0);
    const largeJpg = new File([jpgBytes], "family-trip.jpg", {
      type: "image/jpeg",
    });

    let resolveUpload!: (val: { data: { path: string }; error: null }) => void;
    mockUploadToSignedUrl.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveUpload = resolve;
        })
    );

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          documentId: "dddddddd-dddd-4ddd-8ddd-ddddddddddd1",
          storagePath: "fam/dad/doc1/family-trip.jpg",
          token: "signed-upload-token",
          signedUrl: "https://project.supabase.co/storage/v1/object/upload/sign/doc",
          ownerProfileId: state.profile.id,
          ownerName: "Dad",
          isSharedWithFamily: false,
          originalFilename: "family-trip.jpg",
          displayName: "family-trip.jpg",
          mimeType: "image/jpeg",
          fileSize: largeJpg.size,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          document: {
            id: "dddddddd-dddd-4ddd-8ddd-ddddddddddd1",
            display_name: "family-trip.jpg",
            file_size: largeJpg.size,
          },
        }),
      });

    vi.stubGlobal("fetch", fetchMock);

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
    fireEvent.change(fileInput, { target: { files: [largeJpg] } });

    const submitButton = screen.getByRole("button", { name: /save document/i });
    fireEvent.click(submitButton);
    fireEvent.click(submitButton); // Duplicate click must be ignored

    await waitFor(() => {
      expect(mockUploadToSignedUrl).toHaveBeenCalledTimes(1);
    });

    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/documents/upload-url",
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
      })
    );
    const prepareBody = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(prepareBody.ownerProfileId).toBeUndefined();
    expect(prepareBody.fileSize).toBe(5_515_510);

    expect(mockUploadToSignedUrl).toHaveBeenCalledWith(
      "fam/dad/doc1/family-trip.jpg",
      "signed-upload-token",
      expect.any(File),
      { contentType: "image/jpeg" }
    );
    const passedFile = mockUploadToSignedUrl.mock.calls[0][2] as File;
    expect(passedFile.name).toBe(largeJpg.name);
    expect(passedFile.size).toBe(largeJpg.size);
    expect(passedFile.type).toBe("image/jpeg");
    expect(passedFile.lastModified).toBe(largeJpg.lastModified);

    resolveUpload({ data: { path: "fam/dad/doc1/family-trip.jpg" }, error: null });

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith("/documents");
      expect(mockRefresh).toHaveBeenCalled();
    });

    // Finalize call only sends JSON metadata, never FormData/file bytes
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/documents",
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
      })
    );
  });

  it("cleans up orphan object and displays error when finalize fails after storage upload", async () => {
    const state = getPreviewWorkspaceState("family");
    mockUploadToSignedUrl.mockResolvedValue({
      data: { path: "fam/mom/doc2/scan.jpg" },
      error: null,
    });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          documentId: "dddddddd-dddd-4ddd-8ddd-ddddddddddd2",
          storagePath: "fam/mom/doc2/scan.jpg",
          token: "tok-2",
          signedUrl: "https://project.supabase.co/upload",
          ownerProfileId: state.profile.id,
          ownerName: "All Family",
          isSharedWithFamily: true,
          originalFilename: "scan.jpg",
          displayName: "scan.jpg",
          mimeType: "image/jpeg",
          fileSize: VALID_JPG_HEADER.byteLength,
        }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => ({
          error: "Unable to upload. Please try again.",
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ok: true }),
      });

    vi.stubGlobal("fetch", fetchMock);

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
          new File([VALID_JPG_HEADER], "scan.jpg", {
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
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      "/api/documents/upload-url",
      expect.objectContaining({ method: "DELETE" })
    );
  });

  it("sends shareWithFamily=true when individual selects All Family Members for a small PDF", async () => {
    const state = getPreviewWorkspaceState("individual");
    mockUploadToSignedUrl.mockResolvedValue({
      data: { path: "fam/dad/doc3/family-policy.pdf" },
      error: null,
    });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          documentId: "dddddddd-dddd-4ddd-8ddd-ddddddddddd3",
          storagePath: "fam/dad/doc3/family-policy.pdf",
          token: "tok-3",
          signedUrl: "https://project.supabase.co/upload",
          ownerProfileId: state.profile.id,
          ownerName: "Dad",
          isSharedWithFamily: true,
          originalFilename: "family-policy.pdf",
          displayName: "family-policy.pdf",
          mimeType: "application/pdf",
          fileSize: VALID_PDF_HEADER.byteLength,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          document: {
            id: "dddddddd-dddd-4ddd-8ddd-ddddddddddd3",
            display_name: "family-policy.pdf",
          },
        }),
      });

    vi.stubGlobal("fetch", fetchMock);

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
          new File([VALID_PDF_HEADER], "family-policy.pdf", {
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

    const prepBody = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(prepBody.shareWithFamily).toBe(true);
    expect(prepBody.ownerProfileId).toBeUndefined();

    const finBody = JSON.parse(fetchMock.mock.calls[1][1].body as string);
    expect(finBody.shareWithFamily).toBe(true);
    expect(finBody.ownerProfileId).toBeUndefined();
  });

  it("wraps mobile uploads with canonical mimeType while preserving exact file bytes", async () => {
    const state = getPreviewWorkspaceState("individual");
    const zipBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0xaa, 0xbb]);
    const mobileDocx = new File([zipBytes], "mobile-scan.docx", {
      type: "",
      lastModified: 1700000000000,
    });
    const canonicalDocxMime =
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

    mockUploadToSignedUrl.mockResolvedValue({
      data: { path: "fam/dad/doc4/mobile-scan.docx" },
      error: null,
    });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          documentId: "dddddddd-dddd-4ddd-8ddd-ddddddddddd4",
          storagePath: "fam/dad/doc4/mobile-scan.docx",
          token: "tok-4",
          signedUrl: "https://project.supabase.co/upload",
          ownerProfileId: state.profile.id,
          ownerName: "Dad",
          isSharedWithFamily: false,
          originalFilename: "mobile-scan.docx",
          displayName: "mobile-scan.docx",
          mimeType: canonicalDocxMime,
          fileSize: mobileDocx.size,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          document: {
            id: "dddddddd-dddd-4ddd-8ddd-ddddddddddd4",
            display_name: "mobile-scan.docx",
          },
        }),
      });

    vi.stubGlobal("fetch", fetchMock);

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
    fireEvent.change(fileInput, { target: { files: [mobileDocx] } });
    fireEvent.click(screen.getByRole("button", { name: /save document/i }));

    await waitFor(() => {
      expect(mockUploadToSignedUrl).toHaveBeenCalledTimes(1);
    });

    const uploadedFile = mockUploadToSignedUrl.mock.calls[0][2] as File;
    expect(uploadedFile).toBeInstanceOf(File);
    expect(uploadedFile.name).toBe("mobile-scan.docx");
    expect(uploadedFile.type).toBe(canonicalDocxMime);
    expect(uploadedFile.size).toBe(zipBytes.byteLength);
    expect(uploadedFile.lastModified).toBe(1700000000000);
    expect(new Uint8Array(await uploadedFile.arrayBuffer())).toEqual(zipBytes);
    expect(mockUploadToSignedUrl.mock.calls[0][3]).toEqual({
      contentType: canonicalDocxMime,
    });
  });

  it("attempts orphan cleanup when uploadToSignedUrl throws after prepare and does not mask original error if cleanup fails", async () => {
    const state = getPreviewWorkspaceState("individual");
    mockUploadToSignedUrl.mockRejectedValue(new Error("PUT timed out"));

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          documentId: "dddddddd-dddd-4ddd-8ddd-ddddddddddd5",
          storagePath: "fam/dad/doc5/timeout.pdf",
          token: "tok-5",
          signedUrl: "https://project.supabase.co/upload",
          ownerProfileId: state.profile.id,
          ownerName: "Dad",
          isSharedWithFamily: false,
          originalFilename: "timeout.pdf",
          displayName: "timeout.pdf",
          mimeType: "application/pdf",
          fileSize: VALID_PDF_HEADER.byteLength,
        }),
      })
      .mockRejectedValueOnce(new Error("Cleanup request also failed"));

    vi.stubGlobal("fetch", fetchMock);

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
          new File([VALID_PDF_HEADER], "timeout.pdf", {
            type: "application/pdf",
          }),
        ],
      },
    });

    fireEvent.click(screen.getByRole("button", { name: /save document/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /unable to upload\. please check your connection and try again\./i
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/documents/upload-url",
      expect.objectContaining({
        method: "DELETE",
        body: JSON.stringify({
          documentId: "dddddddd-dddd-4ddd-8ddd-ddddddddddd5",
          storagePath: "fam/dad/doc5/timeout.pdf",
        }),
      })
    );
  });

  it("never calls orphan cleanup after finalize commits even if post-finalize navigation throws", async () => {
    const state = getPreviewWorkspaceState("individual");
    mockUploadToSignedUrl.mockResolvedValue({
      data: { path: "fam/dad/doc6/committed.pdf" },
      error: null,
    });
    mockPush.mockImplementationOnce(() => {
      throw new Error("Navigation interrupted");
    });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          documentId: "dddddddd-dddd-4ddd-8ddd-ddddddddddd6",
          storagePath: "fam/dad/doc6/committed.pdf",
          token: "tok-6",
          signedUrl: "https://project.supabase.co/upload",
          ownerProfileId: state.profile.id,
          ownerName: "Dad",
          isSharedWithFamily: false,
          originalFilename: "committed.pdf",
          displayName: "committed.pdf",
          mimeType: "application/pdf",
          fileSize: VALID_PDF_HEADER.byteLength,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          document: {
            id: "dddddddd-dddd-4ddd-8ddd-ddddddddddd6",
            display_name: "committed.pdf",
          },
        }),
      });

    vi.stubGlobal("fetch", fetchMock);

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
          new File([VALID_PDF_HEADER], "committed.pdf", {
            type: "application/pdf",
          }),
        ],
      },
    });

    fireEvent.click(screen.getByRole("button", { name: /save document/i }));

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith("/documents");
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(
      fetchMock.mock.calls.some(
        ([url, init]) =>
          url === "/api/documents/upload-url" &&
          (init as RequestInit | undefined)?.method === "DELETE"
      )
    ).toBe(false);
  });

  it("attempts orphan cleanup and shows error when uploadToSignedUrl returns storageError", async () => {
    const state = getPreviewWorkspaceState("individual");
    mockUploadToSignedUrl.mockResolvedValue({
      data: null,
      error: { message: "Bucket write failed" },
    });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          documentId: "dddddddd-dddd-4ddd-8ddd-ddddddddddd7",
          storagePath: "fam/dad/doc7/storage-err.pdf",
          token: "tok-7",
          signedUrl: "https://project.supabase.co/upload",
          ownerProfileId: state.profile.id,
          ownerName: "Dad",
          isSharedWithFamily: false,
          originalFilename: "storage-err.pdf",
          displayName: "storage-err.pdf",
          mimeType: "application/pdf",
          fileSize: VALID_PDF_HEADER.byteLength,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ok: true }),
      });

    vi.stubGlobal("fetch", fetchMock);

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
          new File([VALID_PDF_HEADER], "storage-err.pdf", {
            type: "application/pdf",
          }),
        ],
      },
    });

    fireEvent.click(screen.getByRole("button", { name: /save document/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /unable to upload file to storage\. please try again\./i
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/documents/upload-url",
      expect.objectContaining({
        method: "DELETE",
        body: JSON.stringify({
          documentId: "dddddddd-dddd-4ddd-8ddd-ddddddddddd7",
          storagePath: "fam/dad/doc7/storage-err.pdf",
        }),
      })
    );
  });
});
