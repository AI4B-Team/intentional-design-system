import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import {
  contactPayload,
  canManage,
  retryDelay,
  GHL_BASE,
  GHL_VERSION,
  MAX_BODY_BYTES,
  BATCH_SIZE,
} from "../../supabase/functions/ghl-sync/core";
import { provider } from "../../supabase/functions/ghl-sync/provider";
describe("GHL v2 rules", () => {
  it("uses the requested stable v2 URL and version", () => {
    expect(GHL_BASE).toBe("https://services.leadconnectorhq.com");
    expect(GHL_VERSION).toBe("2021-07-28");
  });
  it("permits only owners and admins to manage connections", () => {
    expect(canManage("owner")).toBe(true);
    expect(canManage("admin")).toBe(true);
    for (const role of [
      "member",
      "manager",
      "caller",
      "acquisitions",
      "dispositions",
      "",
    ])
      expect(canManage(role)).toBe(false);
  });
  it("maps seller identity, address, source and status", () => {
    expect(
      contactPayload(
        {
          owner_name: "Jane M Doe",
          owner_email: "jane@example.com",
          owner_phone: "+15555550101",
          address: "125 Pine Ave",
          city: "Tampa",
          state: "FL",
          zip: "33602",
          status: "contacted",
        },
        "loc",
      ),
    ).toEqual({
      locationId: "loc",
      firstName: "Jane",
      lastName: "M Doe",
      email: "jane@example.com",
      phone: "+15555550101",
      address1: "125 Pine Ave",
      city: "Tampa",
      state: "FL",
      postalCode: "33602",
      source: "REAL ELITE",
      tags: ["real-elite", "contacted"],
    });
  });
  it("maps deal_sources contacts without invented contact info", () => {
    const result = contactPayload(
      { name: "Sam Buyer", phone: "+15555550202", type: "buyer" },
      "loc",
    );
    expect(result.firstName).toBe("Sam");
    expect(result.lastName).toBe("Buyer");
    expect(result.phone).toBe("+15555550202");
    expect(result.tags).toEqual(["real-elite", "new", "buyer"]);
    expect(result.email).toBeUndefined();
  });
  it("requires email or phone for upsert deduplication", () =>
    expect(() => contactPayload({ owner_name: "Jane Doe" }, "loc")).toThrow(
      "phone number or email",
    ));
  it("supports optional custom field mapping and explicit omission", () => {
    const result = contactPayload(
      { email: "test@example.com", address: "125 Pine", arv: 220000 },
      "loc",
      { address: "none", arv: "custom:field1" },
    );
    expect(result.address1).toBeUndefined();
    expect(result.customFields).toEqual([
      { id: "field1", field_value: "220000" },
    ]);
  });
  it("honors numeric Retry-After", () =>
    expect(retryDelay("17", 0)).toBe(17000));
  it("honors date Retry-After", () =>
    expect(
      retryDelay(
        "Tue, 08 Dec 2026 13:01:00 GMT",
        0,
        Date.parse("2026-12-08T13:00:00Z"),
      ),
    ).toBe(60000));
  it("backs off without a Retry-After header", () => {
    expect(retryDelay(null, 0)).toBe(1000);
    expect(retryDelay(null, 2)).toBe(4000);
  });
  it("bounds request body and queue chunks", () => {
    expect(MAX_BODY_BYTES).toBe(65536);
    expect(BATCH_SIZE).toBe(20);
  });
});
describe("GHL provider", () => {
  beforeEach(() =>
    vi.stubGlobal("AbortSignal", {
      timeout: () => new AbortController().signal,
    }),
  );
  afterEach(() => vi.unstubAllGlobals());
  it("reserves the shared rate slot before each request", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 0, error: null });
    const fetcher = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ contact: { id: "real-contact" } }), {
          status: 200,
        }),
      );
    vi.stubGlobal("fetch", fetcher);
    await provider({ rpc }, "test-placeholder", "location")(
      "/contacts/upsert",
      "POST",
      { locationId: "location" },
    );
    expect(rpc).toHaveBeenCalledWith("ghl_reserve_request", {
      p_location: "location",
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][0]).toBe(
      "https://services.leadconnectorhq.com/contacts/upsert",
    );
    expect(fetcher.mock.calls[0][1].headers.Version).toBe("2021-07-28");
  });
  it("prevents calls after 200k daily quota", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    await expect(
      provider(
        { rpc: vi.fn().mockResolvedValue({ data: -1, error: null }) },
        "test-placeholder",
        "location",
      )("/contacts/upsert"),
    ).rejects.toMatchObject({ status: 429, retryAfter: 86400 });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("surfaces provider throttling without response contents", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response("do not echo provider body", {
            status: 429,
            headers: { "Retry-After": "30" },
          }),
        ),
    );
    await expect(
      provider(
        { rpc: vi.fn().mockResolvedValue({ data: 0, error: null }) },
        "test-placeholder",
        "location",
      )("/contacts/upsert"),
    ).rejects.toMatchObject({
      status: 429,
      retryAfter: 30,
      message: "GHL rate limit reached; retry queued",
    });
  });
  it("never echoes provider access-error body", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response("provider echoed private content", { status: 403 }),
        ),
    );
    await expect(
      provider(
        { rpc: vi.fn().mockResolvedValue({ data: 0, error: null }) },
        "test-placeholder",
        "location",
      )("/locations/location"),
    ).rejects.toThrow(
      "GHL rejected access; check token, location and required scopes",
    );
  });
});
