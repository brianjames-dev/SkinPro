"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { loadPrescriptionShareBlob } from "@/lib/prescriptions/loadShareBlob";
import styles from "./share.module.css";

type ShareStatus = "loading" | "ready" | "error";

function PrescriptionShareContent() {
  const token = useSearchParams().get("token") ?? "";
  const [status, setStatus] = useState<ShareStatus>("loading");
  const [error, setError] = useState<string | null>(null);
  const [shareError, setShareError] = useState<string | null>(null);
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [fileBlob, setFileBlob] = useState<Blob | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const isPdf = fileBlob?.type === "application/pdf";
  const filename = isPdf ? "prescription.pdf" : "prescription.png";

  useEffect(() => {
    let active = true;
    setFileBlob(null);
    setFileUrl(null);
    setError(null);
    setShareError(null);
    setStatus("loading");
    if (!token) {
      setStatus("error");
      setError("Missing download token.");
      return;
    }
    loadPrescriptionShareBlob(token).then((blob) => {
      if (!active) return;
      const url = URL.createObjectURL(blob);
      objectUrlRef.current = url;
      setFileBlob(blob);
      setFileUrl(url);
      setStatus("ready");
    }).catch((err: unknown) => {
      if (!active) return;
      setStatus("error");
      setError(err instanceof Error ? err.message : "Unable to load your prescription.");
    });
    return () => {
      active = false;
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, [token]);

  const handleShare = async () => {
    if (!fileBlob) return;
    setShareError(null);
    const file = new File([fileBlob], filename, { type: fileBlob.type });
    if (!window.isSecureContext || !navigator.share ||
      (navigator.canShare && !navigator.canShare({ files: [file] }))) {
      setShareError("Use Download to save this prescription on this device.");
      return;
    }
    try {
      await navigator.share({ files: [file] });
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
      setShareError(err instanceof Error ? err.message : "Unable to open share sheet.");
    }
  };

  const infoText = status === "loading" ? "Preparing your prescription..."
    : status === "error" ? error ?? "Unable to load your prescription."
    : isPdf ? "Your complete prescription is ready. Open the PDF to view every page, or download it to your device."
    : "Tap Share to send this image by text or save it to your device.";

  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <header className={styles.header}>
          <div className={styles.headerText}>
            <h1 className={styles.title}>Prescription Download</h1>
            <p className={styles.subtitle} role="status">{infoText}</p>
          </div>
          {status === "ready" && fileUrl && (
            <div className={styles.headerActions}>
              {isPdf && <a className={styles.actionButton} href={fileUrl} target="_blank" rel="noopener noreferrer">Open PDF</a>}
              <button className={styles.actionButton} type="button" onClick={handleShare}>Share</button>
              <a className={styles.actionButton} href={fileUrl} download={filename}>Download</a>
            </div>
          )}
        </header>
        {status === "ready" && fileUrl && !isPdf && (
          <img className={styles.preview} src={fileUrl} alt="Prescription preview" />
        )}
        {status === "ready" && isPdf && (
          <div className={styles.pdfReady}>PDF document · All pages included</div>
        )}
        {shareError && <p className={styles.errorText} role="alert">{shareError}</p>}
        {status === "error" && <p className={styles.errorText}>Ask the studio for a new link if this one has expired or has already been used.</p>}
      </div>
    </main>
  );
}

export default function PrescriptionSharePage() {
  return <Suspense fallback={<main className={styles.page} />}><PrescriptionShareContent /></Suspense>;
}
