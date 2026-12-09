import sharp from "sharp";
import type { PhotobookSourcePackage } from "./types";

/** Long edge for a full Pixum layflat spread at about 300 dpi (28–30 cm per page). */
export const PRINT_JPEG_LONG_EDGE = 7000;
export const PRINT_JPEG_QUALITY = 85;

export function printJpegFilename(sequence: number, role: "hero" | "photo"): string {
  const index = String(Math.max(1, sequence)).padStart(2, "0");
  return role === "hero" ? `${index}_HERO.jpg` : `${index}.jpg`;
}

export function textsZipFilename(zipBasename: string): string {
  return `${zipBasename}-teksten.zip`;
}

export function dayZipFilename(zipBasename: string, folderName: string): string {
  return `${zipBasename}-${folderName}.zip`;
}

/** Point book.md and the manifest at the JPEG names that the day ZIPs actually contain. */
export function withPrintJpegNames(pkg: PhotobookSourcePackage): PhotobookSourcePackage {
  return {
    ...pkg,
    days: pkg.days.map((day) => ({
      ...day,
      photos: day.photos.map((photo) => ({
        ...photo,
        filename: printJpegFilename(photo.sequence, photo.role),
        mimeType: "image/jpeg",
      })),
    })),
  };
}

/**
 * Rotate from EXIF and fit inside 7000×7000. Photos that are already smaller stay
 * at their own size so we don't invent pixels.
 */
export async function renderPrintJpeg(original: Buffer): Promise<Buffer> {
  return sharp(original, { limitInputPixels: 120_000_000, failOn: "none" })
    .rotate()
    .resize({
      width: PRINT_JPEG_LONG_EDGE,
      height: PRINT_JPEG_LONG_EDGE,
      fit: "inside",
      withoutEnlargement: true,
    })
    .jpeg({ quality: PRINT_JPEG_QUALITY })
    .toBuffer();
}
