export const SOURCES = ["website", "instagram", "facebook", "phone", "referral"] as const;
export const STATUSES = ["new", "contacted", "qualified", "closed_won", "closed_lost"] as const;
export type Source = (typeof SOURCES)[number];
export type Status = (typeof STATUSES)[number];

export type Note = { text: string; created_at: string };

export type Lead = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  source: Source;
  budget: number | null;
  looking_for: string | null;
  status: Status;
  notes: Note[];
  version: number; // internal, never returned to clients
  created_at: string;
  updated_at: string;
};

export type NewLead = {
  name: string;
  phone: string;
  email: string | null;
  source: Source;
  budget: number | null;
  looking_for: string | null;
  notes: Note[];
};

export type LeadPatch = Partial<Pick<Lead, "status" | "notes" | "email" | "budget" | "looking_for">>;

export type ListQuery = {
  status?: Status;
  source?: Source;
  limit: number; // repo returns up to limit + 1 rows so the caller can tell if there is a next page
  after: { created_at: string; id: string } | null;
};

export class DuplicateError extends Error {}

export interface LeadsRepo {
  insert(lead: NewLead): Promise<Lead>; // throws DuplicateError on unique-phone violation
  findByPhone(phone: string): Promise<Lead | null>;
  get(id: string): Promise<Lead | null>;
  list(q: ListQuery): Promise<Lead[]>;
  /** Applies patch only if the row is still at expectedVersion. Returns null if not (lost update). */
  update(id: string, patch: LeadPatch, expectedVersion: number): Promise<Lead | null>;
}
