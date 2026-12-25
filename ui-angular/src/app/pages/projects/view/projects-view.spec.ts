import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { retainGatewayResponsePayload } from "@openclaw/gateway-client/protocol-request";
import type { FsListDirResult, ProjectRecord } from "@openclaw/gateway-protocol";
import { type GatewayBrowserClient, GatewayRequestError } from "@ui/api/gateway.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ConfigPatchOptions } from "@ui/lib/config/config-gateway-operations.ts";
import { projectsForGateway } from "@ui/lib/projects.ts";
import {
  createApplicationGateway,
  createApplicationGatewaySnapshot,
} from "@ui/test-helpers/application-context-fixtures.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { installDialogPolyfill } from "@ui/test-helpers/modal-dialog.ts";
import { onTestFinished, vi } from "vitest";
import { DialogService } from "../../../core/dialogs/dialog.service";
import { provideUiDialogs } from "../../../core/dialogs/ui-dialogs";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { ToastHostElement } from "../../../core/toasts/toast-host.element";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { confirmDialog, inputDialog } from "../../sessions/state/testing/sessions-fixture";
import { ProjectsPage } from "../projects.page";
import { ProjectsState } from "../state/projects-state.service";

prepareJsdomForCarbon();
prepareJsdomForPopovers();
const restoreDialog = installDialogPolyfill();
afterAll(restoreDialog);

@Component({ imports: [ProjectsPage], template: `<app-projects-page routeId="projects" />` })
class Host {}

const SITE: ProjectRecord = {
  id: "site",
  displayName: "site",
  source: "registered",
  repositoryIdentity: "openclaw/site",
  repoRoot: "/srv/site",
  originUrl: "https://github.com/openclaw/site.git",
};
const DOCS: ProjectRecord = {
  id: "docs",
  displayName: "docs",
  source: "cloned",
  repoRoot: "/srv/openclaw/projects/docs",
};
const WORKSPACE: ProjectRecord = {
  id: "workspace:main",
  displayName: "main",
  source: "workspace",
  agentId: "main",
  repoRoot: "/home/openclaw/.openclaw/workspace",
};
const ROLES = {
  admin: { sessions: { others: "write" }, agents: "*", scopes: ["operator.admin"] },
  contractor: {
    sessions: { others: "none" },
    agents: ["main"],
    scopes: ["operator.sessions.write"],
    projects: ["site"],
  },
  guest: { sessions: { others: "none" }, agents: "*", scopes: ["operator.sessions.write"] },
  operator: { sessions: { others: "write" }, agents: "*", scopes: ["operator.write"] },
  viewer: { sessions: { others: "view" }, agents: "*", scopes: ["operator.read"] },
};
const METHODS = ["projects.list", "projects.register", "projects.remove", "projects.add"];

type Answer = (params: Record<string, unknown>) => unknown;
type Options = {
  answers?: Record<string, Answer>;
  projects?: ProjectRecord[];
  scopes?: string[];
  readOnly?: boolean;
  roles?: object | null;
  offline?: boolean;
};

