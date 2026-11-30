import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from './firebase';
import type { ScanResult } from './ai';
import type { VerdictLabel } from './verdict';

export interface HistoryEntry {
  id: string;
  createdAt: Date;
  verdict: VerdictLabel;
  risk: number;
  summary: string;
  tactics: string[];
  redactedText: string;
  route: { triage: string; expert: boolean };
  sentChars: number;
  withheld: number;
}

const scans = (uid: string) => collection(db, 'users', uid, 'scans');

/**
 * Stores only the redacted text and the redacted verdict. Raw messages never reach Firestore.
 * Returns the document id immediately; the write is queued offline and syncs later.
 */
export function saveScan(uid: string, r: ScanResult, id?: string): string {
  const ref = id ? doc(scans(uid), id) : doc(scans(uid));
  const v = r.finalRedacted;
  setDoc(ref, {
    createdAt: serverTimestamp(),
    verdict: v.verdict,
    risk: v.risk,
    summary: v.summary.slice(0, 600),
    tactics: [...new Set(v.tactics.map((t) => t.type))].slice(0, 12),
    redactedText: r.redaction.text.slice(0, 4000),
    route: { triage: r.first.source, expert: r.escalation.ran },
    sentChars: r.sentToCloud.reduce((n, s) => n + s.length, 0),
    withheld: r.redaction.items.length,
  }).catch((err) => console.warn('History save failed', err));
  return ref.id;
}

export function watchHistory(uid: string, cb: (entries: HistoryEntry[]) => void, onError: () => void): () => void {
  const q = query(scans(uid), orderBy('createdAt', 'desc'), limit(30));
  return onSnapshot(
    q,
    (snap) => {
      cb(
        snap.docs.map((d) => {
          const x = d.data({ serverTimestamps: 'estimate' });
          return {
            id: d.id,
            createdAt: x.createdAt?.toDate?.() ?? new Date(),
            verdict: x.verdict,
            risk: x.risk,
            summary: x.summary,
            tactics: x.tactics ?? [],
            redactedText: x.redactedText ?? '',
            route: x.route ?? { triage: 'rules', expert: false },
            sentChars: x.sentChars ?? 0,
            withheld: x.withheld ?? 0,
          } satisfies HistoryEntry;
        }),
      );
    },
    onError,
  );
}

export function deleteScan(uid: string, id: string): Promise<void> {
  return deleteDoc(doc(scans(uid), id));
}

export async function clearHistory(uid: string): Promise<void> {
  const snap = await getDocs(scans(uid));
  const batch = writeBatch(db);
  snap.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();
}
