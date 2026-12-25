import { flush } from "../../agents/state/testing/page-root";
import { renderConfigSection } from "../shell/testing/config-section-fixture";
import { SettingsService } from "../../../core/settings/settings.service";
import { TestBed } from "@angular/core/testing";
import { signal } from "@angular/core";
import { AppearanceSection } from "./appearance.section";

type Observer = { callback: IntersectionObserverCallback; targets: Element[]; margin?: string };

function stubIntersections(): Observer[] {
  const observers: Observer[] = [];
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      private readonly entry: Observer;
      constructor(callback: IntersectionObserverCallback, init?: IntersectionObserverInit) {
        this.entry = { callback, targets: [], margin: init?.rootMargin };
        observers.push(this.entry);
      }
      observe(target: Element) {
        this.entry.targets.push(target);
      }
      unobserve() {}
      disconnect() {}
    },
  );
  onTestFinished(() => void vi.unstubAllGlobals());
  return observers;
}

function render() {
  TestBed.configureTestingModule({
    providers: [{ provide: SettingsService, useValue: { settings: signal({}), patch: vi.fn() } }],
  });
  return renderConfigSection(AppearanceSection, { pageId: "appearance" });
}

it("shows its sections in the order of the original", () => {
  stubIntersections();
  const { element } = render();
  const ids = [...element.querySelectorAll(".settings-section[id]")].map(({ id }) => id);
  expect(ids).toEqual([
    "settings-appearance-theme",
    "settings-appearance-typography",
    "settings-appearance-background",
    "settings-appearance-chat",
    "settings-appearance-devices",
    "settings-appearance-sidebar",
    "settings-session-sources",
  ]);
  expect(element.querySelector('[id="local.lobsterPetVisits"]')).not.toBeNull();
});

it("asks for the data of the lower half shortly before it comes into view", () => {
  const observers = stubIntersections();
  const { page } = render();
  const observer = observers.find(({ margin }) => margin === "400px 0px");
  expect(observer?.targets.map(({ localName }) => localName)).toEqual([
    "app-sidebar-preferences",
    "app-session-sources",
  ]);
  expect(page.state.configProps().appearanceDataRequested).toBe(false);
  const report = (isIntersecting: boolean) => {
    // SAFETY: the callback reads the target and whether it is in view.
    const entries = [{ target: observer!.targets[0], isIntersecting }] as never;
    observer!.callback(entries, {} as IntersectionObserver);
    flush();
  };
  report(false);
  expect(page.state.configProps().appearanceDataRequested).toBe(false);
  report(true);
  expect(page.state.configProps().appearanceDataRequested).toBe(true);
});
