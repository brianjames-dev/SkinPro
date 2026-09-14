/** One in-flight request per token, including React Strict Mode effect remounts. */
const shareBlobCache = new Map<string, Promise<Blob>>();

export function loadPrescriptionShareBlob(token: string): Promise<Blob> {
  const cached = shareBlobCache.get(token);
  if (cached) return cached;
  const pending = (async () => {
    const response = await fetch(`/api/prescriptions/share-image?token=${encodeURIComponent(token)}`, {
      cache: "no-store"
    });
    if (!response.ok) {
      const data = (await response.json()) as { error?: string };
      throw new Error(data.error ?? "Unable to load your prescription.");
    }
    const blob = await response.blob();
    if (!blob.size || !["application/pdf", "image/png"].includes(blob.type)) {
      throw new Error("The prescription download is incomplete. Ask the studio for a new link.");
    }
    return blob;
  })();
  shareBlobCache.set(token, pending);
  pending.catch(() => shareBlobCache.delete(token));
  return pending;
}
