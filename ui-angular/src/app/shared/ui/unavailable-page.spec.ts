import { Component, type Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { i18n, SUPPORTED_LOCALES } from "@ui/i18n/index.ts";
import { CONTROL_UI_BASE_PATH } from "../../core/routing/base-path";
import { Button } from "./button";
import { UnavailablePage } from "./unavailable-page";

@Component({
  imports: [UnavailablePage],
  template: `<app-unavailable-page heading="Workboard" />`,
})
class Missing {}

@Component({
  imports: [Button, UnavailablePage],
  template: `
    <app-unavailable-page heading="Logbook" problem="Panel unavailable" description="It is off.">
      <a appButton data-app-route data-panel-action href="/ui/plugins">Plugins</a>
    </app-unavailable-page>
  `,
})
class Broken {}

beforeEach(() => i18n.setLocale("en"));

function mount(type: Type<unknown>) {
  TestBed.configureTestingModule({
    providers: [{ provide: CONTROL_UI_BASE_PATH, useValue: "/ui" }],
  });
  const fixture = TestBed.createComponent(type);
  TestBed.tick();
  const host: HTMLElement = fixture.nativeElement;
  return {
    heading: host.querySelector("h1")?.textContent,
    status: host.querySelector('[role="status"]')?.textContent.replace(/\s+/gu, " ").trim(),
    links: [...host.querySelectorAll("a")].map((link) => [
      link.textContent.trim(),
      link.getAttribute("href"),
      link.hasAttribute("data-app-route"),
    ]),
  };
}

it("names the page, says that this version lacks it, and leads back to the chat", () => {
  const page = mount(Missing);
  expect(page.heading).toBe("Workboard");
  expect(page.status).toContain("Not available in this version");
  expect(page.status).toContain("does not include Workboard yet.");
  expect(page.links).toEqual([["Go to chat", "/ui/chat", true]]);
});

it("takes another reason, and more ways out before the chat", () => {
  const page = mount(Broken);
  expect(page.status).toMatch(/^Panel unavailable ?It is off\.$/u);
  expect(page.links.map(([label]) => label)).toEqual(["Plugins", "Go to chat"]);
});

it("speaks every language", async () => {
  try {
    for (const locale of SUPPORTED_LOCALES.filter((entry) => entry !== "en")) {
      await i18n.setLocale(locale);
      await i18n.prepareLocale();
      const { status } = mount(Missing);
      expect(status, locale).toContain("Workboard");
      expect(status, locale).not.toContain("Not available in this version");
      TestBed.resetTestingModule();
    }
  } finally {
    await i18n.setLocale("en");
  }
});
