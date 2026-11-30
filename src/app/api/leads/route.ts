import { createLead, listLeads } from "@/lib/handlers";
import { supabaseRepo } from "@/lib/supabase-repo";

export const dynamic = "force-dynamic";
export const POST = (req: Request) => createLead(req, supabaseRepo);
export const GET = (req: Request) => listLeads(req, supabaseRepo);
