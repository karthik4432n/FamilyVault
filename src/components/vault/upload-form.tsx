"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  FileUp,
  Loader2,
  Lock,
  ShieldCheck,
  Upload,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ALL_FAMILY_OWNER_OPTION,
  MAX_FILE_SIZE_LABEL,
  STORAGE_BUCKET_NAME,
  SUPPORTED_ACCEPT_ATTRIBUTE,
} from "@/lib/constants";
import { formatFileSize } from "@/lib/format";
import { validateFileSignature } from "@/lib/security/file-signature";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import {
  resolveDisplayName,
  validateUploadFile,
} from "@/lib/validation/documents";
import type {
  DocumentWithOwner,
  FinalizeUploadPayload,
  ProfileRecord,
  SignedUploadUrlResponse,
} from "@/types/database";

interface UploadFormProps {
  profile: ProfileRecord;
  familyMembers: ProfileRecord[];
  isPreviewMode: boolean;
  backHref: string;
}

interface UploadApiResponse {
  document?: DocumentWithOwner;
  error?: string;
}

async function cleanupOrphanedUpload(
  documentId: string,
  storagePath: string
): Promise<void> {
  try {
    const res = await fetch("/api/documents/upload-url", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ documentId, storagePath }),
    });
    if (!res.ok && res.status === 404) {
      return;
    }
  } catch {
    // Best-effort orphan cleanup; never mask the primary upload error.
  }
}

