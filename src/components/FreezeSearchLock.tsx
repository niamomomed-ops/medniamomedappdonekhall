import { useEffect } from "react";
import { useFrozen } from "@/hooks/useFrozen";

const MARK = "data-freeze-locked";

const SEARCH_HINT = /(recherch|search|filtr|trier|tri\b|chercher)/i;
const SORT_HINT = /(trier|croissant|décroissant|decroissant|ordre|sort)/i;

function isSearchInput(el: HTMLInputElement): boolean {
  if (el.type === "search") return true;
  const hints = [
    el.placeholder,
    el.getAttribute("aria-label") ?? "",
    el.name,
    el.id,
  ].join(" ");
  return SEARCH_HINT.test(hints);
}

function lock(el: Element) {
  if (el.hasAttribute(MARK)) return;
  el.setAttribute(MARK, "1");
  el.setAttribute("aria-disabled", "true");
  if (
    el instanceof HTMLInputElement ||
    el instanceof HTMLButtonElement ||
    el instanceof HTMLSelectElement ||
    el instanceof HTMLTextAreaElement
  ) {
    el.disabled = true;
  } else {
    (el as HTMLElement).style.pointerEvents = "none";
    (el as HTMLElement).style.opacity = "0.6";
  }
}

function unlock(el: Element) {
  el.removeAttribute(MARK);
  el.removeAttribute("aria-disabled");
  if (
    el instanceof HTMLInputElement ||
    el instanceof HTMLButtonElement ||
    el instanceof HTMLSelectElement ||
    el instanceof HTMLTextAreaElement
  ) {
    el.disabled = false;
  } else {
    (el as HTMLElement).style.pointerEvents = "";
    (el as HTMLElement).style.opacity = "";
  }
}

/** Un élément dans une pop-up (dialog/sheet) n'est pas un filtre de liste : on l'ignore. */
function inOverlay(el: Element): boolean {
  return Boolean(el.closest('[role="dialog"], [role="alertdialog"]'));
}

function applyLocks(root: ParentNode) {
  // Champs de recherche
  root.querySelectorAll("input").forEach((el) => {
    if (isSearchInput(el)) lock(el);
  });

  // Filtres (selects natifs + comboboxes shadcn hors pop-up)
  root.querySelectorAll("select").forEach((el) => {
    if (!inOverlay(el)) lock(el);
  });
  root.querySelectorAll('[role="combobox"]').forEach((el) => {
    if (!inOverlay(el)) lock(el);
  });

  // Boutons de tri (en-têtes de tableau + libellés explicites)
  root.querySelectorAll("th button, thead button").forEach((el) => lock(el));
  root.querySelectorAll("button").forEach((el) => {
    const hints = [
      el.getAttribute("aria-label") ?? "",
      el.getAttribute("title") ?? "",
      el.textContent ?? "",
    ].join(" ");
    if (SORT_HINT.test(hints) && !inOverlay(el)) lock(el);
  });
}

function clearLocks() {
  document.querySelectorAll(`[${MARK}]`).forEach((el) => unlock(el));
}

/**
 * Mode gelé : désactive dans toute l'app les formulaires de recherche,
 * les filtres, le tri croissant/décroissant et le raccourci Ctrl/Cmd + F.
 */
export function FreezeSearchLock() {
  const frozen = useFrozen();

  useEffect(() => {
    if (!frozen) {
      clearLocks();
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const blocked =
        ((e.ctrlKey || e.metaKey) && (key === "f" || key === "g")) ||
        key === "f3";
      if (blocked) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    window.addEventListener("keydown", onKeyDown, true);

    applyLocks(document);
    const observer = new MutationObserver(() => applyLocks(document));
    observer.observe(document.body, { childList: true, subtree: true });

    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      observer.disconnect();
      clearLocks();
    };
  }, [frozen]);

  return null;
}
