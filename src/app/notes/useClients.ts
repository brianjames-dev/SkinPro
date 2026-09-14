"use client";

import { useEffect, useState } from "react";
import { onDataChanged } from "@/lib/clientEvents";
import { useActivePanel } from "../ui/ActivePanel";
import type { ClientOption } from "./note-model";

export default function useClients() {
  const active = useActivePanel();
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  useEffect(() => onDataChanged(({ scope }) => {
    if (scope === "clients") setRevision((value) => value + 1);
  }), []);
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    setLoading(true);
    void (async () => {
      try {
        const response = await fetch("/api/clients?limit=10000", { signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Could not load clients.");
        if (!controller.signal.aborted) { setClients(data.clients ?? []); setError(null); }
      } catch (error) {
        if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Could not load clients.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [active, revision]);
  return { clients, loading, error };
}
