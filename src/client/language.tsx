import { useSyncExternalStore } from "react";
import kannada from "./kn.json";
const messages: Record<string, string> = kannada;
let kn = false;
try {
  kn = localStorage.getItem("rm-language") === "kn";
} catch {}
document.documentElement.lang = kn ? "kn" : "en";
export function tr(text: string) {
  if (!kn || !text) return text;
  const phrase = text.trim();
  return messages[phrase] ? text.replace(phrase, messages[phrase]) : text;
}
function subscribe(fn: () => void) {
  window.addEventListener("rm-language", fn);
  return () => window.removeEventListener("rm-language", fn);
}
export const useLanguage = () => useSyncExternalStore(subscribe, () => kn);
export function Language() {
  const selected = useLanguage();
  return (
    <button
      type="button"
      lang={selected ? "en" : "kn"}
      onClick={() => {
        kn = !kn;
        document.documentElement.lang = kn ? "kn" : "en";
        try {
          localStorage.setItem("rm-language", document.documentElement.lang);
        } catch {}
        window.dispatchEvent(new Event("rm-language"));
      }}
    >
      {selected ? "English" : "ಕನ್ನಡ"}
    </button>
  );
}
