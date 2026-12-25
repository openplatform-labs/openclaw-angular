import { TestBed } from "@angular/core/testing";
import type {
  ProjectsListResult,
  ProjectsRegisterResult,
  ProjectsSearchRemoteResult,
} from "@openclaw/gateway-protocol";
import { focusChatComposerFromKeydown } from "@ui/pages/chat/chat-pane-shared.ts";
import { createRepositoryFixture } from "@ui/pages/new-session/draft-place-state.test-support.ts";
import { PICKER_INPUT_DEBOUNCE_MS } from "@ui/pages/new-session/place-browser-state.ts";
import { resolveProjectChip } from "@ui/pages/new-session/project-chip.ts";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import {
  buttonNamed,
  find,
  findAll,
  get,
  option,
  pageText,
  projectChip,
  projectSearch,
  type,
} from "./testing/picker-fixture";

prepareJsdomForPopovers();
afterEach(() => vi.useRealTimers());

type Fixture = ReturnType<typeof createRepositoryFixture>;

const rows = () => findAll<HTMLButtonElement>('[data-value^="project:"]');

function connect(fixture: Fixture, methods: readonly string[]) {
  const { browser, state: place, context, gateway } = fixture;
  Object.assign(gateway, {
    connected: true,
    client: context.gateway.snapshot.client,
    connectionEpoch: 1,
  });
  Object.assign(context.gateway.snapshot.hello!, { features: { methods } });
  vi.spyOn(place, "deviceFolderAvailable", "get").mockReturnValue(false);
  onTestFinished(() => browser.disconnect());
}

function prepareCatalog(fixture: Fixture, open: boolean) {
  const { browser, state: place } = fixture;
  connect(fixture, ["projects.list"]);
  const popoverOpen = vi.spyOn(browser, "popoverOpen").mockReturnValue(open);
  vi.spyOn(place, "folder", "get").mockReturnValue("");
  vi.spyOn(place, "workspacePath").mockReturnValue("/home/openclaw/.openclaw/workspace");
  vi.spyOn(place, "browseAvailable").mockReturnValue(true);
  vi.spyOn(place, "isAdmin").mockReturnValue(true);
  vi.spyOn(place, "canWrite").mockReturnValue(true);
  browser.synchronize();
  return popoverOpen;
}

const mountCatalog = (
  fixture: Fixture,
  nativeTerminal?: () => boolean,
  workspace = "/home/openclaw/.openclaw/workspace",
) => {
  const { browser } = fixture;
  return projectChip(
    fixture,
    () =>
      resolveProjectChip({
        folder: "",
        workspace,
        selectedProject: browser.listedProject,
        selectedRemoteProject: browser.remoteProject,
        recents: [],
        projectQuery: browser.projectQuery,
      }),
    nativeTerminal,
  );
};

