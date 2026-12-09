"use client";

import { useEffect, useState } from "react";

type PreviewDay = {
  id: string;
  dayNumber: number;
  date: string;
  title: string;
  photoCount: number;
  zipFilename: string;
};

type PreviewResponse = {
  ok?: boolean;
  textsZipFilename?: string;
  dayCount?: number;
  photoCount?: number;
  days?: PreviewDay[];
  warnings?: { code: string; message: string }[];
  errors?: { code: string; message: string }[];
  error?: string;
};

export function PhotobookSourceExport({ tripId }: { tripId: string }) {
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [loadError, setLoadError] = useState("");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch(`/api/trips/${tripId}/photobook-export?preview=1`);
        const data = (await response.json()) as PreviewResponse;
        if (cancelled) return;
        if (!response.ok || data.ok === false) {
          setLoadError(data.errors?.map((item) => item.message).join(" ") || data.error || "Export niet mogelijk.");
          setPreview(data);
          return;
        }
        setPreview(data);
      } catch (err) {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : "Export kon niet worden geladen.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tripId]);

  async function download(key: string, url: string, filename: string) {
    if (busyKey) return;
    setBusyKey(key);
    setMessage("");
    setError("");
    try {
      const response = await fetch(url);
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as PreviewResponse;
        throw new Error(data.error || "Export mislukt.");
      }
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = filename;
      anchor.click();
      URL.revokeObjectURL(objectUrl);
      setMessage(`${filename} staat klaar.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export mislukt.");
    } finally {
      setBusyKey(null);
    }
  }

  const days = preview?.days || [];
  const warnings = (preview?.warnings || []).map((item) => item.message);

  return (
    <section className="planner-card photobook-source-export">
      <div className="planner-card-heading">
        <div>
          <p className="eyebrow blue">Pixum</p>
          <h2>Fotoboek exporteren</h2>
        </div>
        <button
          className="secondary-button"
          type="button"
          disabled={Boolean(busyKey) || !preview?.ok}
          onClick={() => void download(
            "texts",
            `/api/trips/${tripId}/photobook-export?part=texts`,
            preview?.textsZipFilename || "fotoboek-teksten.zip",
          )}
        >
          {busyKey === "texts" ? "Bezig…" : "Download teksten"}
        </button>
      </div>
      <p className="journal-intro">
        Per dag een ZIP met afdruk-JPEG’s: lange zijde maximaal 7000 pixels, kwaliteit 85, rechtgezet.
        Kleinere foto’s blijven op hun eigen maat. Daarnaast één kleine ZIP met <code>book.md</code> en de
        dagteksten. Geen originelen en geen paginalayout. Een volle dag kan een minuut duren; de download
        start pas als die dag klaar is.
      </p>
      {warnings.length ? <p className="form-message" role="status">{warnings.join(" · ")}</p> : null}
      {loadError ? <p className="form-message" role="alert">{loadError}</p> : null}
      {!preview && !loadError ? <p className="form-message">Dagen laden…</p> : null}
      {days.length ? (
        <ol className="photobook-day-downloads">
          {days.map((day) => (
            <li key={day.id}>
              <div>
                <b>Dag {day.dayNumber}{day.title ? ` · ${day.title}` : ""}</b>
                <small>{day.photoCount} {day.photoCount === 1 ? "foto" : "foto’s"}{day.date ? ` · ${day.date}` : ""}</small>
              </div>
              <button
                className="secondary-button"
                type="button"
                disabled={Boolean(busyKey)}
                onClick={() => void download(
                  day.id,
                  `/api/trips/${tripId}/photobook-export?part=day&dayId=${day.id}`,
                  day.zipFilename,
                )}
              >
                {busyKey === day.id ? "Bezig…" : "Download dag"}
              </button>
            </li>
          ))}
        </ol>
      ) : null}
      {message ? <p className="form-message" role="status">{message}</p> : null}
      {error ? <p className="form-message" role="alert">{error}</p> : null}
    </section>
  );
}
