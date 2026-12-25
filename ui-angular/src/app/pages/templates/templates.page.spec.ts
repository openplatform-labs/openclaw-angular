import { TestBed } from "@angular/core/testing";
import { i18n } from "@ui/i18n/index.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDeferredCore } from "@openclaw-src/shared/deferred.ts";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { provideUiDialogs } from "../../core/dialogs/ui-dialogs";
import { openModals, press } from "../../shared/dialogs/testing/dialog-dom";
import { flush } from "../agents/state/testing/page-root";
import { TemplateDialog } from "./catalog/views/template-dialog";
import { TemplateWorkspaceFilesView } from "./catalog/views/workspace-files";
import { templateWorkspaceFiles } from "./catalog/template-workspace-files";
import {
  createTemplatesFixture,
  nextTurn,
  requestsOf,
  workflowOperator,
  type TemplatesFixture,
} from "./catalog/testing/templates-fixture";
import {
  buttonNamed,
  buttonsNamed,
  drawTemplatesPage,
  installTemplatesDom,
  isDisabled,
} from "./catalog/testing/templates-view";

// The view cases of ui/src/pages/agents-home/templates-home.test.ts, templates-add.test.ts and
// templates-workspace-files.test.tsx. The specs beside the logic hold the others.

const detailPath = "/templates/packages/%40openclaw%2Fworkflow-operator";

let waitFor: ReturnType<typeof installTemplatesDom>["waitFor"];
beforeEach(async () => {
  waitFor = installTemplatesDom().waitFor;
  await i18n.setLocale("en");
});

const entries = (root: ParentNode) => root.querySelectorAll("[data-templates-entry]");
const addButton = (root: ParentNode) =>
  root.querySelector<HTMLButtonElement>(
    "[data-templates-confirm] button, button[data-templates-confirm]",
  );

async function openDetail(options: Parameters<typeof drawTemplatesPage>[0] = {}) {
  const drawn = drawTemplatesPage({ pathname: detailPath, ...options });
  await waitFor(() => expect(drawn.root.querySelector(".plugin-capabilities")).not.toBeNull());
  return drawn;
}

