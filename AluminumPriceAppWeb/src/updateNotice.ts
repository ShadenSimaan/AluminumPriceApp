// The website was updated while this page was open, and a file of the old version is no longer on the server.
// Nothing is reloaded by itself (the open quotation may not be saved yet): a notice explains it and offers the refresh.
const ID = "app-update-notice";

export function showUpdateNotice(): void {
  if (document.getElementById(ID)) return;
  const box = document.createElement("div");
  box.id = ID;
  box.dir = "rtl";
  box.setAttribute("role", "alert");
  box.style.cssText =
    "position:fixed;inset-inline:16px;top:16px;z-index:9999;max-width:520px;margin:0 auto;padding:14px 16px;border-radius:14px;background:#fff;color:#0f172a;border:1px solid #0284c7;box-shadow:0 10px 30px rgba(15,23,42,.25);display:flex;gap:12px;align-items:center;flex-wrap:wrap;font-size:15px";
  const text = document.createElement("div");
  text.style.cssText = "flex:1 1 240px";
  text.textContent = "האפליקציה עודכנה, או שאין חיבור לאינטרנט. שמרו את ההצעה הפתוחה ואז רעננו את הדף כדי להמשיך.";
  const button = (label: string, main: boolean, run: () => void) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.style.cssText = `padding:8px 14px;border-radius:10px;border:1px solid #0284c7;font-weight:600;cursor:pointer;${main ? "background:#0284c7;color:#fff" : "background:#fff;color:#0f172a"}`;
    b.onclick = run;
    return b;
  };
  box.append(text, button("רענון", true, () => window.location.reload()), button("סגירה", false, () => box.remove()));
  document.body.append(box);
}

/** Vite reports every page or PDF file that could not be loaded. */
export function offerReloadOnMissingFile(): void {
  window.addEventListener("vite:preloadError", showUpdateNotice);
}
