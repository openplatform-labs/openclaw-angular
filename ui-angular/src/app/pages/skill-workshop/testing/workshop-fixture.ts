import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { SkillsWorkshopListResult, SkillWorkshopChange } from "@openclaw/gateway-protocol";
import type { ApplicationContext } from "@ui/app/context.ts";
import { createContext } from "@ui/pages/skill-workshop/skill-workshop-page.test-support.ts";
import { expect, type Mock, onTestFinished, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { ROUTE_PAGE, type RoutePageSource } from "../../../shell/outlet/route-page";
import { SkillWorkshopPage } from "../skill-workshop.page";

prepareJsdomForPopovers();
prepareJsdomForCarbon();

export const SKILL = "actual-budget-operations";
export const VERSION = "20260929T010000000Z-patch";
export const mutationAccess = { methods: ["skills.workshop.archive", "skills.workshop.restore"] };
export const draftAccess = {
  methods: [
    ...mutationAccess.methods,
    "skills.workshop.applyDraft",
    "skills.workshop.discardDraft",
  ],
};
export const skillRead = { content: "Synthetic procedure", files: ["SKILL.md"] };
export const skillTarget = { agentId: "research", name: SKILL };
export const change: SkillWorkshopChange = {
  id: "change-1",
  agentId: "research",
  skillName: SKILL,
  action: "patch",
  actor: "review",
  summary: "tightened reconciliation step",
  versionId: VERSION,
  createdAtMs: Date.now() - 60_000,
};
export const skill: SkillsWorkshopListResult["skills"][number] = {
  name: SKILL,
  description: "Use when reconciling Actual Budget accounts",
  updatedAtMs: change.createdAtMs,
  sizeBytes: 900,
  files: ["SKILL.md"],
  useCount: 3,
};

export function archived(name = SKILL, id = VERSION, live = true) {
  return { name, live, versions: [{ id, action: change.action, createdAtMs: change.createdAtMs }] };
}

export const list: SkillsWorkshopListResult = {
  agentId: "research",
  mode: "auto",
  root: "/agents/research/workshop-skills",
  skills: [skill],
  archived: [archived()],
};

export const draftFor = (skillName: string) => ({
  id: `${skillName}-1a2b3c4d`,
  skillName,
  summary: "match transfers before categorizing",
  createdAtMs: 1,
});

export type RequestParams = {
  agentId: string;
  name?: string;
  versionId?: string;
  draftId?: string;
  filePath?: string;
};
type Replies = Record<string, object | ((params: RequestParams) => unknown)>;

/** Answers `skills.workshop.*` by the last part of the method, and other methods by their name. */
export function gateway(overrides: Replies = {}, changes: SkillWorkshopChange[] = [change]) {
  const replies: Replies = {
    list,
    changes: { changes },
    restore: { change: { ...change, action: "restore" } },
    archive: { change: { ...change, action: "archive" } },
    ...overrides,
  };
  return vi.fn((method: string, params: RequestParams): Promise<unknown> => {
    const reply = replies[method.replace(/^skills\.workshop\./u, "")];
    return reply
      ? Promise.resolve(typeof reply === "function" ? reply(params) : reply)
      : Promise.reject(new Error(`unexpected ${method}`));
  });
}

function textOf(element: Element): string {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const texts: string[] = [];
  while (walker.nextNode()) {
    texts.push(walker.currentNode.textContent ?? "");
  }
  return texts.join(" ").replace(/\s+/gu, " ").trim();
}

function nameOf(element: Element): string {
  const labelled = element.getAttribute("aria-labelledby");
  const label = labelled && document.getElementById(labelled);
  return label ? textOf(label) : (element.getAttribute("aria-label") ?? textOf(element));
}

type Control = HTMLButtonElement | HTMLElementTagNameMap["cds-button"];

/** The page in the document, with helpers that read and use it. */
export async function mount(
  input: ApplicationContext | Mock,
  options?: Parameters<typeof createContext>[1],
) {
  const context = typeof input === "function" ? createContext(input, options) : input;
  let source: RoutePageSource | undefined;
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_CONTEXT, useValue: context },
      {
        provide: ROUTE_PAGE,
        useValue: {
          routeId: signal("skill-workshop"),
          location: signal({ pathname: "/skills/workshop", search: "", hash: "" }),
          presented: signal(true),
          connect: (connected: RoutePageSource) => (source = connected),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(SkillWorkshopPage);
  fixture.componentRef.setInput("routeId", "skill-workshop");
  fixture.autoDetectChanges();
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  onTestFinished(() => fixture.destroy());

  const eventually = <T>(read: () => T): Promise<T> =>
    vi.waitFor(
      () => {
        fixture.detectChanges();
        return read();
      },
      { interval: 1 },
    );
  const matches = (element: Element, name: string | RegExp) =>
    typeof name === "string" ? nameOf(element) === name : name.test(nameOf(element));
  const button = (name: string | RegExp, { pressed, within = root }: Search = {}) =>
    [...within.querySelectorAll<Control>("button, cds-button")].find(
      (element) =>
        matches(element, name) && (!pressed || element.getAttribute("aria-pressed") === "true"),
    ) ?? null;
  const click = async (name: string | RegExp, within?: HTMLElement) => {
    const control = await eventually(() => {
      const match = button(name, { within });
      expect(match, String(name)).not.toBeNull();
      return match!;
    });
    control.click();
    fixture.detectChanges();
    return control;
  };
  const text = (selector: string, within: HTMLElement = root) =>
    within.querySelector(selector)?.textContent.replace(/\s+/gu, " ").trim();
  return {
    context,
    root,
    eventually,
    button,
    click,
    text,
    source: () => source,
    detect: () => fixture.detectChanges(),
    destroy: () => fixture.destroy(),
    waitText: (value: string) =>
      eventually(() => expect(root.textContent.replace(/\s+/gu, " ")).toContain(value)),
    waitPressed: (name: string) =>
      eventually(() => expect(button(name, { pressed: true }), name).not.toBeNull()),
    loading: () => root.querySelector("app-settings-skeleton"),
    title: () => text(".sw-detail h1"),
    summary: () => text(".plugin-catalog-detail__summary"),
    search: () => context.router.getState().location.search,
    /** A busy button refuses clicks too, but keeps the focus. */
    refuses: (name: string | RegExp) => {
      const control = button(name);
      return control ? control.disabled || control.getAttribute("aria-busy") === "true" : undefined;
    },
    /** The way back to the list, from the page of a skill or draft. */
    async back() {
      const link = await eventually(() => {
        const match = root.querySelector<HTMLElement>(".plugins-settings-breadcrumb__parent");
        expect(match).not.toBeNull();
        return match!;
      });
      expect(nameOf(link)).toBe("Skill workshop");
      link.click();
      fixture.detectChanges();
    },
    async openSkill(name: string) {
      await click(/^Learned skills/);
      const row = await eventually(() => {
        const match = [...root.querySelectorAll<HTMLElement>(".sw-grid .sw-row__main")].find(
          (entry) => entry.querySelector(".sw-row__name")?.textContent === name,
        );
        expect(match).toBeDefined();
        return match!;
      });
      row.click();
      fixture.detectChanges();
    },
  };
}

type Search = { pressed?: boolean; within?: HTMLElement };
export type MountedWorkshop = Awaited<ReturnType<typeof mount>>;
