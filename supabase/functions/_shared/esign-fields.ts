import { EsignError } from "./esign-http.ts";
import type { EsignField, EsignRecipient } from "./esign-core.ts";

export interface PreparedFieldValue {
  fieldId: string;
  value: string;
  png?: Uint8Array;
}

const MAX_PNG_BYTES = 500_000;
const MAX_TOTAL_PNG_BYTES = 2_000_000;

export function decodePngDataUrl(dataUrl: unknown): Uint8Array {
  if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/png;base64,")) {
    throw new EsignError(400, "invalid_png", "Signature images must be base64 PNG data URLs");
  }
  try {
    const binary = atob(dataUrl.slice("data:image/png;base64,".length));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const signature = [137, 80, 78, 71, 13, 10, 26, 10];
    if (bytes.length === 0 || bytes.length > MAX_PNG_BYTES || !signature.every((byte, index) => bytes[index] === byte)) {
      throw new EsignError(400, "invalid_png", `Each PNG must be valid and at most ${MAX_PNG_BYTES} bytes`);
    }
    return bytes;
  } catch (error) {
    if (error instanceof EsignError) throw error;
    throw new EsignError(400, "invalid_png");
  }
}

export function prepareFieldValues(input: {
  fields: EsignField[];
  recipient: EsignRecipient;
  values: unknown;
  images: unknown;
  now?: Date;
}): PreparedFieldValue[] {
  const { fields, recipient, now = new Date() } = input;
  if (typeof input.values !== "object" || input.values === null || Array.isArray(input.values)) {
    throw new EsignError(400, "field_values_required");
  }
  if (typeof input.images !== "object" || input.images === null || Array.isArray(input.images)) {
    throw new EsignError(400, "signature_images_required");
  }
  const values = input.values as Record<string, unknown>;
  const images = input.images as Record<string, unknown>;
  const knownIds = new Set(fields.map((field) => field.id));
  for (const id of [...Object.keys(values), ...Object.keys(images)]) {
    if (!knownIds.has(id)) throw new EsignError(400, "unknown_field", `Field ${id} does not belong to this recipient`);
  }
  if (Object.keys(images).length > 20) throw new EsignError(400, "too_many_images");

  const prepared: PreparedFieldValue[] = [];
  let totalPngBytes = 0;
  for (const field of fields) {
    const isImage = field.type === "signature" || field.type === "initials";
    let value = values[field.id];
    let png: Uint8Array | undefined;
    if (isImage) {
      const imageInput = images[field.id];
      if ((imageInput === undefined || imageInput === null || imageInput === "") && !field.required) {
        value = "";
      } else {
        png = decodePngDataUrl(imageInput);
        totalPngBytes += png.length;
        value = "stored_image";
      }
    } else if (field.type === "date_signed") {
      value = now.toISOString().slice(0, 10);
    } else if (field.type === "name" && (value === undefined || value === "")) {
      value = recipient.name;
    } else if (field.type === "email" && (value === undefined || value === "")) {
      value = recipient.email;
    } else if (field.type === "checkbox") {
      value = value === true || value === "true" ? "true" : "false";
    }

    if (field.required) {
      const missing = field.type === "checkbox" ? value !== "true" : typeof value !== "string" || value.trim().length === 0;
      if (missing) throw new EsignError(400, "required_field_missing", field.label ?? field.id);
    }
    if (typeof value === "string" && value.length > 5000) throw new EsignError(400, "field_value_too_long", field.id);
    prepared.push({ fieldId: field.id, value: String(value ?? ""), png });
  }
  if (totalPngBytes > MAX_TOTAL_PNG_BYTES) throw new EsignError(400, "images_too_large");
  return prepared;
}
