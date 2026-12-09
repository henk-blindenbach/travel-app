import { ZipArchive } from "archiver";
import { PassThrough, Readable } from "node:stream";
import { buildPhotobookManifest } from "./manifest";
import { buildBookMarkdown, buildStoryTxt } from "./texts";
import type { PhotobookSourceDay, PhotobookSourcePackage } from "./types";

export type ZipEntry = {
  name: string;
  data: Buffer | string;
};

function streamZip(entries: ZipEntry[]): ReadableStream<Uint8Array> {
  const passThrough = new PassThrough();
  const archive = new ZipArchive({ store: true });

  archive.on("error", (error) => {
    passThrough.destroy(error);
  });
  archive.pipe(passThrough);

  void (async () => {
    try {
      for (const entry of entries) {
        archive.append(entry.data, { name: entry.name });
      }
      await archive.finalize();
    } catch (error) {
      passThrough.destroy(error instanceof Error ? error : new Error("ZIP-export mislukt."));
    }
  })();

  return Readable.toWeb(passThrough) as ReadableStream<Uint8Array>;
}

/** book.md, manifest and one story.txt per day. No photos. */
export function streamTextsZip(pkg: PhotobookSourcePackage): ReadableStream<Uint8Array> {
  const entries: ZipEntry[] = [
    { name: "00_BOOK/book.md", data: buildBookMarkdown(pkg) },
    { name: "00_BOOK/manifest.json", data: `${JSON.stringify(buildPhotobookManifest(pkg), null, 2)}\n` },
  ];
  for (const day of pkg.days) {
    entries.push({ name: `${day.folderName}/story.txt`, data: buildStoryTxt(day) });
  }
  return streamZip(entries);
}

/** One day: story.txt plus the already rendered print JPEGs. */
export function streamDayPrintZip(
  day: PhotobookSourceDay,
  jpegs: { filename: string; bytes: Buffer }[],
): ReadableStream<Uint8Array> {
  const entries: ZipEntry[] = [
    { name: `${day.folderName}/story.txt`, data: buildStoryTxt(day) },
    ...jpegs.map((jpeg) => ({
      name: `${day.folderName}/${jpeg.filename}`,
      data: jpeg.bytes,
    })),
  ];
  return streamZip(entries);
}