function open({
  answers = {},
  projects = [SITE, DOCS, WORKSPACE],
  scopes = ["operator.admin"],
  readOnly = false,
  roles = ROLES,
  offline = false,
}: Options = {}) {
  const request = vi.fn(async (method: string, params: Record<string, unknown> = {}) =>
    (answers[method] ?? (() => (method === "projects.list" ? { projects } : {})))(params),
  );
  const { gateway } = createApplicationGateway(
    createApplicationGatewaySnapshot({
      // SAFETY: the page only calls request() on it.
      client: offline ? null : ({ request } as unknown as GatewayBrowserClient),
      phase: offline ? "connecting" : "connected",
      sessionKey: "main",
      hello: offline ? null : gatewayHelloForMethods(METHODS, scopes),
    }),
  );
  const refreshCatalog = vi
    .spyOn(projectsForGateway(gateway), "refresh")
    .mockResolvedValue(undefined);
  const sourceConfig = roles === null ? {} : { gateway: { roles: { definitions: roles } } };
  const state = {
    connected: true,
    configSnapshot: { sourceConfig, hash: "base" },
    lastError: null as string | null,
    configAutoSaveStatus: "idle" as "idle" | "conflict",
  };
  const patches: ConfigPatchOptions[] = [];
  const quiet = { subscribe: () => () => undefined };
  let saved: Promise<void> = Promise.resolve();
  const patchFromSnapshot = vi.fn(
    async (
      build: (
        config: Record<string, unknown>,
      ) => { options: ConfigPatchOptions } | { error: string },
    ) => {
      await saved;
      const built = build(sourceConfig);
      if ("error" in built) {
        state.lastError = built.error;
        return false;
      }
      patches.push(built.options);
      return true;
    },
  );
  const ensureDisplayLoaded = vi.fn(async () => undefined);
  const navigate = vi.fn();
  const context = {
    basePath: "",
    gateway,
    navigate,
    runtimeConfig: { ...quiet, state, canPatch: true, ensureDisplayLoaded, patchFromSnapshot },
    config: { ...quiet, current: { readOnlyConfig: readOnly ? { message: "" } : undefined } },
    agents: {
      ...quiet,
      state: {
        agentsList: {
          defaultId: "main",
          agents: [{ id: "main", name: "Molty", workspace: "/srv/start" }],
        },
      },
    },
    agentIdentity: { ...quiet, get: () => null },
  } as unknown as ApplicationContext;
  TestBed.configureTestingModule({
    providers: [provideUiDialogs(), { provide: APPLICATION_CONTEXT, useValue: context }],
  });
  const toasts = new ToastHostElement();
  document.body.append(toasts);
  const fixture = TestBed.createComponent(Host);
  document.body.append(fixture.nativeElement);
  onTestFinished(() => {
    fixture.destroy();
    toasts.remove();
  });
  fixture.autoDetectChanges();
  const root = fixture.nativeElement as HTMLElement;
  const model = fixture.debugElement.children[0]!.injector.get(ProjectsState);
  const find = <T extends HTMLElement = HTMLButtonElement>(selector: string) => {
    const element = root.querySelector<T>(selector);
    if (!element) throw new Error(`Missing ${selector}`);
    return element;
  };
  const texts = (selector: string) =>
    [...root.querySelectorAll(selector)].map((element) =>
      element.textContent.replaceAll(/\s+/gu, " ").trim(),
    );
  const settle = () => fixture.whenStable();
  const page = {
    model,
    root,
    request,
    toasts,
    patches,
    refreshCatalog,
    patchFromSnapshot,
    ensureDisplayLoaded,
    navigate,
    state,
    find,
    texts,
    settle,
    hold(gate: Promise<void>) {
      saved = gate;
    },
    calls: (method: string) =>
      request.mock.calls.filter(([name]) => name === method).map(([, params]) => params),
    names: () => texts(".session-row__title"),
    row: (id: string) => find<HTMLElement>(`[data-project-id="${id}"]`),
    rowText: (id: string) =>
      find<HTMLElement>(`[data-project-id="${id}"]`).textContent.replaceAll(/\s+/gu, " ").trim(),
    dialog: () => root.querySelector<HTMLElement>(".projects-detail"),
    switchOf: (role: string) =>
      [...root.querySelectorAll<HTMLElementTagNameMap["cds-toggle"]>("cds-toggle")].find(
        ({ labelText }) => labelText.split(".")[0] === role,
      )!,
    async ready() {
      await vi.waitFor(() => expect(model.phase()).toBe("ready"));
      await settle();
    },
    async openDetails(id: string) {
      page.row(id).querySelector<HTMLElement>(".session-row__main")!.click();
      await settle();
      expect(page.dialog()).not.toBeNull();
    },
    async expectToast(message: string, description: string) {
      await vi.waitFor(() =>
        expect(toasts.toasts.map(({ options }) => options)).toEqual([
          { severity: "error", message, description },
        ]),
      );
      await settle();
      expect(root.querySelector('.projects-detail [role="alert"]')).toBeNull();
    },
    async type(text: string) {
      model.search.set(text);
      await settle();
    },
  };
  return page;
}

const refusal = (message: string) => {
  const error = new GatewayRequestError({ code: "INVALID_REQUEST", message });
  retainGatewayResponsePayload(error, undefined);
  return error;
};
const toggle = (element: HTMLElement, toggled: boolean) =>
  element.dispatchEvent(new CustomEvent("cds-toggle-changed", { detail: { toggled } }));

