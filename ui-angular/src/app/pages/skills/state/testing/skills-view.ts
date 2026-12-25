import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { SkillStatusEntry } from "@ui/api/types.ts";
import type { PluginsHubTab } from "@ui/pages/plugins/plugins-hub.ts";
import { beforeAll, onTestFinished } from "vitest";
import { ROUTE_PAGE, type RoutePageSource } from "../../../../shell/outlet/route-page";
import { waitForSettled } from "../../../agents/state/testing/page-root";
import { SKILL_LIBRARY_MODEL } from "../../library/library-provider";
import { createSkillLibrary, type SkillLibraryModel } from "../../library/library-state";
import { SkillsPage } from "../../skills.page";
import { SkillsPageService } from "../skills-page.service";
import { createReport, mountSkills, type SkillsHandlers } from "./skills-page-fixture";

type MountOptions = NonNullable<Parameters<typeof mountSkills>[2]>;

// The code that the page loads on demand is here before the tests, which then do not wait for it.
beforeAll(async () => {
  await Promise.all([
    import("../../installed/installed-skill-page"),
    import("../../discovery/clawhub-skill-page"),
  ]);
});

/** Test support only. The page component over the real state, with the real library. */
export function openSkillsPage(
  handlers: SkillsHandlers,
  options: Omit<MountOptions, "createLibrary" | "pendingRoute"> & {
    path: string;
    skills?: SkillStatusEntry[];
    tabs?: readonly PluginsHubTab[];
    /** Runs before the page is drawn. */
    prepare?: (mounted: ReturnType<typeof mountSkills>) => void;
  },
) {
  const { skills, tabs, prepare, ...mountOptions } = options;
  const surface = options.path.startsWith("/settings") ? "settings" : "discovery";
  const connected: RoutePageSource[] = [];
  let library: SkillLibraryModel | undefined;
  let mounted: ReturnType<typeof mountSkills> | undefined;
  globalThis.IntersectionObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
    // SAFETY: the page only starts and stops observing.
  } as unknown as typeof IntersectionObserver;
  const location = signal({ pathname: options.path, search: "", hash: "" });
  TestBed.overrideComponent(SkillsPage, {
    set: {
      providers: [
        {
          provide: SkillsPageService,
          useFactory: () => ({ page: mounted?.page, hubTabs: signal(tabs ?? []) }),
        },
        { provide: SKILL_LIBRARY_MODEL, useFactory: () => library },
      ],
    },
  });
  TestBed.configureTestingModule({
    providers: [
      {
        provide: ROUTE_PAGE,
        useValue: {
          routeId: signal(surface === "settings" ? "skill-settings" : "skills"),
          location,
          presented: signal(true),
          connect: (source: RoutePageSource) => connected.push(source),
        },
      },
    ],
  });
  mounted = mountSkills(handlers, surface, {
    ...mountOptions,
    pendingRoute: true,
    createLibrary: (gateway, config) => (library = createSkillLibrary(gateway, config)),
  });
  const { publishRoute } = mounted;
  if (skills) {
    publishRoute({ report: createReport(skills) });
  }
  prepare?.(mounted);
  const fixture = TestBed.createComponent(SkillsPage);
  fixture.componentRef.setInput("routeId", surface === "settings" ? "skill-settings" : "skills");
  const root: HTMLElement = fixture.nativeElement;
  document.body.append(root);
  fixture.autoDetectChanges();
  onTestFinished(() => root.remove());
  if (!library) {
    throw new Error("The page has no library.");
  }
  return {
    ...mounted,
    library,
    connected,
    fixture,
    root,
    find: <T extends Element = HTMLElement>(selector: string) => root.querySelector<T>(selector),
    /** The inventory changes, as after a change on the gateway. */
    report: (...next: SkillStatusEntry[]) => publishRoute({ report: createReport(next) }),
    /** Waits for the page of a skill, whose code loads on demand. */
    async skillPage(): Promise<HTMLElement> {
      return waitForSettled(() => {
        const heading = root.querySelector(".skill-page h1, .skill-page__absent");
        const page = heading?.closest<HTMLElement>(".skill-page");
        if (!page) {
          throw new Error("The page of the skill is not there.");
        }
        return page;
      });
    },
  };
}

export type OpenSkillsPage = ReturnType<typeof openSkillsPage>;

/** Chooses in `app-settings-select`, whose options Carbon draws. */
export function choose(root: ParentNode, selector: string, label: string): void {
  root.querySelector(`${selector} cds-select`)?.dispatchEvent(
    new CustomEvent("cds-select-selected", {
      detail: { value: label },
      bubbles: true,
      composed: true,
    }),
  );
}

/** Types into `app-search-field`. */
export function search(root: ParentNode, text: string): void {
  const field = root.querySelector<HTMLElement & { value: string }>("app-search-field cds-search");
  if (!field) {
    throw new Error("There is no search field.");
  }
  field.value = text;
  field.dispatchEvent(
    new CustomEvent("cds-search-input", { detail: { value: text }, bubbles: true, composed: true }),
  );
}

type Toggle = HTMLElementTagNameMap["cds-toggle"];

export function toggleIn(root: ParentNode): Toggle {
  const toggle = root.querySelector<Toggle>("app-switch cds-toggle");
  if (!toggle) {
    throw new Error("There is no switch.");
  }
  return toggle;
}

/** What Carbon does on a click. */
export function flip(toggle: Toggle): void {
  toggle.toggled = !toggle.toggled;
  toggle.dispatchEvent(
    new CustomEvent("cds-toggle-changed", {
      detail: { toggled: toggle.toggled },
      bubbles: true,
      composed: true,
    }),
  );
}
