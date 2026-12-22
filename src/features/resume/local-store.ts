import type { ResumeContent, ResumeDesign, ResumeFlow } from '@/features/resume/schema';

export interface LocalDraft {
  localId: string;
  cloudId: string | null;
  title: string;
  templateSlug: string;
  flow: ResumeFlow;
  content: ResumeContent;
  design: ResumeDesign;
  paper: 'A4' | 'Letter';
  baseVersion: number;
  dirty: boolean;
  updatedAt: string;
  remoteUpdatedAt: string | null;
}

const DB_NAME = 'queensguard_resume_local_v1';
const STORE_NAME = 'drafts';
const LS_PREFIX = 'qg_local_draft_';
const LAST_KEY = 'qg_last_local_draft';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('NO_IDB'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: 'localId' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IDB_OPEN_FAILED'));
  });
}

async function idbOp<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, mode);
    const req = fn(tx.objectStore(STORE_NAME));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IDB_OP_FAILED'));
    tx.oncomplete = () => { try { db.close(); } catch { /* ignore */ } };
  });
}

export async function saveLocalDraft(draft: LocalDraft): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    await idbOp('readwrite', (s) => s.put(draft));
  } catch {
    try {
      window.localStorage.setItem(`${LS_PREFIX}${draft.localId}`, JSON.stringify(draft));
    } catch {
      // Quota exceeded or private mode — last-resort handled by caller UI warning.
    }
  }
  try {
    window.localStorage.setItem(`${LS_PREFIX}${draft.localId}`, JSON.stringify(draft));
    window.localStorage.setItem(LAST_KEY, draft.localId);
  } catch {
    // ignore storage quota errors; IDB may still have succeeded
  }
}

export async function getLocalDraft(localId: string): Promise<LocalDraft | null> {
  if (typeof window === 'undefined') return null;
  try {
    const rec = await idbOp<LocalDraft | undefined>('readonly', (s) => s.get(localId));
    if (rec) return rec;
  } catch {
    // fall through to localStorage
  }
  try {
    const raw = window.localStorage.getItem(`${LS_PREFIX}${localId}`);
    return raw ? (JSON.parse(raw) as LocalDraft) : null;
  } catch {
    return null;
  }
}

export async function listLocalDrafts(): Promise<LocalDraft[]> {
  if (typeof window === 'undefined') return [];
  let drafts: LocalDraft[] = [];
  try {
    drafts = await idbOp<LocalDraft[]>('readonly', (s) => s.getAll());
  } catch {
    drafts = [];
  }
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (!k || !k.startsWith(LS_PREFIX)) continue;
      const raw = window.localStorage.getItem(k);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as LocalDraft;
      if (parsed && parsed.localId && !drafts.some((d) => d.localId === parsed.localId)) drafts.push(parsed);
    }
  } catch {
    // ignore
  }
  return drafts.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

export async function deleteLocalDraft(localId: string): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    await idbOp('readwrite', (s) => s.delete(localId));
  } catch {
    // ignore
  }
  try {
    window.localStorage.removeItem(`${LS_PREFIX}${localId}`);
  } catch {
    // ignore
  }
}

export function readLastLocalDraftId(): string | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage.getItem(LAST_KEY) : null;
  } catch {
    return null;
  }
}

export function makeLocalDraft(opts: { localId?: string; title?: string; templateSlug?: string; flow?: ResumeFlow; content: ResumeContent; design: ResumeDesign }): LocalDraft {
  return {
    localId: opts.localId ?? (typeof crypto !== 'undefined' ? crypto.randomUUID() : `loc-${Date.now()}`),
    cloudId: null,
    title: opts.title || 'My resume',
    templateSlug: opts.templateSlug || opts.design.templateSlug || 'ats-classic',
    flow: opts.flow ?? 'general',
    content: opts.content,
    design: opts.design,
    paper: 'A4',
    baseVersion: 0,
    dirty: true,
    updatedAt: new Date().toISOString(),
    remoteUpdatedAt: null,
  };
}