describe("Templates catalog", () => {
  it.each(["/templates", "/templates/workflow-operator", detailPath])(
    "says that Templates is off at %s and reads nothing",
    async (pathname) => {
      const { root, request } = drawTemplatesPage({ templatesEnabled: false, pathname });
      await waitFor(() => expect(root.textContent).toContain("Templates is turned off"));
      expect(root.querySelector("[data-templates-explore]")).toBeNull();
      expect(root.querySelector("[data-templates-confirm]")).toBeNull();
      expect(request.mock.calls.some(([method]) => method.startsWith("templates."))).toBe(false);
    },
  );

  it("shows official templates and opens their own address", async () => {
    const { root, navigate, request } = drawTemplatesPage();
    expect(root.querySelectorAll('[role="status"][aria-busy="true"]')).toHaveLength(1);
    await waitFor(() => expect(entries(root)).toHaveLength(1));
    expect(root.querySelector("h1")?.textContent?.trim()).toBe("Templates");
    expect(root.textContent).toContain("Ready-made Claws that get the job done");
    expect(
      Array.from(root.querySelectorAll("a, cds-link"), (link) => link.getAttribute("href")),
    ).toContain("https://docs.openclaw.ai/concepts/agents-and-templates");
    expect(root.querySelector("[data-templates-search]")).not.toBeNull();
    expect(root.textContent).not.toContain("Manage agents");
    expect(requestsOf(request, "sessions.list")).toHaveLength(0);
    expect(root.querySelector("[data-templates-placeholder]")).toBeNull();
    root.querySelector<HTMLButtonElement>(".agents-home__template-card-link")!.click();
    expect(navigate).toHaveBeenCalledWith("templates", {
      pathname: detailPath,
      search: "?version=1.2.0",
    });
  });

  it("lists the categories with their own icons and filters by the selected one", async () => {
    const { root, request } = drawTemplatesPage();
    await waitFor(() => expect(entries(root)).toHaveLength(1));
    const chips = [...root.querySelectorAll<HTMLElement>(".plugin-catalog-chip")];
    expect(chips.map((chip) => chip.textContent?.trim())).toEqual([
      "All",
      "Engineering",
      "Operations",
      "Household",
      "Entertainment",
      "Travel",
      "Productivity",
      "Research",
      "Health",
      "Sales",
      "Product",
      "Other",
    ]);
    expect(new Set(chips.map((chip) => chip.querySelector("svg")?.innerHTML)).size).toBe(12);
    chips.find((chip) => chip.textContent?.trim() === "Productivity")!.click();
    await waitFor(() => expect(root.querySelector("[data-templates-results]")).not.toBeNull());
    expect(request).toHaveBeenCalledWith("templates.catalog.search", { category: "productivity" });
    expect(
      root.querySelector('.plugin-catalog-chip[aria-pressed="true"]')?.textContent?.trim(),
    ).toBe("Productivity");
    chips.find((chip) => chip.textContent?.trim() === "Household")!.click();
    await waitFor(() => expect(root.querySelector(".agents-home__template-empty")).not.toBeNull());
    expect(entries(root)).toHaveLength(0);
  });

  it("returns a flagged release for the reader's decision and adds it once", async () => {
    const { root, request, context, setPhase } = drawTemplatesPage({ riskConsentRequired: true });
    await waitFor(() => expect(entries(root)).toHaveLength(1));
    const card = entries(root)[0]!;
    const add = card.querySelector<HTMLButtonElement>(".agents-home__template-add")!;
    expect(add.disabled).toBe(false);
    add.click();
    await waitFor(() => expect(root.querySelector(".templates-trust-warning")).not.toBeNull());
    expect(context.chatSubmissions.creating).toBe(false);
    const confirm = buttonNamed("Add anyway", root);
    confirm.click();
    confirm.click();
    await waitFor(() => expect(requestsOf(request, "templates.add.apply")).toHaveLength(2));
    expect(requestsOf(request, "templates.add.apply")[1]![1]).toMatchObject({
      acknowledgeClawHubRisk: true,
    });
    setPhase("reconnecting");
    await waitFor(() =>
      expect(
        root.querySelector<HTMLButtonElement>(".agents-home__template-add")?.disabled ?? true,
      ).toBe(true),
    );
  });

  it("dismisses the trust warning without another request", async () => {
    const { root, request } = drawTemplatesPage({
      riskConsentRequired: true,
      clawHubTrustWarning: "Line one\n<b>Line two</b>",
    });
    await waitFor(() => expect(entries(root)).toHaveLength(1));
    root.querySelector<HTMLButtonElement>(".agents-home__template-add")!.click();
    await waitFor(() => expect(root.textContent).toContain("<b>Line two</b>"));
    buttonNamed("Cancel", root).click();
    await waitFor(() => expect(root.querySelector(".templates-trust-warning")).toBeNull());
    expect(requestsOf(request, "templates.add.apply")).toHaveLength(1);
  });
});

