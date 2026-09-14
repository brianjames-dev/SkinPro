"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useActivePanel } from "@/app/ui/ActivePanel";

type UseQueryTabSyncOptions<T extends string> = {
  key: string;
  defaultValue: T;
  values: readonly T[];
  enabled?: boolean;
};

type UseQueryTabSyncResult<T extends string> = {
  value: T;
  setValue: (next: T) => void;
  onChange: (next: T) => void;
  replaceValue: (next: T) => void;
};

export default function useQueryTabSync<T extends string>({
  key,
  defaultValue,
  values,
  enabled = true
}: UseQueryTabSyncOptions<T>): UseQueryTabSyncResult<T> {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const panelActive = useActivePanel();
  const active = panelActive && enabled;
  const resolveValue = useCallback(
    (raw: string | null): T =>
      raw && values.includes(raw as T) ? raw as T : defaultValue,
    [defaultValue, values]
  );
  const [value, updateValue] = useState<T>(() => resolveValue(searchParams.get(key)));
  const valueRef = useRef(value);
  const setValue = useCallback((next: T) => {
    valueRef.current = next;
    updateValue(next);
  }, []);

  const syncRoute = useCallback(
    (nextValue: T, mode: "push" | "replace") => {
      if (!active || window.location.pathname !== pathname) {
        return;
      }
      // Next synchronizes its hooks with native history. Read the current URL
      // so simultaneous overview/tab updates cannot overwrite one another.
      const url = new URL(window.location.href);
      if (url.searchParams.get(key) === nextValue) {
        return;
      }
      url.searchParams.set(key, nextValue);
      const nextUrl = `${url.pathname}${url.search}${url.hash}`;
      if (mode === "push") {
        window.history.pushState(null, "", nextUrl);
      } else {
        window.history.replaceState(null, "", nextUrl);
      }
    },
    [active, key, pathname]
  );

  const handleChange = useCallback((next: T) => {
    if (!active || next === valueRef.current) {
      return;
    }
    setValue(next);
    syncRoute(next, "push");
  }, [active, setValue, syncRoute]);

  const handleReplace = useCallback((next: T) => {
    if (!active) {
      return;
    }
    setValue(next);
    syncRoute(next, "replace");
  }, [active, setValue, syncRoute]);

  useEffect(() => {
    if (!active) {
      return;
    }
    const raw = searchParams.get(key);
    // A link without a tab resumes the retained selection and canonicalizes it,
    // so browser Back can later restore this exact tab rather than an ambiguity.
    if (raw === null) {
      syncRoute(valueRef.current, "replace");
      return;
    }
    const next = resolveValue(raw);
    if (next !== valueRef.current) {
      setValue(next);
    }
    // Also normalizes bookmarks for retired tabs to the current default.
    if (raw !== next) {
      syncRoute(next, "replace");
    }
  }, [active, key, resolveValue, searchParams, setValue, syncRoute]);

  return { value, setValue, onChange: handleChange, replaceValue: handleReplace };
}
