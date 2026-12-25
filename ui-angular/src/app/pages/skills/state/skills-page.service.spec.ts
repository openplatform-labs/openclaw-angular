import { Component, createEnvironmentInjector, EnvironmentInjector } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { APPLICATION_RUNTIME } from "../../../core/runtime/application-runtime.token";
import {
  createPageFixture,
  eventually,
  type PageFixture,
} from "../../agents/state/testing/page-fixture";
import { SKILL_LIBRARY } from "./skill-library";
import { SkillsPageService } from "./skills-page.service";
import {
  createLibraryDouble,
  createReport,
  createSkill,
  workspaceLibrary,
} from "./testing/skills-page-fixture";

@Component({ template: "" })
class EmptyPage {}

let fixture: PageFixture;
let runtime: object;

beforeEach(async () => {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: "**", component: EmptyPage }]),
      { provide: APPLICATION_RUNTIME, useFactory: () => runtime },
    ],
  });
  fixture = await createPageFixture({
    methods: ["skills.update", "skills.install"],
    handlers: {
      "skills.status": (params) => createReport([createSkill({ name: JSON.stringify(params) })]),
      "skills.library.list": () => workspaceLibrary,
      "skills.search": () => ({ results: [] }),
      "skills.detail": () => ({ skill: null }),
    },
  });
  const { context } = fixture;
  runtime = {
    basePath: "",
    resourceBasePath: "",
    signal: new AbortController().signal,
    connectionBootstrap: null,
    preferences: { settings: { sidebarEntries: [] }, subscribe: () => () => {} },
    gateway: context.gateway,
    agents: context.agents,
    agentIdentity: context.agentIdentity,
    agentSelection: context.agentSelection,
    settingsAgentSelection: context.settingsAgentSelection,
    config: context.config,
    runtimeConfig: context.runtimeConfig,
    sessions: context.sessions,
  };
});
afterEach(() => fixture.dispose());

async function open(url: string) {
  const router = TestBed.inject(Router);
  await router.navigateByUrl(url);
  const injector = createEnvironmentInjector(
    [SkillsPageService, { provide: SKILL_LIBRARY, useValue: createLibraryDouble().create }],
    TestBed.inject(EnvironmentInjector),
  );
  onTestFinished(() => injector.destroy());
  return {
    page: injector.get(SkillsPageService).page,
    visit: (to: string) => router.navigateByUrl(to),
  };
}

it("loads the inventory for the agent of the address, once per agent", async () => {
  const { page, visit } = await open("/settings/skills?agent=writer");
  const names = () => page.inventory.skills().map(({ name }) => name);
  await eventually(() => expect(names()).toEqual(['{"agentId":"writer"}']));
  expect(page.surface()).toBe("settings");
  expect(fixture.context.settingsAgentSelection.state.selectedId).toBe("writer");

  await visit("/settings/skills/repo-skill?agent=writer");
  await eventually(() => expect(page.pages.installed()?.skill?.skillKey).toBe("repo-skill"));
  expect(fixture.calls("skills.status")).toEqual([{ agentId: "writer" }]);

  await visit("/settings/skills?agent=main");
  await eventually(() => expect(names()).toEqual(['{"agentId":"main"}']));
  expect(page.pages.installed()).toBeNull();
  expect(fixture.calls("skills.status")).toHaveLength(2);
});

it("changes to discovery, where a ClawHub address opens a skill", async () => {
  const { page, visit } = await open("/settings/skills");
  await eventually(() => expect(page.inventory.skills()).toHaveLength(1));
  expect(fixture.calls("skills.search")).toEqual([]);
  await visit("/skills/clawhub/@alice/repo");
  await eventually(() => {
    expect(page.surface()).toBe("discovery");
    expect(fixture.calls("skills.search")).toHaveLength(1);
    expect(fixture.calls("skills.detail")).toEqual([{ slug: "@alice/repo" }]);
    expect(page.discovery.detail().pending).toBe(false);
  });
  expect(page.pages.open()).toEqual({ kind: "clawhub", ref: "@alice/repo" });
});
