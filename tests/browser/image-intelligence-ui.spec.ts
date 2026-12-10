import { test, expect, type BrowserContext, type Page } from "../support/browser-test";
import { Client } from "pg";
import { readProductionBrowserFixtures, type ProductionBrowserFixtures } from "../support/production-browser-fixtures";
import { jpegHeader, pngImage, sha256Hex } from "../support/image-fixtures";

const ORIGIN = "http://127.0.0.1:3102", MAIZE = "f4030005-0000-4000-8000-000000000001";
let f: ProductionBrowserFixtures, org: string;
async function query(sql: string, values: unknown[] = []) { const db = new Client({ connectionString: process.env.TEST_DATABASE_URL }); await db.connect(); try { return await db.query(sql, values); } finally { await db.end(); } }
async function signIn(context: BrowserContext, who: "a" | "b") { await context.clearCookies(); await context.addCookies([{ name: "sb-127-auth-token", value: f.accounts[who].cookie, url: ORIGIN, httpOnly: true, sameSite: "Lax" }]); }
/** The capture form reads files in the browser, so wait until React has attached its handlers. */
async function openCapture(page: Page) {
  await page.goto(`/farms/${f.farms.a}/crop-check`);
  await expect(page.getByRole("heading", { name: "Photo check", exact: true })).toBeVisible();
  await page.waitForFunction(() => { const input = document.querySelector("#image-photo"); return !!input && Object.keys(input).some(key => key.startsWith("__reactProps")); });
}
async function check(page: Page, image: Buffer, options: { anyway?: boolean } = {}) {
  await openCapture(page);
  await page.getByLabel("Which crop?").selectOption({ label: "Maize" });
  await page.getByLabel("Photo", { exact: true }).setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: image });
  if (options.anyway) await page.getByRole("checkbox", { name: "Use this photo anyway" }).check();
  else await expect(page.getByText(/Photo ready: \d+ × \d+ pixels\./)).toBeVisible();
  await page.getByRole("button", { name: "Check photo" }).click();
  await expect(page).toHaveURL(/\/crop-check\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "Photo check result" })).toBeVisible();
  return page.url().split("/").pop()!;
}
test.beforeEach(async ({ context }) => {
  f = readProductionBrowserFixtures(); org = crypto.randomUUID();
  await query('UPDATE auth.sessions SET not_after=NULL WHERE id=ANY($1::uuid[])', [Object.values(f.sessions)]);
  await query('INSERT INTO "Organization"(id,name,kind) VALUES($1,\'Photo review officers\',\'ORGANIZATION\')', [org]);
  await query('INSERT INTO "Membership"("userId","organizationId",role) VALUES($1,$2,\'AGENT\')', [f.users.b, org]);
  await signIn(context, "a");
});
test.afterEach(async ({ context }) => {
  await context.setOffline(false);
  for (const table of ["ImageReview", "ImageReviewShare", "ImageAssessment"]) await query(`DELETE FROM "${table}" WHERE "tenantId"=$1`, [f.tenants.a]);
  await query('DELETE FROM "OfficerAssignment" WHERE "tenantId"=$1 AND "officerId"=$2', [f.tenants.a, f.users.b]);
  await query('DELETE FROM "AuditEvent" WHERE "tenantId"=$1', [org]);
  await query('DELETE FROM "Membership" WHERE "organizationId"=$1', [org]); await query('DELETE FROM "Organization" WHERE id=$1', [org]);
});

