import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { installDialogPolyfill } from "@ui/test-helpers/modal-dialog.ts";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { mountPaletteDraft, type PaletteDraftHost } from "./testing/palette-draft-host";

/** From ui/src/pages/new-session/palette-session-menus.test.tsx. */
prepareJsdomForPopovers();
prepareJsdomForCarbon();

const hosts: PaletteDraftHost[] = [];
let restoreDialog: () => void;

beforeEach(() => {
  restoreDialog = installDialogPolyfill();
});

async function mount(...options: Parameters<typeof mountPaletteDraft>) {
  const fixture = await mountPaletteDraft(...options);
  hosts.push(fixture.host);
  return fixture;
}

afterEach(() => {
  hosts.splice(0).forEach((host) => host.remove());
  document.body.replaceChildren();
  restoreDialog();
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

function pressKey(target: HTMLElement, key: string, init: KeyboardEventInit = {}) {
  target.focus();
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

function expectArrow(target: HTMLElement, key: "ArrowDown" | "ArrowUp", destination: HTMLElement) {
  pressKey(target, key);
  expect(document.activeElement).toBe(destination);
}

function settingsOf(host: PaletteDraftHost) {
  const view = host.draft.settingsView();
  if (!view) {
    throw new Error("Expected palette settings");
  }
  return view.options;
}

const ADMIN = ["operator.admin", "operator.read", "operator.write"];

it("keeps agent navigation and Escape inside the nested menu", async () => {
  const { host } = await mount({
    agents: [
      { id: "main", workspace: "/workspace" },
      { id: "other", workspace: "/other" },
    ],
  });
  const settings = await host.openSettings();
  expect(host.part("workspace")).not.toBeNull();
  expect(settings.querySelector(".palette-session-settings__workspace")).toBeNull();
  const trigger = host.get<HTMLButtonElement>(".picker-select__trigger");
  const remember = settings.querySelector("cds-checkbox");
  expect(remember?.disabled).toBe(true);

  trigger.focus();
  trigger.click();
  const menu = host.get(".agent-select__menu");
  await vi.waitFor(() => expect(menu.matches(":popover-open")).toBe(true));
  await host.settle();
  const list = document.activeElement as HTMLElement;
  expect(menu.contains(list)).toBe(true);
  pressKey(list, "ArrowDown");
  await host.settle();
  // The arrow keys belong to the list.
  expect(menu.contains(document.activeElement)).toBe(true);
  expect(menu.matches(":popover-open")).toBe(true);
  expect(settings.matches(":popover-open")).toBe(true);
  pressKey(document.activeElement as HTMLElement, "Escape");
  await vi.waitFor(() => expect(menu.matches(":popover-open")).toBe(false));
  await host.settle();
  expect(settings.matches(":popover-open")).toBe(true);
  expect(document.activeElement).toBe(trigger);
});

it("closes one panel with Escape or with the other and gives the focus back", async () => {
  const { host } = await mount({ scopes: ADMIN, request: async () => ({ projects: [] }) });
  const settings = await host.openSettings();
  const project = await host.openProjects();
  await vi.waitFor(() => expect(settings.matches(":popover-open")).toBe(false));
  const search = await vi.waitFor(() =>
    host.get<HTMLInputElement>(".palette-session-settings__search"),
  );
  // Escape empties the search first.
  search.focus();
  search.value = "nothing";
  search.dispatchEvent(new Event("input", { bubbles: true }));
  await host.settle();
  expect(project.textContent).toContain("No devices match");
  pressKey(search, "Escape");
  await host.settle();
  expect(search.value).toBe("");
  expect(project.matches(":popover-open")).toBe(true);
  pressKey(search, "Escape");
  await vi.waitFor(() => expect(project.matches(":popover-open")).toBe(false));
  await host.settle();
  expect(document.activeElement).toBe(host.part("workspace"));
  expect(host.part("search")).toBeNull();
});

it("uses current placement and preference retry controls after their branches change", async () => {
  let required = true;
  let available = false;
  const { host, context } = await mount({
    methods: ["agents.list", "environments.list", "sessions.create"],
    placementPolicy: async () => ({
      sessionPlacement: required
        ? {
            requiredProfile: {
              id: "dedicated",
              ...(available ? { providerId: "device" } : {}),
            },
          }
        : {},
    }),
  });
  await context.agents.refreshList();
  const settings = await host.openSettings();
  const options = settingsOf(host);
  options.preferences.failed = true;
  options.onChange();
  await host.updateComplete;
  const preferenceRetry = host.get(".palette-session-settings__error button");
  expect(settings.contains(preferenceRetry)).toBe(true);
  const project = await host.openProjects();
  const findRetry = () => host.find("[data-required-placement] button");
  await vi.waitFor(() => expect(findRetry()).not.toBeNull());
  expect(project.contains(findRetry())).toBe(true);
  expectArrow(findRetry()!, "ArrowDown", findRetry()!);

  available = true;
  await context.agents.refreshList();
  await vi.waitFor(() => expect(findRetry()).toBeNull());
  available = false;
  await context.agents.refreshList();
  await vi.waitFor(() => expect(findRetry()).not.toBeNull());
  expectArrow(findRetry()!, "ArrowDown", findRetry()!);

  options.preferences.failed = false;
  options.onChange();
  await host.updateComplete;
  expect(host.find(".palette-session-settings__error button")).toBeNull();
  required = false;
  await context.agents.refreshList();
  await vi.waitFor(() => expect(host.find("[data-required-placement]")).toBeNull());
});

it("keeps filtered choices and unavailable rows in DOM order within the project picker", async () => {
  const { host } = await mount({
    scopes: ADMIN,
    agents: [{ id: "main", workspace: "/workspace", model: { primary: "example/local" } }],
    methods: ["agents.list", "environments.list", "projects.list", "sessions.create"],
    modelCatalog: async () => ({
      models: [
        {
          id: "local",
          provider: "example",
          name: "Local model",
          available: true,
          agentRuntime: { id: "openclaw", source: "model" },
          runtimeChoices: [
            {
              agentRuntime: {
                id: "hosted",
                source: "model",
                workspaceEnvironment: { kind: "provider-hosted", label: "Hosted" },
              },
              available: false,
              unavailableReason: "missing-auth",
            },
          ],
        },
      ],
    }),
    request: async (method) =>
      method === "projects.list"
        ? {
            projects: [
              { id: "alpha", displayName: "Alpha", repoRoot: "/alpha", source: "registered" },
              { id: "beta", displayName: "Be\u0301ta", repoRoot: "/beta", source: "registered" },
            ],
          }
        : {},
  });
  const project = await host.openProjects();
  const row = (machine: string, id = "") =>
    host.find<HTMLButtonElement>(`[data-machine="${machine}"][data-project="${id}"]`);
  await vi.waitFor(() => {
    expect(row("local", "alpha")).not.toBeNull();
    expect(row("runtime:hosted")).not.toBeNull();
  });
  expect(project.querySelector(".palette-session-settings__remember")).toBeNull();
  const search = host.get<HTMLInputElement>(".palette-session-settings__search");
  const connect = project.querySelector<HTMLElement>(
    "app-palette-places > .palette-session-settings__row",
  )!;
  expect(connect.textContent).toContain("Connect a device");
  const unavailable = row("runtime:hosted")!;
  const alpha = row("local", "alpha")!;
  const beta = row("local", "beta")!;
  expect(unavailable.getAttribute("aria-disabled")).toBe("true");
  expect(unavailable.getAttribute("aria-description")).toBeTruthy();
  expect(unavailable.disabled).toBe(false);
  expectArrow(search, "ArrowDown", unavailable);
  expectArrow(alpha, "ArrowDown", beta);
  expectArrow(beta, "ArrowDown", connect);
  expectArrow(connect, "ArrowDown", search);

  // It says why and changes nothing.
  const { place } = settingsOf(host).draft;
  unavailable.click();
  await host.settle();
  expect(place.hostedEnvironment).toBeFalsy();
  expect(project.matches(":popover-open")).toBe(true);

  search.value = "BÉTA";
  search.dispatchEvent(new Event("input", { bubbles: true }));
  await host.updateComplete;
  expect(row("local", "alpha")).toBeNull();
  expectArrow(search, "ArrowDown", row("local", "beta")!);
  search.value = "";
  search.dispatchEvent(new Event("input", { bubbles: true }));
  await host.updateComplete;
  expectArrow(row("local", "beta")!, "ArrowUp", row("local", "alpha")!);
});

it("retains focused place choices through a quiet cloud catalog refresh failure", async () => {
  const refresh = createDeferred<unknown>();
  const readCatalog = vi.fn<() => Promise<unknown>>().mockResolvedValue({
    environments: [],
    profiles: [{ id: "aws", providerId: "crabbox" }],
  });
  const { host } = await mount({
    scopes: ADMIN,
    methods: ["agents.list", "environments.list", "projects.list", "sessions.create"],
    request: async (method) => {
      if (method === "projects.list") {
        return { projects: [] };
      }
      return method === "environments.list" ? readCatalog() : {};
    },
  });
  const { draft } = settingsOf(host);
  await draft.gateway.refreshCloudProfiles();
  await host.openProjects();
  const search = host.get(".palette-session-settings__search");
  const choice = host.get('[data-machine="cloud:aws"]');
  const status = () => host.find('.palette-session-settings__choices [role="status"]');
  search.focus();
  readCatalog.mockReturnValue(refresh.promise);
  const pending = draft.gateway.refreshCloudProfiles();
  await vi.waitFor(() => expect(status()).not.toBeNull());
  expect(host.get('[data-machine="cloud:aws"]')).toBe(choice);
  expect(document.activeElement).toBe(search);
  refresh.reject(new Error("Catalog temporarily unavailable"));
  await pending;
  await vi.waitFor(() => expect(status()).toBeNull());
  expect(host.get('[data-machine="cloud:aws"]')).toBe(choice);
  expect(host.get(".palette-session-settings__search")).toBe(search);
  expect(document.activeElement).toBe(search);
  expect(draft.gateway.cloudProfiles.map((profile) => profile.id)).toEqual(["aws"]);
  expect(host.find('.palette-session-settings [role="alert"]')).toBeNull();
});

it("asks for the command that connects a machine and closes the picker", async () => {
  const { host } = await mount({ scopes: ADMIN, request: async () => ({ projects: [] }) });
  const project = await host.openProjects();
  const connect = await vi.waitFor(() =>
    host.get("app-palette-places > .palette-session-settings__row"),
  );
  expect(host.find("openclaw-modal-dialog")).toBeNull();
  connect.click();
  await vi.waitFor(() => expect(project.matches(":popover-open")).toBe(false));
  await vi.waitFor(() => expect(host.find("openclaw-modal-dialog")).not.toBeNull());
});

it("offers no machine to a reader who may not add one", async () => {
  const { host } = await mount({ request: async () => ({ projects: [] }) });
  await host.openProjects();
  await vi.waitFor(() => expect(host.part("choices")).not.toBeNull());
  expect(host.find("app-palette-places > .palette-session-settings__row")).toBeNull();
});
