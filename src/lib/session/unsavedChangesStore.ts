export type UnsavedEntry = {
  isDirty: () => boolean;
  requestExit: (action: () => void) => void;
};

/** A session-only registry shared by active and paused editors. */
export function createUnsavedChangesStore() {
  const entries = new Map<string, { entry: UnsavedEntry; token: symbol }>();
  const listeners = new Set<() => void>();
  let dirtyKeys: readonly string[] = [];

  const refresh = () => {
    const next = [...entries].filter(([, value]) => value.entry.isDirty()).map(([key]) => key);
    if (next.length === dirtyKeys.length && next.every((key, index) => key === dirtyKeys[index])) {
      return;
    }
    dirtyKeys = next;
    listeners.forEach((listener) => listener());
  };

  return {
    register(key: string, entry: UnsavedEntry) {
      const token = Symbol(key);
      entries.set(key, { entry, token });
      refresh();
      return () => {
        if (entries.get(key)?.token === token) {
          entries.delete(key);
          refresh();
        }
      };
    },
    getEntry: (key: string) => entries.get(key)?.entry ?? null,
    hasUnsavedChanges: () => [...entries.values()].some(({ entry }) => entry.isDirty()),
    getSnapshot: () => dirtyKeys,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    refresh
  };
}
