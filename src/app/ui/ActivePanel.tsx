"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";

const ActivePanelContext = createContext(true);

export function useActivePanel() {
  return useContext(ActivePanelContext);
}

export function ActivePanelProvider({
  active,
  children
}: {
  active: boolean;
  children: React.ReactNode;
}) {
  const parentActive = useActivePanel();
  return (
    <ActivePanelContext.Provider value={parentActive && active}>
      {children}
    </ActivePanelContext.Provider>
  );
}

/** Retain visited editors in memory; inactive descendants cannot show portals. */
export function RetainedPanel({
  active,
  children,
  restoreScroll = true
}: {
  active: boolean;
  children: React.ReactNode;
  restoreScroll?: boolean;
}) {
  const parentActive = useActivePanel();
  const visible = parentActive && active;
  const [visited, setVisited] = useState(visible);
  const scrollPosition = useRef({ x: 0, y: 0 });

  useEffect(() => {
    if (visible) {
      setVisited(true);
    }
  }, [visible]);

  useEffect(() => {
    if (!visible || !restoreScroll) {
      return;
    }
    // Capture continuously: hiding a tall panel can clamp window.scrollY before
    // an effect cleanup runs, so reading the scroll position on exit is too late.
    let listening = false;
    const rememberScroll = () => {
      scrollPosition.current = { x: window.scrollX, y: window.scrollY };
    };
    const frame = window.requestAnimationFrame(() => {
      window.scrollTo(scrollPosition.current.x, scrollPosition.current.y);
      window.addEventListener("scroll", rememberScroll, { passive: true });
      listening = true;
    });
    return () => {
      window.cancelAnimationFrame(frame);
      if (listening) {
        window.removeEventListener("scroll", rememberScroll);
      }
    };
  }, [restoreScroll, visible]);

  if (!visited && !visible) {
    return null;
  }

  return (
    <ActivePanelProvider active={active}>
      <div hidden={!visible} style={{ display: visible ? "contents" : "none" }}>
        {children}
      </div>
    </ActivePanelProvider>
  );
}
