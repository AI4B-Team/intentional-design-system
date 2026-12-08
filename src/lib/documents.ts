/** Pure helpers for the Documents module (validation, paths, search). */
export const DOCUMENTS_BUCKET = "org-documents";
export const MAX_DOCUMENT_BYTES = 50 * 1024 * 1024;
export const SIGNED_URL_SECONDS = 300;

export const FOLDER_COLORS = ["blue", "purple", "green", "orange", "rose"] as const;
export type FolderColor = (typeof FOLDER_COLORS)[number];

const OFFICE_TYPES = [
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
];
export const ALLOWED_MIME_TYPES = ["application/pdf", "text/plain", "text/csv", ...OFFICE_TYPES];

const EXTENSION_TYPES: Record<string, string> = {
  pdf: "application/pdf", txt: "text/plain", csv: "text/csv",
  doc: OFFICE_TYPES[0], docx: OFFICE_TYPES[1], xls: OFFICE_TYPES[2], xlsx: OFFICE_TYPES[3], ppt: OFFICE_TYPES[4], pptx: OFFICE_TYPES[5],
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", heic: "image/heic", svg: "image/svg+xml",
};
export const ACCEPT_ATTRIBUTE = Object.keys(EXTENSION_TYPES).map((e) => `.${e}`).join(",");

/** Browsers sometimes leave type empty (e.g. .csv on Windows); fall back to the extension. */
export function resolveMimeType(file: { name: string; type?: string }): string {
  if (file.type) return file.type;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return EXTENSION_TYPES[ext] ?? "";
}

export function isAllowedMimeType(mime: string): boolean {
  return mime.startsWith("image/") || ALLOWED_MIME_TYPES.includes(mime);
}

export type FileValidation = { ok: true; mime: string } | { ok: false; reason: string };

export function validateUploadFile(file: { name: string; size: number; type?: string }): FileValidation {
  if (file.size <= 0) return { ok: false, reason: "File Is Empty" };
  if (file.size > MAX_DOCUMENT_BYTES) return { ok: false, reason: "File Is Larger Than 50 MB" };
  const mime = resolveMimeType(file);
  if (!isAllowedMimeType(mime)) return { ok: false, reason: "File Type Not Supported" };
  return { ok: true, mime };
}

export function sanitizeFileName(name: string): string {
  const cleaned = name.normalize("NFKD").replace(/[^\w.\- ]+/g, "").replace(/\s+/g, "_").replace(/_+/g, "_").replace(/^[._]+/, "");
  return (cleaned || "file").slice(-120);
}

/** Storage key always starts with the workspace id, which storage policies enforce. */
export function buildStoragePath(organizationId: string, fileName: string, id: string): string {
  if (!organizationId) throw new Error("Workspace Required");
  return `${organizationId}/${id}/${sanitizeFileName(fileName)}`;
}

export function formatBytes(bytes: number): string {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const v = bytes / 1024 ** i;
  return `${i === 0 ? v : v.toFixed(v >= 10 ? 0 : 1)} ${units[i]}`;
}

export type DocumentKind = "pdf" | "image" | "office" | "text" | "other";
export function documentKind(mime: string | null | undefined): DocumentKind {
  if (!mime) return "other";
  if (mime === "application/pdf") return "pdf";
  if (mime.startsWith("image/")) return "image";
  if (OFFICE_TYPES.includes(mime)) return "office";
  if (mime.startsWith("text/")) return "text";
  return "other";
}
export const canPreviewInline = (mime: string | null | undefined) => {
  const k = documentKind(mime);
  return k === "pdf" || (k === "image" && mime !== "image/heic");
};

export function parseTags(input: string): string[] {
  const seen = new Set<string>();
  for (const raw of input.split(",")) {
    const t = raw.trim().toLowerCase().slice(0, 40);
    if (t) seen.add(t);
  }
  return [...seen].slice(0, 20);
}

export function normalizeFolderName(name: string): string {
  return name.replace(/\s+/g, " ").trim().slice(0, 120);
}

export interface DocumentFilterable {
  name: string;
  tags: string[];
  mime_type: string | null;
  property_id: string | null;
  deal_source_id: string | null;
}
export interface DocumentFilters {
  query?: string;
  propertyId?: string | null;
  dealSourceId?: string | null;
  kind?: DocumentKind | "all" | null;
}
export function hasActiveFilters(f: DocumentFilters): boolean {
  return Boolean(f.query?.trim() || f.propertyId || f.dealSourceId || (f.kind && f.kind !== "all"));
}
export function matchesDocumentFilters(doc: DocumentFilterable, f: DocumentFilters): boolean {
  const q = f.query?.trim().toLowerCase();
  if (q && !doc.name.toLowerCase().includes(q) && !doc.tags.some((t) => t.includes(q))) return false;
  if (f.propertyId && doc.property_id !== f.propertyId) return false;
  if (f.dealSourceId && doc.deal_source_id !== f.dealSourceId) return false;
  if (f.kind && f.kind !== "all" && documentKind(doc.mime_type) !== f.kind) return false;
  return true;
}

/** Walk parent links from the current folder to the root. Stops on cycles or missing parents. */
export function folderPath<T extends { id: string; parent_id: string | null }>(folders: T[], currentId: string | null): T[] {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const path: T[] = [];
  const seen = new Set<string>();
  let id = currentId;
  while (id && !seen.has(id)) {
    seen.add(id);
    const f = byId.get(id);
    if (!f) break;
    path.unshift(f);
    id = f.parent_id;
  }
  return path;
}

/** Ids of a folder and all its descendants (used to block moving a folder into itself). */
export function descendantIds<T extends { id: string; parent_id: string | null }>(folders: T[], rootId: string): Set<string> {
  const out = new Set([rootId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const f of folders) if (f.parent_id && out.has(f.parent_id) && !out.has(f.id)) { out.add(f.id); grew = true; }
  }
  return out;
}

const ERROR_MESSAGES: Record<string, string> = {
  folder_not_empty: "This Folder Still Has Files Or Sub-Folders",
  folder_cycle: "A Folder Can't Be Moved Inside Itself",
  property_not_in_workspace: "That Property Isn't In This Workspace",
  contact_not_in_workspace: "That Contact Isn't In This Workspace",
  "23505": "A Folder With That Name Already Exists Here",
};
export function friendlyDocumentError(err: unknown): string {
  const e = err as { message?: string; code?: string } | null;
  const msg = e?.message ?? "";
  for (const [key, text] of Object.entries(ERROR_MESSAGES)) if (msg.includes(key) || e?.code === key) return text;
  if (/duplicate key|unique/i.test(msg)) return ERROR_MESSAGES["23505"];
  if (/mime type|invalid_mime/i.test(msg)) return "File Type Not Supported";
  if (/exceeded the maximum allowed size|Payload too large/i.test(msg)) return "File Is Larger Than 50 MB";
  return msg || "Something Went Wrong";
}
