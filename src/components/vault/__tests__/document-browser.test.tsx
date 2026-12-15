import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockRefresh = vi.fn();
const mockPdfGetDocument = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: mockRefresh,
  }),
}));

vi.mock("pdfjs-dist", () => ({
  GlobalWorkerOptions: { workerSrc: "" },
  getDocument: (...args: unknown[]) => mockPdfGetDocument(...args),
}));

import { DocumentBrowser } from "@/components/vault/document-browser";
import { getPreviewWorkspaceState } from "@/lib/preview-data";
import { clearSignedUrlCache } from "@/lib/signed-url-client";

describe("DocumentBrowser", () => {
  beforeEach(() => {
    clearSignedUrlCache();
    vi.clearAllMocks();
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      {} as CanvasRenderingContext2D
    );
    mockPdfGetDocument.mockReturnValue({
      promise: Promise.resolve({
        numPages: 2,
        getPage: vi.fn(async () => ({
          getViewport: ({ scale }: { scale: number }) => ({
            width: 400 * scale,
            height: 600 * scale,
            scale,
          }),
          render: () => ({
            promise: Promise.resolve(),
            cancel: vi.fn(),
          }),
        })),
        destroy: vi.fn(async () => {}),
      }),
      destroy: vi.fn(),
    });
  });
  it("hides family member filters and member badges for individual accounts and exposes Delete", () => {
    const state = getPreviewWorkspaceState("individual");

    render(
      <DocumentBrowser
        documents={state.documents}
        viewerRole="individual"
        familyMembers={state.familyMembers}
        isPreviewMode={true}
      />
    );

    expect(
      screen.queryByRole("group", { name: /filter by family member/i })
    ).not.toBeInTheDocument();
    expect(screen.getByText("Dad Passport Renewal 2026")).toBeInTheDocument();
    expect(screen.queryByText("Mom Health Insurance Card")).not.toBeInTheDocument();

    // Open More options on the first card and confirm Delete is available
    const moreBtn = screen.getByRole("button", {
      name: /more options for dad passport renewal 2026/i,
    });
    fireEvent.click(moreBtn);
    expect(screen.getByText("Delete")).toBeInTheDocument();
  });

  it("shows family member filters and badges for common family accounts and hides Delete", () => {
    const state = getPreviewWorkspaceState("family");

    render(
      <DocumentBrowser
        documents={state.documents}
        viewerRole="family"
        familyMembers={state.familyMembers}
        isPreviewMode={true}
      />
    );

    expect(
      screen.getByRole("group", { name: /filter by family member/i })
    ).toBeInTheDocument();
    expect(screen.getByText("Dad Passport Renewal 2026")).toBeInTheDocument();
    expect(screen.getByText("Mom Health Insurance Card")).toBeInTheDocument();

    // Open More options on a card and confirm Delete is NOT present
    const moreBtn = screen.getByRole("button", {
      name: /more options for dad passport renewal 2026/i,
    });
    fireEvent.click(moreBtn);
    expect(screen.getByText("Rename")).toBeInTheDocument();
    expect(screen.queryByText("Delete")).not.toBeInTheDocument();
  });

  it("filters documents by search query and file type and shows clear empty state", () => {
    const state = getPreviewWorkspaceState("family");

    render(
      <DocumentBrowser
        documents={state.documents}
        viewerRole="family"
        familyMembers={state.familyMembers}
        isPreviewMode={true}
      />
    );

    const searchInput = screen.getByLabelText("Search documents");
    fireEvent.change(searchInput, { target: { value: "Transcript" } });

    expect(screen.getByText("Karthik Degree Transcript")).toBeInTheDocument();
    expect(screen.queryByText("Dad Passport Renewal 2026")).not.toBeInTheDocument();

    fireEvent.change(searchInput, { target: { value: "nonexistent-doc-xyz" } });
    expect(screen.getByText("No documents found")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /show all documents/i }));
    expect(screen.getByText("Dad Passport Renewal 2026")).toBeInTheDocument();
  });

  it("requests signed download URL in live mode and preserves original filename", async () => {
    const state = getPreviewWorkspaceState("individual");
    const pdfOnly = [state.documents[0]];

    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        url: "https://signed.example/download-passport",
        expiresAt: Date.now() + 60_000,
        ttlSeconds: 60,
        filename: pdfOnly[0].original_filename,
        mimeType: pdfOnly[0].mime_type,
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    render(
      <DocumentBrowser
        documents={pdfOnly}
        viewerRole="individual"
        familyMembers={state.familyMembers}
        isPreviewMode={false}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /^download$/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        `/api/documents/${pdfOnly[0].id}/signed-url`,
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ mode: "download" }),
        })
      );
      expect(clickSpy).toHaveBeenCalledTimes(1);
    });
  });

  it("loads signed preview URL and automatically renews it before expiration", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date("2026-12-01T12:00:00Z"));

    const state = getPreviewWorkspaceState("individual");
    const pdfOnly = [state.documents[0]];

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          url: "https://signed.example/preview-1",
          expiresAt: Date.now() + 60_000,
          ttlSeconds: 60,
          filename: pdfOnly[0].original_filename,
          mimeType: pdfOnly[0].mime_type,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          url: "https://signed.example/preview-2",
          expiresAt: Date.now() + 120_000,
          ttlSeconds: 60,
          filename: pdfOnly[0].original_filename,
          mimeType: pdfOnly[0].mime_type,
        }),
      });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <DocumentBrowser
        documents={pdfOnly}
        viewerRole="individual"
        familyMembers={state.familyMembers}
        isPreviewMode={false}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /^preview$/i }));

    expect(await screen.findByText("Page 1 of 2")).toBeInTheDocument();
    expect(mockPdfGetDocument).toHaveBeenCalledTimes(1);

    // Advance timer to 45s renewal threshold
    await act(async () => {
      await vi.advanceTimersByTimeAsync(45_000);
    });

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
    // Viewer stays mounted on Page 1 of 2 without restarting PDF load
    expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();
    expect(mockPdfGetDocument).toHaveBeenCalledTimes(1);
  });

  it("shows fallback download view without calling preview signed-url for DOCX files", () => {
    const state = getPreviewWorkspaceState("family");
    const docxOnly = state.documents.filter((d) =>
      d.original_filename.endsWith(".docx")
    );
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    render(
      <DocumentBrowser
        documents={docxOnly}
        viewerRole="family"
        familyMembers={state.familyMembers}
        isPreviewMode={false}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /^preview$/i }));

    expect(
      screen.getByText(/in-browser preview is available for pdf and image files/i)
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("supports searching by original filename and family member name in common account", () => {
    const state = getPreviewWorkspaceState("family");

    render(
      <DocumentBrowser
        documents={state.documents}
        viewerRole="family"
        familyMembers={state.familyMembers}
        isPreviewMode={true}
      />
    );

    const searchInput = screen.getByLabelText("Search documents");

    // Search by original filename when display_name is different
    fireEvent.change(searchInput, { target: { value: "Car_Registration_RC" } });
    expect(screen.getByText("Family Car Registration")).toBeInTheDocument();
    expect(screen.queryByText("Karthik Degree Transcript")).not.toBeInTheDocument();

    // Search by family member name
    fireEvent.change(searchInput, { target: { value: "Karthik" } });
    expect(screen.getByText("Karthik Degree Transcript")).toBeInTheDocument();
    expect(screen.queryByText("Family Car Registration")).not.toBeInTheDocument();
  });

  it("renames a document in live mode and updates UI immediately", async () => {
    const state = getPreviewWorkspaceState("individual");
    const pdfOnly = [state.documents[0]];

    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        document: {
          ...pdfOnly[0],
          display_name: "Dad New Passport 2027",
          updated_at: "2026-12-01T15:00:00Z",
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <DocumentBrowser
        documents={pdfOnly}
        viewerRole="individual"
        familyMembers={state.familyMembers}
        isPreviewMode={false}
      />
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: /more options for dad passport renewal 2026/i,
      })
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Rename" }));

    const input = screen.getByLabelText("Document Name");
    fireEvent.change(input, { target: { value: "Dad New Passport 2027" } });
    fireEvent.click(screen.getByRole("button", { name: /save name/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        `/api/documents/${pdfOnly[0].id}`,
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ displayName: "Dad New Passport 2027" }),
        })
      );
      expect(screen.getByText("Dad New Passport 2027")).toBeInTheDocument();
      expect(mockRefresh).toHaveBeenCalled();
    });

    // Subsequent download after rename must request a fresh signed URL with updated filename
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        url: "https://signed.example/renamed-download",
        expiresAt: Date.now() + 60_000,
        ttlSeconds: 60,
        filename: "Dad New Passport 2027.pdf",
        mimeType: pdfOnly[0].mime_type,
      }),
    });
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    fireEvent.click(screen.getByRole("button", { name: /^download$/i }));
    await waitFor(() => {
      expect(clickSpy).toHaveBeenCalledTimes(1);
    });
  });

  it("shows error and keeps existing name when rename fails on the server", async () => {
    const state = getPreviewWorkspaceState("individual");
    const pdfOnly = [state.documents[0]];

    const fetchMock = vi.fn(async () => ({
      ok: false,
      json: async () => ({
        error: "Unable to rename document. Please try again.",
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <DocumentBrowser
        documents={pdfOnly}
        viewerRole="individual"
        familyMembers={state.familyMembers}
        isPreviewMode={false}
      />
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: /more options for dad passport renewal 2026/i,
      })
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Rename" }));

    fireEvent.change(screen.getByLabelText("Document Name"), {
      target: { value: "Attempted Name" },
    });
    fireEvent.click(screen.getByRole("button", { name: /save name/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /unable to rename document/i
    );
    expect(screen.getByText("Dad Passport Renewal 2026")).toBeInTheDocument();
  });

  it("confirms and deletes a document in live mode for individual accounts", async () => {
    const state = getPreviewWorkspaceState("individual");
    const pdfOnly = [state.documents[0]];

    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        ok: true,
        deleted: true,
        deletedId: pdfOnly[0].id,
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <DocumentBrowser
        documents={pdfOnly}
        viewerRole="individual"
        familyMembers={state.familyMembers}
        isPreviewMode={false}
      />
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: /more options for dad passport renewal 2026/i,
      })
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));

    expect(screen.getByText(/delete document\?/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /delete document/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        `/api/documents/${pdfOnly[0].id}`,
        expect.objectContaining({ method: "DELETE" })
      );
      expect(
        screen.queryByText("Dad Passport Renewal 2026")
      ).not.toBeInTheDocument();
      expect(screen.getByText(/no documents uploaded yet/i)).toBeInTheDocument();
      expect(mockRefresh).toHaveBeenCalled();
    });
  });

  it("hides Delete option in live mode for common family accounts", () => {
    const state = getPreviewWorkspaceState("family");
    const pdfOnly = [state.documents[0]];

    render(
      <DocumentBrowser
        documents={pdfOnly}
        viewerRole="family"
        familyMembers={state.familyMembers}
        isPreviewMode={false}
      />
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: /more options for dad passport renewal 2026/i,
      })
    );
    expect(screen.getByRole("menuitem", { name: "Rename" })).toBeInTheDocument();
    expect(
      screen.queryByRole("menuitem", { name: "Delete" })
    ).not.toBeInTheDocument();
  });

  it("shows All Family badge and hides Rename/Delete for shared docs not owned by current individual user", () => {
    const state = getPreviewWorkspaceState("individual");
    const sharedByFamilyDoc = {
      ...state.documents[0],
      id: "dddddddd-dddd-4ddd-8ddd-ddddddddddd9",
      owner_profile_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa9",
      owner_name: "All Family",
      display_name: "Family House Lease",
      is_shared_with_family: true,
    };

    render(
      <DocumentBrowser
        documents={[sharedByFamilyDoc]}
        viewerRole="individual"
        currentProfileId={state.profile.id}
        familyMembers={state.familyMembers}
        isPreviewMode={false}
      />
    );

    expect(screen.getByText("Family House Lease")).toBeInTheDocument();
    expect(screen.getByText("All Family")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", {
        name: /more options for family house lease/i,
      })
    ).not.toBeInTheDocument();
  });

  it("uses server-prefetched thumbnail URLs with Next Image optimization and zero client fetch calls", () => {
    const state = getPreviewWorkspaceState("family");
    const imageDocs = state.documents.filter((d) =>
      d.mime_type.startsWith("image/")
    );
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const initialThumbnailUrls = Object.fromEntries(
      imageDocs.map((doc) => [
        doc.id,
        {
          url: `https://project.supabase.co/storage/v1/object/sign/${doc.storage_path}?token=ssr`,
          expiresAt: Date.now() + 60_000,
          ttlSeconds: 60,
          filename: doc.original_filename,
          mimeType: doc.mime_type,
        },
      ])
    );

    render(
      <DocumentBrowser
        documents={imageDocs}
        viewerRole="family"
        familyMembers={state.familyMembers}
        isPreviewMode={false}
        initialThumbnailUrls={initialThumbnailUrls}
      />
    );

    expect(fetchMock).not.toHaveBeenCalled();
    const imgs = screen.getAllByRole("img");
    expect(imgs.length).toBe(imageDocs.length);
    for (const img of imgs) {
      expect(img.getAttribute("src")).toContain("/_next/image");
    }
  });

  it("batches missing live image thumbnails into a single signed-urls request", async () => {
    const state = getPreviewWorkspaceState("family");
    const imageDocs = state.documents.filter((d) =>
      d.mime_type.startsWith("image/")
    );

    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        urls: Object.fromEntries(
          imageDocs.map((doc) => [
            doc.id,
            {
              url: `https://project.supabase.co/storage/v1/object/sign/${doc.storage_path}?token=batch`,
              expiresAt: Date.now() + 60_000,
              ttlSeconds: 60,
              filename: doc.original_filename,
              mimeType: doc.mime_type,
            },
          ])
        ),
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <DocumentBrowser
        documents={imageDocs}
        viewerRole="family"
        familyMembers={state.familyMembers}
        isPreviewMode={false}
      />
    );

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/documents/signed-urls",
        expect.objectContaining({
          method: "POST",
        })
      );
    });
  });

  it("refreshes an expired thumbnail once on error and falls back to the generic icon if the fresh URL also fails", async () => {
    const state = getPreviewWorkspaceState("family");
    const singleImageDoc = state.documents.find((d) =>
      d.mime_type.startsWith("image/")
    )!;

    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        urls: {
          [singleImageDoc.id]: {
            url: `https://project.supabase.co/storage/v1/object/sign/${singleImageDoc.storage_path}?token=refreshed-thumb`,
            expiresAt: Date.now() + 300_000,
            ttlSeconds: 300,
            filename: singleImageDoc.original_filename,
            mimeType: singleImageDoc.mime_type,
          },
        },
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const initialThumbnailUrls = {
      [singleImageDoc.id]: {
        url: `https://project.supabase.co/storage/v1/object/sign/${singleImageDoc.storage_path}?token=expired-thumb`,
        expiresAt: Date.now() + 300_000,
        ttlSeconds: 300,
        filename: singleImageDoc.original_filename,
        mimeType: singleImageDoc.mime_type,
      },
    };

    render(
      <DocumentBrowser
        documents={[singleImageDoc]}
        viewerRole="family"
        familyMembers={state.familyMembers}
        isPreviewMode={false}
        initialThumbnailUrls={initialThumbnailUrls}
      />
    );

    const firstImg = screen.getByRole("img");
    expect(firstImg.getAttribute("src")).toContain("/_next/image");
    expect(decodeURIComponent(firstImg.getAttribute("src") ?? "")).toContain(
      "token=expired-thumb"
    );

    // 1. Expired SSR thumbnail errors -> fetches fresh thumbnail once via batch endpoint
    fireEvent.error(firstImg);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/documents/signed-urls",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            documentIds: [singleImageDoc.id],
            mode: "preview",
          }),
        })
      );
      const refreshedImg = screen.getByRole("img");
      expect(refreshedImg.getAttribute("src")).toContain("/_next/image");
      expect(decodeURIComponent(refreshedImg.getAttribute("src") ?? "")).toContain(
        "token=refreshed-thumb"
      );
    });

    // 2. Refreshed URL also errors -> falls back to icon with zero additional fetch calls
    fireEvent.error(screen.getByRole("img"));
    await waitFor(() => {
      expect(screen.queryByRole("img")).not.toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("removes card immediately without error toast when DELETE returns deleted:true and storageCleanupPending:true", async () => {
    const state = getPreviewWorkspaceState("individual");
    const pdfOnly = [state.documents[0]];
    const errorToastSpy = vi.spyOn(toast, "error");
    const infoToastSpy = vi.spyOn(toast, "info");

    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        ok: true,
        deleted: true,
        deletedId: pdfOnly[0].id,
        storageCleanupPending: true,
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <DocumentBrowser
        documents={pdfOnly}
        viewerRole="individual"
        familyMembers={state.familyMembers}
        isPreviewMode={false}
      />
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: /more options for dad passport renewal 2026/i,
      })
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    fireEvent.click(screen.getByRole("button", { name: /delete document/i }));

    await waitFor(() => {
      expect(
        screen.queryByText("Dad Passport Renewal 2026")
      ).not.toBeInTheDocument();
      expect(mockRefresh).toHaveBeenCalled();
    });

    expect(errorToastSpy).not.toHaveBeenCalled();
    expect(infoToastSpy).toHaveBeenCalledWith(
      "Document deleted. Storage cleanup will finish shortly."
    );
  });

  it("paginates in pages of 24 with Show more, searches all metadata, and only batch-signs rendered thumbnails", async () => {
    const state = getPreviewWorkspaceState("family");
    const thirtyImages = Array.from({ length: 30 }, (_, idx) => ({
      ...state.documents[1],
      id: `dddddddd-dddd-4ddd-8ddd-${String(idx + 1).padStart(12, "0")}`,
      display_name: `Scan ${idx + 1}`,
      original_filename: `scan-${idx + 1}.jpg`,
      storage_path: `fam/dad/doc-${idx + 1}/scan.jpg`,
      mime_type: "image/jpeg",
    }));

    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        documentIds: string[];
      };
      return {
        ok: true,
        json: async () => ({
          urls: Object.fromEntries(
            body.documentIds.map((id) => [
              id,
              {
                url: `https://project.supabase.co/storage/v1/object/sign/${id}.jpg?token=tok`,
                expiresAt: Date.now() + 300_000,
                ttlSeconds: 300,
                filename: `${id}.jpg`,
                mimeType: "image/jpeg",
              },
            ])
          ),
        }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <DocumentBrowser
        documents={thirtyImages}
        viewerRole="family"
        familyMembers={state.familyMembers}
        isPreviewMode={false}
      />
    );

    // 1. Initially renders 24 items, total header count shows 30 documents, and signs only first 24
    expect(screen.getByText("30 documents")).toBeInTheDocument();
    expect(screen.getByText("Scan 24")).toBeInTheDocument();
    expect(screen.queryByText("Scan 25")).not.toBeInTheDocument();

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(screen.getAllByRole("img")).toHaveLength(24);
    });
    const firstBatchIds = (
      JSON.parse(fetchMock.mock.calls[0][1]!.body as string) as {
        documentIds: string[];
      }
    ).documentIds;
    expect(firstBatchIds).toEqual(thirtyImages.slice(0, 24).map((d) => d.id));

    // 2. Searching finds item #29 across all loaded metadata even before Show more
    fireEvent.change(screen.getByLabelText("Search documents"), {
      target: { value: "Scan 29" },
    });
    expect(screen.getByText("Scan 29")).toBeInTheDocument();
    expect(screen.queryByText("Scan 1")).not.toBeInTheDocument();

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
    const searchBatchIds = (
      JSON.parse(fetchMock.mock.calls[1][1]!.body as string) as {
        documentIds: string[];
      }
    ).documentIds;
    expect(searchBatchIds).toEqual([thirtyImages[28].id]);

    // 3. Clearing search shows page 1 (24 items); clicking Show more reveals remaining 6 and signs only uncached 25..30
    fireEvent.click(screen.getByLabelText("Clear search"));
    expect(screen.queryByText("Scan 25")).not.toBeInTheDocument();

    const showMoreBtn = screen.getByRole("button", { name: /show more/i });
    fireEvent.click(showMoreBtn);

    expect(screen.getByText("Scan 30")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /show more/i })
    ).not.toBeInTheDocument();

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(screen.getAllByRole("img")).toHaveLength(30);
    });
    const showMoreBatchIds = (
      JSON.parse(fetchMock.mock.calls[2][1]!.body as string) as {
        documentIds: string[];
      }
    ).documentIds;
    // Scan 29 (index 28) was cached during search, so only remaining 25..28, 30 are signed
    expect(showMoreBatchIds).toEqual(
      [24, 25, 26, 27, 29].map((i) => thirtyImages[i].id)
    );
  });
});
