import { Check, CloudOff, LoaderCircle } from "lucide-react";
import type { DraftState } from "./use-draft";

// Says whether what was typed is kept.
export function DraftNote({ state, saved = "Draft saved. It will be here when you come back, even if you sign out or close the browser." }: { state: DraftState; saved?: string }) {
  return <p role="status" className={`flex items-start gap-1.5 text-xs leading-5 ${state === "failed" ? "text-[#b3261e]" : "text-[#6b6d66]"}`}>
    {state === "saved" ? <><Check size={13} className="mt-1 shrink-0 text-[#4f7a54]" aria-hidden />{saved}</>
      : state === "saving" ? <><LoaderCircle size={13} className="mt-1 shrink-0" aria-hidden />Saving your draft…</>
        : state === "failed" ? <><CloudOff size={13} className="mt-1 shrink-0" aria-hidden />Your draft is not saved yet. Check your connection and keep this page open; it tries again by itself.</> : null}
  </p>;
}
