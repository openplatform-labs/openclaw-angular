import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { KEYBOARD_SHORTCUT_COMBOS } from "@ui/lib/keyboard-shortcut-contract.ts";
import {
  Kbd,
  KeyboardHintsService,
  type KeyboardShortcutCombo,
  ShortcutHint,
  ShortcutKeys,
  ShortcutText,
} from "./kbd";

@Component({
  imports: [Kbd, ShortcutHint, ShortcutKeys, ShortcutText],
  template: `
    <kbd class="one" [appKbd]="combo()" [applePlatform]="apple()" always></kbd>
    <app-shortcut-keys [combo]="combo()" [applePlatform]="apple()" always />
    <kbd class="word" [appKbd]="'constructor'"></kbd>
    <app-shortcut-text text="{shortcut} first; {shortcut} again" shortcut="/"
      >Tap</app-shortcut-text
    >
    <app-shortcut-hint label="Commands" [combo]="slash" />
  `,
})
class Host {
  readonly combo = signal<KeyboardShortcutCombo>(KEYBOARD_SHORTCUT_COMBOS.browserPanel);
  readonly apple = signal(true);
  readonly slash: KeyboardShortcutCombo = { key: "/", modifiers: [] };
}

function mount(visible = signal(true)) {
  TestBed.configureTestingModule({
    providers: [{ provide: KeyboardHintsService, useValue: { visible } }],
  });
  const fixture = TestBed.createComponent(Host);
  TestBed.tick();
  const host = fixture.nativeElement as HTMLElement;
  return {
    host: fixture.componentInstance,
    find: (selector: string) => host.querySelector<HTMLElement>(selector)!,
    texts: (selector: string) =>
      Array.from(host.querySelectorAll(selector), (node) => node.textContent.trim()),
  };
}

describe("keyboard hints", () => {
  it.each([
    [KEYBOARD_SHORTCUT_COMBOS.browserPanel, true, "⌘⌥⇧U", ["⌘", "⌥", "⇧", "U"], 3],
    [KEYBOARD_SHORTCUT_COMBOS.browserPanel, false, "CtrlAlt⇧U", ["Ctrl", "Alt", "⇧", "U"], 1],
    [KEYBOARD_SHORTCUT_COMBOS.newline, true, "⇧⏎", ["⇧", "⏎"], 2],
  ] as const)("writes a combination for the platform", (combo, apple, text, keys, symbols) => {
    const { host, find, texts } = mount();
    host.combo.set(combo);
    host.apple.set(apple);
    TestBed.tick();
    expect(texts(".one")).toEqual([text]);
    expect(texts("app-shortcut-keys kbd")).toEqual(keys);
    const icons = find(".one").querySelectorAll("svg");
    expect(icons).toHaveLength(symbols);
    for (const icon of icons) expect(icon.getAttribute("aria-hidden")).toBe("true");
  });

  it("hides hints where nobody uses a keyboard, without replacing them", () => {
    const visible = signal(false);
    const { find } = mount(visible);
    const word = find(".word");
    expect(word.hidden).toBe(true);
    expect(find(".one").hidden).toBe(false);
    expect(find("app-shortcut-text").textContent.trim()).toBe("Tap");
    visible.set(true);
    TestBed.tick();
    expect(find(".word")).toBe(word);
    expect(word.hidden).toBe(false);
    expect(word.textContent.trim()).toBe("constructor");
  });

  it("puts the keys into a translated sentence and behind a name", () => {
    const { find, texts } = mount();
    expect(find("app-shortcut-text").textContent.replace(/\s+/gu, " ").trim()).toBe(
      "/ first; / again",
    );
    expect(texts("app-shortcut-text kbd")).toEqual(["/", "/"]);
    expect(texts("app-shortcut-hint")).toEqual(["Commands /"]);
  });
});
