import { computed, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { NewSessionVisibility } from "@ui/pages/new-session/create-params.ts";
import { expect, it, onTestFinished, vi } from "vitest";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import type { VisibilityControl } from "../submission/visibility-control";
import { DraftWelcomeHint, NewSessionIncognitoNotice } from "./incognito-notice";
import { NewSessionVisibilityToggles } from "./visibility-toggles";

prepareJsdomForPopovers();

function control(initial: NewSessionVisibility = "normal") {
  const visibility = signal(initial);
  const disabled = signal(false);
  const noteOpen = signal(false);
  const toggle = (mode: "draft" | "incognito") => ({
    mode,
    active: visibility() === mode,
    disabled: disabled(),
    label: mode === "draft" ? "Draft" : "Incognito",
    description: `About ${mode}`,
    ariaLabel: mode === "draft" ? "Draft: about draft" : "Incognito",
    toggle: () => visibility.update((mode_) => (mode_ === mode ? "normal" : mode)),
  });
  const view: VisibilityControl = {
    visibility,
    toggles: computed(() => [toggle("draft"), toggle("incognito")]),
    noteOpen,
    setNoteOpen: (open) => noteOpen.set(open),
  };
  return { view, visibility, disabled, noteOpen };
}

function render<T extends object>(
  component: new () => T,
  inputs: Record<string, unknown>,
): HTMLElement {
  const fixture = TestBed.createComponent(component);
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  onTestFinished(() => {
    fixture.destroy();
    root.remove();
  });
  TestBed.tick();
  return root;
}

const switches = (root: HTMLElement) => [
  ...root.querySelectorAll<HTMLButtonElement>('[role="switch"]'),
];

it("switches draft and incognito, with the label only while it is on", () => {
  const { view } = control();
  const root = render(NewSessionVisibilityToggles, { control: view });
  const [draft, incognito] = switches(root);
  expect(draft?.getAttribute("aria-label")).toBe("Draft: about draft");
  expect(draft?.hasAttribute("aria-description")).toBe(false);
  expect(incognito?.getAttribute("aria-description")).toBe("About incognito");
  expect(root.textContent).not.toContain("Incognito");
  incognito?.click();
  TestBed.tick();
  expect(switches(root)[1]).toBe(incognito);
  expect(incognito?.getAttribute("aria-checked")).toBe("true");
  expect(incognito?.classList).toContain("new-session-page__incognito-toggle--active");
  expect(root.querySelector(".new-session-page__incognito-toggle-label")?.textContent).toBe(
    "Incognito",
  );
  draft?.click();
  TestBed.tick();
  expect(incognito?.getAttribute("aria-checked")).toBe("false");
  expect(draft?.getAttribute("aria-checked")).toBe("true");
});

it("has the buttons of the phone header, without a label", () => {
  const { view, disabled } = control("incognito");
  const root = render(NewSessionVisibilityToggles, { control: view, inHeader: true });
  const [, incognito] = switches(root);
  expect(incognito?.classList).toContain("mobile-header__control");
  expect(root.querySelector(".new-session-page__incognito-toggle-label")).toBeNull();
  disabled.set(true);
  TestBed.tick();
  expect(switches(root).every((button) => button.disabled)).toBe(true);
});

it("announces incognito only while it is on", () => {
  const root = render(NewSessionIncognitoNotice, { active: false });
  expect(root.getAttribute("role")).toBe("status");
  expect(root.getAttribute("aria-hidden")).toBe("true");
  expect(root.classList).not.toContain("new-session-page__incognito-notice--visible");
});

it("explains incognito on a phone, and closes with a tap on the text", async () => {
  const { view, noteOpen } = control("incognito");
  const root = render(DraftWelcomeHint, { control: view });
  expect(root.classList).toContain("new-session-page__welcome-hint--floating");
  root.querySelector<HTMLButtonElement>(".new-session-page__incognito-status")?.click();
  const note = () => document.getElementById("new-session-incognito-note");
  await vi.waitFor(() => {
    TestBed.tick();
    expect(noteOpen()).toBe(true);
    expect(note()?.matches(":popover-open")).toBe(true);
  });
  note()?.querySelector<HTMLElement>("p")?.click();
  await vi.waitFor(() => {
    TestBed.tick();
    expect(noteOpen()).toBe(false);
    expect(note()?.matches(":popover-open") ?? false).toBe(false);
  });
});
