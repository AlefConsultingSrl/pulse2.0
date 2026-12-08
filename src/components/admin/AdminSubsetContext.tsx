import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { listSubsets, type Subset } from "@/lib/subsets.functions";
import { getMyAdminInfo, type AdminInfo } from "@/lib/admins.functions";
import { supabase } from "@/integrations/supabase/client";

const STORAGE_KEY = "pulse:admin_subset_id";

type Ctx = {
  loading: boolean;
  subsets: Subset[]; // sottoinsiemi visibili a questo admin
  allSubsets: Subset[]; // tutti (utile per il super, per assegnare sub admin)
  current: Subset | null;
  isSuper: boolean;
  setCurrent: (id: string | null) => void;
  refresh: () => Promise<Subset[]>;
};

const AdminSubsetCtx = createContext<Ctx | null>(null);

async function getAccessToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

export function AdminSubsetProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [allSubsets, setAllSubsets] = useState<Subset[]>([]);
  const [info, setInfo] = useState<AdminInfo | null>(null);
  const [currentId, setCurrentId] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return localStorage.getItem(STORAGE_KEY);
  });

  const refresh = useCallback(async () => {
    const token = await getAccessToken();
    const list = token ? await listSubsets({ data: { accessToken: token } }) : [];
    setAllSubsets(list);
    return list;
  }, []);

  const loadAll = useCallback(async () => {
    const token = await getAccessToken();
    const [listResult, infoResult] = await Promise.allSettled([
      token ? listSubsets({ data: { accessToken: token } }) : Promise.resolve([]),
      token ? getMyAdminInfo({ data: { accessToken: token } }) : Promise.resolve(null),
    ]);
    const list = listResult.status === "fulfilled" ? listResult.value : [];
    const adminInfo = infoResult.status === "fulfilled" ? infoResult.value : null;
    if (listResult.status === "rejected") console.error("[AdminSubset] list error", listResult.reason);
    setAllSubsets(list);
    setInfo(adminInfo);

    // Filtra in base ai permessi
    const allowed = adminInfo?.isSuper
      ? list
      : list.filter((s) => (adminInfo?.allowedSubsetIds ?? []).includes(s.id));

    // Auto-seleziona se l'attuale non è permesso
    setCurrentId((prev) => {
      if (prev && allowed.some((s) => s.id === prev)) return prev;
      const next = allowed[0]?.id ?? null;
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
        await loadAll();
      } catch (e) {
        console.error("[AdminSubset] load error", e);
      } finally {
        if (!cancel) setLoading(false);
      }
    })();
    return () => { cancel = true; };
  }, [loadAll]);

  const setCurrent = useCallback((id: string | null) => {
    setCurrentId(id);
    if (typeof window !== "undefined") {
      if (id) localStorage.setItem(STORAGE_KEY, id);
      else localStorage.removeItem(STORAGE_KEY);
    }
  }, []);

  const isSuper = !!info?.isSuper;
  const subsets = isSuper
    ? allSubsets
    : allSubsets.filter((s) => (info?.allowedSubsetIds ?? []).includes(s.id));
  const current = subsets.find((s) => s.id === currentId) ?? null;

  return (
    <AdminSubsetCtx.Provider
      value={{ loading, subsets, allSubsets, current, isSuper, setCurrent, refresh: loadAll }}
    >
      {children}
    </AdminSubsetCtx.Provider>
  );
}

export function useAdminSubset(): Ctx {
  const c = useContext(AdminSubsetCtx);
  if (!c) throw new Error("useAdminSubset must be used inside AdminSubsetProvider");
  return c;
}
