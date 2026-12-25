import { Component, signal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  overlaySettled,
  prepareJsdomForPopovers,
} from "../../../shared/floating/testing/popover-dom";
import type { ManualProvider } from "../state/manual-provider";
import type { ModelSetupModel } from "../state/model-setup-owner";
import { props } from "../testing/view-support";
import { ProviderPicker } from "./provider-picker";

prepareJsdomForPopovers();

const providers: ManualProvider[] = Array.from({ length: 30 }, (_, index) => ({
  id: index === 28 ? "selected" : index === 29 ? "last" : `option-${index}`,
  label: `${String(index).padStart(2, "0")} option`,
}));

@Component({
  imports: [ProviderPicker],
  template: `
    <app-provider-picker
      [view]="view()"
      [providers]="providers()"
      [provider]="provider()"
      [disabled]="disabled()"
      [nextField]="next"
    />
    <input id="next" />
  `,
})
class Host {
  readonly choose = vi.fn();
  readonly view = signal<ModelSetupModel>(props({ onManualProviderChange: this.choose }));
  readonly providers = signal(providers);
  readonly provider = signal<ManualProvider | undefined>(providers[28]);
  readonly disabled = signal(false);
  readonly next = () => document.querySelector<HTMLElement>("#next") ?? undefined;
}

describe("ProviderPicker", () => {
  let fixture: ComponentFixture<Host>;
  const trigger = () =>
    document.querySelector<HTMLButtonElement>(".model-setup-provider-select__trigger")!;
  const rows = () => [...document.querySelectorAll<HTMLElement>("[data-manual-provider]")];
  const key = (name: string, init: KeyboardEventInit = {}) =>
    document.activeElement!.dispatchEvent(
      new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...init }),
    );
  const open = async () => {
    trigger().focus();
    trigger().click();
    await fixture.whenStable();
    await overlaySettled();
  };

  beforeEach(async () => {
    fixture = TestBed.createComponent(Host);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.autoDetectChanges();
    await fixture.whenStable();
  });
  afterEach(() => {
    fixture.destroy();
    document.body.replaceChildren();
  });

  it("opens on the chosen provider and goes on from there", async () => {
    await open();
    expect(rows()).toHaveLength(30);
    expect(document.activeElement).toBe(rows()[28]);
    expect(rows()[28]!.getAttribute("aria-checked")).toBe("true");
    expect(document.querySelectorAll("[data-selected]")).toHaveLength(1);
    key("End");
    expect(document.activeElement).toBe(rows()[29]);
    rows()[29]!.click();
    expect(fixture.componentInstance.choose).toHaveBeenCalledExactlyOnceWith("last");
  });

  it("keeps the key when the same provider is chosen again", async () => {
    await open();
    rows()[28]!.click();
    expect(fixture.componentInstance.choose).not.toHaveBeenCalled();
  });

  it("goes on to the key with Tab", async () => {
    await open();
    key("Tab");
    await overlaySettled();
    expect(document.activeElement?.id).toBe("next");
  });

  it("names the provider, its access method and what it is for", async () => {
    const google: ManualProvider = {
      id: "gemini-api-key",
      brandId: "google",
      label: "AI Studio API key",
      groupLabel: "Google",
      hint: "From aistudio.google.com",
    };
    const host = fixture.componentInstance;
    host.providers.set([google]);
    host.provider.set(undefined);
    await fixture.whenStable();
    expect(trigger().getAttribute("aria-label")).toBe(
      "Provider and access method: Select a provider",
    );
    await open();
    const parts = [...rows()[0]!.querySelectorAll("strong, small, span")]
      .filter((part) => !part.childElementCount && part.textContent.trim())
      .map((part) => part.textContent.trim());
    expect(parts).toEqual(["Google", "AI Studio API key", "From aistudio.google.com"]);
    host.provider.set(google);
    await fixture.whenStable();
    expect(trigger().getAttribute("aria-label")).toBe(
      "Provider and access method: Google, AI Studio API key",
    );
  });

  it("cannot be opened while something runs or without a provider", async () => {
    const host = fixture.componentInstance;
    host.disabled.set(true);
    await fixture.whenStable();
    expect(trigger().disabled).toBe(true);
    host.disabled.set(false);
    host.providers.set([]);
    await fixture.whenStable();
    expect(trigger().disabled).toBe(true);
  });
});
