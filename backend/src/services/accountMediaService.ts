import { HttpError } from "../middleware/errorHandler.js";

const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB strict decoded limit
const MAX_SUPPORT_ATTACHMENT_BYTES = 1 * 1024 * 1024; // 1 MB

export type AllowedImageMime = "image/jpeg" | "image/png" | "image/webp";

function detectMagicMime(buf: Buffer): AllowedImageMime | null {
  if (buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }

  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }

  return null;
}

export function validateAndSanitizeImageUpload(input: {
  declaredMime: AllowedImageMime;
  base64Data: string;
  kind: "avatar" | "support_attachment";
}): {
  mimeType: AllowedImageMime;
  byteLength: number;
  dataUri: string;
} {
  const maxBytes =
    input.kind === "avatar" ? MAX_AVATAR_BYTES : MAX_SUPPORT_ATTACHMENT_BYTES;

  // Strip optional data URI prefix safely before strict base64 validation
  const cleaned = input.base64Data
    .replace(/^data:[^;]+;base64,/i, "")
    .replace(/\s+/g, "");

  if (!/^[A-Za-z0-9+/]+=*$/.test(cleaned)) {
    throw new HttpError(
      400,
      "INVALID_IMAGE_ENCODING",
      "Uploaded image payload must be valid base64."
    );
  }

  const buffer = Buffer.from(cleaned, "base64");
  if (buffer.length === 0 || buffer.length > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    throw new HttpError(
      400,
      "IMAGE_TOO_LARGE",
      `Image must be non-empty and under ${maxMb} MB.`
    );
  }

  const detectedMime = detectMagicMime(buffer);
  if (!detectedMime) {
    throw new HttpError(
      400,
      "UNSUPPORTED_IMAGE_CONTENT",
      "File content is not a valid JPEG, PNG, or WebP image."
    );
  }

  if (detectedMime !== input.declaredMime) {
    throw new HttpError(
      400,
      "IMAGE_MIME_MISMATCH",
      `File bytes (${detectedMime}) do not match declared MIME type (${input.declaredMime}).`
    );
  }

  const canonicalBase64 = buffer.toString("base64");
  return {
    mimeType: detectedMime,
    byteLength: buffer.length,
    dataUri: `data:${detectedMime};base64,${canonicalBase64}`,
  };
}

