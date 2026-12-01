/**
 * Application data file storage (Tauri only).
 * The full app state is saved to app-data.json in the app's local data folder by Rust commands
 * (src-tauri/src/lib.rs). Next to it: app-data.prev.json (the save before), app-data.lastgood.json
 * (the last save that had customers or quotes) and app-data.log (every load/save).
 * This file is the reliable store: WebView localStorage can come back empty after a restart.
 */

import type { AppState } from "./types";

/** Top-level key stamped into the saved JSON so the newer of file / localStorage wins on startup. */
export const SAVED_AT_KEY = "savedAt";

export type SavedState = AppState & { [SAVED_AT_KEY]?: number };

export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

async function invokeCmd<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

/** True when the state holds real work (customers or quotes), not just the starter defaults. */
export function stateHasData(s: Partial<AppState> | null | undefined): boolean {
  return !!s && ((Array.isArray(s.customers) && s.customers.length > 0) || (Array.isArray(s.quotes) && s.quotes.length > 0));
}

/**
 * Which copy to open on startup: the saved file or what localStorage held.
 * Real data always beats an empty/starter state; when both have data the newer stamp wins
 * (an unstamped file is older than any stamped localStorage, and loses to unstamped data in localStorage).
 */
export function chooseStartupSource(
  file: SavedState | null,
  local: { savedAt: number; hasData: boolean }
): "file" | "local" {
  if (!file) return "local";
  const fileHasData = stateHasData(file);
  if (fileHasData !== local.hasData) return fileHasData ? "file" : "local";
  if (!fileHasData) return "file";
  const fileSavedAt = Number(file[SAVED_AT_KEY]) || 0;
  return fileSavedAt > 0 && fileSavedAt >= local.savedAt ? "file" : "local";
}

/** Get the path to the app data file (Tauri only). Returns null in browser. */
export async function getDataFilePath(): Promise<string | null> {
  if (!isTauri()) return null;
  try {
    return await invokeCmd<string>("app_data_file_path");
  } catch {
    return null;
  }
}

function parseOrNull(text: string | null | undefined): SavedState | null {
  if (!text) return null;
  try {
    const v = JSON.parse(text);
    return v && typeof v === "object" ? v : null;
  } catch {
    return null;
  }
}

/**
 * Read the saved data file. When it has no customers/quotes but the last good copy does,
 * the last good copy is returned instead. Null if not Tauri or nothing saved yet.
 */
export async function readStateFromFile(): Promise<SavedState | null> {
  if (!isTauri()) return null;
  try {
    const loaded = await invokeCmd<{ main: string | null; last_good: string | null }>("load_app_data");
    const main = parseOrNull(loaded.main);
    const lastGood = parseOrNull(loaded.last_good);
    if (!stateHasData(main) && stateHasData(lastGood)) return lastGood;
    return main ?? lastGood;
  } catch (e) {
    console.warn("Failed to read app data file:", e);
    return null;
  }
}

/** Write app state to the data file with a `savedAt` stamp. No-op outside Tauri. */
export async function writeStateToFile(state: AppState, savedAt: number = Date.now()): Promise<void> {
  if (!isTauri()) return;
  try {
    await invokeCmd<void>("save_app_data", {
      json: JSON.stringify({ ...state, [SAVED_AT_KEY]: savedAt }),
      hasData: stateHasData(state),
    });
  } catch (e) {
    console.warn("Failed to write app data file:", e);
  }
}

/** Adds a line to app-data.log (Tauri only). */
export async function logDataEvent(message: string): Promise<void> {
  if (!isTauri()) return;
  try {
    await invokeCmd<void>("log_app_data", { message });
  } catch {
    /* ignore */
  }
}
