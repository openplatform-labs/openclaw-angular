import { TestBed } from "@angular/core/testing";
import { resetSubmissionMocks } from "@ui/pages/new-session/draft-submission-flow.test-support.ts";
import { createNewSessionRouteData } from "@ui/pages/new-session/location.test-support.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { createPlaceOptions } from "../places/testing/place-options";
import { CatalogBar } from "./catalog-bar";
import { NewSessionPlaceControls } from "./place-controls";
import {
  find,
  get,
  keydown,
  option,
  pageText,
  projectSearch,
  render,
  type,
} from "./testing/picker-fixture";

prepareJsdomForPopovers();
afterEach(resetSubmissionMocks);

const PROJECT_METHODS = [
  "projects.list",
  "projects.searchRemote",
  "projects.checkoutOptions",
  "worktrees.branches",
  "sessions.create",
];

describe("row under the composer", () => {
  it("shows the environment, the folder, and the checkout once the branches are known", async () => {
    const branches = Promise.withResolvers<unknown>();
    const { params, place } = createPlaceOptions({
      methods: PROJECT_METHODS,
      request: async (method) =>
        method === "projects.list"
          ? {
              projects: [
                {
                  id: "needle",
                  displayName: "Needle",
                  source: "registered",
                  repoRoot: "/fixture/needle",
                },
              ],
              recents: [],
            }
          : method === "worktrees.branches"
            ? await branches.promise
            : { current: true, worktree: true },
    });
    const { instance } = render(NewSessionPlaceControls, { params });
    expect(find("#new-session-where-trigger")).not.toBeNull();
    expect(find("#new-session-checkout-trigger")).toBeNull();
    await place.browser.refreshProjects();
    place.selectProjectId("needle");
    TestBed.tick();
    expect(get("#new-session-project-trigger").textContent).toContain("Needle");
    expect(find(".new-session-page__checkout-skeleton")?.getAttribute("role")).toBe("status");
    branches.resolve({
      branches: [{ name: "main", kind: "local" }],
      headBranch: "main",
      repositoryStatus: "git",
    });
    await vi.waitFor(() => expect(find("#new-session-checkout-trigger")).not.toBeNull());
    expect(find(".new-session-page__checkout-skeleton")).toBeNull();
    const elements = instance.elements();
    expect(elements).toContain(get(".new-session-page__workspace"));
    expect(elements).toContain(get(".new-session-page__select--where"));
    expect(elements.every((element) => element.isConnected)).toBe(true);
  });

  it("offers a terminal program its host", () => {
    const { params, set } = createPlaceOptions({
      data: { ...createNewSessionRouteData(), catalogId: "claude", startTerminal: true },
    });
    set({
      data: {
        ...createNewSessionRouteData(),
        catalogId: "claude",
        startTerminal: true,
        terminalHosts: [],
      },
    });
    render(NewSessionPlaceControls, { params });
    expect(find(".new-session-page__environment-list")).toBeNull();
    expect(pageText()).toContain("No devices are listed for this CLI.");
  });
});

it.each([8, 200])("searches %i projects once for each text", async (size) => {
  let matchReads = 0;
  const projects = Array.from({ length: size }, (_, index) => ({
    id: `project-${index}`,
    get displayName() {
      if (index < size - 1) {
        matchReads += 1;
      }
      return index === size - 1 ? "Needle" : `Project ${index}`;
    },
    source: "registered" as const,
    repoRoot: `/fixture/${index}`,
  }));
  const { params, place, request } = createPlaceOptions({
    methods: PROJECT_METHODS,
    request: async (method) => {
      if (method === "projects.list") {
        return {
          projects,
          recents: [{ kind: "project", projectId: `project-${size - 1}`, displayName: "Needle" }],
        };
      }
      if (method === "projects.searchRemote") {
        return { projects: [], credential: "configured" };
      }
      return method === "worktrees.branches"
        ? {
            branches: [{ name: "main", kind: "local" }],
            headBranch: "main",
            repositoryStatus: "git",
          }
        : { current: true, worktree: true };
    },
  });
  const { browser } = place;
  await browser.refreshProjects();
  browser.changeProjectQuery("x");
  browser.popoverCallbacks("project").onPopoverShow();
  render(NewSessionPlaceControls, { params });
  const trigger = get("#new-session-project-trigger");
  const field = await projectSearch();
  field.focus();
  matchReads = 0;
  request.mockClear();
  type(field, "needle");
  expect(matchReads).toBe(size - 1);
  await vi.waitFor(() => expect(pageText()).toContain("No additional GitHub repositories"));
  expect(document.activeElement).toBe(field);
  expect(request.mock.calls.map(([method, sent]) => [method, sent])).toEqual([
    ["projects.searchRemote", { query: "needle" }],
  ]);
  option(`project:project-${size - 1}`)!.click();
  await vi.waitFor(() => expect(trigger.textContent).toContain("Needle"));
  expect(
    request.mock.calls
      .filter(([method]) => method === "projects.checkoutOptions")
      .map(([, args]) => args),
  ).toEqual([{ projectId: `project-${size - 1}`, agentId: "main" }]);
  await vi.waitFor(() => expect(place.repository.kind).toBe("git"));
});

it.each([
  { name: "writer click", writable: true, advertised: true, enter: false },
  { name: "writer Enter", writable: true, advertised: true, enter: true },
  { name: "IME Enter", writable: true, advertised: true, enter: true, composing: "flag" },
  { name: "WebKit IME Enter", writable: true, advertised: true, enter: true, composing: "end" },
  { name: "guest Enter", writable: false, advertised: true, enter: true },
  { name: "unadvertised create", writable: true, advertised: false, enter: true },
])(
  "gates pasted Git URL selection for $name",
  async ({ writable, advertised, enter, composing }) => {
    const cloneUrl = "https://github.com/openclaw/openclaw.git";
    const { params, place, request } = createPlaceOptions({
      scopes: [
        "operator.sessions.read",
        "operator.sessions.write",
        ...(writable ? ["operator.write"] : []),
      ],
      methods: ["projects.add", ...(advertised ? ["sessions.create"] : [])],
    });
    place.browser.popoverCallbacks("project").onPopoverShow();
    place.browser.changeProjectQuery(cloneUrl);
    render(NewSessionPlaceControls, { params });
    const field = await projectSearch();
    const available = writable && advertised;
    const clone = option("project-clone-url");
    expect(clone !== null).toBe(available);
    if (enter) {
      if (composing === "end") {
        field.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));
      }
      keydown(field, "Enter", { isComposing: composing === "flag" });
    } else {
      expect(clone?.disabled).toBe(false);
      clone?.click();
    }
    expect(place.browser.remoteProject).toEqual(
      available && !composing ? { identity: cloneUrl, cloneUrl } : null,
    );
    expect(request).not.toHaveBeenCalledWith("projects.add", expect.anything());
  },
);

it("names the program of the address and asks again for one that is missing", () => {
  const retry = vi.fn();
  const { root, fixture } = render(CatalogBar, {
    params: () => ({
      runtime: { label: "Claude", title: "Runs in a terminal" },
      unavailable: true,
      retrying: false,
      retry,
    }),
  });
  expect(root.querySelector(".new-session-page__runtime")?.getAttribute("title")).toBe(
    "Runs in a terminal",
  );
  const button = get<HTMLButtonElement>(".new-session-page__catalog-unavailable button");
  expect(button.textContent.trim()).toBe("Retry");
  button.click();
  expect(retry).toHaveBeenCalledOnce();
  expect(fixture.componentInstance.elements()).toHaveLength(2);
});
