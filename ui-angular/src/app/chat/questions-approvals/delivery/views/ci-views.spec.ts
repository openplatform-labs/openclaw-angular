import type { CronJob } from "@ui/api/types.ts";
import { ciAutomationJobSpec } from "@ui/lib/session-pr-automation-spec.ts";
import { prepareJsdomForCarbon } from "../../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../../shared/floating/testing/popover-dom";
import { createDeliveryGateway } from "../testing/delivery-gateway";
import { checkDetails, pullRequest } from "../testing/pull-requests";
import { renderView } from "../../testing/view-page";
import { ChatCiAutomation } from "./chat-ci-automation";
import { ChatCiDetails } from "./chat-ci-details";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

const sessionKey = "agent:main:main";
const sessionId = "session-one";
const request = pullRequest({ headSha: "a".repeat(40) });

describe("jobs behind the checks", () => {
  async function mount(inputs: Record<string, unknown> = {}) {
    const harness = createDeliveryGateway();
    harness.request.mockResolvedValue(checkDetails());
    const page = await renderView(ChatCiDetails, {
      gateway: harness.gateway,
      pullRequest: request,
      sessionKey,
      ...inputs,
    });
    return { ...page, harness };
  }

  it("shows failures first with their steps, and names each result", async () => {
    const page = await mount();
    expect(
      page.all(".chat-ci__job").map((job) => [job.dataset["checkId"], job.dataset["state"]]),
    ).toEqual([
      ["3", "failed"],
      ["2", "running"],
      ["1", "passed"],
      ["4", "skipped"],
    ]);
    const lint = page.get<HTMLDetailsElement>('[data-check-id="3"]');
    expect(lint.open).toBe(true);
    expect([...lint.querySelectorAll("li")].map((step) => page.text(step))).toEqual([
      "Set up job",
      "Install",
      "Lint sources",
      "Upload report",
    ]);
    expect(lint.querySelector("[role=img]")?.getAttribute("aria-label")).toBe("Failed");
    const link = lint.querySelector("a");
    expect(link?.rel).toBe("noopener noreferrer");
    expect(page.text(page.get(".chat-ci__skipped > summary"))).toBe("1 skipped");
    expect(page.get(".chat-ci__jobs").getAttribute("aria-busy")).toBe("false");
  });

  it("keeps what the user opened when the jobs are read again", async () => {
    const page = await mount();
    await page.toggle('[data-check-id="1"]', true);
    await page.toggle('[data-check-id="3"]', false);
    const row = page.get('[data-check-id="1"]');
    page.harness.request.mockResolvedValue(checkDetails());
    await page.set({ presented: false });
    await page.set({ presented: true });
    expect(page.harness.request).toHaveBeenCalledTimes(2);
    expect(page.get('[data-check-id="1"]')).toBe(row);
    expect(page.get<HTMLDetailsElement>('[data-check-id="1"]').open).toBe(true);
    expect(page.get<HTMLDetailsElement>('[data-check-id="3"]').open).toBe(false);
  });

  it("says why there is nothing, and reads again on request", async () => {
    const page = await mount({ presented: false });
    page.harness.request.mockRejectedValueOnce(new Error("GitHub is away"));
    await page.set({ presented: true });
    expect(page.text(page.get(".chat-ci__notice > span"))).toBe("GitHub is away");
    await page.click(page.button("Retry"));
    expect(page.query(".chat-ci__notice")).toBeNull();
    expect(page.all(".chat-ci__job")).toHaveLength(4);
  });

  it("lets the keys of a menu reach the summaries only there", async () => {
    const page = await mount();
    expect(page.query("summary[data-form-control]")).toBeNull();
    await page.set({ menuControls: true });
    expect(page.all("summary:not([data-form-control])")).toEqual([]);
  });
});

describe("automations of a pull request", () => {
  const autoFix = (): CronJob => ({
    ...ciAutomationJobSpec({ ...request, agentId: "main", sessionKey, sessionId }, "autoFix"),
    id: "auto-fix",
    enabled: true,
    createdAtMs: 1,
    updatedAtMs: 1,
    state: {},
    configRevision: "v1",
  });

  async function mount(inputs: Record<string, unknown> = {}, admin = true) {
    const harness = createDeliveryGateway();
    let jobs: CronJob[] = [];
    const refuse = vi.fn<() => Error | undefined>();
    harness.request.mockImplementation(async (method) => {
      if (method === "cron.status") {
        return { enabled: true, triggersEnabled: true, jobs: jobs.length };
      }
      if (method === "cron.add") {
        const error = refuse();
        if (error) {
          throw error;
        }
        jobs = [autoFix()];
        return jobs[0];
      }
      return {
        jobs,
        total: jobs.length,
        limit: 200,
        offset: 0,
        hasMore: false,
        nextOffset: null,
        snapshotRevision: "inventory",
      };
    });
    if (!admin) {
      const hello = harness.gateway.snapshot.hello;
      harness.publish({
        hello: hello && { ...hello, auth: { ...hello.auth, scopes: ["operator.read"] } },
      });
    }
    const page = await renderView(ChatCiAutomation, {
      gateway: harness.gateway,
      pullRequest: request,
      sessionKey,
      sessionId,
      ...inputs,
    });
    const box = (name: string) =>
      page.get<HTMLElementTagNameMap["cds-checkbox"]>(`cds-checkbox[name="${name}"]`);
    return { ...page, harness, refuse, box };
  }
  const change = (box: HTMLElementTagNameMap["cds-checkbox"], checked: boolean) => {
    box.checked = checked;
    box.dispatchEvent(
      new CustomEvent("cds-checkbox-changed", { bubbles: true, detail: { checked } }),
    );
  };

  it("has checkboxes in the CI menu, and switches with a description elsewhere", async () => {
    const page = await mount();
    expect(page.all("cds-checkbox").map((box) => page.text(box))).toEqual([
      "Auto-fix CI & address comments",
      "Auto-merge when ready",
      "Auto-archive on merge or close",
    ]);
    expect(page.box("autoFix").disabled).toBe(false);
    await page.set({ menuPresentation: true });
    const row = page.button("Auto-fix CI & address comments");
    expect(row.getAttribute("role")).toBe("switch");
    expect(row.disabled).toBe(false);
    const description = document.getElementById(row.getAttribute("aria-describedby") ?? "");
    expect(page.text(description)).not.toBe("");
    await page.click(row);
    expect(row.getAttribute("aria-checked")).toBe("true");
    expect(page.harness.request).toHaveBeenCalledWith("cron.add", expect.anything());
  });

  it("goes back when the gateway refuses, says so, and never repeats the change", async () => {
    const page = await mount();
    page.refuse.mockReturnValueOnce(new Error("Not now"));
    change(page.box("autoFix"), true);
    await page.settle();
    expect(page.box("autoFix").checked).toBe(false);
    expect(page.text(page.get("[role=alert]"))).toBe("Not now");
    await page.click(page.button("Try again"));
    expect(page.query("[role=alert]")).toBeNull();
    const added = page.harness.request.mock.calls.filter(([method]) => method === "cron.add");
    expect(added).toHaveLength(1);
  });

  it("explains what a person may not change", async () => {
    const page = await mount({ menuPresentation: true }, false);
    expect(page.get<HTMLFieldSetElement>("fieldset").disabled).toBe(true);
    expect(page.text(page.get(".chat-ci__automation-status"))).toContain("admin access");
    page.button("Auto-merge when ready").click();
    await page.settle();
    expect(page.harness.request).not.toHaveBeenCalledWith("cron.add", expect.anything());
  });
});
