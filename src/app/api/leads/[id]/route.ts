import { getLead, patchLead } from "@/lib/handlers";
import { supabaseRepo } from "@/lib/supabase-repo";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
export const GET = async (req: Request, { params }: Ctx) => getLead(req, (await params).id, supabaseRepo);
export const PATCH = async (req: Request, { params }: Ctx) => patchLead(req, (await params).id, supabaseRepo);