describe("the list of projects", () => {
  it("waits for the gateway before the first list", async () => {
    const page = open({ offline: true });
    await page.settle();
    expect(page.texts(".sessions-empty")).toEqual([
      "Projects will load when the Gateway reconnects.",
    ]);
    expect(page.root.querySelector("app-session-skeleton-rows")).toBeNull();
    expect(page.ensureDisplayLoaded).toHaveBeenCalledOnce();
  });

  it("shows repositories before workspaces, with their facts and the roles that use them", async () => {
    const page = open();
    await page.ready();
    expect(page.texts("h1")).toEqual(["Sessions – Projects"]);
    expect(page.names()).toEqual(["docs", "site", "main"]);
    expect(page.texts(".session-list__heading")).toEqual(["Repositories 2", "Agent workspaces 1"]);
    expect(page.rowText("site")).toBe("siteopenclaw/site/srv/site admin, contractor, operator");
    expect(page.rowText("docs")).toBe("docsCloned/srv/openclaw/projects/docs admin, operator");
    expect(page.rowText("workspace:main")).toBe(
      "mainMolty~/.openclaw/workspace admin, contractor, guest, operator",
    );
    for (const [query, names] of [
      ["openclaw/site", ["site"]],
      ["/srv/openclaw", ["docs"]],
      ["missing", []],
      [" ", ["docs", "site", "main"]],
    ] as const) {
      await page.type(query);
      expect(page.names()).toEqual(names);
    }
  });

  it("finds a name with a final sigma by any sigma", async () => {
    const page = open({ projects: [{ ...SITE, displayName: "ΟΣ" }] });
    await page.ready();
    for (const query of ["σ", "Σ", "ς"]) {
      await page.type(query);
      expect(page.names()).toHaveLength(1);
    }
  });

  it("tells an empty list from one without a match", async () => {
    const page = open({ projects: [] });
    await page.ready();
    expect(page.texts(".sessions-empty")).toEqual([page.model.emptyMessage()]);
    const empty = page.model.emptyMessage();
    TestBed.resetTestingModule();
    const other = open();
    await other.ready();
    await other.type("nothing");
    expect(other.model.emptyMessage()).not.toBe(empty);
    expect(other.model.emptyMessage()).not.toBeNull();
  });

  it("offers a failed first read again", async () => {
    let fail = true;
    const page = open({
      answers: {
        "projects.list": () => {
          if (fail) throw new Error("list failed");
          return { projects: [SITE] };
        },
      },
    });
    await vi.waitFor(() => expect(page.model.phase()).toBe("failed"));
    await page.settle();
    expect(page.texts('[role="alert"]')[0]).toContain("list failed");
    fail = false;
    page.find<HTMLElement>(".sessions-empty cds-button").click();
    await page.ready();
    expect(page.names()).toEqual(["site"]);
  });

  it("explains access without configured roles", async () => {
    const page = open({ projects: [SITE], roles: null });
    await page.ready();
    expect(page.rowText("site")).toContain("Everyone with write access");
  });

  it("has a menu for repositories, and none for workspaces", async () => {
    const page = open({ projects: [SITE, WORKSPACE] });
    await page.ready();
    expect(page.row("workspace:main").querySelector('[aria-haspopup="menu"]')).toBeNull();
    const trigger = page.row("site").querySelector<HTMLElement>('[aria-haspopup="menu"]')!;
    expect(trigger.getAttribute("aria-label")).toBe("Project actions: site");
    const choose = async (label: string) => {
      trigger.click();
      await page.settle();
      [...page.root.querySelectorAll<HTMLElement>('[role="menuitem"]')]
        .find(({ textContent }) => textContent.trim() === label)!
        .click();
    };
    await choose("Rename");
    const rename = await inputDialog();
    expect(rename.value()).toBe("site");
    rename.cancel();
    await vi.waitFor(() => expect(page.model.operation()).toBeNull());
    await page.settle();
    await choose("Remove");
    const remove = await confirmDialog();
    expect(remove.title).toBe("Remove site?");
    remove.cancel();
    await vi.waitFor(() => expect(page.model.operation()).toBeNull());
    expect(page.dialog()).toBeNull();
    expect(page.calls("projects.remove")).toEqual([]);
  });

  it("changes to another page of the hub", async () => {
    const page = open();
    await page.ready();
    page.root
      .querySelectorAll("cds-tab")[2]!
      .dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(page.navigate).toHaveBeenCalledWith("worktrees");
  });
});