describe("Template details", () => {
  it("shows the beginning of SOUL.md as text and the contents as rows", async () => {
    const { root, request } = await openDetail({
      workspaceFileNames: ["SOUL.md", "AGENTS.md", "fixtures/request.json"],
    });
    expect(root.querySelector(".templates-personality__file")?.textContent).toBe("SOUL.md");
    expect(buttonsNamed("SOUL.md", root)).toHaveLength(0);
    expect(root.textContent).toContain("Keep the owner informed.");
    expect(root.querySelector("openclaw-file-preview-modal")).toBeNull();
    expect(requestsOf(request, "templates.catalog.preview")).toHaveLength(0);
  });

  it("closes a pending skill preview at once and does not show its late text", async () => {
    const { root, request } = await openDetail();
    const original = request.getMockImplementation()!;
    const previews = [createDeferredCore<unknown>(), createDeferredCore<unknown>()];
    let reads = 0;
    request.mockImplementation((method, params, options) =>
      method === "templates.catalog.preview"
        ? previews[reads++]!.promise
        : original(method, params, options),
    );
    const open = () =>
      [...root.querySelectorAll<HTMLButtonElement>(".plugin-capabilities button")]
        .find((button) => button.textContent?.includes("@openclaw/research"))!
        .click();
    open();
    await waitFor(() => expect(root.querySelector("openclaw-file-preview-modal")).not.toBeNull());
    press("Escape", root.querySelector("openclaw-file-preview-modal dialog")!);
    await waitFor(() => expect(root.querySelector("openclaw-file-preview-modal")).toBeNull());
    open();
    await waitFor(() => expect(reads).toBe(2));
    const preview = (content: string) => ({
      preview: { kind: "skill", name: "@openclaw/research", content },
    });
    previews[0]!.resolve(preview("Retired"));
    await nextTurn();
    flush();
    expect(root.textContent).not.toContain("Retired");
    previews[1]!.resolve(preview("Current preview"));
    await waitFor(() =>
      expect(root.querySelector("openclaw-file-preview-modal")?.textContent).toContain(
        "Current preview",
      ),
    );
  });

  it("keeps the page while its contents are read again, and Add waits for them", async () => {
    const { root, request, setPhase } = await openDetail();
    const add = addButton(root)!;
    expect(add.disabled).toBe(false);
    const original = request.getMockImplementation()!;
    const retry = createDeferredCore<unknown>();
    let reads = 0;
    request.mockImplementation((method, params, options) => {
      if (method !== "templates.catalog.detail") {
        return original(method, params, options);
      }
      return reads++ === 0 ? Promise.reject(new Error("Detail unavailable")) : retry.promise;
    });
    setPhase("reconnecting");
    flush();
    setPhase("connected");
    await waitFor(() =>
      expect(root.querySelector('[role="alert"]')?.textContent).toContain("Detail unavailable"),
    );
    expect(addButton(root)).toBe(add);
    expect(add.disabled).toBe(true);
    buttonNamed("Retry", root).click();
    await waitFor(() =>
      expect(root.querySelector("app-template-contents-skeleton")).not.toBeNull(),
    );
    expect(root.querySelector('[role="alert"]')).toBeNull();
    retry.resolve(await original("templates.catalog.detail", {}));
    await waitFor(() => expect(add.disabled).toBe(false));
    expect(root.querySelector(".plugin-capabilities")).not.toBeNull();
    add.click();
    expect(requestsOf(request, "templates.add.plan")).toHaveLength(0);
    await waitFor(() => expect(requestsOf(request, "templates.add.apply")).toHaveLength(1));
  });
});

describe("Workspace files", () => {
  function draw(names: readonly string[]) {
    const fixture = TestBed.createComponent(TemplateWorkspaceFilesView);
    fixture.componentRef.setInput(
      "files",
      templateWorkspaceFiles(names.map((name) => ({ name, source: name }))),
    );
    const root = fixture.nativeElement as HTMLElement;
    document.body.append(root);
    fixture.detectChanges();
    const opened = vi.fn();
    fixture.componentInstance.open.subscribe(opened);
    return { root, opened };
  }

  it("gives each document an icon, a name and an explained purpose", () => {
    const roles = [
      ["AGENTS.md", /operating instructions/i],
      ["SOUL.md", /persona, tone/i],
      ["USER.md", /preferences/i],
      ["IDENTITY.md", /name, style/i],
      ["BOOTSTRAP.md", /first-run/i],
      ["MEMORY.md", /long-term/i],
      ["TOOLS.md", /retired.*AGENTS.md/i],
      ["HEARTBEAT.md", /retired.*heartbeat monitors/i],
    ] as const;
    const glyphs = new Set<string>();
    for (const [name, purpose] of roles) {
      const { root, opened } = draw([name]);
      const help = buttonNamed(`About ${name}`, root);
      // The shared tooltip describes its button before it has opened for the first time.
      expect(help.getAttribute("aria-description")).toMatch(purpose);
      expect(help.closest("button button")).toBeNull();
      glyphs.add(root.querySelector(".plugin-capability__icon svg")!.innerHTML);
      root.querySelector<HTMLButtonElement>(".templates-workspace-file__open")!.click();
      expect(opened).toHaveBeenCalledExactlyOnceWith(name);
    }
    expect(glyphs.size).toBe(roles.length);
  });

  it("groups supporting files and nested lookalikes behind View all", () => {
    const { root, opened } = draw([
      "templates/AGENTS.md",
      "user.md",
      "memory.md",
      "BOOT.md",
      "memory/2026-10-16.md",
      "fixtures/request.json",
    ]);
    expect(root.querySelectorAll("button")).toHaveLength(1);
    buttonNamed("View all", root).click();
    expect(opened).toHaveBeenCalledExactlyOnceWith(undefined);
    expect(root.querySelector(".plugin-capability__icon svg")).not.toBeNull();
    expect(root.querySelector(".settings-row__chevron svg")).not.toBeNull();
  });

  it("leaves out an empty section", () => {
    expect(draw([]).root.querySelector("h2, h3")).toBeNull();
  });
});

