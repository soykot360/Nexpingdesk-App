// The app's own updates: what the Rust side found, and the progress of installing it.
import { useSyncExternalStore } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { errorText } from "./api";

export interface Found {
  version: string;
  /** The changelog section of that version (Markdown). */
  notes: string;
}
export interface Updates {
  found: Found | null;
  installing: boolean;
  /** False for a copy that was not installed from a package. */
  supported: boolean;
  /** Download progress in percent; null while it is unknown. */
  progress: number | null;
  /** Why the last install failed. */
  error: string | null;
}

let current: Updates = { found: null, installing: false, supported: true, progress: null, error: null };
const listeners = new Set<() => void>();
function set(patch: Partial<Updates>) {
  current = { ...current, ...patch };
  for (const l of listeners) l();
}

let started = false;
function start() {
  if (started) return;
  started = true;
  void listen<Found | null>("update-found", (e) => set({ found: e.payload }));
  void listen<number | null>("update-progress", (e) => set({ installing: true, progress: e.payload }));
  void listen<string>("update-failed", (e) => set({ installing: false, progress: null, error: e.payload }));
  void invoke<Omit<Updates, "error">>("update_state").then(set, () => {});
}

export function useUpdates(): Updates {
  start();
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}

export const checkForUpdate = async () => {
  const found = await invoke<Found | null>("update_check");
  set({ found });
  return found;
};

export const installUpdate = async () => {
  set({ installing: true, progress: null, error: null });
  try {
    await invoke<void>("update_install");
  } catch (e) {
    set({ installing: false, progress: null, error: errorText(e) });
  }
};

export type NoteBlock = { kind: "heading" | "text"; text: string } | { kind: "list"; items: string[] };

/** The few Markdown forms the changelog uses, as plain text blocks (never HTML). */
export function parseNotes(md: string): NoteBlock[] {
  const out: NoteBlock[] = [];
  const plain = (s: string) => s.replace(/\*\*|`/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").trim();
  let open = false; // the last block still takes wrapped lines
  for (const line of md.split(/\r?\n/)) {
    const last = out[out.length - 1];
    if (line.trim() === "") open = false;
    else if (/^#+\s/.test(line)) {
      out.push({ kind: "heading", text: plain(line.replace(/^#+/, "")) });
      open = false;
    } else if (/^[-*]\s/.test(line)) {
      const item = plain(line.slice(2));
      if (last?.kind === "list") last.items.push(item);
      else out.push({ kind: "list", items: [item] });
      open = true;
    } else if (open && last?.kind === "list") last.items.push(`${last.items.pop() ?? ""} ${plain(line)}`);
    else if (open && last?.kind === "text") last.text += ` ${plain(line)}`;
    else {
      out.push({ kind: "text", text: plain(line) });
      open = true;
    }
  }
  return out;
}
