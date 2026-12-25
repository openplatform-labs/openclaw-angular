import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { UiSettings } from "@ui/app/settings-contract.ts";
import { SettingsService } from "../../../core/settings/settings.service";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { createNativeDevice } from "../../device/testing/native-device";
import { TalkChimesSection, TalkDeviceSection } from "./index";
import { renderTalkDevice } from "./testing/talk-device-fixture";

describe("the device part of the talk page", () => {
  const headings = (element: HTMLElement) =>
    [...element.querySelectorAll("h2")].map((heading) => heading.textContent.trim());

  it("has the settings of the app only inside the app", () => {
    const browser = renderTalkDevice(TalkDeviceSection, {});
    expect(headings(browser.element)).toEqual(["Trigger words"]);
    const app = renderTalkDevice(TalkDeviceSection, {
      nativeDeviceSettings: createNativeDevice().capability,
    });
    expect(headings(app.element)).toEqual(["This Mac", "Trigger words"]);
  });
});

describe("the chimes of this browser", () => {
  const settings = signal<Partial<UiSettings>>({});

  @Component({
    imports: [TalkChimesSection],
    template: `<app-talk-chimes-section [splitMode]="split()" />`,
  })
  class Host {
    readonly split = signal(false);
  }

  function show() {
    prepareJsdomForCarbon();
    settings.set({ talkChimeStart: true, talkChimeEnd: false, talkChimeReply: true });
    TestBed.overrideProvider(SettingsService, {
      useValue: {
        settings,
        patch: (patch: Partial<UiSettings>) => settings.update((value) => ({ ...value, ...patch })),
      },
    });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const row = (setting: string) => element.querySelector<HTMLElement>(`[id="local.${setting}"]`)!;
    const toggle = (setting: string) => row(setting).querySelector("cds-toggle")!;
    return { fixture, row, toggle };
  }

  it("are stored when they are switched", () => {
    const { fixture, row, toggle } = show();
    expect([toggle("talkChimeStart").toggled, toggle("talkChimeEnd").toggled]).toEqual([
      true,
      false,
    ]);
    row("talkChimeStart").click();
    row("talkChimeEnd").click();
    fixture.detectChanges();
    expect(settings()).toEqual({ talkChimeStart: false, talkChimeEnd: true, talkChimeReply: true });
    expect([toggle("talkChimeStart").toggled, toggle("talkChimeEnd").toggled]).toEqual([
      false,
      true,
    ]);
  });

  it("announce a reply only in split mode, and keep that preference otherwise", () => {
    const { fixture, row, toggle } = show();
    expect([toggle("talkChimeReply").toggled, toggle("talkChimeReply").disabled]).toEqual([
      false,
      true,
    ]);
    expect(row("talkChimeReply").textContent).toContain("Live is always listening");
    row("talkChimeReply").click();
    expect(settings().talkChimeReply).toBe(true);

    fixture.componentInstance.split.set(true);
    fixture.detectChanges();
    expect([toggle("talkChimeReply").toggled, toggle("talkChimeReply").disabled]).toEqual([
      true,
      false,
    ]);
    expect(row("talkChimeReply").textContent).not.toContain("Live is always listening");
    row("talkChimeReply").click();
    expect(settings().talkChimeReply).toBe(false);
  });
});
