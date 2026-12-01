import { describe, expect, it } from "vitest";
import { validateFileSignature } from "@/lib/security/file-signature";

describe("validateFileSignature", () => {
  it("accepts genuine signatures for all 8 supported document formats", () => {
    const pdfBytes = new TextEncoder().encode("%PDF-1.7\n%sample");
    const jpgBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const zipBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
    const ole2Bytes = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    const rtfBytes = new TextEncoder().encode("{\\rtf1\\ansi sample}");

    expect(validateFileSignature(pdfBytes, "pdf").valid).toBe(true);
    expect(validateFileSignature(jpgBytes, "jpg").valid).toBe(true);
    expect(validateFileSignature(jpgBytes, "jpeg").valid).toBe(true);
    expect(validateFileSignature(pngBytes, "png").valid).toBe(true);
    expect(validateFileSignature(zipBytes, "docx").valid).toBe(true);
    expect(validateFileSignature(zipBytes, "xlsx").valid).toBe(true);
    expect(validateFileSignature(ole2Bytes, "doc").valid).toBe(true);
    expect(validateFileSignature(ole2Bytes, "xls").valid).toBe(true);
    expect(validateFileSignature(rtfBytes, "doc").valid).toBe(true);
  });

  it("rejects Windows PE, ELF, and shell executables disguised as PDF or PNG", () => {
    const mzExe = new Uint8Array([0x4d, 0x5a, 0x90, 0x00]);
    const elfBin = new Uint8Array([0x7f, 0x45, 0x4c, 0x46]);
    const shebang = new TextEncoder().encode("#!/bin/sh\nrm -rf /");

    expect(validateFileSignature(mzExe, "pdf").valid).toBe(false);
    expect(validateFileSignature(elfBin, "png").valid).toBe(false);
    expect(validateFileSignature(shebang, "jpg").valid).toBe(false);
  });

  it("rejects HTML or SVG XSS payloads disguised as images or PDFs", () => {
    const htmlPayload = new TextEncoder().encode("<!DOCTYPE html><script>alert(1)</script>");
    const svgPayload = new TextEncoder().encode("<svg onload=alert(1)></svg>");

    expect(validateFileSignature(htmlPayload, "pdf").valid).toBe(false);
    expect(validateFileSignature(svgPayload, "png").valid).toBe(false);
    expect(validateFileSignature(htmlPayload, "doc").valid).toBe(false);
  });

  it("rejects mismatched valid binary headers (e.g. PNG bytes uploaded as .pdf)", () => {
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(validateFileSignature(pngBytes, "pdf").valid).toBe(false);
  });
});
