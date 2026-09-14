"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import Home from "./home";
import ClientsDashboard from "./clients/clients-dashboard";
import { RetainedPanel } from "./ui/ActivePanel";
import {
  UnsavedChangesProvider,
  useUnsavedChangesSummary
} from "./ui/UnsavedChangesContext";
import Notice from "./ui/Notice";

const DRAFT_LABELS: Record<string, string> = {
  "quick-notes": "Quick Notes",
  "quick-note-editor": "Quick Notes",
  "dashboard-note-editor": "Client Notes",
  "profile-note-editor": "client workspace notes",
  notes: "Client Notes",
  clients: "client workspace"
};

function SessionViews() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const homeUrl = useRef("/");
  const dirtyKeys = useUnsavedChangesSummary();
  const visibleDirtyKeys = dirtyKeys.filter((key) =>
    key !== "profile-note-editor" || !dirtyKeys.includes("clients")
  );

  useEffect(() => {
    if (pathname === "/") {
      const query = searchParams.toString();
      homeUrl.current = query ? `/?${query}` : "/";
    }
  }, [pathname, searchParams]);

  return (
    <>
      {visibleDirtyKeys.length > 0 && (
        <Notice>
          Unsaved changes in {visibleDirtyKeys.map((key) => DRAFT_LABELS[key] ?? key).join(", ")}.
        </Notice>
      )}
      <RetainedPanel active={pathname === "/"} restoreScroll={false}>
        <main><Home /></main>
      </RetainedPanel>
      <RetainedPanel active={pathname === "/clients"} restoreScroll={false}>
        <main>
          <div style={{ marginBottom: "16px" }}>
            <Link href={homeUrl.current} scroll={false}>Back to Dashboard</Link>
          </div>
          <ClientsDashboard />
        </main>
      </RetainedPanel>
    </>
  );
}

/** Lives above both routes; a full reload starts a new, empty editing session. */
export default function ApplicationSession({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname !== "/" && pathname !== "/clients") {
    // Auth and public sharing pages do not retain hidden client information.
    return children;
  }
  return (
    <UnsavedChangesProvider>
      <SessionViews />
    </UnsavedChangesProvider>
  );
}
