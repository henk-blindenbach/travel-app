import { NextResponse } from "next/server";
import { contentDispositionAttachment } from "../../../../../lib/share-export";
import { validUuid } from "../../../../../lib/journal";
import { OriginalFetchError, fetchOriginal } from "../../../../../lib/scaleway";
import {
  collectPhotobookSource,
  dayZipFilename,
  renderPrintJpeg,
  softValidatePackage,
  streamDayPrintZip,
  streamTextsZip,
  textsZipFilename,
  validateOriginalsAccessible,
  withPrintJpegNames,
} from "../../../../../lib/photobook-source";
import { createClient } from "../../../../../lib/supabase/server";

export const runtime = "nodejs";
export const maxDuration = 300;

function zipResponse(stream: ReadableStream<Uint8Array>, filename: string) {
  return new NextResponse(stream, {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": contentDispositionAttachment(filename),
      "Cache-Control": "private, no-store",
    },
  });
}

export async function GET(request: Request, { params }: { params: Promise<{ tripId: string }> }) {
  try {
    const { tripId } = await params;
    if (!validUuid(tripId)) {
      return NextResponse.json({ error: "Ongeldige reis." }, { status: 400 });
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Niet ingelogd." }, { status: 401 });

    const collected = await collectPhotobookSource(supabase, tripId);
    if (!collected) return NextResponse.json({ error: "Reis niet gevonden." }, { status: 404 });

    const pkg = withPrintJpegNames(collected.package);
    const soft = softValidatePackage(pkg, collected.warnings);
    const url = new URL(request.url);
    const preview = url.searchParams.get("preview") === "1";

    if (preview) {
      const photoCount = pkg.days.reduce((sum, day) => sum + day.photos.length, 0);
      return NextResponse.json({
        textsZipFilename: textsZipFilename(pkg.zipBasename),
        dayCount: pkg.days.length,
        photoCount,
        days: pkg.days.map((day) => ({
          id: day.id,
          dayNumber: day.dayNumber,
          date: day.date,
          title: day.title,
          photoCount: day.photos.length,
          zipFilename: dayZipFilename(pkg.zipBasename, day.folderName),
        })),
        warnings: soft.warnings,
        errors: soft.errors,
        ok: soft.errors.length === 0,
      });
    }

    if (soft.errors.length) {
      return NextResponse.json(
        {
          error: soft.errors[0]?.message || "Export niet mogelijk.",
          errors: soft.errors,
          warnings: soft.warnings,
        },
        { status: 422 },
      );
    }

    const part = url.searchParams.get("part");
    if (part === "texts") {
      return zipResponse(streamTextsZip(pkg), textsZipFilename(pkg.zipBasename));
    }

    if (part === "day") {
      const dayId = url.searchParams.get("dayId");
      if (!validUuid(dayId)) {
        return NextResponse.json({ error: "Kies een reisdag om te exporteren." }, { status: 400 });
      }
      const day = pkg.days.find((item) => item.id === dayId);
      if (!day) {
        return NextResponse.json({ error: "Deze dag heeft geen fotoboek-kandidaten." }, { status: 404 });
      }

      const originalErrors = await validateOriginalsAccessible({ ...pkg, days: [day] });
      if (originalErrors.length) {
        return NextResponse.json(
          {
            error: originalErrors[0]?.message || "Een of meer originalen zijn niet bereikbaar.",
            errors: originalErrors,
          },
          { status: 422 },
        );
      }

      const jpegs: { filename: string; bytes: Buffer }[] = [];
      for (const photo of day.photos) {
        try {
          const original = await fetchOriginal(photo.originalObjectKey);
          jpegs.push({ filename: photo.filename, bytes: await renderPrintJpeg(original) });
        } catch (error) {
          const detail = error instanceof OriginalFetchError
            ? error.message
            : "De afdruk-JPEG kon niet worden gemaakt.";
          return NextResponse.json(
            { error: `${photo.originalFilename}: ${detail}` },
            { status: 422 },
          );
        }
      }

      return zipResponse(
        streamDayPrintZip(day, jpegs),
        dayZipFilename(pkg.zipBasename, day.folderName),
      );
    }

    return NextResponse.json(
      { error: "Kies de teksten of één reisdag. De hele reis past niet in één ZIP." },
      { status: 400 },
    );
  } catch (error) {
    const message = error instanceof Error && error.message
      ? error.message
      : "Fotoboek-export mislukt.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
