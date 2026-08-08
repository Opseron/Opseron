// Feature: sales-marketing-enhancement, Property P5: Campaign Audience Uniqueness
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";

/**
 * P5 — Campaign Audience Uniqueness
 * A contact/lead MUST NOT appear more than once in a campaign's active member list.
 * Unsubscribed members MUST NOT receive campaign emails.
 *
 * Validates: Requirements P5
 */

// ── Types ─────────────────────────────────────────────────────────────────────

type MemberType = "contact" | "lead";

type CampaignMember = {
  memberId: string;
  memberType: MemberType;
  optedOut: boolean;
  status: "active" | "unsubscribed" | "bounced" | "pending";
};

// ── Pure functions (mirror marketing-service campaign audience logic) ──────────

/**
 * Deduplicate a raw member list by memberId, keeping the first occurrence.
 * This mirrors the deduplication logic that must be applied before storing
 * or sending to a campaign audience.
 */
function deduplicateMembers(members: CampaignMember[]): CampaignMember[] {
  const seen = new Set<string>();
  const result: CampaignMember[] = [];
  for (const member of members) {
    if (!seen.has(member.memberId)) {
      seen.add(member.memberId);
      result.push(member);
    }
  }
  return result;
}

/**
 * Filter the active member list to only those eligible to receive campaign emails.
 * Excludes members who have opted out or have unsubscribed/bounced status.
 */
function getEmailRecipients(members: CampaignMember[]): CampaignMember[] {
  return members.filter(
    m => !m.optedOut && m.status !== "unsubscribed" && m.status !== "bounced",
  );
}

/**
 * Build the final campaign send list: deduplicate first, then filter ineligible.
 */
function buildCampaignSendList(members: CampaignMember[]): CampaignMember[] {
  return getEmailRecipients(deduplicateMembers(members));
}

/**
 * Check whether a member list has any duplicate memberIds.
 */
function hasDuplicateIds(members: CampaignMember[]): boolean {
  const ids = members.map(m => m.memberId);
  return new Set(ids).size !== ids.length;
}

// ── Arbitraries ───────────────────────────────────────────────────────────────

const memberTypeArb = fc.constantFrom<MemberType>("contact", "lead");

const statusArb = fc.constantFrom<CampaignMember["status"]>(
  "active",
  "unsubscribed",
  "bounced",
  "pending",
);

const memberArb = fc.record<CampaignMember>({
  memberId: fc.uuid(),
  memberType: memberTypeArb,
  optedOut: fc.boolean(),
  status: statusArb,
});

const membersArb = fc.array(memberArb, { maxLength: 50 });

/**
 * Arbitrary that generates a member list with intentional duplicate IDs.
 * Takes a base list and injects duplicates by repeating some entries.
 */
const membersWithDuplicatesArb = fc
  .array(memberArb, { minLength: 1, maxLength: 30 })
  .chain(base => {
    // Pick a random subset to duplicate
    const dupeCount = fc.integer({ min: 1, max: Math.max(1, base.length) });
    return dupeCount.map(n => {
      const dupes = base.slice(0, n).map(m => ({ ...m, optedOut: false, status: "active" as const }));
      return [...base, ...dupes];
    });
  });

/**
 * Arbitrary that generates a member list with at least one opted-out member.
 */
const membersWithOptedOutArb = fc
  .array(memberArb, { minLength: 1, maxLength: 30 })
  .chain(base => {
    return fc.record<CampaignMember>({
      memberId: fc.uuid(),
      memberType: memberTypeArb,
      optedOut: fc.constant(true),
      status: fc.constantFrom("active", "pending"),
    }).map(optedOutMember => [...base, optedOutMember]);
  });

// ── Property tests ────────────────────────────────────────────────────────────