describe("project catalog", () => {
  it("keeps project search live through catalog reads and retires invalidated rows", async () => {
    const fixture = createRepositoryFixture();
    const { browser, changed, request } = fixture;
    const reads = Array.from({ length: 5 }, () => Promise.withResolvers<ProjectsListResult>());
    for (const read of reads) {
      request.mockImplementationOnce(() => read.promise);
    }
    const [first, populated, refreshed, recovered, replacement] = reads;
    const popoverOpen = prepareCatalog(fixture, false);
    let nativeTerminal = false;
    mountCatalog(fixture, () => nativeTerminal);
    expect(find('input[type="search"]')).toBeNull();
    popoverOpen.mockReturnValue(true);
    changed();
    const input = await projectSearch();
    input.focus();
    type(input, "alpha");
    expect(rows()).toHaveLength(0);
    expect(request).toHaveBeenCalledExactlyOnceWith("projects.list", {});
    const project = (id: string, displayName: string) => ({
      id,
      displayName,
      repositoryIdentity: `acme-labs/${id}`,
      source: "registered" as const,
    });
    const alpha = project("alpha", "Alpha project");
    const beta = project("beta", "Beta project");
    first?.resolve({ projects: [] });
    await vi.waitFor(() => expect(pageText()).toContain("No local projects match"));
    type(input, "");
    expect(pageText()).toContain("No local projects registered");
    type(input, "alpha");
    const populate = browser.refreshProjects();
    populated?.resolve({ projects: [alpha, beta] });
    await populate;
    await vi.waitFor(() => expect(rows()).toHaveLength(1));
    const alphaRow = rows()[0];
    expect(alphaRow?.textContent).toContain("Alpha project");
    expect(alphaRow?.querySelector("openclaw-workspace-icon svg")).not.toBeNull();
    expect(get('input[type="search"]')).toBe(input);
    expect(document.activeElement).toBe(input);
    type(input, "");
    expect(rows()).toHaveLength(2);
    type(input, "  ALPHA  ");
    expect(rows()).toHaveLength(1);
    expect(rows()[0]?.textContent).toContain("acme-labs/alpha");
    type(input, "acme-labs");
    expect(rows()).toHaveLength(2);
    expect(option("workspace")).toBeNull();
    type(input, "/home/openclaw");
    expect(rows()).toHaveLength(0);
    type(input, "acme-labs/beta");
    expect(rows()[0]?.textContent).toContain("Beta project");
    type(input, "worksp");
    expect(option("workspace")).not.toBeNull();
    type(input, "alpha");
    expect(rows().map((row) => row.dataset["value"])).toEqual(["project:alpha"]);

    const refresh = browser.refreshProjects();
    nativeTerminal = true;
    changed();
    await vi.waitFor(() => expect(rows()).toHaveLength(0));
    nativeTerminal = false;
    changed();
    await vi.waitFor(() => expect(rows()[0]?.textContent).toContain("Alpha project"));
    expect(document.activeElement).toBe(input);
    const kept = rows()[0];
    refreshed?.reject(new Error("Fixture catalog unavailable"));
    await refresh;
    await vi.waitFor(() =>
      expect(find(".new-session-page__project-error")?.textContent).toContain(
        "Fixture catalog unavailable",
      ),
    );
    expect(rows()).toEqual([kept]);
    const retry = get<HTMLButtonElement>(".new-session-page__project-error button");
    expect(retry.textContent).toContain("Retry");
    retry.click();
    recovered?.resolve({ projects: [alpha, beta] });
    await vi.waitFor(() => expect(find(".new-session-page__project-error")).toBeNull());
    expect(rows()).toEqual([kept]);

    const replace = browser.refreshProjects(true);
    await vi.waitFor(() => expect(rows()).toHaveLength(0));
    expect(input.value).toBe("alpha");
    replacement?.resolve({ projects: [beta] });
    await replace;
    type(input, "beta");
    await vi.waitFor(() => expect(rows()[0]?.textContent).toContain("Beta project"));
    expect(option("project:alpha")).toBeNull();
    expect(request).toHaveBeenCalledTimes(5);
  });

  it("routes typing on a row to the search and matches Unicode", async () => {
    const composer = document.body.appendChild(document.createElement("textarea"));
    const redirect = (event: KeyboardEvent) =>
      focusChatComposerFromKeydown(document.body, event, composer);
    document.addEventListener("keydown", redirect, true);
    onTestFinished(() => {
      document.removeEventListener("keydown", redirect, true);
      composer.remove();
    });
    const fixture = createRepositoryFixture();
    const decomposed = "Cafe\u0301";
    const composed = "Caf\u00e9";
    expect(decomposed).not.toBe(composed);
    fixture.request.mockImplementationOnce(async () => ({
      projects: [
        { id: "cafe", displayName: decomposed, source: "registered" as const },
        ...Array.from({ length: 5 }, (_, index) => ({
          id: `other-${index}`,
          displayName: `Other ${index}`,
          source: "registered" as const,
        })),
      ],
    }));
    prepareCatalog(fixture, true);
    mountCatalog(fixture);
    await vi.waitFor(() => expect(rows()).toHaveLength(6));
    const input = await projectSearch();
    const [row] = rows();
    row?.focus();
    const typed = new KeyboardEvent("keydown", {
      key: "C",
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    row?.dispatchEvent(typed);
    expect(document.activeElement).toBe(input);
    expect(typed.defaultPrevented).toBe(false);
    type(input, composed);
    expect(rows()).toHaveLength(1);
    expect(rows()[0]?.textContent).toContain("Cafe");
  });

  it("distinguishes saved checkouts of the same repository when selecting a project", async () => {
    const fixture = createRepositoryFixture();
    const { browser, request } = fixture;
    request.mockResolvedValue({
      projects: ["primary", "release"].map((id) => ({
        id,
        displayName: "atlas",
        repositoryIdentity: "acme/atlas",
        repoRoot: `/checkouts/${id}/atlas`,
        source: "registered" as const,
      })),
    });
    prepareCatalog(fixture, true);
    mountCatalog(fixture, undefined, "/workspace");
    await vi.waitFor(() => expect(pageText()).toContain("acme/atlas · /checkouts/primary/atlas"));
    option("project:release")?.click();
    expect(browser.projectId).toBe("release");
  });

  it.each([
    { connection: "restricted", admin: false, write: false },
    { connection: "admin", admin: true, write: true },
  ])("explains an empty project catalog: $connection", async ({ admin, write }) => {
    const fixture = createRepositoryFixture();
    const { state: place, request, context } = fixture;
    request.mockResolvedValue({ projects: [] });
    prepareCatalog(fixture, true);
    vi.spyOn(place, "isAdmin").mockReturnValue(admin);
    vi.spyOn(place, "canWrite").mockReturnValue(write);
    const navigate = vi.fn();
    Object.assign(context, { basePath: "", navigate });
    mountCatalog(fixture);
    await projectSearch();
    const shared = "No projects are shared with your role. Ask an admin to share one.";
    await vi.waitFor(() =>
      expect(pageText()).toContain(admin ? "No local projects registered" : shared),
    );
    expect(pageText().includes(shared)).toBe(!admin);
    expect(option("browse") === null).toBe(!write);
    const manage = find<HTMLAnchorElement>(".new-session-page__manage-projects");
    expect(manage?.getAttribute("href")).toBe(admin ? "/projects" : undefined);
    if (admin) {
      manage?.click();
      expect(navigate).toHaveBeenCalledWith("projects");
    }
  });

  it("shows the folder, the icon of the selected project, or GitHub for a remote repository", async () => {
    const fixture = createRepositoryFixture();
    const { browser, changed } = fixture;
    onTestFinished(() => browser.disconnect());
    const projectId = vi.spyOn(browser, "projectId", "get").mockReturnValue("");
    const remote = vi.spyOn(browser, "remoteProject", "get").mockReturnValue(null);
    mountCatalog(fixture);
    const icon = () => get("#new-session-project-trigger .new-session-page__target-icon");
    const drawn = () => icon().querySelector("svg")?.innerHTML;
    const folder = drawn();
    expect(folder).toBeTruthy();
    expect(icon().querySelector("openclaw-workspace-icon")).toBeNull();
    projectId.mockReturnValue("alpha");
    changed();
    await vi.waitFor(() =>
      expect(icon().querySelector("openclaw-workspace-icon svg")).not.toBeNull(),
    );
    projectId.mockReturnValue("");
    remote.mockReturnValue({
      identity: "acme-labs/alpha",
      cloneUrl: "https://github.com/acme-labs/alpha.git",
    });
    changed();
    TestBed.tick();
    expect(icon().querySelector("openclaw-workspace-icon")).toBeNull();
    expect(drawn()).not.toBe(folder);
  });
});

const PROJECT: ProjectsRegisterResult = {
  id: "registered-workspace",
  displayName: "Registered workspace",
  repoRoot: "/workspace",
  source: "registered",
};

function mountBrowser() {
  const fixture = createRepositoryFixture();
  const { browser, request } = fixture;
  connect(fixture, ["projects.list", "sessions.create"]);
  request.mockImplementation(async (method) =>
    method === "projects.list"
      ? { projects: [] }
      : method === "fs.listDir"
        ? { path: "/workspace", entries: [{ name: "packages", path: "/workspace/packages" }] }
        : { repositoryStatus: "git", branches: [] },
  );
  vi.spyOn(browser, "popoverOpen").mockReturnValue(true);
  mountCatalog(fixture, undefined, "/workspace");
  browser.synchronize();
  const register = () => {
    const button = buttonNamed("Register as project");
    if (!button) {
      throw new Error("Expected the button for a project");
    }
    return button;
  };
  const open = async () => {
    browser.selectGatewayBrowser("/workspace");
    await vi.waitFor(() => {
      expect(browser.browserProjectPath).toBe("/workspace");
      expect(register().disabled).toBe(false);
    });
  };
  const expectDisabled = (disabled: boolean) => {
    expect(register().disabled).toBe(disabled);
    expect(buttonNamed("Use this folder")?.disabled).toBe(disabled);
  };
  const catalogReads = () =>
    request.mock.calls.filter(([method]) => method === "projects.list").length;
  return { ...fixture, open, register, expectDisabled, catalogReads };
}

describe("project registration", () => {
  it("disables registration and folder selection during the write, then shows failure and permits retry", async () => {
    const { browser, request, open, register, expectDisabled } = mountBrowser();
    await open();
    const registration = Promise.withResolvers<ProjectsRegisterResult>();
    request.mockImplementationOnce(() => registration.promise);
    register().click();
    await vi.waitFor(() => expectDisabled(true));
    register().click();
    expect(request.mock.calls.filter(([method]) => method === "projects.register")).toHaveLength(1);
    registration.reject(new Error("Project registry unavailable"));
    await vi.waitFor(() => {
      expect(pageText()).toContain("Project registry unavailable");
      expectDisabled(false);
    });
    const retry = Promise.withResolvers<ProjectsRegisterResult>();
    request.mockImplementationOnce(() => retry.promise);
    register().click();
    await vi.waitFor(() => expect(register().disabled).toBe(true));
    request.mockImplementationOnce(async () => ({ projects: [PROJECT] }));
    retry.resolve(PROJECT);
    await vi.waitFor(() => {
      expect(browser.browserOpen).toBe(false);
      expect(option(`project:${PROJECT.id}`)).not.toBeNull();
    });
  });

  it("releases saving when closed during the post-registration catalog refresh", async () => {
    const { browser, request, open, register, catalogReads, expectDisabled } = mountBrowser();
    await open();
    const catalog = Promise.withResolvers<{ projects: ProjectsRegisterResult[] }>();
    const reads = catalogReads();
    request.mockImplementationOnce(async () => PROJECT);
    request.mockImplementationOnce(() => catalog.promise);
    register().click();
    await vi.waitFor(() => {
      expect(catalogReads()).toBe(reads + 1);
      expect(register().disabled).toBe(true);
    });
    browser.close();
    await open();
    expectDisabled(false);
    catalog.resolve({ projects: [PROJECT] });
    await vi.waitFor(() =>
      expect(browser.projects.some((row) => row.id === PROJECT.id)).toBe(true),
    );
    expect(browser.browserOpen).toBe(true);
    expect(register().disabled).toBe(false);
  });

  it.each(["close", "disconnect", "connection epoch"])(
    "retires saving on %s and ignores a late failure during a new registration",
    async (retirement) => {
      const { browser, gateway, changed, request, open, register } = mountBrowser();
      await open();
      const previous = Promise.withResolvers<ProjectsRegisterResult>();
      request.mockImplementationOnce(() => previous.promise);
      register().click();
      await vi.waitFor(() => expect(browser.browserRegistering).toBe(true));
      if (retirement === "close") {
        browser.close();
      } else if (retirement === "disconnect") {
        browser.disconnect();
        changed();
      } else {
        Object.assign(gateway, { connectionEpoch: gateway.connectionEpoch + 1 });
        browser.synchronize();
        changed();
      }
      await open();
      const current = Promise.withResolvers<ProjectsRegisterResult>();
      request.mockImplementationOnce(() => current.promise);
      register().click();
      await vi.waitFor(() => expect(register().disabled).toBe(true));
      previous.reject(new Error("Retired registration failed"));
      await previous.promise.catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve));
      TestBed.tick();
      expect(register().disabled).toBe(true);
      expect(browser.browser.error).toBeNull();
      expect(pageText()).not.toContain("Retired registration failed");
      current.reject(new Error("Current registration failed"));
      await vi.waitFor(() => {
        expect(register().disabled).toBe(false);
        expect(pageText()).toContain("Current registration failed");
      });
    },
  );
});

