// Canadian area codes (NANP numbers assigned to Canada) incl. overlays.
const CA_AREA_CODES = new Set(
  ("204 226 236 249 250 257 263 289 306 343 354 365 367 368 382 403 416 418 431 437 438 450 468 474 " +
    "506 514 519 548 579 581 584 587 604 613 639 647 672 683 705 709 742 753 778 780 782 807 819 825 " +
    "840 867 873 879 902 905 942").split(" "),
);

/**
 * Accepts messy input: "(905) 555-0123", "905.555.0123", "+1 905 555 0123", "1-905-555-0123 ext 4".
 * Returns E.164 "+19055550123" or null when it is not a valid Canadian number.
 */
export function normalizeCanadianPhone(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const noExt = input.trim().replace(/\s*(ext\.?|extension|x|#)\s*\d{1,6}$/i, "");
  if (!/^\+?[\d\s().\-]+$/.test(noExt)) return null;
  let digits = noExt.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(digits)) return null;
  if (!CA_AREA_CODES.has(digits.slice(0, 3))) return null;
  return `+1${digits}`;
}
