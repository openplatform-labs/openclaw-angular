import type { SkillWorkshopChangeNotice } from "@openclaw-src/shared/skill-workshop-change-notice.js";
import type { ApplicationContext } from "@ui/app/context.ts";
import { createContext } from "@ui/pages/skill-workshop/skill-workshop-page.test-support.ts";
import { describe, expect, it, vi } from "vitest";
import { waitFor, flush } from "../../cards/testing/settle";
import { mountView } from "../testing/mount-view";
import { withContext } from "../testing/widget-cards";
import { ChatSkillLearnedNotice } from "./skill-learned-notice";

const notice: SkillWorkshopChangeNotice = {
  agentId: "main",
  runId: "skill-workshop-review:r1",
  skills: [
    { name: "deploy-staging", action: "updated", summary: "tightened the rollback step" },
    { name: "release-notes", action: "created" },
  ],
};
const undoMethods = { methods: ["skills.workshop.undo"] };

const mount = (context: ApplicationContext) =>
  mountView(ChatSkillLearnedNotice, { notice }, { providers: withContext(context) });
const undoButton = (host: HTMLElement) =>
  [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Undo"));

describe("skill review notice", () => {
  it.each([
    ["undone", "Undone"],
    ["already-undone", "Already undone"],
  ])("requests Undo once and reports %s in the status", async (status, label) => {
    const request = vi.fn(async () => ({ status, changes: [] }));
    const { host } = mount(createContext(request, undoMethods));

    undoButton(host)?.click();
    undoButton(host)?.click();

    await waitFor(() =>
      expect(host.querySelector("[role='status']")?.textContent?.trim()).toBe(label),
    );
    expect(request).toHaveBeenCalledExactlyOnceWith("skills.workshop.undo", {
      agentId: "main",
      runId: "skill-workshop-review:r1",
    });
    expect(undoButton(host)).toBeUndefined();
  });

  it("keeps Undo available with the error when the revert fails", async () => {
    const request = vi.fn((): Promise<unknown> => {
      throw new Error("Learning is off.");
    });
    const { host } = mount(createContext(request, undoMethods));

    undoButton(host)?.click();

    await waitFor(() =>
      expect(host.querySelector("[role='alert']")?.textContent).toContain("Learning is off."),
    );
    expect(undoButton(host)?.disabled).toBe(false);
    const retry = Promise.withResolvers<unknown>();
    request.mockReturnValueOnce(retry.promise);
    const button = undoButton(host)!;
    button.click();
    await waitFor(() => expect(button.disabled).toBe(true));
    expect(undoButton(host)).toBe(button);
    expect(host.querySelector("[role='alert']")).toBeNull();
    expect(host.textContent).toContain("Undoing");
    retry.resolve({ status: "undone", changes: [] });
    await waitFor(() => expect(host.textContent).toContain("Undone"));
  });

  it("retires pending Undo feedback when a different review replaces the notice", async () => {
    const response = Promise.withResolvers<unknown>();
    const request = vi.fn(() => response.promise);
    const { host, set } = mount(createContext(request, undoMethods));

    undoButton(host)!.click();
    flush();
    expect(undoButton(host)?.disabled).toBe(true);
    expect(host.textContent).toContain("Undoing");

    set({ notice: { ...notice, runId: "skill-workshop-review:r2" } });
    expect(undoButton(host)?.disabled).toBe(false);
    response.resolve({ status: "undone", changes: [] });
    await response.promise;
    await Promise.resolve();
    flush();

    expect(host.textContent).not.toContain("Undone");
    expect(undoButton(host)?.disabled).toBe(false);
    expect(request).toHaveBeenCalledExactlyOnceWith("skills.workshop.undo", {
      agentId: "main",
      runId: notice.runId,
    });
  });

  it("offers no Undo to an operator without admin scope", () => {
    const { host } = mount(
      createContext(vi.fn(), { ...undoMethods, scopes: ["operator.read"] }),
    );
    expect(host.textContent).toContain("deploy-staging");
    expect(undoButton(host)).toBeUndefined();
  });

  it("opens a skill under the notice's agent, not the agent selected elsewhere", () => {
    const context = createContext(vi.fn(), undoMethods);
    const { host } = mount(context);

    host.querySelector<HTMLButtonElement>("button[aria-label*='deploy-staging']")?.click();

    const select = vi.mocked(context.agentSelection.set);
    const navigate = vi.mocked(context.navigate);
    expect(select).toHaveBeenCalledWith("main");
    expect(navigate).toHaveBeenCalledWith("skill-workshop", { search: "?skill=deploy-staging" });
    expect(select.mock.invocationCallOrder[0] ?? Infinity).toBeLessThan(
      navigate.mock.invocationCallOrder[0] ?? -Infinity,
    );
  });
});
