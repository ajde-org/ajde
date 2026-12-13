// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@/lib/i18n/testing";
import userEvent from "@testing-library/user-event";
import { emptyOfferDraft } from "@/lib/rides/offer-interpretation";
import { ImportRideForm } from "./import-ride-form";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

function saveRecoveryFixture(name: string) {
  const directory = process.env.AI_RECOVERY_FIXTURE_DIR;
  if (!directory) return;
  mkdirSync(directory, { recursive: true });
  writeFileSync(
    join(directory, `${name}.html`),
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><main class="mx-auto max-w-3xl p-4">${document.body.innerHTML}</main></body></html>`,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const cities = [
  { id: 1, name_en: "Skopje" },
  { id: 2, name_en: "Bitola" },
];
const transcript = "Возам Битола → Скопје утре 08:30, 3 mesta 🚗";
const post = (text = transcript, kind = "offer") => ({ text, kind, confidence: 0.8 });
const file = () => new File(["image fixture"], "ride.png", { type: "image/png" });
const review = {
  importId: "10000000-0000-4000-8000-000000000001",
  parsed: {
    classification: "offer",
    sourceLanguage: "mk",
    draft: { ...emptyOfferDraft(), source: "imported" },
  },
  check: { status: "unavailable", trace: [] },
};
async function screenshotMode() {
  await userEvent.click(screen.getByRole("button", { name: "Facebook screenshot" }));
}
const screenshotId = "95000000-0000-4000-8000-000000000021";
async function selectIncludedDraft(transport: ReturnType<typeof vi.fn<typeof fetch>>) {
  transport.mockResolvedValueOnce(Response.json({ posts: [post()] }, { headers: { "X-AI-Screenshot-Request": screenshotId } }));
  vi.stubGlobal("fetch", transport);
  render(<ImportRideForm cities={cities} pipelineEnabled />);
  await screenshotMode();
  await userEvent.upload(screen.getByLabelText(/Or upload a screenshot/), file());
  await userEvent.click(await screen.findByRole("button", { name: "Use this post" }));
}

it.each([502, 504])("clears confirmed redemption after HTTP %s and explains the paid retry", async status => {
  const transport = vi.fn<typeof fetch>();
  await selectIncludedDraft(transport);
  transport.mockResolvedValueOnce(Response.json({}, { status, headers: { "X-AI-Draft-Redeemed": "1" } }));
  await userEvent.click(screen.getByRole("button", { name: "Create review draft" }));
  await screen.findByText(/The included draft attempt has been used/);
  saveRecoveryFixture("draft-used");
  transport.mockResolvedValueOnce(Response.json(review));
  await userEvent.click(screen.getByRole("button", { name: "Create review draft" }));
  await screen.findByText("Review the extracted details");
  expect(JSON.parse(String(transport.mock.calls[2][1]?.body))).not.toHaveProperty("screenshotRequestId");
});

it.each(["admission", "status"])("explains expiry from %s and requires a separate paid retry", async source => {
  const transport = vi.fn<typeof fetch>();
  await selectIncludedDraft(transport);
  expect(screen.getByText(/available for one hour/)).toBeTruthy();
  if (source === "status") {
    transport.mockRejectedValueOnce(new Error("offline"));
    await userEvent.click(screen.getByRole("button", { name: "Create review draft" }));
    transport.mockResolvedValueOnce(Response.json({ available: false, expired: true }));
    await userEvent.click(await screen.findByRole("button", { name: "Check included draft and retry" }));
  } else {
    transport.mockResolvedValueOnce(Response.json({ code: "screenshot_expired" }, { status: 410 }));
    await userEvent.click(screen.getByRole("button", { name: "Create review draft" }));
  }
  await screen.findByText(/The included draft attempt expired after one hour/);
  saveRecoveryFixture("draft-expired");
  const beforeRetry = transport.mock.calls.length;
  expect(beforeRetry).toBe(source === "status" ? 3 : 2);
  expect(screen.getByText(transcript)).toBeTruthy();
  transport.mockResolvedValueOnce(Response.json(review));
  await userEvent.click(screen.getByRole("button", { name: "Create review draft" }));
  await screen.findByText("Review the extracted details");
  expect(JSON.parse(String(transport.mock.calls[beforeRetry][1]?.body))).not.toHaveProperty("screenshotRequestId");
});

it("keeps the included attempt after a failure before admission", async () => {
  const transport = vi.fn<typeof fetch>();
  await selectIncludedDraft(transport);
  transport.mockResolvedValueOnce(Response.json({}, { status: 500 }));
  await userEvent.click(screen.getByRole("button", { name: "Create review draft" }));
  await screen.findByRole("alert");
  transport.mockResolvedValueOnce(Response.json(review));
  await userEvent.click(screen.getByRole("button", { name: "Create review draft" }));
  await screen.findByText("Review the extracted details");
  expect(JSON.parse(String(transport.mock.calls[2][1]?.body))).toHaveProperty("screenshotRequestId", screenshotId);
});

it.each(["network", "cancelled"])("reconciles %s loss without automatically starting a paid retry", async failure => {
  const transport = vi.fn<typeof fetch>();
  await selectIncludedDraft(transport);
  transport.mockRejectedValueOnce(failure === "cancelled" ? new DOMException("Aborted", "AbortError") : new Error("offline"));
  await userEvent.click(screen.getByRole("button", { name: "Create review draft" }));
  await screen.findByText(/We could not confirm whether/);
  saveRecoveryFixture("draft-uncertain");
  transport.mockResolvedValueOnce(Response.json({ available: false }));
  await userEvent.click(screen.getByRole("button", { name: "Check included draft and retry" }));
  await screen.findByText(/The included draft attempt has been used/);
  expect(transport).toHaveBeenCalledTimes(3);
  expect(transport.mock.calls[2][0]).toContain("draft-status?requestId=");
  transport.mockResolvedValueOnce(Response.json(review));
  await userEvent.click(screen.getByRole("button", { name: "Create review draft" }));
  await screen.findByText("Review the extracted details");
  expect(JSON.parse(String(transport.mock.calls[3][1]?.body))).not.toHaveProperty("screenshotRequestId");
});

it("preserves an uncertain attempt through status outages and retries it only when available", async () => {
  const transport = vi.fn<typeof fetch>();
  await selectIncludedDraft(transport);
  transport.mockRejectedValueOnce(new Error("offline"));
  await userEvent.click(screen.getByRole("button", { name: "Create review draft" }));
  transport.mockResolvedValueOnce(Response.json({}, { status: 503 }));
  await userEvent.click(await screen.findByRole("button", { name: "Check included draft and retry" }));
  expect(transport).toHaveBeenCalledTimes(3);
  transport.mockResolvedValueOnce(Response.json({ available: true })).mockResolvedValueOnce(Response.json(review));
  await userEvent.click(screen.getByRole("button", { name: "Check included draft and retry" }));
  await screen.findByText("Review the extracted details");
  expect(transport).toHaveBeenCalledTimes(5);
  expect(JSON.parse(String(transport.mock.calls[4][1]?.body))).toHaveProperty("screenshotRequestId", screenshotId);
});

it("shows only the active input, preserves Viber text across toggles, and submits its source automatically", async () => {
  const transport = vi.fn<typeof fetch>().mockResolvedValue(Response.json(review));
  vi.stubGlobal("fetch", transport);
  render(<ImportRideForm cities={cities} pipelineEnabled />);
  expect(screen.queryByRole("region", { name: "Upload screenshot" })).toBeNull();
  expect(screen.queryByRole("combobox")).toBeNull();
  fireEvent.change(screen.getByRole("textbox", { name: "Post text" }), { target: { value: transcript } });
  await screenshotMode();
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.getByRole("region", { name: "Upload screenshot" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Create review draft" })).toHaveProperty("disabled", true);
  await userEvent.click(screen.getByRole("button", { name: "Viber text" }));
  expect(screen.getByRole("textbox")).toHaveProperty("value", transcript);
  await userEvent.click(screen.getByRole("button", { name: "Create review draft" }));
  await screen.findByText("Review the extracted details");
  expect(JSON.parse(String(transport.mock.calls[0][1]?.body))).toEqual({ text: transcript, sourceHint: "viber" });
});

it("reads a Facebook screenshot and explicitly parses only the selected post", async () => {
  const transport = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      Response.json(
        { posts: [post(), post("Барам превоз утре", "request"), post("Здраво 👋", "other")] },
        { headers: { "X-AI-Next-Action-At": new Date(Date.now() + 240_000).toISOString(), "X-AI-Screenshot-Request": "95000000-0000-4000-8000-000000000021" } },
      ),
    )
    .mockResolvedValueOnce(Response.json(review));
  vi.stubGlobal("fetch", transport);
  render(<ImportRideForm cities={cities} pipelineEnabled />);
  await screenshotMode();
  await userEvent.upload(screen.getByLabelText(/Or upload a screenshot/), file());
  await userEvent.click((await screen.findAllByRole("button", { name: "Use this post" }))[0]);
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.getByRole("button", { name: "Selected post" }).getAttribute("aria-pressed")).toBe("true");
  expect(transport).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText(/Or upload a screenshot/)).toHaveProperty("disabled", true);
  await userEvent.click(screen.getByRole("button", { name: "Viber text" }));
  expect(screen.getByRole("textbox")).toHaveProperty("value", "");
  await screenshotMode();
  expect(screen.getByRole("button", { name: "Selected post" })).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Create review draft" }));
  await screen.findByText("Review the extracted details");
  expect(transport.mock.calls[0][0]).toBe("/api/parse/screenshot");
  expect(transport.mock.calls[0][1]?.body).toBeInstanceOf(FormData);
  expect(transport.mock.calls[1][0]).toBe("/api/parse");
  expect((transport.mock.calls[0][1]?.headers as Record<string, string>)["Idempotency-Key"]).not.toBe((transport.mock.calls[1][1]?.headers as Record<string, string>)["Idempotency-Key"]);
  expect(JSON.parse(String(transport.mock.calls[1][1]?.body))).toEqual({ text: transcript, sourceHint: "facebook", screenshotRequestId: "95000000-0000-4000-8000-000000000021" });
  expect(screen.getByRole("link", { name: "Continue to editable ride form" })).toBeTruthy();
  expect(screen.getByText(/Your draft is ready/).className).toContain("bg-slate-50");
  expect(screen.queryByText(/The included draft attempt has been used/)).toBeNull();
  saveRecoveryFixture("draft-ready");
});

it("retains a denied screenshot and offers a deliberate retry without rereading automatically", async () => {
  const transport = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ code: "rate_limit", retryAfterSeconds: 60, retryAt: new Date(Date.now() + 60_000).toISOString() }, { status: 429 }));
  vi.stubGlobal("fetch", transport);
  render(<ImportRideForm cities={cities} pipelineEnabled />);
  await screenshotMode();
  await userEvent.upload(screen.getByLabelText(/Or upload a screenshot/), file());
  const screenshotNotice = await screen.findByText(/You’ve used all your AI image-parsing requests\. Please retry at /);
  const time = screenshotNotice.textContent?.match(/\d{2}:\d{2}/)?.[0];
  expect(time).toBeTruthy();
  expect(screen.getByText("ride.png")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Retry reading" })).toHaveProperty("disabled", true);
  expect(transport).toHaveBeenCalledTimes(1);
  await userEvent.click(screen.getByRole("button", { name: "Viber text" }));
  expect(screen.getByRole("textbox", { name: "Post text" })).toHaveProperty("disabled", false);
  expect(screen.getByText(/You’ve used all your AI requests for creating rides from free-flow text/).textContent).toBe(
    `You’ve used all your AI requests for creating rides from free-flow text. Please retry at ${time}. In the meantime, you can enter your ride details manually.`,
  );
});

it("retries dropped screenshots and clears the selected draft when the image is removed", async () => {
  const transport = vi
    .fn<typeof fetch>()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(Response.json({ posts: [post()] }));
  vi.stubGlobal("fetch", transport);
  render(<ImportRideForm cities={cities} pipelineEnabled />);
  await screenshotMode();
  fireEvent.drop(screen.getByRole("region", { name: "Upload screenshot" }), { dataTransfer: { files: [file()] } });
  await userEvent.click(await screen.findByRole("button", { name: "Retry reading" }));
  await userEvent.click(await screen.findByRole("button", { name: "Use this post" }));
  await userEvent.click(screen.getByRole("button", { name: "Remove screenshot" }));
  expect(screen.queryByRole("heading", { name: "Choose a detected post" })).toBeNull();
  expect(screen.getByRole("button", { name: "Create review draft" })).toHaveProperty("disabled", true);
  expect(transport).toHaveBeenCalledTimes(2);
});

it("rejects multiple dropped files without discarding previous results", async () => {
  const transport = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ posts: [post()] }));
  vi.stubGlobal("fetch", transport);
  render(<ImportRideForm cities={cities} pipelineEnabled />);
  await screenshotMode();
  await userEvent.upload(screen.getByLabelText(/Or upload a screenshot/), file());
  await screen.findByRole("button", { name: "Use this post" });
  fireEvent.drop(screen.getByRole("region", { name: "Upload screenshot" }), { dataTransfer: { files: [file(), file()] } });
  expect(screen.getByRole("alert").textContent).toContain("one screenshot at a time");
  expect(screen.getByRole("button", { name: "Use this post" })).toBeTruthy();
  expect(transport).toHaveBeenCalledTimes(1);
});

it("keeps Viber text available after an unreadable screenshot", async () => {
  vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(Response.json({ error: "Couldn't read this screenshot, paste the text instead" }, { status: 422 })));
  render(<ImportRideForm cities={cities} pipelineEnabled />);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: transcript } });
  await screenshotMode();
  await userEvent.upload(screen.getByLabelText(/Or upload a screenshot/), file());
  await screen.findByRole("alert");
  await userEvent.click(screen.getByRole("button", { name: "Viber text" }));
  expect(screen.getByRole("textbox")).toHaveProperty("value", transcript);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("hides screenshot mode when the pipeline is disabled", () => {
  render(<ImportRideForm cities={cities} pipelineEnabled={false} />);
  expect(screen.queryByRole("button", { name: "Facebook screenshot" })).toBeNull();
  expect(screen.queryByLabelText(/Or upload a screenshot/)).toBeNull();
  expect(screen.getByRole("textbox")).toBeTruthy();
});

it("rejects oversized uploads without requesting the reader", async () => {
  const transport = vi.fn();
  vi.stubGlobal("fetch", transport);
  render(<ImportRideForm cities={cities} pipelineEnabled />);
  await screenshotMode();
  await userEvent.upload(screen.getByLabelText(/Or upload a screenshot/), new File([new Uint8Array(4 * 1024 * 1024 + 1)], "large.png", { type: "image/png" }));
  expect((await screen.findByRole("alert")).textContent).toContain("4 MB");
  expect(transport).not.toHaveBeenCalled();
});

it("blocks mode switching and parsing during a screenshot read", async () => {
  let finish: (response: Response) => void = () => {};
  vi.stubGlobal(
    "fetch",
    vi.fn(
      () =>
        new Promise<Response>(resolve => {
          finish = resolve;
        }),
    ),
  );
  render(<ImportRideForm cities={cities} pipelineEnabled />);
  await screenshotMode();
  await userEvent.upload(screen.getByLabelText(/Or upload a screenshot/), file());
  expect(screen.getByRole("button", { name: "Viber text" })).toHaveProperty("disabled", true);
  expect(screen.getByRole("button", { name: "Create review draft" })).toHaveProperty("disabled", true);
  finish(Response.json({ posts: [post()] }));
  await screen.findByRole("button", { name: "Use this post" });
  expect(screen.getByRole("button", { name: "Viber text" })).toHaveProperty("disabled", false);
  expect(screen.getByRole("button", { name: "Create review draft" })).toHaveProperty("disabled", true);
});

it("shows only the screenshot allowance warning when uploading another image", async () => {
  const transport = vi.fn<typeof fetch>();
  transport.mockResolvedValueOnce(
    Response.json(
      { posts: [post()] },
      {
        headers: {
          "X-AI-Screenshot-Request": screenshotId,
          "X-AI-Allowance-Full-At": new Date(Date.now() + 240_000).toISOString(),
        },
      },
    ),
  );
  vi.stubGlobal("fetch", transport);
  render(<ImportRideForm cities={cities} pipelineEnabled />);
  await screenshotMode();
  await userEvent.upload(screen.getByLabelText(/Or upload a screenshot/), file());
  await userEvent.click(await screen.findByRole("button", { name: "Use this post" }));
  let finish!: (response: Response) => void;
  transport.mockImplementationOnce(
    () =>
      new Promise<Response>(resolve => {
        finish = resolve;
      }),
  );
  await userEvent.upload(screen.getByLabelText(/Or upload a screenshot/), file());
  expect(screen.getByText(/Warning:.*image-parsing/)).toBeTruthy();
  expect(screen.queryByText(/Warning:.*free-flow text/)).toBeNull();
  saveRecoveryFixture("screenshot-upload-warning");
  finish(
    Response.json(
      {},
      {
        status: 502,
        headers: {
          "X-AI-Allowance-Full-At": new Date(Date.now() + 240_000).toISOString(),
        },
      },
    ),
  );
  await screen.findByRole("alert");
  expect(screen.queryByText(/Warning:.*free-flow text/)).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Viber text" }));
  expect(screen.getByText(/Warning:.*free-flow text/)).toBeTruthy();
});

it("keeps the last successful read and blocks the next upload immediately", async () => {
  const transport = vi.fn<typeof fetch>().mockResolvedValue(
    Response.json(
      { posts: [post()] },
      {
        headers: { "X-AI-Next-Action-At": new Date(Date.now() + 60_000).toISOString() },
      },
    ),
  );
  vi.stubGlobal("fetch", transport);
  render(<ImportRideForm cities={cities} pipelineEnabled />);
  await screenshotMode();
  const input = screen.getByLabelText(/Or upload a screenshot/);
  await userEvent.upload(input, file());
  expect(await screen.findByText(/You’ve used all your AI image-parsing requests\. Please retry at /)).toBeTruthy();
  expect(input).toHaveProperty("disabled", true);
  expect(screen.getByRole("button", { name: "Use this post" })).toHaveProperty("disabled", false);
  fireEvent.drop(screen.getByRole("region", { name: "Upload screenshot" }), { dataTransfer: { files: [file()] } });
  expect(transport).toHaveBeenCalledTimes(1);
});
