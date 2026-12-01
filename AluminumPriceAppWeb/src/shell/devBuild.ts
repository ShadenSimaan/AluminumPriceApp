import { useEffect, useState } from "react";

/** True in the AluPrice Dev build (own identifier, own copy of the data). */
export function useIsDevBuild(): boolean {
  const [dev, setDev] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return;
    import("@tauri-apps/api/app")
      .then((m) => m.getIdentifier())
      .then((id) => setDev(id.endsWith(".dev")))
      .catch(() => {});
  }, []);
  return dev;
}
