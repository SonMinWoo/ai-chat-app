export type InlineImage = {
  src: string;
  mimeType: string;
};

const MAX_IMAGES = 8;
const MAX_DEPTH = 8;
const MIN_BASE64_LENGTH = 64;

const IMAGE_MIME = /^image\/[a-z0-9][a-z0-9.+-]*$/i;
const DATA_URL =
  /^data:(image\/[a-z0-9][a-z0-9.+-]*)(?:;charset=[^;,]+)?;base64,([a-z0-9+/=\s_-]+)$/i;
const EMBEDDED_DATA_URL =
  /data:image\/[a-z0-9][a-z0-9.+-]*(?:;charset=[^;,]+)?;base64,[a-z0-9+/=\s_-]+/gi;

export function presentResponse(value: unknown): { images: InlineImage[]; text: string } {
  const images: InlineImage[] = [];
  const redacted = redact(value, images, 0);
  return { images, text: JSON.stringify(redacted, null, 2) };
}

function redact(value: unknown, images: InlineImage[], depth: number): unknown {
  if (depth > MAX_DEPTH) return value;
  if (typeof value === "string") return redactString(value, images, depth);
  if (Array.isArray(value)) return value.map((item) => redact(item, images, depth + 1));
  if (!isRecord(value)) return value;

  const image = imageFromRecord(value);
  if (image) {
    pushImage(images, image);
    const next = { ...value };
    if (typeof next.data === "string") next.data = `[${image.mimeType}]`;
    if (typeof next.blob === "string") next.blob = `[${image.mimeType}]`;
    return next;
  }

  const next: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    next[key] = redact(entry, images, depth + 1);
  }
  return next;
}

function redactString(value: string, images: InlineImage[], depth: number): string {
  const direct = parseDataUrl(value);
  if (direct) {
    pushImage(images, direct);
    return `[${direct.mimeType}]`;
  }

  const sniffed = sniffImage(value);
  if (sniffed) {
    pushImage(images, sniffed);
    return `[${sniffed.mimeType}]`;
  }

  const trimmed = value.trim();
  if ((trimmed.startsWith("{") || trimmed.startsWith("[")) && trimmed.length > MIN_BASE64_LENGTH) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      const before = images.length;
      const redacted = redact(parsed, images, depth + 1);
      if (images.length > before) return JSON.stringify(redacted);
    } catch {
      // The text is not JSON, so the original string stays in the response.
    }
  }

  return value.replace(EMBEDDED_DATA_URL, (match) => {
    const parsed = parseDataUrl(match);
    if (!parsed) return match;
    pushImage(images, parsed);
    return `[${parsed.mimeType}]`;
  });
}

function imageFromRecord(value: Record<string, unknown>): InlineImage | null {
  const payload = typeof value.data === "string" ? value.data : typeof value.blob === "string" ? value.blob : "";
  if (!payload) return null;

  const declared = typeof value.mimeType === "string" && isImageMime(value.mimeType) ? value.mimeType : "";
  if (!declared && value.type !== "image") return null;

  const sniffed = sniffImage(payload);
  const mimeType = declared || sniffed?.mimeType || "";
  if (!isImageMime(mimeType)) return null;

  if (payload.trim().startsWith("data:")) return parseDataUrl(payload);
  const normalized = normalizeBase64(payload);
  if (!normalized) return null;
  return { mimeType, src: `data:${mimeType};base64,${normalized}` };
}

function parseDataUrl(value: string): InlineImage | null {
  const match = DATA_URL.exec(value.trim());
  if (!match) return null;
  const mimeType = match[1].toLowerCase();
  const normalized = normalizeBase64(match[2]);
  if (!normalized) return null;
  return { mimeType, src: `data:${mimeType};base64,${normalized}` };
}

function sniffImage(value: string): InlineImage | null {
  const normalized = normalizeBase64(value);
  if (!normalized || normalized.length < MIN_BASE64_LENGTH) return null;
  const mimeType = mimeFromBytes(prefixBytes(normalized));
  if (!mimeType) return null;
  return { mimeType, src: `data:${mimeType};base64,${normalized}` };
}

function prefixBytes(base64: string): Uint8Array | null {
  try {
    const binary = atob(base64.slice(0, 24));
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

function mimeFromBytes(bytes: Uint8Array | null): string | null {
  if (!bytes || bytes.length < 4) return null;
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return "image/gif";
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) return "image/bmp";
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

function normalizeBase64(value: string): string | null {
  const compact = value.trim().replace(/\s/g, "").replace(/-/g, "+").replace(/_/g, "/");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(compact)) return null;
  const remainder = compact.length % 4;
  if (remainder === 1) return null;
  return remainder === 0 ? compact : `${compact}${"=".repeat(4 - remainder)}`;
}

function isImageMime(value: string): boolean {
  return IMAGE_MIME.test(value);
}

function pushImage(images: InlineImage[], image: InlineImage) {
  if (images.length < MAX_IMAGES) images.push(image);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