describe("access to a project", () => {
  it("is shared with a role through the configuration, and fixed for the others", async () => {
    const page = open();
    await page.ready();
    await page.openDetails("docs");
    expect(page.switchOf("admin")).toMatchObject({ toggled: true, disabled: true });
    expect(page.switchOf("operator")).toMatchObject({ toggled: true, disabled: true });
    expect(page.switchOf("viewer")).toMatchObject({ toggled: false, disabled: true });
    expect(page.dialog()!.textContent).toContain("This role can’t start sessions.");
    expect(page.switchOf("contractor")).toMatchObject({ toggled: false, disabled: false });
    toggle(page.switchOf("contractor"), true);
    await vi.waitFor(() => expect(page.patches).toHaveLength(1));
    expect(page.patches[0]).toMatchObject({
      raw: { gateway: { roles: { definitions: { contractor: { projects: ["site", "docs"] } } } } },
    });
    expect(page.patches[0]).not.toHaveProperty("replacePaths");
    await vi.waitFor(() => expect(page.model.operation()).toBeNull());
  });

  it("takes one change at a time", async () => {
    const page = open();
    await page.ready();
    await page.openDetails("docs");
    const saving = Promise.withResolvers<void>();
    page.hold(saving.promise);
    toggle(page.switchOf("contractor"), true);
    await page.settle();
    expect(page.model.operation()).toBe("access");
    expect(page.switchOf("contractor").toggled).toBe(true);
    expect(page.switchOf("guest").disabled).toBe(false);
    toggle(page.switchOf("guest"), true);
    await page.settle();
    expect(page.switchOf("guest").toggled).toBe(false);
    expect(page.patchFromSnapshot).toHaveBeenCalledOnce();
    saving.resolve();
    await vi.waitFor(() => expect(page.model.operation()).toBeNull());
    expect(page.patches).toHaveLength(1);
  });

  it("goes back after a conflict and says so once", async () => {
    const page = open();
    await page.ready();
    await page.openDetails("docs");
    page.patchFromSnapshot.mockImplementationOnce(async () => {
      page.state.configAutoSaveStatus = "conflict";
      page.state.lastError = "config changed since last load; re-run config.get and retry";
      return false;
    });
    toggle(page.switchOf("contractor"), true);
    await page.expectToast(
      "Couldn’t confirm project access for contractor.",
      "Reload this page to get the latest Gateway settings, then check the role’s access before trying again.",
    );
    expect(page.switchOf("contractor").toggled).toBe(false);
    expect(page.patchFromSnapshot).toHaveBeenCalledOnce();
  });

  it("reports a role that is gone when the change is written", async () => {
    const roles: Partial<typeof ROLES> = { ...ROLES };
    const page = open({ roles });
    await page.ready();
    await page.openDetails("docs");
    const saving = Promise.withResolvers<void>();
    page.hold(saving.promise);
    toggle(page.switchOf("contractor"), true);
    await page.settle();
    delete roles.contractor;
    saving.resolve();
    await page.expectToast(
      "Couldn’t confirm project access for contractor.",
      "Couldn’t find contractor in the available role list. Check the role’s access in Settings before trying again.",
    );
    expect(page.patches).toHaveLength(0);
  });

  it("cannot change while the configuration is read-only", async () => {
    const page = open({ readOnly: true });
    await page.ready();
    await page.openDetails("site");
    expect(page.dialog()!.querySelector("cds-callout-notification")).toMatchObject({
      title: "Gateway configuration is read-only.",
    });
    expect(page.switchOf("contractor")).toMatchObject({ toggled: true, disabled: true });
  });

  it("and projects change only for admins", async () => {
    const page = open({ scopes: ["operator.read", "operator.write"] });
    await page.ready();
    expect(page.texts('app-inline-alert[role="note"]')[0]).toContain(
      "only admins can register or change them",
    );
    expect(page.root.querySelector(".projects-register")).toBeNull();
    expect(page.root.querySelector('.session-row [aria-haspopup="menu"]')).toBeNull();
    await page.openDetails("site");
    expect(page.root.querySelector("openclaw-modal-actions")).toBeNull();
    expect(page.switchOf("contractor").disabled).toBe(true);
  });
});