describe("Template dialog of a message", () => {
  function open(patch: (fixture: TemplatesFixture) => void = () => {}) {
    const fixture = createTemplatesFixture();
    patch(fixture);
    TestBed.configureTestingModule({
      providers: [{ provide: APPLICATION_CONTEXT, useValue: fixture.context }, provideUiDialogs()],
    });
    const dialog = TestBed.createComponent(TemplateDialog);
    dialog.componentRef.setInput("packageName", workflowOperator.packageName);
    const root = dialog.nativeElement as HTMLElement;
    document.body.append(root);
    const closed = vi.fn();
    dialog.componentInstance.closed.subscribe(closed);
    dialog.autoDetectChanges();
    return { ...fixture, dialog, root, closed };
  }
  const row = (root: ParentNode, text: string) =>
    [...root.querySelectorAll<HTMLButtonElement>("button")].find((button) =>
      button.textContent?.includes(text),
    )!;

  it("walks from the contents to a file and back, with the focus on each heading", async () => {
    const { root, request, closed } = open();
    await waitFor(() => expect(root.querySelector(".template-preview__contents")).not.toBeNull());
    expect(root.querySelector("h2")?.textContent).toBe("Workflow Operator");
    expect(root.textContent).toContain("Runs approved work across your tools.");
    row(root, "Skills").click();
    await waitFor(() => expect(root.querySelector("h2")?.textContent).toBe("Skills"));
    expect(document.activeElement).toBe(root.querySelector("h2"));
    row(root, "@openclaw/research").click();
    await waitFor(() =>
      expect(root.querySelector(".template-preview__detail")?.textContent).toContain(
        "@openclaw/research",
      ),
    );
    expect(requestsOf(request, "templates.catalog.preview")).toHaveLength(1);
    root.querySelector<HTMLButtonElement>(".template-steps__back")!.click();
    await waitFor(() => expect(root.querySelector(".template-preview__list")).not.toBeNull());
    root.querySelector<HTMLButtonElement>(".template-steps__back")!.click();
    await waitFor(() => expect(root.querySelector(".template-preview__contents")).not.toBeNull());
    expect(closed).not.toHaveBeenCalled();
    buttonNamed("Close", root).click();
    expect(closed).toHaveBeenCalledOnce();
  });

  it("does not close while an agent is being added", async () => {
    const applying = createDeferredCore<unknown>();
    const { root, request, closed } = open(({ request }) => {
      const original = request.getMockImplementation()!;
      request.mockImplementation((method, params, options) =>
        method === "templates.add.apply" ? applying.promise : original(method, params, options),
      );
    });
    await waitFor(() => expect(isDisabled(addButton(root)!)).toBe(false));
    addButton(root)!.click();
    await waitFor(() => expect(requestsOf(request, "templates.add.apply")).toHaveLength(1));
    expect(addButton(root)!.textContent).toContain("Adding");
    expect(isDisabled(buttonNamed("Close", root))).toBe(true);
    press("Escape", root.querySelector("dialog")!);
    await waitFor(() => expect(openModals()).toHaveLength(1));
    expect(closed).not.toHaveBeenCalled();
    applying.reject(new Error("offline"));
  });

  it("offers a second read after a failed one", async () => {
    let reads = 0;
    const { root } = open(({ request }) => {
      const original = request.getMockImplementation()!;
      request.mockImplementation((method, params, options) =>
        method === "templates.catalog.detail" && reads++ === 0
          ? Promise.reject(new Error("Template unavailable"))
          : original(method, params, options),
      );
    });
    await waitFor(() =>
      expect(root.querySelector('[role="alert"]')?.textContent).toContain("Template unavailable"),
    );
    expect(isDisabled(addButton(root)!)).toBe(true);
    buttonNamed("Retry", root).click();
    await waitFor(() => expect(root.querySelector(".template-preview__contents")).not.toBeNull());
    expect(isDisabled(addButton(root)!)).toBe(false);
  });
});
