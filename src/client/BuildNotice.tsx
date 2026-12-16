import { tr } from "./language.tsx";
import { useEffect, useState } from "react";

// The local Express server can start serving a new dist while a demo tab stays open.
export function BuildNotice() {
  const [changed, setChanged] = useState(false);
  useEffect(() => {
    const selector = 'script[type="module"][src]';
    const current = document.querySelector(selector)?.getAttribute("src");
    if (!current || !["localhost", "127.0.0.1"].includes(location.hostname))
      return;
    const check = async () => {
      if (document.hidden) return;
      try {
        const response = await fetch("/", {
          cache: "no-store",
          signal: AbortSignal.timeout(3000),
        });
        if (!response.ok) return;
        const next = new DOMParser()
          .parseFromString(await response.text(), "text/html")
          .querySelector(selector)
          ?.getAttribute("src");
        if (next && next !== current) setChanged(true);
      } catch {
        /* A temporary disconnect doesn't imply a new build. */
      }
    };
    document.addEventListener("visibilitychange", check);
    const timer = setInterval(check, 60000);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  return changed ? (
    <div className="build-notice" role="status">
      {tr("New version available. Refreshing clears the current search.")}
      <button className="primary" onClick={() => location.reload()}>
        {tr("Refresh")}
      </button>
    </div>
  ) : null;
}
