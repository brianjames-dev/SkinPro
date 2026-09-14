import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import ts from 'typescript';

const source = fs.readFileSync(new URL('../../lib/session/unsavedChangesStore.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 }
});
const { createUnsavedChangesStore } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
const entry = (isDirty) => ({ isDirty, requestExit: (action) => action() });

test('all registered editors protect exit, including one whose visibility changes', () => {
  const store = createUnsavedChangesStore();
  let noteDirty = true;
  let prescriptionDirty = false;
  store.register('notes', entry(() => noteDirty));
  store.register('prescription', entry(() => prescriptionDirty));
  assert.equal(store.hasUnsavedChanges(), true);
  noteDirty = false;
  prescriptionDirty = true;
  // Exit reads live values, even before the next presentation refresh.
  assert.equal(store.hasUnsavedChanges(), true);
  store.refresh();
  assert.deepEqual(store.getSnapshot(), ['prescription']);
  prescriptionDirty = false;
  assert.equal(store.hasUnsavedChanges(), false);
});

test('an old editor cleanup cannot remove its replacement registration', () => {
  const store = createUnsavedChangesStore();
  const cleanupOld = store.register('notes', entry(() => false));
  const cleanupNew = store.register('notes', entry(() => true));
  cleanupOld();
  assert.equal(store.hasUnsavedChanges(), true);
  assert.deepEqual(store.getSnapshot(), ['notes']);
  cleanupNew();
  assert.equal(store.hasUnsavedChanges(), false);
  assert.deepEqual(store.getSnapshot(), []);
});

test('unchanged dirty state keeps a stable snapshot without re-render loops', () => {
  const store = createUnsavedChangesStore();
  let dirty = false;
  let notifications = 0;
  const unsubscribe = store.subscribe(() => notifications++);
  const cleanup = store.register('notes', entry(() => dirty));
  const initial = store.getSnapshot();
  store.refresh();
  assert.equal(store.getSnapshot(), initial);
  assert.equal(notifications, 0);
  dirty = true;
  store.refresh();
  const editing = store.getSnapshot();
  store.refresh();
  assert.equal(store.getSnapshot(), editing);
  assert.equal(notifications, 1);
  cleanup();
  assert.equal(notifications, 2);
  unsubscribe();
});
