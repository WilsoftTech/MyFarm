import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AssessmentView, ShareView } from "@/modules/image-intelligence/contracts/assessment";

const navigation = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => navigation }));
const capture = vi.hoisted(() => ({ preparePhoto: vi.fn() }));
vi.mock("@/modules/image-intelligence/client/capture", () => capture);
import { CaptureForm } from "@/components/image-intelligence/capture-form";
import { ResultView } from "@/components/image-intelligence/result-view";
import { SharePanel } from "@/components/image-intelligence/share-panel";
import { ReviewForm } from "@/components/image-intelligence/review-form";

const MAIZE = { id: "f4030005-0000-4000-8000-000000000001", name: "Maize" }, CHICKEN = { id: "f4030008-0000-4000-8000-000000000004", name: "Chicken" };
const base: AssessmentView = { assessmentId: "a1", farmId: "farm", subject: "LEAF", subjectLabel: "Maize", contentType: "image/jpeg", byteSize: 1000, width: 641, height: 481, photoStored: true, qualityHints: [],
  adapter: "SIM_VISION_V1", modelVersion: "SIM_FIXTURES_2026_12_09", knowledgeVersion: "SIM_KNOWLEDGE_2026_12_09", rulesVersion: "Q30_RULES_V1",
  outcome: "POSSIBLE_CONDITIONS", reason: null, candidates: [{ conditionId: "LEAF_SPOTS", name: "Leaf spots", band: "HIGHER", risk: "LOW" }, { conditionId: "RUST_LIKE_SPOTS", name: "Rust-coloured powdery spots", band: "LOW", risk: "ELEVATED" }],
  riskClass: "ELEVATED", reviewRecommended: false, createdAt: "2026-12-09T08:00:00.000Z" };
const photo = { blob: new Blob(["x"], { type: "image/jpeg" }), bytes: new Uint8Array([1]), sha256: "a".repeat(64), width: 641, height: 481, hints: [] as string[] };
afterEach(() => { cleanup(); vi.restoreAllMocks(); capture.preparePhoto.mockReset(); navigation.push.mockReset(); navigation.refresh.mockReset(); });