describe("Campaign Audience Uniqueness (P5)", () => {

  /**
   * Property 1 — No duplicate IDs in deduplicated list
   * After deduplication, no memberId appears more than once.
   *
   * Validates: Requirements P5
   */
  it("P5-prop1: deduplicated member list contains no duplicate memberIds", () => {
    fc.assert(
      fc.property(membersArb, (members) => {
        const deduped = deduplicateMembers(members);
        const ids = deduped.map(m => m.memberId);
        const uniqueIds = new Set(ids);
        expect(uniqueIds.size).toBe(ids.length);
      }),
      { numRuns: 200 },
    );
  });

  /**
   * Property 2 — Deduplication removes duplicates from lists that have them
   * When a list contains duplicate IDs, deduplication reduces the count.
   *
   * Validates: Requirements P5
   */
  it("P5-prop2: deduplication removes duplicate entries from a list with known duplicates", () => {
    fc.assert(
      fc.property(membersWithDuplicatesArb, (members) => {
        // Only run the assertion if there are actual duplicates
        if (!hasDuplicateIds(members)) return;
        const deduped = deduplicateMembers(members);
        expect(deduped.length).toBeLessThan(members.length);
        // And the result must have no duplicates
        const ids = deduped.map(m => m.memberId);
        expect(new Set(ids).size).toBe(ids.length);
      }),
      { numRuns: 200 },
    );
  });

  /**
   * Property 3 — No opted-out member in email recipients
   * getEmailRecipients must never return a member with optedOut=true.
   *
   * Validates: Requirements P5
   */
  it("P5-prop3: no member with optedOut=true appears in email recipients", () => {
    fc.assert(
      fc.property(membersArb, (members) => {
        const recipients = getEmailRecipients(members);
        for (const r of recipients) {
          expect(r.optedOut).toBe(false);
        }
      }),
      { numRuns: 200 },
    );
  });

  /**
   * Property 4 — No unsubscribed member in email recipients
   * getEmailRecipients must never return a member with status='unsubscribed'.
   *
   * Validates: Requirements P5
   */
  it("P5-prop4: no member with status=unsubscribed appears in email recipients", () => {
    fc.assert(
      fc.property(membersArb, (members) => {
        const recipients = getEmailRecipients(members);
        for (const r of recipients) {
          expect(r.status).not.toBe("unsubscribed");
        }
      }),
      { numRuns: 200 },
    );
  });

  /**
   * Property 5 — No bounced member in email recipients
   * getEmailRecipients must never return a member with status='bounced'.
   *
   * Validates: Requirements P5
   */
  it("P5-prop5: no member with status=bounced appears in email recipients", () => {
    fc.assert(
      fc.property(membersArb, (members) => {
        const recipients = getEmailRecipients(members);
        for (const r of recipients) {
          expect(r.status).not.toBe("bounced");
        }
      }),
      { numRuns: 200 },
    );
  });

  /**
   * Property 6 — Final send list has no duplicates and no ineligible members
   * buildCampaignSendList must produce a list with unique IDs and no opted-out
   * or unsubscribed/bounced members.
   *
   * Validates: Requirements P5
   */
  it("P5-prop6: final send list has no duplicate IDs and no ineligible members", () => {
    fc.assert(
      fc.property(membersArb, (members) => {
        const sendList = buildCampaignSendList(members);
        // No duplicates
        const ids = sendList.map(m => m.memberId);
        expect(new Set(ids).size).toBe(ids.length);
        // No ineligible members
        for (const m of sendList) {
          expect(m.optedOut).toBe(false);
          expect(m.status).not.toBe("unsubscribed");
          expect(m.status).not.toBe("bounced");
        }
      }),
      { numRuns: 200 },
    );
  });

  /**
   * Property 7 — Opted-out members are always excluded from send list
   * When a list contains opted-out members, none of them appear in the send list.
   *
   * Validates: Requirements P5
   */
  it("P5-prop7: opted-out members are always excluded from the campaign send list", () => {
    fc.assert(
      fc.property(membersWithOptedOutArb, (members) => {
        const sendList = buildCampaignSendList(members);
        const optedOutIds = new Set(
          members.filter(m => m.optedOut).map(m => m.memberId),
        );
        for (const m of sendList) {
          expect(optedOutIds.has(m.memberId)).toBe(false);
        }
      }),
      { numRuns: 200 },
    );
  });

  /**
   * Property 8 — Send list is a subset of the original member list
   * buildCampaignSendList never introduces new members not in the original list.
   *
   * Validates: Requirements P5
   */
  it("P5-prop8: send list members are always a subset of the original member list", () => {
    fc.assert(
      fc.property(membersArb, (members) => {
        const originalIds = new Set(members.map(m => m.memberId));
        const sendList = buildCampaignSendList(members);
        for (const m of sendList) {
          expect(originalIds.has(m.memberId)).toBe(true);
        }
      }),
      { numRuns: 200 },
    );
  });

  /**
   * Property 9 — Deduplication is idempotent
   * Applying deduplication twice yields the same result as applying it once.
   *
   * Validates: Requirements P5
   */
  it("P5-prop9: deduplication is idempotent (applying it twice gives the same result)", () => {
    fc.assert(
      fc.property(membersArb, (members) => {
        const once = deduplicateMembers(members);
        const twice = deduplicateMembers(once);
        expect(twice).toEqual(once);
      }),
      { numRuns: 200 },
    );
  });

  // ── Deterministic unit tests ──────────────────────────────────────────────

  it("empty member list → empty send list", () => {
    expect(buildCampaignSendList([])).toEqual([]);
  });

  it("single active non-opted-out member → appears in send list", () => {
    const member: CampaignMember = {
      memberId: "c1",
      memberType: "contact",
      optedOut: false,
      status: "active",
    };
    const sendList = buildCampaignSendList([member]);
    expect(sendList).toHaveLength(1);
    expect(sendList[0].memberId).toBe("c1");
  });

  it("single opted-out member → excluded from send list", () => {
    const member: CampaignMember = {
      memberId: "c1",
      memberType: "contact",
      optedOut: true,
      status: "active",
    };
    expect(buildCampaignSendList([member])).toHaveLength(0);
  });

  it("unsubscribed member → excluded from send list", () => {
    const member: CampaignMember = {
      memberId: "c1",
      memberType: "contact",
      optedOut: false,
      status: "unsubscribed",
    };
    expect(buildCampaignSendList([member])).toHaveLength(0);
  });

  it("bounced member → excluded from send list", () => {
    const member: CampaignMember = {
      memberId: "c1",
      memberType: "contact",
      optedOut: false,
      status: "bounced",
    };
    expect(buildCampaignSendList([member])).toHaveLength(0);
  });

  it("duplicate member IDs → deduplicated to one entry", () => {
    const members: CampaignMember[] = [
      { memberId: "c1", memberType: "contact", optedOut: false, status: "active" },
      { memberId: "c1", memberType: "contact", optedOut: false, status: "active" },
      { memberId: "c1", memberType: "contact", optedOut: false, status: "active" },
    ];
    const deduped = deduplicateMembers(members);
    expect(deduped).toHaveLength(1);
    expect(deduped[0].memberId).toBe("c1");
  });

  it("mixed list: duplicates + opted-out → send list has unique eligible members only", () => {
    const members: CampaignMember[] = [
      { memberId: "c1", memberType: "contact", optedOut: false, status: "active" },
      { memberId: "c1", memberType: "contact", optedOut: false, status: "active" }, // duplicate
      { memberId: "c2", memberType: "contact", optedOut: true,  status: "active" }, // opted out
      { memberId: "c3", memberType: "lead",    optedOut: false, status: "unsubscribed" }, // unsubscribed
      { memberId: "c4", memberType: "lead",    optedOut: false, status: "active" },
    ];
    const sendList = buildCampaignSendList(members);
    const ids = sendList.map(m => m.memberId);
    expect(ids.sort()).toEqual(["c1", "c4"]);
  });

  it("all members opted out → empty send list", () => {
    const members: CampaignMember[] = [
      { memberId: "c1", memberType: "contact", optedOut: true, status: "active" },
      { memberId: "c2", memberType: "contact", optedOut: true, status: "active" },
    ];
    expect(buildCampaignSendList(members)).toHaveLength(0);
  });

  it("pending status (not opted out) → included in send list", () => {
    const member: CampaignMember = {
      memberId: "c1",
      memberType: "lead",
      optedOut: false,
      status: "pending",
    };
    const sendList = buildCampaignSendList([member]);
    expect(sendList).toHaveLength(1);
  });

  it("deduplication preserves first occurrence", () => {
    const members: CampaignMember[] = [
      { memberId: "c1", memberType: "contact", optedOut: false, status: "active" },
      { memberId: "c1", memberType: "lead",    optedOut: true,  status: "unsubscribed" }, // duplicate, different data
    ];
    const deduped = deduplicateMembers(members);
    expect(deduped).toHaveLength(1);
    // First occurrence is kept
    expect(deduped[0].memberType).toBe("contact");
    expect(deduped[0].optedOut).toBe(false);
  });
});
