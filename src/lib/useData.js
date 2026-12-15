import { useEffect, useState, useCallback } from "react";
import { supabase } from "./supabase";
import { getSessionMemberId } from "./auth";

// Supabase/PostgREST returns at most 1000 rows per request, so every table is
// fetched page by page. Without this, wallets silently miss newer transactions.
const PAGE_SIZE = 1000;

// Generic data fetcher hook (replaces React Query for simplicity)
export function useTable(tableName, options = {}) {
  const { filter = null, order = null, limit = null, enabled = true } = options;
  const [data, setData] = useState([]);
  const [isLoading, setIsLoading] = useState(enabled);

  const fetchData = useCallback(async () => {
    if (!enabled) return;
    setIsLoading(true);
    try {
      const rows = [];
      let from = 0;
      let failed = false;
      while (true) {
        const size = Math.min(PAGE_SIZE, limit ? limit - rows.length : PAGE_SIZE);
        if (size <= 0) break;
        let query = supabase.from(tableName).select("*");
        if (filter) {
          for (const [key, value] of Object.entries(filter)) {
            if (key === "$in" && Array.isArray(value)) {
              // Handle $in filter
              for (const [k, v] of Object.entries(value)) {
                query = query.in(k, v);
              }
            } else {
              query = query.eq(key, value);
            }
          }
        }
        if (order) {
          const [col, dir] = order.startsWith("-") ? [order.slice(1), false] : [order, true];
          query = query.order(col, { ascending: dir });
        }
        const { data: page, error } = await query.range(from, from + size - 1);
        if (error) {
          failed = true;
          break;
        }
        rows.push(...(page || []));
        if (!page || page.length < size) break;
        from += size;
      }
      if (!failed) setData(rows);
    } catch (e) {
      console.error(`Error fetching ${tableName}:`, e);
    }
    setIsLoading(false);
  }, [tableName, JSON.stringify(filter), order, limit, enabled]);

  useEffect(() => { fetchData(); }, [fetchData]);
  return { data, isLoading, refetch: fetchData };
}

// Hook to get the current logged-in member
export function useCurrentMember(members = []) {
  const [currentMember, setCurrentMember] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const id = getSessionMemberId();
    if (id && members.length > 0) {
      const found = members.find(m => m.id === id);
      if (found) {
        setCurrentMember(found);
        setLoading(false);
        return;
      }
    }
    if (members.length === 0) return;
    setLoading(false);
  }, [members]);

  return { currentMember, loading };
}

// Mutation helper
export async function createRecord(tableName, data) {
  return supabase.from(tableName).insert(data).select().single();
}

export async function updateRecord(tableName, id, data) {
  return supabase.from(tableName).update(data).eq("id", id).select().single();
}

export async function deleteRecord(tableName, id) {
  return supabase.from(tableName).delete().eq("id", id);
}
