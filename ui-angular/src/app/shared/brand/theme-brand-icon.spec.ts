import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { resolveThemeBranding, type ThemeBranding } from "@openclaw/gateway-protocol/theme";
import { setCurrentThemeBranding } from "@ui/app/theme-branding.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ThemeBrandIcon, ThemeBrandingIcon } from "./theme-brand-icon";
import { THEME_ARTWORK_LOADER } from "./theme-branding";

const claw = resolveThemeBranding({ mascot: "claw", critters: [] });
const neutral = resolveThemeBranding({ mascot: "none", critters: [] });
const plugin = (url: string): ThemeBranding => ({
  ...neutral,
  brandIcon: "acme",
  artwork: { icons: { acme: { url } } },
});

@Component({
  imports: [ThemeBrandIcon, ThemeBrandingIcon],
  template: `
    <openclaw-theme-brand-icon class="own" [branding]="branding()" />
    <openclaw-theme-branding-icon class="plain" [branding]="branding()" />
    <openclaw-theme-branding-icon class="replaced" [branding]="branding()">
      <b>pet</b>
    </openclaw-theme-branding-icon>
  `,
})
class Host {
  readonly branding = signal<ThemeBranding | undefined>(undefined);
}

function mount() {
  const fixture = TestBed.createComponent(Host);
  TestBed.tick();
  const host = fixture.nativeElement as HTMLElement;
  return {
    branding: fixture.componentInstance.branding,
    find: (selector: string) => host.querySelector(selector),
    drawing: (name: string) =>
      host.querySelector(`.${name} svg`)?.innerHTML.replace(/icon-\d+/gu, ""),
  };
}

afterEach(() => {
  setCurrentThemeBranding(claw);
});

describe("theme icons", () => {
  it("follows the current theme and lets content replace the lobster", () => {
    setCurrentThemeBranding(claw);
    const view = mount();
    const lobster = view.drawing("plain");
    const mark = view.drawing("own");
    expect(lobster).toBeTruthy();
    expect(mark).toBeTruthy();
    expect(mark).not.toBe(lobster);
    expect(view.find(".replaced b")).not.toBeNull();
    expect(view.find(".replaced svg")).toBeNull();

    setCurrentThemeBranding(neutral);
    TestBed.tick();
    expect(view.drawing("plain")).toBe(mark);
    expect(view.drawing("replaced")).toBe(mark);
    expect(view.find(".replaced b")).toBeNull();

    view.branding.set(claw);
    TestBed.tick();
    expect(view.drawing("plain")).toBe(lobster);
  });

  it("shows a plugin's icon, and the mark while it loads and when it cannot load", async () => {
    const load = vi.fn((url: string) =>
      Promise.resolve(url.endsWith("lost") ? null : `blob:${url}`),
    );
    TestBed.configureTestingModule({
      providers: [{ provide: THEME_ARTWORK_LOADER, useValue: load }],
    });
    const view = mount();
    const mark = view.drawing("own");
    view.branding.set(plugin("/icon"));
    TestBed.tick();
    expect(view.drawing("own")).toBe(mark);
    expect(view.drawing("plain")).toBe(mark);
    await vi.waitFor(() => {
      TestBed.tick();
      expect(view.find(".own img")?.getAttribute("src")).toBe("blob:/icon");
    });
    expect(view.find(".plain img")?.getAttribute("alt")).toBe("");
    expect(view.find(".own svg")).toBeNull();
    view.branding.set(plugin("/lost"));
    await vi.waitFor(() => {
      TestBed.tick();
      expect(load).toHaveBeenLastCalledWith("/lost");
      expect(view.drawing("own")).toBe(mark);
    });
    expect(view.find("img")).toBeNull();
  });
});
