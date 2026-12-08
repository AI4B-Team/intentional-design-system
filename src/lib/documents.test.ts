import { describe, it, expect } from "vitest";
import { validateUploadFile, buildStoragePath, sanitizeFileName, matchesDocumentFilters, folderPath, descendantIds, parseTags, friendlyDocumentError, MAX_DOCUMENT_BYTES, canPreviewInline } from "./documents";

const doc = { name: "Purchase Agreement.pdf", tags: ["contract", "signed"], mime_type: "application/pdf", property_id: "p1", deal_source_id: null };

describe("documents helpers", () => {
  it("rejects files over 50 MB and accepts exactly 50 MB", () => {
    expect(validateUploadFile({ name: "a.pdf", size: MAX_DOCUMENT_BYTES + 1, type: "application/pdf" }).ok).toBe(false);
    expect(validateUploadFile({ name: "a.pdf", size: MAX_DOCUMENT_BYTES, type: "application/pdf" }).ok).toBe(true);
  });
  it("allows pdf, images, office docs, txt and csv but not executables", () => {
    for (const n of ["a.pdf", "a.png", "a.docx", "a.xlsx", "a.txt", "a.csv"]) expect(validateUploadFile({ name: n, size: 10 }).ok).toBe(true);
    expect(validateUploadFile({ name: "a.exe", size: 10, type: "application/x-msdownload" }).ok).toBe(false);
    expect(validateUploadFile({ name: "a.zip", size: 10 }).ok).toBe(false);
  });
  it("prefixes storage paths with the workspace id and strips path tricks", () => {
    const p = buildStoragePath("org-1", "../../etc/pass wd?.pdf", "id-1");
    expect(p.startsWith("org-1/id-1/")).toBe(true);
    expect(p.split("/")).toHaveLength(3);
    expect(sanitizeFileName("../x.pdf")).toBe("x.pdf");
    expect(() => buildStoragePath("", "a.pdf", "id")).toThrow();
  });
  it("searches names and tags and filters by link and type", () => {
    expect(matchesDocumentFilters(doc, { query: "purchase" })).toBe(true);
    expect(matchesDocumentFilters(doc, { query: "signed" })).toBe(true);
    expect(matchesDocumentFilters(doc, { query: "lease" })).toBe(false);
    expect(matchesDocumentFilters(doc, { propertyId: "p2" })).toBe(false);
    expect(matchesDocumentFilters(doc, { dealSourceId: "c1" })).toBe(false);
    expect(matchesDocumentFilters(doc, { kind: "image" })).toBe(false);
    expect(matchesDocumentFilters(doc, { kind: "pdf", propertyId: "p1" })).toBe(true);
  });
  it("builds breadcrumbs and descendants without looping on cycles", () => {
    const fs = [{ id: "a", parent_id: null }, { id: "b", parent_id: "a" }, { id: "c", parent_id: "b" }, { id: "x", parent_id: "y" }, { id: "y", parent_id: "x" }];
    expect(folderPath(fs, "c").map((f) => f.id)).toEqual(["a", "b", "c"]);
    expect(folderPath(fs, "x").length).toBe(2);
    expect([...descendantIds(fs, "a")].sort()).toEqual(["a", "b", "c"]);
  });
  it("normalizes tags and maps backend errors", () => {
    expect(parseTags(" Contract, contract ,,Signed")).toEqual(["contract", "signed"]);
    expect(friendlyDocumentError({ message: "folder_not_empty" })).toMatch(/Still Has/);
    expect(friendlyDocumentError({ message: "duplicate key value violates unique constraint" })).toMatch(/Already Exists/);
    expect(canPreviewInline("application/pdf")).toBe(true);
    expect(canPreviewInline("text/csv")).toBe(false);
  });
});
