import { createHash, timingSafeEqual } from "node:crypto";

const digest = (s: string) => createHash("sha256").update(s).digest();

/** Valid keys live in the API_KEYS env var (comma-separated). If none are configured, nothing is authorized. */
export function isAuthorized(req: Request): boolean {
  const provided = req.headers.get("x-api-key");
  if (!provided) return false;
  const keys = (process.env.API_KEYS ?? "").split(",").map((k) => k.trim()).filter(Boolean);
  const p = digest(provided);
  let ok = false;
  for (const k of keys) if (timingSafeEqual(p, digest(k))) ok = true; // constant-time, no early exit
  return ok;
}