describe("photo check result (MYF-P20-AC002 view)", () => {
  it("labels the simulation, shows bands as unvalidated possibilities with risk and versions, never a diagnosis", () => {
    render(<ResultView assessment={base} />);
    expect(screen.getByRole("note")).toHaveTextContent(/Simulated test check.*never confirms a diagnosis/);
    expect(screen.getByRole("heading", { name: "Possible conditions" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Possible: Leaf spots" })).toBeInTheDocument();
    expect(screen.getByText("Higher possibility (not validated)")).toBeInTheDocument();
    expect(screen.getByText(/does not give treatment advice/)).toBeInTheDocument();
    expect(screen.getByText(/has not been reviewed by a qualified/)).toBeInTheDocument();
    for (const version of ["SIM_VISION_V1", "SIM_FIXTURES_2026_12_09", "SIM_KNOWLEDGE_2026_12_09", "Q30_RULES_V1"]) expect(screen.getByText(version)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\d+ ?%|0\.\d|diagnosed|confirmed|you have/i);
    expect(screen.getByText(/11:00/)).toBeInTheDocument();
  });
  it("unknown, outage and urgent animal results prominently recommend a reviewer", () => {
    render(<ResultView assessment={{ ...base, outcome: "VISION_UNAVAILABLE", reason: "SERVICE_UNAVAILABLE", candidates: [], riskClass: "UNKNOWN", reviewRecommended: true }} />);
    expect(screen.getByRole("heading", { name: "We can't tell - ask a reviewer" })).toBeInTheDocument();
    expect(screen.getByText(/was not available. Your photo is saved/)).toBeInTheDocument();
    expect(screen.getByText(/We recommend a qualified person reviews this photo/)).toBeInTheDocument();
    cleanup();
    render(<ResultView assessment={{ ...base, subject: "ANIMAL", subjectLabel: "Chicken", candidates: [{ conditionId: "BIRD_BREATHING_SIGNS", name: "Breathing or eye signs in birds", band: "MEDIUM", risk: "URGENT" }], riskClass: "URGENT", reviewRecommended: true }} />);
    expect(screen.getAllByText(/Urgent: get a qualified person to look as soon as possible/).length).toBeGreaterThan(0);
  });
});
describe("guided capture (MYF-P20-AC001 in the browser)", () => {
  it("asks for subject, crop or animal and photo; refuses unreadable photos before sending", async () => {
    const user = userEvent.setup(), fetcher = vi.spyOn(globalThis, "fetch");
    capture.preparePhoto.mockResolvedValueOnce({ problem: "HAS_METADATA" });
    render(<CaptureForm farmId="farm" crops={[MAIZE]} animals={[CHICKEN]} />);
    expect(screen.getByRole("combobox", { name: "Which crop?" })).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Animal or bird" }));
    expect(screen.getByRole("option", { name: "Chicken" })).toBeInTheDocument();
    await user.upload(screen.getByLabelText("Photo"), new File(["x"], "p.jpg", { type: "image/jpeg" }));
    expect(await screen.findByText(/still carries location or camera details/)).toBeInTheDocument();
    await user.selectOptions(screen.getByRole("combobox", { name: "Which animal or bird?" }), CHICKEN.id);
    await user.click(screen.getByRole("button", { name: "Check photo" }));
    expect(screen.getByText("Choose or take a photo first.")).toBeInTheDocument();
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("shows dark-photo guidance and needs an explicit choice to send it anyway", async () => {
    const user = userEvent.setup(), fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ assessment: { assessmentId: "new" } }), { status: 201 }));
    capture.preparePhoto.mockResolvedValueOnce({ ...photo, hints: ["TOO_DARK"] });
    render(<CaptureForm farmId="farm" crops={[MAIZE]} animals={[CHICKEN]} />);
    await user.selectOptions(screen.getByRole("combobox", { name: "Which crop?" }), MAIZE.id);
    await user.upload(screen.getByLabelText("Photo"), new File(["x"], "p.jpg", { type: "image/jpeg" }));
    expect(await screen.findByText(/looks too dark/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Check photo" }));
    expect(screen.getByText(/tick that you want to use it anyway/)).toBeInTheDocument(); expect(fetcher).not.toHaveBeenCalled();
    await user.click(screen.getByRole("checkbox", { name: "Use this photo anyway" }));
    await user.click(screen.getByRole("button", { name: "Check photo" }));
    await waitFor(() => expect(navigation.push).toHaveBeenCalledWith("/farms/farm/crop-check/new"));
    const body = fetcher.mock.calls[0][1]?.body as FormData;
    expect(body.get("qualityHints")).toBe("TOO_DARK"); expect(body.get("subject")).toBe("LEAF"); expect(body.get("subjectId")).toBe(MAIZE.id);
  });
  it("keeps the photo and reuses the same request after an outage, so a retry never makes a second check", async () => {
    const user = userEvent.setup(), fetcher = vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new TypeError("lost")).mockResolvedValueOnce(new Response("{}", { status: 503 })).mockResolvedValueOnce(new Response(JSON.stringify({ assessment: { assessmentId: "ok" } }), { status: 201 }));
    capture.preparePhoto.mockResolvedValueOnce(photo);
    render(<CaptureForm farmId="farm" crops={[MAIZE]} animals={[CHICKEN]} />);
    await user.selectOptions(screen.getByRole("combobox", { name: "Which crop?" }), MAIZE.id);
    await user.upload(screen.getByLabelText("Photo"), new File(["x"], "p.jpg", { type: "image/jpeg" }));
    await screen.findByText(/Photo ready: 641/);
    await user.click(screen.getByRole("button", { name: "Check photo" })); expect(await screen.findByText(/Could not reach MyFarm. Your photo is still here/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Check photo" })); expect(await screen.findByText(/Could not finish. Your photo is still here/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Check photo" }));
    await waitFor(() => expect(navigation.push).toHaveBeenCalledWith("/farms/farm/crop-check/ok"));
    const ids = fetcher.mock.calls.map(call => (call[1]?.body as FormData).get("requestId"));
    expect(new Set(ids).size).toBe(1);
  });
});
describe("review sharing and officer review", () => {
  const shares: ShareView[] = [{ shareId: "s1", officerId: "officer-1", state: "ANSWERED", version: 1, sharedAt: base.createdAt, withdrawnAt: null, reviews: [{ reviewId: "r1", outcome: "NEEDS_FIELD_VISIT", note: "Will visit Tuesday", createdAt: base.createdAt }] }];
  it("owner shares only after explicit confirmation, sees replies, and can withdraw; no response time is promised", async () => {
    const user = userEvent.setup(), fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}"));
    render(<SharePanel farmId="farm" detail={{ assessment: { assessmentId: "a1" }, canShare: true, officers: [{ assignmentId: "as2", officerId: "officer-2" }], shares }} />);
    expect(screen.getByText(/No response time is promised/)).toBeInTheDocument();
    expect(screen.getByText("Reviewed")).toBeInTheDocument(); expect(screen.getByText("Needs a visit to check")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Share with officer" })).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: /I choose to share this photo/ }));
    await user.click(screen.getByRole("button", { name: "Share with officer" }));
    await waitFor(() => expect(navigation.refresh).toHaveBeenCalled());
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toMatchObject({ type: "SHARE", assessmentId: "a1", assignmentId: "as2", confirmed: true });
    await user.click(screen.getByRole("button", { name: "Withdraw from this officer" }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body))).toMatchObject({ type: "WITHDRAW", shareId: "s1", expectedVersion: 1 });
  });
  it("non-owners cannot share; officers see access-ended errors and keep their text", async () => {
    render(<SharePanel farmId="farm" detail={{ assessment: { assessmentId: "a1" }, canShare: false, officers: [], shares: [] }} />);
    expect(screen.getByText("Only the farm owner can share a photo check.")).toBeInTheDocument(); cleanup();
    const user = userEvent.setup(); vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 403 }));
    render(<ReviewForm scope="org" shareId="s1" />);
    await user.selectOptions(screen.getByRole("combobox", { name: "Your view" }), "CANNOT_TELL_FROM_PHOTO");
    await user.type(screen.getByRole("textbox", { name: /Note for the farmer/ }), "Too blurry");
    await user.click(screen.getByRole("button", { name: "Save review" }));
    expect(await screen.findByText(/withdrew this photo or your assignment ended/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /Note for the farmer/ })).toHaveValue("Too blurry");
  });
});
