/**
 * Tenant isolation tests — two test schools (A and B).
 *
 * Part 1 (always runs): unit tests for tenantId() resolution.
 * Part 2 (integration): seeds two schools + students into a real database and
 * exercises the HTTP API to prove school B can never read or mutate school A's
 * data — even when it guesses/uses A's record IDs.
 *
 * Integration part self-skips unless TEST_DATABASE_URL is set, e.g.:
 *   TEST_DATABASE_URL=postgresql://... npx tsx --test server/tenant-isolation.test.ts
 * Point it at a DEDICATED test database — the suite deletes the rows it creates.
 */
import test from "node:test";
import assert from "node:assert/strict";
import type { Request } from "express";
import { tenantId } from "./lib/tenant.js";

// ── Part 1: tenantId() resolution ────────────────────────────────────────────

test("tenantId: owner resolves to own id", () => {
  const req = { user: { id: "owner-1" } } as unknown as Request;
  assert.equal(tenantId(req), "owner-1");
});

test("tenantId: member resolves to school owner id", () => {
  const req = {
    user: { id: "member-user-id" },
    memberContext: { schoolUserId: "school-owner-id", role: "teacher" },
  } as unknown as Request;
  assert.equal(tenantId(req), "school-owner-id");
});

test("tenantId: parent member resolves to school owner id", () => {
  const req = {
    user: { id: "parent-user-id" },
    memberContext: { schoolUserId: "school-owner-id", role: "parent" },
  } as unknown as Request;
  assert.equal(tenantId(req), "school-owner-id");
});

// ── Part 2: two-school HTTP isolation (requires TEST_DATABASE_URL) ───────────

const TEST_DB = process.env.TEST_DATABASE_URL;

async function integration() {
  if (!TEST_DB) {
    return { skip: "TEST_DATABASE_URL not set — skipping two-school integration tests" } as const;
  }
  process.env.DATABASE_URL = TEST_DB;

  const { db, usersTable, studentsTable, gradesTable, agentTokensTable, sessionsTable } = await import("../shared/db.js");
  const { eq, inArray } = await import("drizzle-orm");
  const { createSession } = await import("./lib/auth.js");
  const app = (await import("./app.js")).default;

  const runId = `t${Date.now().toString(36)}`;
  const userA = `${runId}-ownerA`;
  const userB = `${runId}-ownerB`;
  const studentA = `${runId}-stuA`;
  const studentB = `${runId}-stuB`;

  const server = app.listen(0);
  await new Promise<void>(r => server.once("listening", r));
  const port = (server.address() as { port: number }).port;
  const base = `http://127.0.0.1:${port}`;

  const cleanup = async () => {
    await db.delete(agentTokensTable).where(inArray(agentTokensTable.userId, [userA, userB]));
    await db.delete(studentsTable).where(inArray(studentsTable.userId, [userA, userB]));
    await db.delete(gradesTable).where(inArray(gradesTable.userId, [userA, userB]));
    await db.delete(sessionsTable).where(inArray(sessionsTable.sid, [sidA, sidB]));
    await db.delete(usersTable).where(inArray(usersTable.id, [userA, userB]));
    server.close();
  };

  let sidA = "", sidB = "";
  try {
    // Seed two schools, each with one student.
    await db.insert(usersTable).values([
      { id: userA, email: `${userA}@test.local`, firstName: "SchoolA", role: "user", subscriptionStatus: "active", subscriptionPlan: "pro" },
      { id: userB, email: `${userB}@test.local`, firstName: "SchoolB", role: "user", subscriptionStatus: "active", subscriptionPlan: "pro" },
    ]);
    await db.insert(studentsTable).values([
      { id: studentA, userId: userA, nomPrenom: "تلميذ أ", niveau: "1AM", classe: "01", sexe: "M" },
      { id: studentB, userId: userB, nomPrenom: "تلميذ ب", niveau: "1AM", classe: "01", sexe: "F" },
    ]);

    const mkSession = async (uid: string) =>
      createSession({ user: { id: uid } as never, access_token: "test" });
    sidA = await mkSession(userA);
    sidB = await mkSession(userB);

    const apiA = (p: string, init?: RequestInit) =>
      fetch(`${base}/api${p}`, { ...init, headers: { Authorization: `Bearer ${sidA}`, "Content-Type": "application/json", ...(init?.headers ?? {}) } });
    const apiB = (p: string, init?: RequestInit) =>
      fetch(`${base}/api${p}`, { ...init, headers: { Authorization: `Bearer ${sidB}`, "Content-Type": "application/json", ...(init?.headers ?? {}) } });

    // 1. Each school lists only its own students.
    const listARes = await (await apiA("/students")).json() as { students: any[] };
    const listBRes = await (await apiB("/students")).json() as { students: any[] };
    const listA = listARes.students ?? [];
    const listB = listBRes.students ?? [];
    assert.ok(listA.some(s => s.id === studentA), "school A should see its own student");
    assert.ok(!listA.some(s => s.id === studentB), "school A must NOT see school B's student");
    assert.ok(listB.some(s => s.id === studentB), "school B should see its own student");
    assert.ok(!listB.some(s => s.id === studentA), "school B must NOT see school A's student");

    // 2. Direct ID access: school B cannot read school A's student.
    const crossGet = await apiB(`/students/${studentA}`);
    assert.ok([403, 404].includes(crossGet.status), `cross-tenant GET should be 403/404, got ${crossGet.status}`);

    // 3. Direct ID mutation: school B cannot update school A's student.
    const crossPatch = await apiB(`/students/${studentA}/notes`, {
      method: "PATCH", body: JSON.stringify({ notes: "hacked" }),
    });
    assert.ok([400, 403, 404].includes(crossPatch.status), `cross-tenant PATCH should fail, got ${crossPatch.status}`);

    // 4. School B cannot delete school A's student.
    const crossDelete = await apiB(`/students/${studentA}`, { method: "DELETE" });
    assert.ok([403, 404].includes(crossDelete.status), `cross-tenant DELETE should fail, got ${crossDelete.status}`);

    // 5. School A's student is untouched.
    const [stillThere] = await db.select({ id: studentsTable.id }).from(studentsTable).where(eq(studentsTable.id, studentA));
    assert.ok(stillThere, "school A's student must still exist after cross-tenant attempts");

    // 6. Agent token revoke IDOR: B cannot revoke A's token.
    const { agentTokensTable: at } = await import("../shared/db.js");
    const [tokA] = await db.insert(at).values({ userId: userA, token: `tok-${runId}`, deviceName: "test" }).returning();
    const revoke = await apiB(`/agent/tokens/${tokA.id}`, { method: "DELETE" });
    assert.equal(revoke.status, 200, "revoke endpoint should respond (idempotent delete)");
    const [tokCheck] = await db.select({ id: at.id }).from(at).where(eq(at.id, tokA.id));
    assert.ok(tokCheck, "school B must NOT be able to revoke school A's agent token");

    return null;
  } finally {
    await cleanup().catch(() => {});
  }
}

test("two-school isolation: lists, direct-ID access, mutations, agent tokens", async (t) => {
  const res = await integration();
  if (res && "skip" in res) {
    t.skip(res.skip);
    return;
  }
});
