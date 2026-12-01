import type { SupportedExtension } from "@/types/database";

const EXECUTABLE_OR_SCRIPT_SIGNATURES: readonly number[][] = [
  [0x4d, 0x5a], // Windows PE/MZ executable
  [0x7f, 0x45, 0x4c, 0x46], // ELF executable
  [0x23, 0x21], // Shebang script (#!)
];

function startsWithBytes(bytes: Uint8Array, prefix: readonly number[]): boolean {
  if (bytes.byteLength < prefix.length) {
    return false;
  }
  for (let i = 0; i < prefix.length; i += 1) {
    if (bytes[i] !== prefix[i]) {
      return false;
    }
  }
  return true;
}

function containsPrefixWithin(
  bytes: Uint8Array,
  prefix: readonly number[],
  maxSearchBytes: number
): boolean {
  const limit = Math.min(bytes.byteLength, maxSearchBytes) - prefix.length;
  for (let offset = 0; offset <= limit; offset += 1) {
    let match = true;
    for (let i = 0; i < prefix.length; i += 1) {
      if (bytes[offset + i] !== prefix[i]) {
        match = false;
        break;
      }
    }
    if (match) return true;
  }
  return false;
}

function looksLikeHtmlOrSvg(bytes: Uint8Array): boolean {
  const sample = new TextDecoder("utf-8", { fatal: false })
    .decode(bytes.subarray(0, 256))
    .trimStart()
    .toLowerCase();

  return (
    sample.startsWith("<!doctype html") ||
    sample.startsWith("<html") ||
    sample.startsWith("<script") ||
    sample.startsWith("<svg") ||
    sample.startsWith("<?xml") && sample.includes("<svg")
  );
}

/**
 * Verifies uploaded file bytes match the expected binary signature for the extension
 * and rejects disguised executables, HTML, or SVG payloads.
 */
export function validateFileSignature(
  bytes: Uint8Array,
  extension: SupportedExtension
): { valid: boolean; error?: string } {
  if (bytes.byteLength === 0) {
    return { valid: false, error: "The selected file appears to be empty." };
  }

  for (const sig of EXECUTABLE_OR_SCRIPT_SIGNATURES) {
    if (startsWithBytes(bytes, sig)) {
      return {
        valid: false,
        error:
          "Executable or script files are not allowed. Please upload a valid document.",
      };
    }
  }

  if (looksLikeHtmlOrSvg(bytes)) {
    return {
      valid: false,
      error:
        "The file content does not match its extension. Please upload a valid document.",
    };
  }

  switch (extension) {
    case "pdf": {
      // PDF spec allows %PDF- header within the first 1024 bytes
      const isPdf = containsPrefixWithin(
        bytes,
        [0x25, 0x50, 0x44, 0x46, 0x2d],
        1024
      );
      return isPdf
        ? { valid: true }
        : {
            valid: false,
            error:
              "The file content does not appear to be a valid PDF document.",
          };
    }

    case "jpg":
    case "jpeg": {
      const isJpeg = startsWithBytes(bytes, [0xff, 0xd8, 0xff]);
      return isJpeg
        ? { valid: true }
        : {
            valid: false,
            error:
              "The file content does not appear to be a valid JPEG image.",
          };
    }

    case "png": {
      const isPng = startsWithBytes(
        bytes,
        [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
      );
      return isPng
        ? { valid: true }
        : {
            valid: false,
            error:
              "The file content does not appear to be a valid PNG image.",
          };
    }

    case "docx":
    case "xlsx": {
      const isZip =
        startsWithBytes(bytes, [0x50, 0x4b, 0x03, 0x04]) ||
        startsWithBytes(bytes, [0x50, 0x4b, 0x05, 0x06]) ||
        startsWithBytes(bytes, [0x50, 0x4b, 0x07, 0x08]);
      return isZip
        ? { valid: true }
        : {
            valid: false,
            error:
              "The file content does not match the selected Office document format.",
          };
    }

    case "doc":
    case "xls": {
      // Legacy DOC/XLS are typically OLE2 compound binaries or RTF/BIFF; executable/HTML already rejected above
      const isOle2 = startsWithBytes(bytes, [
        0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1,
      ]);
      const isRtf =
        extension === "doc" &&
        startsWithBytes(bytes, [0x7b, 0x5c, 0x72, 0x74, 0x66]);
      if (isOle2 || isRtf) {
        return { valid: true };
      }
      return {
        valid: false,
        error:
          "The file content does not match the selected Word/Excel document format.",
      };
    }
  }
}
