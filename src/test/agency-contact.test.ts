import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start/server", () => ({ getRequestHeader: () => undefined }));

import { listingEmail } from "@/lib/properties.server";
import { enquirySchema } from "@/lib/mongodb/property-schemas";
import { agencyEnquiryInput } from "@/lib/properties.functions";

describe("listingEmail", () => {
  it("uses the email set on the listing", () => {
    expect(listingEmail("sales@acme.co.ke", { email: "info@acme.co.ke" })).toBe("sales@acme.co.ke");
  });
  it("falls back to the agency's email when the listing has none", () => {
    expect(listingEmail(null, { email: "info@acme.co.ke" })).toBe("info@acme.co.ke");
    expect(listingEmail("", { email: "info@acme.co.ke" })).toBe("info@acme.co.ke");
  });
  it("is empty when neither has one", () => {
    expect(listingEmail(undefined, {})).toBe("");
    expect(listingEmail(null, undefined)).toBe("");
  });
});

describe("enquiry to an agency", () => {
  const now = new Date();
  const base = {
    _id: "e1", schemaVersion: 1, propertyId: null, agencyId: "a1", propertyRef: null, propertyTitle: null, agentId: null, userId: null,
    name: "Amina", emailEnc: "x", phoneEnc: null, message: "Do you handle lettings in Kilimani?", channel: "form", preferredViewingAt: null,
    consent: true, status: "new", assignedTo: null, notes: [], firstResponseAt: null, ipHash: null, createdAt: now, updatedAt: now,
  };
  it("is stored without a listing", () => {
    expect(() => enquirySchema.parse(base)).not.toThrow();
  });
  it("still takes a listing enquiry", () => {
    expect(() => enquirySchema.parse({ ...base, propertyId: "p1", propertyRef: "HD-ABC234", propertyTitle: "Bright flat" })).not.toThrow();
  });
  it("needs consent, a real email and a message", () => {
    const ok = { slug: "acme", name: "Amina", email: "amina@example.com", phone: null, message: "Do you handle lettings in Kilimani?", consent: true as const };
    expect(agencyEnquiryInput.safeParse(ok).success).toBe(true);
    expect(agencyEnquiryInput.safeParse({ ...ok, consent: false }).success).toBe(false);
    expect(agencyEnquiryInput.safeParse({ ...ok, email: "nope" }).success).toBe(false);
    expect(agencyEnquiryInput.safeParse({ ...ok, message: "hi" }).success).toBe(false);
    expect(agencyEnquiryInput.safeParse({ ...ok, website: "spam.example" }).success).toBe(false);
  });
});
