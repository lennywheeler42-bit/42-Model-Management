"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { newerUnsent, type Draft } from "./drafts";

const TYPING_PAUSE_MS = 700;
const RETRY_MS = 8000;

// What was typed in this tab, newest first choice when a page is reopened: the browser's
// Back button can show a page as it was first loaded, before the draft was saved.
const typedHere = new Map<string, unknown>();
const tabKey = (draft: Draft) => `${draft.owner}|${draft.key}`;

// Not confirmed by the server yet. Browser storage can be blocked: the server copy remains.
const unsent = {
  read: (id: string) => { try { return window.localStorage.getItem(`draft:${id}`); } catch { return null; } },
  write: (id: string, json: string) => { try { window.localStorage.setItem(`draft:${id}`, `{"at":${Date.now()},"data":${json}}`); } catch { /* server copy only */ } },
  clear: (id: string) => { try { window.localStorage.removeItem(`draft:${id}`); } catch { /* nothing kept */ } },
};

// The draft a form starts from. Call it in a useState initializer.
export const startingDraft = (draft: Draft): unknown => (typedHere.has(tabKey(draft)) ? typedHere.get(tabKey(draft)) : draft.data);

// Keeps `data` on the server as it changes (null: nothing typed, the draft is removed).
// Saves after a short pause in typing, and at once when a field loses focus (pressing
// Sign out does that first), the tab is hidden or closed, or the page is left.
// `restore` puts back text that had not reached the server when the page last closed.
export function useDraft(draft: Draft, data: Record<string, unknown> | null, restore: (data: unknown) => void) {
  const { key } = draft;
  const id = tabKey(draft);
  const json = JSON.stringify(data);
  // What the server holds: anything newer that was typed in this tab is saved again.
  const [saved, setSaved] = useState(() => JSON.stringify(draft.data ?? null));
  const [failures, setFailures] = useState(0);
  const latest = useRef(json);
  const stored = useRef(saved);
  const queue = useRef<Promise<void>>(Promise.resolve());

  const send = useCallback(async () => {
    const value = latest.current;
    if (value === stored.current) return;
    try {
      const response = await fetch("/api/dashboard/drafts", { method: "PUT", headers: { "Content-Type": "application/json" }, body: `{"key":${JSON.stringify(key)},"data":${value}}`, keepalive: true });
      if (!response.ok) throw new Error(`draft not saved (${response.status})`);
      stored.current = value;
      setSaved(value);
      if (latest.current === value) unsent.clear(id);
      setFailures(0);
    } catch {
      setFailures((count) => count + 1);
    }
  }, [key, id]);

  const onRestore = useRef(restore);
  const { savedAt } = draft;
  useEffect(() => {
    const waiting = newerUnsent(unsent.read(id), savedAt);
    if (waiting) onRestore.current(waiting.data); else unsent.clear(id);
    // Once, when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (latest.current !== json) {
      typedHere.set(id, JSON.parse(json));
      unsent.write(id, json);
    }
    latest.current = json;
    if (json === saved) return;
    // One save at a time, so an older one can never land after a newer one.
    const timer = setTimeout(() => { queue.current = queue.current.then(send); }, failures ? RETRY_MS : TYPING_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [json, saved, failures, id, send]);

  useEffect(() => {
    const soon = () => { queue.current = queue.current.then(send); };
    // The page may be gone before an earlier save finishes: do not wait for it.
    const now = () => void send();
    const hidden = () => { if (document.visibilityState === "hidden") now(); };
    document.addEventListener("focusout", soon);
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", now);
    window.addEventListener("online", soon);
    return () => {
      document.removeEventListener("focusout", soon);
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", now);
      window.removeEventListener("online", soon);
      now();
    };
  }, [send]);

  return json === saved ? (data ? "saved" : "none") : failures ? "failed" : "saving";
}

export type DraftState = ReturnType<typeof useDraft>;