test("farmer checks a fixture photo: labeled simulation, unvalidated possibilities, risk, versions and the private photo", async ({ page, context }) => {
  const id = await check(page, pngImage(641, 481));
  await expect(page.getByRole("note")).toContainText("Simulated test check");
  await expect(page.getByRole("heading", { name: "Possible conditions" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Possible: Leaf spots" })).toBeVisible();
  await expect(page.getByText("Higher possibility (not validated)")).toBeVisible();
  await expect(page.getByText(/MyFarm does not give treatment advice/).first()).toBeVisible();
  await page.getByText("Versions used").click();
  for (const version of ["SIM_VISION_V1", "SIM_FIXTURES_2026_12_09", "SIM_KNOWLEDGE_2026_12_09", "Q30_RULES_V1"]) await expect(page.getByText(version, { exact: true })).toBeVisible();
  const row = (await query('SELECT width,height,"contentType","storedAt",outcome FROM "ImageAssessment" WHERE id=$1', [id])).rows[0];
  expect(row).toMatchObject({ width: 641, height: 481, contentType: "image/jpeg", outcome: "POSSIBLE_CONDITIONS" }); expect(row.storedAt).not.toBeNull();
  const view = await context.request.post(`/api/v1/farms/${f.farms.a}/image-assessments/${id}/view`, { headers: { origin: ORIGIN }, data: { requestId: crypto.randomUUID() } });
  expect(view.ok()).toBe(true); expect(await view.json()).toMatchObject({ expiresInSeconds: 60 });
  await page.getByRole("link", { name: "Back to photo checks" }).click();
  await expect(page.getByRole("link", { name: /Leaf · Maize: Leaf spots, Rust-coloured powdery spots/ })).toBeVisible();
});
test("dark, unreadable, offline and outage cases guide the farmer and never show a condition", async ({ page, context }) => {
  await openCapture(page);
  await page.getByLabel("Photo", { exact: true }).setInputFiles({ name: "bad.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not really a photo") });
  await expect(page.getByText(/could not be read/)).toBeVisible();
  await page.getByLabel("Which crop?").selectOption({ label: "Maize" });
  await page.getByLabel("Photo", { exact: true }).setInputFiles({ name: "leaf.png", mimeType: "image/png", buffer: pngImage(641, 481) });
  await expect(page.getByText(/Photo ready/)).toBeVisible();
  await context.setOffline(true); await page.getByRole("button", { name: "Check photo" }).click();
  await expect(page.getByText("Photo checks need a connection. Nothing was sent; connect and try again.")).toBeVisible();
  await context.setOffline(false);
  expect((await query('SELECT id FROM "ImageAssessment" WHERE "tenantId"=$1', [f.tenants.a])).rowCount).toBe(0);
  await page.getByLabel("Photo", { exact: true }).setInputFiles({ name: "dark.png", mimeType: "image/png", buffer: pngImage(641, 481, { tone: "dark" }) });
  await expect(page.getByText(/looks too dark/)).toBeVisible();
  await page.getByRole("checkbox", { name: "Use this photo anyway" }).check(); await page.getByRole("button", { name: "Check photo" }).click();
  await expect(page.getByRole("heading", { name: "We can't tell - ask a reviewer" })).toBeVisible();
  await expect(page.getByText(/too dark, too bright, too small or too unclear/)).toBeVisible();
  await check(page, pngImage(661, 503));
  await expect(page.getByRole("heading", { name: "We can't tell - ask a reviewer" })).toBeVisible();
  await expect(page.getByText(/was not available. Your photo is saved/)).toBeVisible();
  await expect(page.getByText(/We recommend a qualified person reviews this photo/)).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Possible:/ })).toHaveCount(0);
});
test("the upload endpoint refuses cross-site, metadata-carrying and disguised files", async ({ context }) => {
  const url = `/api/v1/farms/${f.farms.a}/image-assessments`;
  const send = async (buffer: Buffer, mimeType: string, headers: Record<string, string> = { origin: ORIGIN }) => context.request.post(url, { headers, multipart: { requestId: crypto.randomUUID(), subject: "LEAF", subjectId: MAIZE, sha256: await sha256Hex(buffer), qualityHints: "", photo: { name: "p", mimeType, buffer } } });
  expect((await send(pngImage(641, 481), "image/png", { origin: "https://evil.example" })).status()).toBe(403);
  expect((await send(jpegHeader(800, 600, { exif: true }), "image/jpeg")).status()).toBe(400);
  expect((await send(Buffer.from("<svg onload=alert(1)>"), "image/jpeg")).status()).toBe(400);
  expect((await send(pngImage(641, 481), "image/jpeg")).status()).toBe(400);
  expect((await query('SELECT id FROM "ImageAssessment" WHERE "tenantId"=$1', [f.tenants.a])).rowCount).toBe(0);
});
test("owner shares with an assigned officer, who reviews; the farmer sees the reply and withdraws access", async ({ page, context }) => {
  const granted = await context.request.post(`/api/v1/farms/${f.farms.a}/officers`, { headers: { origin: ORIGIN }, data: { requestId: crypto.randomUUID(), officerId: f.users.b, permissions: ["DASHBOARD"], confirmed: true } });
  expect(granted.status(), await granted.text()).toBe(200);
  const id = await check(page, pngImage(641, 481));
  await expect(page.getByText(/No response time is promised/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Share with officer" })).toBeDisabled();
  await page.getByRole("checkbox", { name: /I choose to share this photo/ }).check();
  await page.getByRole("button", { name: "Share with officer" }).click();
  await expect(page.getByText("Shared. You can withdraw it at any time.")).toBeVisible();
  await expect(page.getByText("Waiting for a reply")).toBeVisible();
  const farmName = (await query('SELECT name FROM "Farm" WHERE id=$1', [f.farms.a])).rows[0].name as string;
  await signIn(context, "b"); await page.goto(`/agent?scope=${org}`);
  await page.getByRole("link", { name: "Photo checks shared with me" }).click();
  await page.getByRole("link", { name: new RegExp(farmName) }).click();
  await expect(page.getByRole("heading", { name: "Possible: Leaf spots" })).toBeVisible();
  const shareUrl = page.url();
  await page.getByLabel("Your view").selectOption({ label: "Needs a visit to check" });
  await page.getByLabel(/Note for the farmer/).fill("I will visit on Tuesday to look at the lower leaves.");
  await page.getByRole("button", { name: "Save review" }).click();
  await expect(page.getByText("Review saved. The farmer can now see it.")).toBeVisible();
  expect((await query('SELECT id FROM "ImageReview" WHERE "assessmentId"=$1', [id])).rowCount).toBe(1);
  await signIn(context, "a"); await page.goto(`/farms/${f.farms.a}/crop-check/${id}`);
  await expect(page.getByText("Reviewed", { exact: true })).toBeVisible();
  await expect(page.getByText("I will visit on Tuesday to look at the lower leaves.")).toBeVisible();
  await page.getByRole("button", { name: "Withdraw from this officer" }).click();
  await expect(page.getByText("Withdrawn. The officer can no longer see this check.")).toBeVisible();
  await expect(page.getByText("Withdrawn", { exact: true })).toBeVisible();
  await signIn(context, "b"); await page.goto(shareUrl); await expect(page).toHaveURL(/\/forbidden/);
});
