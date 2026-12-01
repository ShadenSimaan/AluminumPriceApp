// Reads a cited web page from the desktop app so the amount can be checked in code.
// The webview cannot read other sites (browser CORS rules); Tauri's HTTP plugin can.
import { htmlToText } from "./verify";

const MAX_CHARS = 1_500_000;
const TIMEOUT_MS = 20_000;

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/** Undefined outside the desktop app, so callers simply skip page checks. */
export function appPageFetcher(): ((url: string) => Promise<string | undefined>) | undefined {
  if (!isTauri()) return undefined;
  const cache = new Map<string, Promise<string | undefined>>();
  return (url: string) => {
    if (!/^https?:\/\//i.test(url)) return Promise.resolve(undefined);
    if (!cache.has(url)) cache.set(url, readPage(url));
    return cache.get(url)!;
  };
}

async function readPage(url: string): Promise<string | undefined> {
  try {
    const { fetch } = await import("@tauri-apps/plugin-http");
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        method: "GET",
        signal: ctrl.signal,
        headers: {
          "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36",
          "accept-language": "he-IL,he;q=0.9,en;q=0.6",
          accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5",
        },
      });
      if (!res.ok) return undefined;
      const type = res.headers.get("content-type") ?? "";
      if (/pdf|image|octet-stream/i.test(type)) return undefined;
      const body = (await res.text()).slice(0, MAX_CHARS);
      return /html|xml/i.test(type) || /<html|<body/i.test(body.slice(0, 2000)) ? htmlToText(body) : body;
    } finally {
      clearTimeout(timer);
    }
  } catch (e) {
    console.warn("Could not read page for price check:", url, e);
    return undefined;
  }
}