describe("changing a project", () => {
  it("shows the new name at once, then the one the gateway answered", async () => {
    const write = Promise.withResolvers<ProjectRecord>();
    const refresh = Promise.withResolvers<{ projects: ProjectRecord[] }>();
    let lists = 0;
    const page = open({
      answers: {
        "projects.rename": () => write.promise,
        "projects.list": () => ((lists += 1) === 1 ? { projects: [SITE, DOCS] } : refresh.promise),
      },
    });
    await page.ready();
    await page.openDetails("site");
    page.find(".projects-detail__rename").click();
    const dialog = await inputDialog();
    dialog.finish("Website");
    await vi.waitFor(() =>
      expect(page.texts(".projects-detail .oc-dialog__title")).toContain("Website"),
    );
    expect(page.calls("projects.rename")).toEqual([{ projectId: "site", name: "Website" }]);
    expect(page.rowText("site")).toContain("Website");
    expect(page.find(".projects-detail__rename").getAttribute("aria-busy")).toBe("true");
    write.resolve({ ...SITE, displayName: "Website (confirmed)" });
    await vi.waitFor(() => expect(lists).toBe(2));
    await page.settle();
    expect(page.refreshCatalog).toHaveBeenCalledWith(true);
    expect(page.rowText("site")).toContain("Website (confirmed)");
    refresh.reject(new Error("List unavailable"));
    await page.expectToast(
      "Change saved, but the project list didn’t refresh.",
      "Reload this page to see the current project list.",
    );
    expect(page.rowText("site")).toContain("Website (confirmed)");
  });

  it("takes a refused name back and offers it again", async () => {
    const write = Promise.withResolvers<ProjectRecord>();
    const page = open({
      projects: [SITE, DOCS],
      answers: { "projects.rename": () => write.promise },
    });
    await page.ready();
    await page.openDetails("site");
    page.find(".projects-detail__rename").click();
    (await inputDialog()).finish("Website");
    await vi.waitFor(() => expect(page.rowText("site")).toContain("Website"));
    page.find(".projects-detail .oc-dialog__close").click();
    await page.settle();
    await page.openDetails("docs");
    write.reject(refusal("unknown project id: site"));
    await page.expectToast(
      "Couldn’t rename site.",
      "The Gateway couldn’t find this project. Reload this page to see the current list.",
    );
    expect(page.names()).toEqual(["docs", "site"]);
    expect(page.model.selected()?.id).toBe("docs");
    page.find(".projects-detail .oc-dialog__close").click();
    await page.settle();
    await page.openDetails("site");
    page.find(".projects-detail__rename").click();
    const again = await inputDialog();
    expect(again.value()).toBe("Website");
    again.cancel();
  });

  it("stays usable when a dialog cannot open", async () => {
    const page = open();
    await page.ready();
    await page.openDetails("site");
    vi.spyOn(TestBed.inject(DialogService), "input").mockRejectedValue(new Error("no dialog"));
    page.find(".projects-detail__rename").click();
    await page.expectToast(
      "Couldn’t open the project dialog.",
      "Reload this page, then open the dialog again.",
    );
    expect(page.model.operation()).toBeNull();
    expect(page.find(".projects-detail__rename").disabled).toBe(false);
  });

  it.each([SITE, DOCS])(
    "closes only the details of what was removed, not of $id",
    async (shown) => {
      const removal = Promise.withResolvers<object>();
      let removed = false;
      const page = open({
        answers: {
          "projects.remove": () => removal.promise,
          "projects.list": () => ({ projects: removed ? [DOCS] : [SITE, DOCS] }),
        },
      });
      await page.ready();
      await page.openDetails("site");
      page.find(".projects-detail__remove").click();
      (await confirmDialog()).confirm();
      await vi.waitFor(() => expect(page.calls("projects.remove")).toEqual([{ id: "site" }]));
      if (shown === DOCS) {
        page.find(".projects-detail .oc-dialog__close").click();
        await page.settle();
        await page.openDetails("docs");
      }
      removed = true;
      removal.resolve({});
      await vi.waitFor(() => expect(page.names()).toEqual(["docs"]));
      await vi.waitFor(() => expect(page.model.operation()).toBeNull());
      await page.settle();
      expect(page.texts(".projects-detail .oc-dialog__title")).toHaveLength(shown === DOCS ? 1 : 0);
    },
  );

  it("says why the checkout of a clone cannot be deleted", async () => {
    const page = open({
      projects: [SITE, DOCS],
      answers: {
        "projects.remove": () => {
          throw refusal("Project checkout is still referenced by session agent:main:main.");
        },
      },
    });
    await page.ready();
    await page.openDetails("docs");
    page.find(".projects-detail__remove").click();
    (await confirmDialog()).chooseAlternative();
    await page.expectToast(
      "Couldn’t delete the checkout for docs.",
      "A session, worktree, or agent workspace still uses this checkout. Choose Remove to keep it on disk, or remove the references before deleting it.",
    );
    expect(page.calls("projects.remove")).toEqual([{ id: "docs", deleteCheckout: true }]);
    expect(page.model.selected()?.id).toBe("docs");
  });
});