function result(name: string): ProjectsSearchRemoteResult {
  return {
    credential: "configured",
    projects: [
      {
        name,
        fullName: `example/${name}`,
        cloneUrl: `https://github.com/example/${name}.git`,
        webUrl: `https://github.com/example/${name}`,
        private: false,
      },
    ],
  };
}

async function mountSearch() {
  const fixture = createRepositoryFixture();
  const { browser, state: place } = fixture;
  const project = {
    id: "sample",
    displayName: "Empty Current Registered Missing Failed Recovered Scope",
    repositoryIdentity: "example/registered",
    repoRoot: "/fixture/sample",
    source: "registered" as const,
  };
  connect(fixture, ["projects.searchRemote"]);
  vi.spyOn(browser, "projects", "get").mockReturnValue([project]);
  vi.spyOn(browser, "projectsReady", "get").mockReturnValue(true);
  vi.spyOn(browser, "popoverOpen").mockReturnValue(true);
  vi.spyOn(place, "folder", "get").mockReturnValue("");
  vi.spyOn(place, "workspacePath").mockReturnValue("/fixture");
  vi.spyOn(place, "browseAvailable").mockReturnValue(true);
  vi.spyOn(place, "isAdmin").mockReturnValue(true);
  vi.spyOn(place, "canWrite").mockReturnValue(true);
  browser.selectProject({ kind: "local", project });
  mountCatalog(fixture, undefined, "/fixture");
  const input = await projectSearch();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  return { ...fixture, input };
}