export function UploadForm({
  profile,
  familyMembers,
  isPreviewMode,
  backHref,
}: UploadFormProps) {
  const router = useRouter();
  const isFamilyAccount = profile.role === "family";
  const fileInputRef = useRef<HTMLInputElement>(null);
  const submittingRef = useRef(false);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [customName, setCustomName] = useState("");
  const [selectedOwnerId, setSelectedOwnerId] = useState<string>(
    isFamilyAccount ? ALL_FAMILY_OWNER_OPTION : profile.id
  );
  const [shareWithFamily, setShareWithFamily] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  const handleFileSelection = (file: File | null) => {
    if (!file || isUploading) return;

    const validation = validateUploadFile({
      filename: file.name,
      mimeType: file.type,
      size: file.size,
    });

    if (!validation.valid) {
      setSelectedFile(null);
      setFileError(validation.error ?? "Unable to use this file.");
      return;
    }

    setFileError(null);
    setSubmitError(null);
    setSelectedFile(file);
  };

  const clearSelectedFile = () => {
    if (isUploading) return;
    setSelectedFile(null);
    setFileError(null);
    setSubmitError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || isUploading) {
      return;
    }

    if (!selectedFile) {
      setFileError("Please select a document from your device first.");
      return;
    }

    if (isFamilyAccount && !selectedOwnerId) {
      setSubmitError(
        "Please select which family member this document belongs to."
      );
      return;
    }

    const validation = validateUploadFile({
      filename: selectedFile.name,
      mimeType: selectedFile.type,
      size: selectedFile.size,
    });

    if (
      !validation.valid ||
      !validation.extension ||
      !validation.canonicalMimeType
    ) {
      setFileError(validation.error ?? "Unable to use this file.");
      return;
    }

    const finalName = resolveDisplayName(customName, selectedFile.name);

    if (isPreviewMode) {
      toast.info(
        `Preview mode: "${finalName}" passed validation (${formatFileSize(selectedFile.size)}). Connect Supabase credentials in .env.local to upload live documents.`
      );
      return;
    }

    submittingRef.current = true;
    setIsUploading(true);
    setUploadProgress(5);
    setSubmitError(null);

    let preparedUpload: SignedUploadUrlResponse | null = null;
    let finalized = false;

    try {
      // Read only the first 1 KB header to validate file signature before uploading
      const headerSlice = selectedFile.slice(0, 1024);
      const headerBytes = new Uint8Array(await headerSlice.arrayBuffer());
      const signatureCheck = validateFileSignature(
        headerBytes,
        validation.extension
      );
      if (!signatureCheck.valid) {
        const message =
          signatureCheck.error ??
          "The file content does not match its extension. Please upload a valid document.";
        setFileError(message);
        toast.error(message);
        return;
      }

      setUploadProgress(15);

      // Step 1: Request a short-lived signed upload URL & scoped storage path (JSON only)
      const effectiveShareWithFamily = isFamilyAccount
        ? selectedOwnerId === ALL_FAMILY_OWNER_OPTION
        : shareWithFamily;

      const preparePayload: Record<string, unknown> = {
        filename: selectedFile.name,
        mimeType: validation.canonicalMimeType,
        fileSize: selectedFile.size,
        displayName: customName.trim() || undefined,
        shareWithFamily: effectiveShareWithFamily,
      };
      if (isFamilyAccount) {
        preparePayload.ownerProfileId = selectedOwnerId;
      }

      const prepareRes = await fetch("/api/documents/upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(preparePayload),
      });

      const prepareData = (await prepareRes.json().catch(() => ({}))) as Partial<
        SignedUploadUrlResponse
      > & { error?: string };

      if (
        !prepareRes.ok ||
        !prepareData.documentId ||
        !prepareData.storagePath ||
        !prepareData.token
      ) {
        const message =
          prepareData.error ?? "Unable to prepare upload. Please try again.";
        setSubmitError(message);
        toast.error(message);
        return;
      }

      preparedUpload = prepareData as SignedUploadUrlResponse;
      setUploadProgress(45);

      // Step 2: Upload raw untouched file bytes directly from browser to Supabase Storage
      const uploadFile = new File([selectedFile], selectedFile.name, {
        type: preparedUpload.mimeType,
        lastModified: selectedFile.lastModified,
      });

      const supabase = createSupabaseBrowserClient();
      const { error: storageError } = await supabase.storage
        .from(STORAGE_BUCKET_NAME)
        .uploadToSignedUrl(
          preparedUpload.storagePath,
          preparedUpload.token,
          uploadFile,
          { contentType: preparedUpload.mimeType }
        );

      if (storageError) {
        await cleanupOrphanedUpload(
          preparedUpload.documentId,
          preparedUpload.storagePath
        );
        const message = "Unable to upload file to storage. Please try again.";
        setSubmitError(message);
        toast.error(message);
        return;
      }

      setUploadProgress(85);

      // Step 3: Verify object in storage and persist database metadata row
      const finalizePayload: FinalizeUploadPayload = {
        documentId: preparedUpload.documentId,
        storagePath: preparedUpload.storagePath,
        originalFilename: preparedUpload.originalFilename,
        displayName: customName.trim() || undefined,
        mimeType: preparedUpload.mimeType,
        fileSize: selectedFile.size,
        shareWithFamily: effectiveShareWithFamily,
        ...(isFamilyAccount ? { ownerProfileId: selectedOwnerId } : {}),
      };

      const finalizeRes = await fetch("/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(finalizePayload),
      });

      const finalizeData = (await finalizeRes
        .json()
        .catch(() => ({}))) as UploadApiResponse;

      if (!finalizeRes.ok || !finalizeData.document) {
        await cleanupOrphanedUpload(
          preparedUpload.documentId,
          preparedUpload.storagePath
        );
        const message =
          finalizeData.error ?? "Unable to save your document. Please try again.";
        setSubmitError(message);
        toast.error(message);
        return;
      }

      finalized = true;
      setUploadProgress(100);
      toast.success("Document uploaded successfully.");
      router.push(backHref);
      router.refresh();
    } catch {
      if (preparedUpload && !finalized) {
        await cleanupOrphanedUpload(
          preparedUpload.documentId,
          preparedUpload.storagePath
        );
      }
      const offline =
        typeof navigator !== "undefined" && navigator.onLine === false;
      const message = offline
        ? "Internet connection unavailable. Please reconnect and try again."
        : "Unable to upload. Please check your connection and try again.";
      setSubmitError(message);
      toast.error(message);
    } finally {
      submittingRef.current = false;
      setIsUploading(false);
    }
  };

  const selectedOwnerLabel =
    selectedOwnerId === ALL_FAMILY_OWNER_OPTION
      ? "All Family Members (Shared)"
      : (familyMembers.find((m) => m.id === selectedOwnerId)?.full_name ??
        "Select a family member");

  return (
    <Card className="rounded-2xl border-slate-200/90 bg-white shadow-xs dark:border-[#2e2e2e] dark:bg-[#121212]">
      <CardHeader className="space-y-1.5 pb-2">
        <CardTitle className="text-xl sm:text-2xl font-semibold text-slate-900 dark:text-white">
          Upload a Document
        </CardTitle>
        <p className="text-sm sm:text-base text-slate-600 dark:text-zinc-400">
          Files are stored in their exact original quality and never compressed or
          changed.
        </p>
      </CardHeader>

      <CardContent className="pt-4">
        <form onSubmit={handleSubmit} className="space-y-6">
          {submitError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/60 dark:text-red-200"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0 text-red-600 dark:text-red-400" />
              <span>{submitError}</span>
            </div>
          )}

          {/* Step 1: Choose File */}
          <div className="space-y-2">
            <Label className="text-base font-medium text-slate-900 dark:text-white">
              1. Choose a file from your device
            </Label>

            <input
              ref={fileInputRef}
              type="file"
              accept={SUPPORTED_ACCEPT_ATTRIBUTE}
              disabled={isUploading}
              onChange={(e) => handleFileSelection(e.target.files?.[0] ?? null)}
              className="sr-only"
              id="document-file-input"
            />

            {!selectedFile ? (
              <label
                htmlFor="document-file-input"
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!isUploading) setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  handleFileSelection(e.dataTransfer.files?.[0] ?? null);
                }}
                className={cn(
                  "flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors",
                  isDragging
                    ? "border-blue-500 bg-blue-50 dark:bg-blue-600/15"
                    : "border-blue-200 bg-blue-50/40 hover:border-blue-400 hover:bg-blue-50/70 dark:border-[#3a3a3a] dark:bg-black dark:hover:border-blue-500 dark:hover:bg-[#181818]"
                )}
              >
                <span className="mb-3 inline-flex size-14 items-center justify-center rounded-2xl bg-blue-100 text-blue-600 dark:bg-blue-600/20 dark:text-blue-400">
                  <FileUp className="size-7" aria-hidden="true" />
                </span>
                <span className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
                  Tap here to select a document
                </span>
                <span className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
                  or drag and drop a file on desktop
                </span>
                <span className="mt-3 rounded-full bg-white px-3.5 py-1 text-xs font-medium text-slate-600 border border-slate-200 dark:border-[#3a3a3a] dark:bg-[#141414] dark:text-zinc-300">
                  PDF, JPG, JPEG, PNG, DOC, DOCX, XLS, XLSX · Up to{" "}
                  {MAX_FILE_SIZE_LABEL}
                </span>
              </label>
            ) : (
              <div className="flex min-w-0 items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50/50 p-4 dark:border-blue-500/40 dark:bg-blue-600/15">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white">
                    <CheckCircle2 className="size-6" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-base font-semibold text-slate-900 dark:text-white">
                      {selectedFile.name}
                    </p>
                    <p className="text-sm text-slate-600 dark:text-zinc-400">
                      {formatFileSize(selectedFile.size)} · Ready to save
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={isUploading}
                  onClick={clearSelectedFile}
                  aria-label="Remove selected file"
                  className="size-10 shrink-0 rounded-xl text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-[#1f1f1f] dark:hover:text-white"
                >
                  <X className="size-5" />
                </Button>
              </div>
            )}

            {fileError && (
              <p className="text-sm font-medium text-red-600 dark:text-red-400" role="alert">
                {fileError}
              </p>
            )}
          </div>

          {/* Step 2: Optional Document Name */}
          <div className="space-y-2">
            <Label
              htmlFor="document-name-input"
              className="text-base font-medium text-slate-900 dark:text-white"
            >
              2. Document name{" "}
              <span className="font-normal text-slate-500 dark:text-zinc-400">
                (optional)
              </span>
            </Label>
            <Input
              id="document-name-input"
              type="text"
              value={customName}
              disabled={isUploading}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder={
                selectedFile
                  ? `Leave blank to use "${selectedFile.name}"`
                  : "e.g., Dad Passport 2026"
              }
              maxLength={160}
              className="h-12 rounded-xl border-slate-200 text-base dark:border-[#3a3a3a] dark:bg-black dark:text-white dark:placeholder:text-zinc-400"
            />
            <p className="text-sm text-slate-500 dark:text-zinc-400">
              If left blank, the original filename will be used automatically.
            </p>
          </div>

          {/* Step 3: Family Member Owner / Sharing */}
          <div className="space-y-2">
            <Label className="text-base font-medium text-slate-900 dark:text-white">
              {isFamilyAccount
                ? "3. Who does this document belong to?"
                : "3. Who can see this document?"}
            </Label>

            {isFamilyAccount ? (
              <div className="space-y-2">
                <Select
                  value={selectedOwnerId}
                  disabled={isUploading}
                  onValueChange={(value) => {
                    if (value) setSelectedOwnerId(value);
                  }}
                >
                  <SelectTrigger className="h-12 w-full rounded-xl border-slate-200 bg-white px-3.5 text-base dark:border-[#3a3a3a] dark:bg-black dark:text-white">
                    <SelectValue placeholder="Select a family member">
                      {selectedOwnerLabel}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    <SelectItem
                      value={ALL_FAMILY_OWNER_OPTION}
                      className="py-2.5 text-base font-medium"
                    >
                      All Family Members (Shared)
                    </SelectItem>
                    {familyMembers.map((member) => (
                      <SelectItem
                        key={member.id}
                        value={member.id}
                        className="py-2.5 text-base"
                      >
                        {member.full_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-sm text-slate-500 dark:text-zinc-400">
                  Choose &ldquo;All Family Members&rdquo; so everyone can view and
                  download it, or pick one specific person.
                </p>
              </div>
            ) : (
              <div
                className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
                role="radiogroup"
                aria-label="Document visibility"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={!shareWithFamily}
                  disabled={isUploading}
                  onClick={() => setShareWithFamily(false)}
                  className={cn(
                    "flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors",
                    !shareWithFamily
                      ? "border-blue-500 bg-blue-50/70 text-blue-950 dark:border-blue-500 dark:bg-blue-600/20 dark:text-white"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-[#3a3a3a] dark:bg-black dark:text-zinc-300 dark:hover:bg-[#1a1a1a]"
                  )}
                >
                  <Lock className="size-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-semibold">Only Me (Private)</p>
                    <p className="text-xs opacity-80">
                      Only {profile.full_name} and Family Account
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  role="radio"
                  aria-checked={shareWithFamily}
                  disabled={isUploading}
                  onClick={() => setShareWithFamily(true)}
                  className={cn(
                    "flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors",
                    shareWithFamily
                      ? "border-emerald-500 bg-emerald-50/70 text-emerald-950 dark:border-emerald-500 dark:bg-emerald-600/20 dark:text-white"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-[#3a3a3a] dark:bg-black dark:text-zinc-300 dark:hover:bg-[#1a1a1a]"
                  )}
                >
                  <Users className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-semibold">All Family Members</p>
                    <p className="text-xs opacity-80">
                      Visible to everyone in your family
                    </p>
                  </div>
                </button>
              </div>
            )}
          </div>

          {/* Upload Progress Bar */}
          {isUploading && (
            <div className="space-y-2 rounded-2xl border border-blue-100 bg-blue-50/60 p-4 dark:border-blue-500/40 dark:bg-blue-600/15">
              <div className="flex items-center justify-between text-sm font-medium text-blue-900 dark:text-blue-300">
                <span>Uploading safely to your vault...</span>
                <span>{uploadProgress}%</span>
              </div>
              <div
                role="progressbar"
                aria-label="Upload progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={uploadProgress}
                className="h-2.5 w-full overflow-hidden rounded-full bg-blue-100 dark:bg-[#1e1e1e]"
              >
                <div
                  className="h-full rounded-full bg-blue-600 transition-all duration-150"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}

          {/* Save & Cancel */}
          <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
            <Link
              href={backHref}
              aria-disabled={isUploading}
              onClick={(e) => {
                if (isUploading) e.preventDefault();
              }}
              className={cn(
                buttonVariants({ variant: "outline", size: "lg" }),
                "h-12 rounded-xl px-6 text-base font-medium",
                isUploading && "pointer-events-none opacity-50"
              )}
            >
              Cancel
            </Link>

            <Button
              type="submit"
              size="lg"
              disabled={isUploading}
              className="h-12 rounded-xl px-8 text-base font-semibold shadow-xs"
            >
              {isUploading ? (
                <>
                  <Loader2 className="size-5 animate-spin" aria-hidden="true" />
                  <span>Uploading...</span>
                </>
              ) : (
                <>
                  <Upload className="size-5" aria-hidden="true" />
                  <span>Save Document</span>
                </>
              )}
            </Button>
          </div>

          <div className="flex items-center gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs sm:text-sm text-slate-600 dark:border dark:border-[#2a2a2a] dark:bg-[#1a1a1a] dark:text-zinc-400">
            <ShieldCheck className="size-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <span>
              Original file bytes, filename, and quality are always preserved
              untouched.
            </span>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
