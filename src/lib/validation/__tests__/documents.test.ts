import { describe, expect, it } from "vitest";
import { MAX_FILE_SIZE_BYTES } from "@/lib/constants";
import {
  buildDownloadFilename,
  buildDocumentStoragePath,
  finalizeUploadSchema,
  isPreviewableMimeType,
  MAX_DISPLAY_NAME_LENGTH,
  matchesFileCategory,
  prepareUploadSchema,
  renameDocumentSchema,
  resolveDisplayName,
  sanitizeOriginalFilename,
  validateUploadFile,
} from "@/lib/validation/documents";

describe("validateUploadFile", () => {
  it("accepts all 8 supported document formats with matching MIME types", () => {
    const cases = [
      { filename: "passport.pdf", mimeType: "application/pdf", expectedExt: "pdf" },
      { filename: "photo.jpg", mimeType: "image/jpeg", expectedExt: "jpg" },
      { filename: "scan.JPEG", mimeType: "image/jpeg", expectedExt: "jpeg" },
      { filename: "id-card.png", mimeType: "image/png", expectedExt: "png" },
      { filename: "letter.doc", mimeType: "application/msword", expectedExt: "doc" },
      {
        filename: "contract.docx",
        mimeType:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        expectedExt: "docx",
      },
      { filename: "budget.xls", mimeType: "application/vnd.ms-excel", expectedExt: "xls" },
      {
        filename: "taxes.xlsx",
        mimeType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        expectedExt: "xlsx",
      },
    ];

    for (const testCase of cases) {
      const result = validateUploadFile({
        filename: testCase.filename,
        mimeType: testCase.mimeType,
        size: 1024,
      });
      expect(result.valid).toBe(true);
      expect(result.extension).toBe(testCase.expectedExt);
      expect(result.canonicalMimeType).toBe(testCase.mimeType);
    }
  });

  it("infers canonical MIME type when browser provides octet-stream or empty MIME", () => {
    const result = validateUploadFile({
      filename: "insurance.pdf",
      mimeType: "",
      size: 2048,
    });
    expect(result.valid).toBe(true);
    expect(result.canonicalMimeType).toBe("application/pdf");
  });

  it("rejects unsupported file formats", () => {
    for (const filename of ["script.exe", "archive.zip", "notes.txt", "vector.svg"]) {
      const result = validateUploadFile({
        filename,
        mimeType: "application/octet-stream",
        size: 512,
      });
      expect(result.valid).toBe(false);
      expect(result.error).toContain("Unsupported file format");
    }
  });

  it("rejects mismatched extension and MIME type", () => {
    const result = validateUploadFile({
      filename: "fake.pdf",
      mimeType: "image/png",
      size: 512,
    });
    expect(result.valid).toBe(false);
    expect(result.error).toContain("does not match");
  });

  it("rejects empty files and files exceeding max size", () => {
    expect(
      validateUploadFile({
        filename: "empty.pdf",
        mimeType: "application/pdf",
        size: 0,
      }).valid
    ).toBe(false);

    expect(
      validateUploadFile({
        filename: "huge.pdf",
        mimeType: "application/pdf",
        size: MAX_FILE_SIZE_BYTES + 1,
      }).valid
    ).toBe(false);
  });

  it("rejects empty filenames and dot-only traversal names", () => {
    expect(
      validateUploadFile({
        filename: "   ",
        mimeType: "application/pdf",
        size: 100,
      }).valid
    ).toBe(false);

    expect(sanitizeOriginalFilename("../../etc/passwd.pdf")).toBe("passwd.pdf");
    expect(sanitizeOriginalFilename("C:\\Users\\Mom\\tax_2026.xlsx")).toBe(
      "tax_2026.xlsx"
    );
    expect(sanitizeOriginalFilename("../..")).toBe("");
  });
});

describe("resolveDisplayName", () => {
  it("falls back to original filename when display name is omitted or whitespace", () => {
    expect(resolveDisplayName(undefined, "Aadhaar Card.pdf")).toBe(
      "Aadhaar Card.pdf"
    );
    expect(resolveDisplayName("", "Aadhaar Card.pdf")).toBe("Aadhaar Card.pdf");
    expect(resolveDisplayName("   ", "Aadhaar Card.pdf")).toBe(
      "Aadhaar Card.pdf"
    );
  });

  it("uses trimmed custom display name when provided", () => {
    expect(resolveDisplayName("  Dad Passport 2026  ", "IMG_0012.jpg")).toBe(
      "Dad Passport 2026"
    );
  });
});

