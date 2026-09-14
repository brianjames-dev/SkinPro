"use client";

import { createContext, useContext, useEffect, useRef, useSyncExternalStore } from "react";
import { createUnsavedChangesStore, type UnsavedEntry } from "@/lib/session/unsavedChangesStore";

type UnsavedChangesContextValue = ReturnType<typeof createUnsavedChangesStore>;
const UnsavedChangesContext = createContext<UnsavedChangesContextValue | null>(null);
const EMPTY_KEYS: readonly string[] = [];
const emptySnapshot = () => EMPTY_KEYS;
const emptySubscribe = () => () => {};

export function UnsavedChangesProvider({ children }: { children: React.ReactNode }) {
  const storeRef = useRef<UnsavedChangesContextValue | null>(null);
  if (storeRef.current === null) {
    storeRef.current = createUnsavedChangesStore();
  }
  const store = storeRef.current;

  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      // Read every editor, including hidden tabs, at the moment of exit.
      if (store.hasUnsavedChanges()) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [store]);

  return <UnsavedChangesContext.Provider value={store}>{children}</UnsavedChangesContext.Provider>;
}

export function useUnsavedChangesContext() {
  return useContext(UnsavedChangesContext);
}

export function useUnsavedChangesSummary() {
  const store = useUnsavedChangesContext();
  return useSyncExternalStore(
    store?.subscribe ?? emptySubscribe,
    store?.getSnapshot ?? emptySnapshot,
    emptySnapshot
  );
}

export function useUnsavedChangesRegistry(key: string, entry: UnsavedEntry) {
  const store = useUnsavedChangesContext();
  const currentEntry = useRef(entry);
  currentEntry.current = entry;

  useEffect(() => store?.register(key, {
    isDirty: () => currentEntry.current.isDirty(),
    requestExit: (action) => currentEntry.current.requestExit(action)
  }), [store, key]);

  useEffect(() => {
    store?.refresh();
  });
}
