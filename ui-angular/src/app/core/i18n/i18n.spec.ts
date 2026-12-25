import { ChangeDetectionStrategy, Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { registerAboutEnglish } from "@ui/i18n/locales/en-about.ts";
import { I18nService } from "./i18n.service";
import { TranslatePipe } from "./translate.pipe";

@Component({
  imports: [TranslatePipe],
  template: `{{ "common.refresh" | t }}|{{ "common.helpFor" | t: { section: "X" } }}`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Labels {}

describe("i18n", () => {
  afterEach(async () => {
    await TestBed.inject(I18nService).setLocale("en");
  });

  it("re-renders an OnPush template when a lazy locale arrives", async () => {
    const i18n = TestBed.inject(I18nService);
    await i18n.setLocale("en");
    const fixture = TestBed.createComponent(Labels);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.textContent).toBe("Refresh|Help for X");

    expect(await i18n.setLocale("de")).toBe(true);
    await fixture.whenStable();
    expect(i18n.locale()).toBe("de");
    expect(element.textContent).toContain("Aktualisieren");
    expect(element.textContent).toContain("X");
    expect(element.textContent).not.toContain("Refresh");
  });

  it("loads every supported locale", async () => {
    const i18n = TestBed.inject(I18nService);
    expect(i18n.supportedLocales.length).toBeGreaterThan(20);
    for (const locale of i18n.supportedLocales) {
      expect(await i18n.setLocale(locale), locale).toBe(true);
      await i18n.prepare();
      expect(i18n.t("common.refresh"), locale).not.toBe("common.refresh");
    }
  });

  it("rejects unknown locales and falls back to the key", async () => {
    const i18n = TestBed.inject(I18nService);
    expect(await i18n.setLocale("tlh")).toBe(false);
    expect(i18n.locale()).toBe("en");
    expect(i18n.t("no.such.key")).toBe("no.such.key");
  });

  it("adds a lazy English namespace and its translation", async () => {
    const i18n = TestBed.inject(I18nService);
    expect(i18n.t("aboutPage.linkWebsite")).toBe("aboutPage.linkWebsite");
    i18n.registerEnglish(registerAboutEnglish);
    expect(i18n.t("aboutPage.linkWebsite")).toBe("Website");
    await i18n.setLocale("ko");
    await i18n.prepare();
    expect(i18n.t("aboutPage.tagline")).not.toMatch(/^(?:aboutPage|Your)/u);
  });
});