describe("buildDownloadFilename", () => {
  it("uses display_name and preserves original file extension without duplicating it", () => {
    expect(
      buildDownloadFilename(
        "Test1",
        "360_F_888332988_9Xfj7DrE3eitcSeT8hGBi8DTtgo8jFi6.jpg"
      )
    ).toBe("Test1.jpg");

    expect(buildDownloadFilename("Passport 2026.pdf", "scan.pdf")).toBe(
      "Passport 2026.pdf"
    );

    expect(buildDownloadFilename("Passport/2026:Final", "scan.PDF")).toBe(
      "Passport_2026_Final.pdf"
    );
  });
});

describe("buildDocumentStoragePath", () => {
  it("creates unique family/owner/document scoped path even for duplicate filenames", () => {
    const path1 = buildDocumentStoragePath({
      familyId: "fam-1",
      ownerProfileId: "prof-dad",
      documentId: "doc-1",
      originalFilename: "Passport (Scan) #1.pdf",
    });
    const path2 = buildDocumentStoragePath({
      familyId: "fam-1",
      ownerProfileId: "prof-dad",
      documentId: "doc-2",
      originalFilename: "Passport (Scan) #1.pdf",
    });

    expect(path1).toBe("fam-1/prof-dad/doc-1/Passport_Scan_1.pdf");
    expect(path2).toBe("fam-1/prof-dad/doc-2/Passport_Scan_1.pdf");
    expect(path1).not.toBe(path2);
  });
});

describe("preview and category helpers", () => {
  it("allows in-browser previews only for PDF and images", () => {
    expect(isPreviewableMimeType("application/pdf")).toBe(true);
    expect(isPreviewableMimeType("image/jpeg")).toBe(true);
    expect(isPreviewableMimeType("image/png")).toBe(true);
    expect(isPreviewableMimeType("application/msword")).toBe(false);
    expect(
      isPreviewableMimeType(
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      )
    ).toBe(false);
  });

  it("filters documents accurately by file category", () => {
    expect(matchesFileCategory("application/pdf", "a.pdf", "pdf")).toBe(true);
    expect(matchesFileCategory("image/jpeg", "b.jpg", "image")).toBe(true);
    expect(matchesFileCategory("application/msword", "c.doc", "word")).toBe(
      true
    );
    expect(matchesFileCategory("application/vnd.ms-excel", "d.xls", "excel")).toBe(
      true
    );
    expect(matchesFileCategory("application/pdf", "a.pdf", "image")).toBe(false);
  });
});

describe("displayName max length consistency", () => {
  it("enforces MAX_DISPLAY_NAME_LENGTH (160) across rename and upload schemas without silent truncation", () => {
    const valid160 = "a".repeat(MAX_DISPLAY_NAME_LENGTH);
    const over161 = "a".repeat(MAX_DISPLAY_NAME_LENGTH + 1);

    expect(MAX_DISPLAY_NAME_LENGTH).toBe(160);

    expect(renameDocumentSchema.safeParse({ displayName: valid160 }).success).toBe(
      true
    );
    const renameErr = renameDocumentSchema.safeParse({ displayName: over161 });
    expect(renameErr.success).toBe(false);
    if (!renameErr.success) {
      expect(renameErr.error.issues[0]?.message).toBe(
        "Document name must be 160 characters or less."
      );
    }

    expect(
      prepareUploadSchema.safeParse({
        filename: "passport.pdf",
        mimeType: "application/pdf",
        fileSize: 1024,
        displayName: valid160,
      }).success
    ).toBe(true);
    const prepErr = prepareUploadSchema.safeParse({
      filename: "passport.pdf",
      mimeType: "application/pdf",
      fileSize: 1024,
      displayName: over161,
    });
    expect(prepErr.success).toBe(false);
    if (!prepErr.success) {
      expect(prepErr.error.issues[0]?.message).toBe(
        "Document name must be 160 characters or less."
      );
    }

    const finErr = finalizeUploadSchema.safeParse({
      documentId: "dddddddd-dddd-4ddd-8ddd-ddddddddddd1",
      storagePath: "a/b/c/passport.pdf",
      originalFilename: "passport.pdf",
      mimeType: "application/pdf",
      fileSize: 1024,
      displayName: over161,
    });
    expect(finErr.success).toBe(false);
    if (!finErr.success) {
      expect(finErr.error.issues[0]?.message).toBe(
        "Document name must be 160 characters or less."
      );
    }
  });
});
