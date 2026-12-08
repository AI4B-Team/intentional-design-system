export const GHL_BASE = "https://services.leadconnectorhq.com";
export const GHL_VERSION = "2021-07-28";
export const MAX_BODY_BYTES = 65536;
export const BATCH_SIZE = 20;
export const DEFAULT_MAPPINGS: Record<string, string> = {
  owner_phone: "phone",
  owner_email: "email",
  address: "address1",
  city: "city",
  state: "state",
  zip: "postalCode",
};
export const LEAD_FIELDS = [
  "owner_name",
  "owner_phone",
  "owner_email",
  "address",
  "city",
  "state",
  "zip",
  "status",
  "source",
  "arv",
  "motivation_score",
];
export function canManage(role: string) {
  return role === "owner" || role === "admin";
}
export function retryDelay(
  header: string | null,
  attempt: number,
  now = Date.now(),
) {
  const seconds = header ? Number(header) : NaN;
  const parsed = header ? Date.parse(header) : NaN;
  return Number.isFinite(seconds)
    ? Math.max(1000, seconds * 1000)
    : Number.isFinite(parsed)
      ? Math.max(1000, parsed - now)
      : Math.min(30000, 1000 * 2 ** attempt);
}
export function contactPayload(
  record: Record<string, unknown>,
  locationId: string,
  mappings: Record<string, string> = {},
) {
  const name = String(record.owner_name || record.name || "")
    .trim()
    .split(/\s+/);
  const normalized = {
    ...record,
    owner_phone: record.owner_phone || record.phone,
    owner_email: record.owner_email || record.email,
  };
  const payload: Record<string, unknown> = {
    locationId,
    firstName: name[0] || "",
    lastName: name.slice(1).join(" "),
    source: "REAL ELITE",
    tags: [
      "real-elite",
      String(record.status || "new"),
      ...(record.type ? [String(record.type)] : []),
    ],
  };
  const customFields: { id: string; field_value: unknown }[] = [];
  for (const [from, to] of Object.entries({
    ...DEFAULT_MAPPINGS,
    ...mappings,
  })) {
    const value = normalized[from as keyof typeof normalized];
    if (value === undefined || value === null || value === "" || to === "none")
      continue;
    if (to.startsWith("custom:"))
      customFields.push({ id: to.slice(7), field_value: String(value) });
    else if (
      [
        "firstName",
        "lastName",
        "email",
        "phone",
        "address1",
        "city",
        "state",
        "postalCode",
      ].includes(to)
    )
      payload[to] = value;
  }
  if (!payload.phone && !payload.email)
    throw new Error("Lead needs a phone number or email for GHL deduplication");
  if (customFields.length) payload.customFields = customFields;
  return payload;
}
