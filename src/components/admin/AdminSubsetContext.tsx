import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { listSubsets, type Subset } from "@/lib/subsets.functions";

const STORAGE_KEY = "pulse:admin_subset_id";

type Ctx = {
  loading: boolean;
  subsets: Subset[];
  current: Subset | null;
  setCurrent: (id: string | null) => void;
  refresh: () => Promise<Subset[]>;
};

const AdminSubsetCtx = createContext<Ctx | null>(null);

export function AdminSubsetProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [subsets, setSubsets] = useState<Subset[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return localStorage.getItem(STORAGE_KEY);
  });

  const refresh = useCallback(async () => {
    const list = await listSubsets();
    setSubsets(list);
    // Auto-seleziona il primo se nessuno valido è selezionato
    setCurrentId((prev) => {
      if (prev && list.some((s) => s.id === prev)) return prev;
      const next = list[0]?.id ?? null;
      if (typeof window !== "undefined") {
        if (next) localStorage.setItem(STORAGE_KEY, next);
        else localStorage.removeItem(STORAGE_KEY);
      }
      return next;
    });
    return list;
  }, []);

  useEffect(() => {
    let cancel = false;
    (async () => {
      try {
        await refresh();
      } catch (e) {
        console.error("[AdminSubset] load error", e);
      } finally {
        if (!cancel) setLoading(false);
      }
    })();
    return () => {
      cancel = true;
    };
  }, [refresh]);

  const setCurrent = useCallback((id: string | null) => {
    setCurrentId(id);
    if (typeof window !== "undefined") {
      if (id) localStorage.setItem(STORAGE_KEY, id);
      else localStorage.removeItem(STORAGE_KEY);
    }
  }, []);

  const current = subsets.find((s) => s.id === currentId) ?? null;

  return (
    <AdminSubsetCtx.Provider value={{ loading, subsets, current, setCurrent, refresh }}>
      {children}
    </AdminSubsetCtx.Provider>
  );
}

export function useAdminSubset(): Ctx {
  const c = useContext(AdminSubsetCtx);
  if (!c) throw new Error("useAdminSubset must be used inside AdminSubsetProvider");
  return c;
}
