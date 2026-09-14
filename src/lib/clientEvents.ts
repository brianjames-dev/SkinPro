export type DataChange = {
  scope: "clients" | "notes" | "quick-notes";
  clientId?: number;
};

const EVENT_NAME = "skinpro:data-changed";

export function notifyDataChanged(change: DataChange) {
  window.dispatchEvent(new CustomEvent<DataChange>(EVENT_NAME, { detail: change }));
}

export function onDataChanged(listener: (change: DataChange) => void) {
  const handler = (event: Event) => listener((event as CustomEvent<DataChange>).detail);
  window.addEventListener(EVENT_NAME, handler);
  return () => window.removeEventListener(EVENT_NAME, handler);
}
