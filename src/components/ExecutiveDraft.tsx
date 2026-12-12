import { useEffect, useState, type ReactNode } from 'react';
import { DetailDialog } from '../site/ui';

type RecordVersion = { _id: string; __v: number; slug: string };
type Draft<T> = { revision: number; changes: Partial<T> };

function readDraft<T>(key: string): Draft<T> | null {
  try {
    const stored = JSON.parse(localStorage.getItem(key) || 'null');
    return stored && Number.isInteger(stored.revision) && stored.changes && typeof stored.changes === 'object' ? stored : null;
  } catch { return null; }
}

function changesFor<T extends RecordVersion>(initial: T, form: T): Partial<T> {
  const identity = new Set(['_id', '__v', 'slug', 'cohorts']);
  return Object.fromEntries(Object.entries(form).filter(([field, value]) =>
    !identity.has(field) && JSON.stringify(value) !== JSON.stringify(initial[field as keyof T]))) as Partial<T>;
}

export function useExecutiveDraft<T extends RecordVersion>(key: string, initial: T) {
  const [form, setForm] = useState(initial);
  const [recovery, setRecovery] = useState(() => readDraft<T>(key));
  const [storageFailed, setStorageFailed] = useState(false);
  const changes = changesFor(initial, form);
  const dirty = !!Object.keys(changes).length;
  const serialised = JSON.stringify(changes);
  useEffect(() => {
    if (!dirty && recovery) return;
    try {
      if (!dirty) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify({ revision: initial.__v, changes: JSON.parse(serialised) }));
      setStorageFailed(false);
    } catch { setStorageFailed(true); }
  }, [key, initial.__v, dirty, recovery, serialised]);

  function restore() {
    if (!recovery) return;
    setForm({ ...initial, ...recovery.changes, _id: initial._id, __v: initial.__v, slug: initial.slug });
    setRecovery(null);
  }
  function discard() {
    setRecovery(null);
    if (!dirty) {
      try { localStorage.removeItem(key); } catch { setStorageFailed(true); }
    }
  }
  function save(submit: (form: T, committed: () => void) => Promise<boolean>) {
    return submit(form, () => {
      try {
        if (JSON.stringify(readDraft<T>(key)?.changes || {}) === serialised) localStorage.removeItem(key);
      } catch { /* The program was already saved on the server. */ }
    });
  }
  return { form, setForm, recovery, dirty, storageFailed, revisionChanged: !!recovery && recovery.revision !== initial.__v, restore, discard, save };
}

export function ExecutiveDraftTools({ recovery, revisionChanged, dirty, storageFailed, restore, discard, children }: {
  recovery: boolean; revisionChanged: boolean; dirty: boolean; storageFailed: boolean;
  restore: () => void; discard: () => void; children: ReactNode;
}) {
  const [source, setSource] = useState<HTMLButtonElement | null>(null);
  return <div className="executive-draft-tools" aria-label="Draft and preview">
    {recovery && <div className="executive-editor-row">
      <p>{revisionChanged ? 'A saved version changed elsewhere. Restore your browser draft to review your edits.' : 'An unsaved draft is available on this browser.'}</p>
      <button type="button" onClick={restore}>Restore draft</button>
      <button type="button" onClick={discard}>Discard draft</button>
    </div>}
    {storageFailed ? <p role="status">This browser could not keep a draft. Save your changes before leaving.</p>
      : dirty && <p role="status">Draft saved on this browser.</p>}
    <button type="button" className="action action-secondary" onClick={event => setSource(event.currentTarget)}>Preview current edits</button>
    {source && <DetailDialog fullScreen title="Preview current edits" source={source} onClose={() => setSource(null)}>
      <div className="executive-inline-preview">{children}</div>
    </DetailDialog>}
  </div>;
}
