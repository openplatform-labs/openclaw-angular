import { i18n } from "@ui/i18n/index.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { innerInput, type } from "../../features/github-connections/testing/view-queries";
import { eventually, openAgentsPage, prepareDom, settle } from "./testing/open-page";

prepareDom();
beforeEach(() => i18n.setLocale("en"));

const tabNames = (page: Awaited<ReturnType<typeof openAgentsPage>>) =>
  page.all("#agents-tabs > cds-tab").map((tab) => tab.getAttribute("value"));

describe("a reader of sessions only", () => {
  const scopes = ["operator.sessions.read"];

  it.each(["files", "skills", "channels", "cron", "memory"])(
    "gets no contents from a link to %s, and nothing is read for them",
    async (panel) => {
      const page = await openAgentsPage({ path: `/settings/agents/main/${panel}`, scopes });
      expect(page.text()).toContain("You do not have access to this agent setting.");
      expect(tabNames(page)).toEqual(["overview", "tools"]);
      expect(page.query("#agent-panel app-settings-skeleton")).toBeNull();
      expect(page.query("#agent-panel button")).toBeNull();
      // The fixture reads the list of agents before the page opens. The page reads nothing.
      expect(page.gateway.request.mock.calls.map(([method]) => method)).toEqual(["agents.list"]);
    },
  );

  it("still sees the facts of the overview, without a way to what is closed", async () => {
    const page = await openAgentsPage({ scopes });
    const overview = page.get("app-agent-overview").textContent;
    expect(overview).toContain("Workspace");
    expect(overview).toContain("Skills filter");
    expect(page.text()).not.toContain("Agent defaults");
    expect(page.findButton("New agent")).toBeNull();
  });
});

describe("leaving the page", () => {
  it("does not stop the save of a name", async () => {
    const save = Promise.withResolvers<unknown>();
    const page = await openAgentsPage({ handlers: { "agents.update": () => save.promise } });
    const invalidate = vi.spyOn(page.gateway.context.agentIdentity, "invalidate");
    const field = page.field("Display name")!;
    type(innerInput(field), "Saved after departure");
    field.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    await eventually(() => expect(page.gateway.calls("agents.update")).toHaveLength(1));
    page.fixture.destroy();
    expect(invalidate).not.toHaveBeenCalled();
    save.resolve({});
    await vi.waitFor(() => expect(invalidate).toHaveBeenCalledWith(["main"]));
    expect(page.gateway.calls("agents.update")).toEqual([
      { agentId: "main", name: "Saved after departure" },
    ]);
  });

  it("does not stop the write of a file, and writes it once", async () => {
    const write = Promise.withResolvers<void>();
    let saved = "Original instructions";
    const file = () => ({
      agentId: "main",
      workspace: "/garden",
      file: {
        name: "AGENTS.md",
        path: "/garden/AGENTS.md",
        missing: false,
        content: saved,
        hash: "a".repeat(64),
      },
    });
    const page = await openAgentsPage({
      path: "/settings/agents/main/files",
      handlers: {
        "agents.files.list": () => ({
          agentId: "main",
          workspace: "/garden",
          files: [file().file],
        }),
        "agents.files.get": file,
        "agents.files.set": async (params) => {
          await write.promise;
          saved = String(Object(params).content);
          return file();
        },
      },
    });
    const editor = () => page.get<HTMLTextAreaElement>("textarea.agent-file-textarea");
    await eventually(() => expect(editor().value).toBe("Original instructions"));
    editor().value = "Saved after leaving";
    editor().dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
    const button = page.button("Save");
    button.click();
    await eventually(() => expect(button.getAttribute("aria-disabled")).toBe("true"));
    button.click();
    page.fixture.destroy();
    expect(saved).toBe("Original instructions");
    write.resolve();
    await vi.waitFor(() => expect(saved).toBe("Saved after leaving"));
    expect(page.gateway.calls("agents.files.set")).toHaveLength(1);
  });
});
