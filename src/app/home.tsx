"use client";

import DashboardClients from "./dashboard-clients";
import DashboardQuickNotes from "./dashboard-quick-notes";
import DashboardNotes from "./dashboard-notes";
import styles from "./clients/clients.module.css";
import TogglePill from "./ui/TogglePill";
import useQueryTabSync from "../lib/hooks/useQueryTabSync";
import Notice from "./ui/Notice";
import { RetainedPanel } from "./ui/ActivePanel";

type RootTab = "quick-notes" | "notes" | "clients";
const ROOT_TAB_IDS: RootTab[] = ["quick-notes", "notes", "clients"];
const ROOT_TABS: { id: RootTab; label: string }[] = [
  { id: "quick-notes", label: "Quick Notes" },
  { id: "notes", label: "Client Notes" },
  { id: "clients", label: "Clients" }
];

export default function Home() {
  const { value: rootTab, onChange: handleRootTabChange } = useQueryTabSync({
    key: "tab",
    defaultValue: "quick-notes",
    values: ROOT_TAB_IDS
  });
  const rootTabs = (
    <TogglePill
      className={`${styles.sectionTabs} ${styles.rootTabs}`}
      buttonClassName={styles.tabButton}
      buttonActiveClassName={styles.tabButtonActive}
      value={rootTab}
      onChange={handleRootTabChange}
      items={ROOT_TABS}
    />
  );

  return (
    <div className={styles.page}>
      <header className={styles.homeHeader}>
        <div>
          <h1 className={styles.homeTitle}>SkinPro Web</h1>
          <Notice>
            Local web UI backed by the existing SkinPro database and SkinProData folder.
          </Notice>
        </div>
      </header>
      <RetainedPanel active={rootTab === "quick-notes"}>
        <DashboardQuickNotes rootTabs={rootTabs} />
      </RetainedPanel>
      <RetainedPanel active={rootTab === "notes"}>
        <DashboardNotes rootTabs={rootTabs} />
      </RetainedPanel>
      <RetainedPanel active={rootTab === "clients"}>
        <DashboardClients rootTabs={rootTabs} />
      </RetainedPanel>
    </div>
  );
}
