import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";

/** 0 = "Tout" */
export const PAGE_SIZE_OPTIONS = [10, 20, 50, 100, 200, 500, 0] as const;

/**
 * Generic client-side pagination helper with URL ?page= persistence
 * via window.history (no router schema change required).
 *
 * - Resets to page 1 when any value in `resetDeps` changes.
 * - Pass `pageSizeKey` to let the user choose elements per page
 *   (remembered per list on this device).
 */
export function usePagination<T>(
  items: readonly T[],
  resetDeps: ReadonlyArray<unknown>,
  options?: { pageSize?: number; syncUrl?: boolean; pageSizeKey?: string },
) {
  const defaultSize = options?.pageSize ?? 10;
  const syncUrl = options?.syncUrl ?? true;
  const { user } = useAuth();
  const key = options?.pageSizeKey && user?.id ? `${user.id}:${options.pageSizeKey}` : undefined;

  const [page, setPage] = useState(1);
  const [chosenSize, setChosenSize] = useState<number>(defaultSize);

  useEffect(() => {
    if (!key || typeof window === "undefined") return;
    const raw = window.localStorage.getItem(`page-size:${key}`);
    if (raw != null && !Number.isNaN(Number(raw))) setChosenSize(Number(raw));
  }, [key]);

  const setPageSize = (n: number) => {
    setChosenSize(n);
    setPage(1);
    if (key && typeof window !== "undefined") {
      window.localStorage.setItem(`page-size:${key}`, String(n));
    }
  };

  useEffect(() => {
    setPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, resetDeps);

  useEffect(() => {
    if (!syncUrl || typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (page <= 1) url.searchParams.delete("page");
    else url.searchParams.set("page", String(page));
    const next = url.pathname + (url.search ? url.search : "") + url.hash;
    window.history.replaceState(window.history.state, "", next);
  }, [page, syncUrl]);

  const total = items.length;
  const pageSize = chosenSize === 0 ? Math.max(1, total) : chosenSize;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;
  const visible = items.slice(start, start + pageSize);

  return {
    page: safePage,
    setPage,
    pageSize,
    selectedPageSize: chosenSize,
    setPageSize,
    total,
    totalPages,
    visible,
    pagerProps: {
      currentPage: safePage,
      totalItems: total,
      pageSize,
      onPageChange: (p: number) => {
        setPage(p);
        if (typeof window !== "undefined") {
          requestAnimationFrame(() => {
            window.scrollTo({ top: 0, behavior: "smooth" });
            document.querySelectorAll("main").forEach((el) => {
              if (el.scrollHeight > el.clientHeight) el.scrollTo({ top: 0, behavior: "smooth" });
            });
          });
        }
      },
      selectedPageSize: chosenSize,
      onPageSizeChange: options?.pageSizeKey ? setPageSize : undefined,
    },
  };
}
