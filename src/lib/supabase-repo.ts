import { createClient } from "@supabase/supabase-js";
import { DuplicateError, type Lead, type LeadPatch, type LeadsRepo, type ListQuery, type NewLead } from "./types";

const COLS = "id,name,phone,email,source,budget,looking_for,status,notes,version,created_at,updated_at";

export function supabaseRepo(): LeadsRepo {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set");
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  return {
    async insert(lead: NewLead) {
      const { data, error } = await db.from("leads").insert(lead).select(COLS).single();
      if (error) {
        if (error.code === "23505") throw new DuplicateError(error.message);
        throw new Error(error.message);
      }
      return data as Lead;
    },
    async findByPhone(phone) {
      const { data, error } = await db.from("leads").select(COLS).eq("phone", phone).maybeSingle();
      if (error) throw new Error(error.message);
      return (data as Lead) ?? null;
    },
    async get(id) {
      const { data, error } = await db.from("leads").select(COLS).eq("id", id).maybeSingle();
      if (error) throw new Error(error.message);
      return (data as Lead) ?? null;
    },
    async list({ status, source, limit, after }: ListQuery) {
      // Keyset pagination: stable and fast on huge tables (OFFSET gets slower and skips/duplicates rows
      // when new leads arrive while someone is paging).
      let q = db.from("leads").select(COLS).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(limit + 1);
      if (status) q = q.eq("status", status);
      if (source) q = q.eq("source", source);
      if (after) q = q.or(`created_at.lt."${after.created_at}",and(created_at.eq."${after.created_at}",id.lt.${after.id})`);
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      return data as Lead[];
    },
    async update(id: string, patch: LeadPatch, expectedVersion: number) {
      const { data, error } = await db.from("leads").update(patch).eq("id", id).eq("version", expectedVersion).select(COLS);
      if (error) throw new Error(error.message);
      return data && data.length ? (data[0] as Lead) : null;
    },
  };
}
