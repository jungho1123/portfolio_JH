export const IMAGE_LIMIT = 4_500_000;
export const SVG_MIME = "image/svg+xml";
export const allowedImages = [
  "image/jpeg",
  "image/png",
  "image/webp",
  SVG_MIME,
];
export const IMAGE_ACCEPT = [...allowedImages, ".svg"].join(",");

const configuredPdfLimit = Number(process.env.RESUME_MAX_BYTES || 10_000_000);
export const PDF_LIMIT =
  Number.isSafeInteger(configuredPdfLimit) && configuredPdfLimit > 0
    ? configuredPdfLimit
    : 10_000_000;
