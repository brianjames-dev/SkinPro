import { stripHighlightTokens } from "@/lib/highlightText";
import styles from "./notes.module.css";

export default function HighlightedNote({ value }: { value?: string | null }) {
  if (!stripHighlightTokens(value ?? "").trim()) return <span className={styles.muted}>No note text</span>;
  let highlighted = false;
  return <>{(value ?? "").split(/(\[\[highlight\]\]|\[\[\/highlight\]\])/).map((part, index) => {
    if (part === "[[highlight]]") { highlighted = true; return null; }
    if (part === "[[/highlight]]") { highlighted = false; return null; }
    return highlighted ? <mark key={index}>{part}</mark> : <span key={index}>{part}</span>;
  })}</>;
}