/** Timers stand still; promises and rendering go on. */
async function settle(ms = 0) {
  await vi.advanceTimersByTimeAsync(ms);
  TestBed.tick();
  await vi.advanceTimersByTimeAsync(0);
  TestBed.tick();
}

const remoteRows = () =>
  findAll('[data-value^="remote-project:"]').map((row) => row.dataset["value"]);
const loading = () =>
  findAll('[role="status"]').some((status) => status.textContent.includes("Loading"));

describe("remote project search", () => {
  it("keeps input and local selection live through debounce, loading, empty results, failure, and recovery", async () => {
    const { browser, request, input } = await mountSearch();
    const localRow = option("project:sample");
    const none = () => pageText().includes("No additional GitHub repositories");
    input.focus();
    for (const [query, response, expected, missingCredential, priorCalls] of [
      ["empty", { credential: "configured", projects: [] }, [], false, 0],
      [
        "current",
        {
          ...result("current"),
          projects: [...result("current").projects, ...result("registered").projects],
        },
        ["remote-project:example/current"],
        false,
        1,
      ],
      ["registered", result("registered"), [], false, 2],
      ["missing", { credential: "missing", projects: [] }, [], true, 3],
    ] as const) {
      const pending = Promise.withResolvers<ProjectsSearchRemoteResult>();
      request.mockReturnValueOnce(pending.promise);
      type(input, query);
      expect(none()).toBe(false);
      expect(remoteRows()).toEqual([]);
      await settle(PICKER_INPUT_DEBOUNCE_MS - 1);
      expect(request).toHaveBeenCalledTimes(priorCalls);
      await settle(1);
      expect(request).toHaveBeenCalledTimes(priorCalls + 1);
      expect(loading()).toBe(true);
      expect(input.disabled).toBe(false);
      expect(document.activeElement).toBe(input);
      expect(option("project:sample")).toBe(localRow);
      pending.resolve({ ...response, projects: [...response.projects] });
      await settle();
      expect(loading()).toBe(false);
      expect(none()).toBe(expected.length === 0);
      expect(remoteRows()).toEqual(expected);
      expect(pageText().includes("No GitHub account is configured")).toBe(missingCredential);
      expect(pageText()).toContain("Local projects");
      expect(get('input[type="search"]')).toBe(input);
    }

    request.mockRejectedValueOnce(new Error("Remote search unavailable"));
    type(input, "failed");
    await settle(PICKER_INPUT_DEBOUNCE_MS);
    expect(find('[role="alert"]')?.textContent.trim()).toBe("Remote search unavailable");

    request.mockResolvedValueOnce(result("recovered"));
    type(input, "recovered");
    expect(find('[role="alert"]')).toBeNull();
    await settle(PICKER_INPUT_DEBOUNCE_MS);
    expect(remoteRows()).toEqual(["remote-project:example/recovered"]);
    expect(input.value).toBe("recovered");
    expect(document.activeElement).toBe(input);
    expect(option("project:sample")?.getAttribute("aria-pressed")).toBe("true");
    expect(browser.projectId).toBe("sample");
    type(input, "absent");
    expect(option("project:sample")).toBeNull();
    expect(pageText()).toContain("No local projects match");
  });

  it.each(["client", "epoch"] as const)(
    "retires the old read when the %s changes without resetting the query",
    async (scope) => {
      const { browser, context, gateway, request, changed, input } = await mountSearch();
      const previous = Promise.withResolvers<ProjectsSearchRemoteResult>();
      const current = Promise.withResolvers<ProjectsSearchRemoteResult>();
      request.mockReturnValueOnce(previous.promise).mockReturnValueOnce(current.promise);
      type(input, "scope");
      await settle(PICKER_INPUT_DEBOUNCE_MS);
      expect(loading()).toBe(true);
      if (scope === "client") {
        const client = {
          request: (method: string, params?: Record<string, unknown>) => request(method, params),
        };
        Object.assign(context.gateway.snapshot, { client });
        Object.assign(gateway, { client });
      } else {
        Object.assign(gateway, { connectionEpoch: gateway.connectionEpoch + 1 });
      }
      browser.synchronize();
      changed();
      current.resolve(result("current"));
      await settle(PICKER_INPUT_DEBOUNCE_MS);
      expect(remoteRows()).toEqual(["remote-project:example/current"]);
      previous.resolve(result("stale"));
      await settle();
      expect(remoteRows()).toEqual(["remote-project:example/current"]);
      expect(get('input[type="search"]')).toBe(input);
      expect(input.value).toBe("scope");
      browser.disconnect();
      changed();
      await settle();
      expect(remoteRows()).toEqual([]);
      expect(input.value).toBe("scope");
    },
  );
});