describe("registering a project", () => {
  const folder = (path: string): FsListDirResult =>
    ({
      path,
      parent: "/srv",
      home: "/home/openclaw",
      entries: [{ name: "site", path: `${path}/site` }],
    }) as FsListDirResult;
  const choose = async (page: ReturnType<typeof open>, label: string) => {
    page.find(".projects-register").click();
    await page.settle();
    [...page.root.querySelectorAll<HTMLElement>('[role="menuitem"]')]
      .find(({ textContent }) => textContent.trim() === label)!
      .click();
    await page.settle();
  };

  it("takes a folder of the gateway's computer, and keeps the browser open when that fails", async () => {
    let refuse = true;
    const page = open({
      answers: {
        "fs.listDir": ({ path }) => folder(String(path ?? "/srv/start")),
        "projects.register": () => {
          if (refuse) throw new Error("not a git checkout");
          return SITE;
        },
      },
    });
    await page.ready();
    await choose(page, "Browse folders on this computer");
    await vi.waitFor(() =>
      expect(page.texts('.projects-browse [role="option"]')).toEqual(["site"]),
    );
    expect(page.calls("fs.listDir")).toEqual([{ path: "/srv/start" }]);
    expect(document.activeElement).toBe(page.find(".projects-browse input"));
    const use = [...page.root.querySelectorAll<HTMLElement>(".projects-browse cds-button")].at(-1)!;
    use.click();
    await vi.waitFor(() =>
      expect(page.texts('.projects-browse [role="alert"]')).toEqual(["not a git checkout"]),
    );
    expect(page.model.browserOpen()).toBe(true);
    refuse = false;
    await page.settle();
    use.click();
    await vi.waitFor(() => expect(page.model.browserOpen()).toBe(false));
    await page.settle();
    expect(page.calls("projects.register")).toEqual([
      { path: "/srv/start" },
      { path: "/srv/start" },
    ]);
    expect(page.texts(".projects-detail .oc-dialog__title")).toEqual(["site"]);
    await vi.waitFor(() => expect(page.calls("projects.list")).toHaveLength(2));
  });

  it("closes the browser with Escape", async () => {
    const page = open({ answers: { "fs.listDir": () => folder("/srv/start") } });
    await page.ready();
    await choose(page, "Browse folders on this computer");
    page
      .find(".projects-browse input")
      .dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await page.settle();
    expect(page.root.querySelector(".projects-browse")).toBeNull();
  });

  it("clones a repository, and shows why one was refused", async () => {
    let refuse = true;
    const page = open({
      projects: [SITE, DOCS],
      answers: {
        "projects.add": () => {
          if (refuse) throw new Error("repository not found");
          return DOCS;
        },
      },
    });
    await page.ready();
    await choose(page, "Clone from GitHub");
    const dialog = await inputDialog();
    dialog.setValue("https://github.com/openclaw/docs.git");
    void dialog.submit();
    await vi.waitFor(() => expect(dialog.error()).toContain("repository not found"));
    refuse = false;
    void dialog.submit();
    await vi.waitFor(() => expect(page.model.selected()?.id).toBe("docs"));
    expect(page.calls("projects.add")).toHaveLength(2);
  });
});
