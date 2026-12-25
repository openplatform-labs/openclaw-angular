import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ConfigNodeRenderParams } from "@ui/components/config-form.node.shared.ts";
import type { JsonSchema } from "@ui/components/config-form.shared.ts";
import { configSettingId } from "@ui/lib/config-setting-id.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import { ConfigTierGroups } from "./config-tier-groups";

prepareJsdomForCarbon();

const params: ConfigNodeRenderParams = {
  schema: {
    type: "object",
    properties: {
      host: { type: "string", title: "Host" },
      proxy: { type: "string", title: "Proxy" },
    },
  },
  value: {},
  path: ["server"],
  hints: { "server.host": { advanced: false }, "server.proxy": { advanced: true } },
  unsupported: new Set(),
  disabled: false,
  showLabel: false,
  onPatch: () => true,
};

@Component({
  imports: [ConfigTierGroups],
  template: `
    <app-config-tier-groups
      [params]="params"
      [tierParams]="tierParams()"
      [linkedSetting]="linked()"
      [revealAdvanced]="revealed()"
      [hideable]="hideable()"
      [flat]="flat()"
      (revealAdvancedChange)="change($event)"
    >
      <p data-tier-prelude>Status</p>
    </app-config-tier-groups>
  `,
})
class TestGroups {
  readonly params = params;
  readonly tierParams = signal<((tier: JsonSchema) => Partial<ConfigNodeRenderParams>) | undefined>(
    undefined,
  );
  readonly linked = signal<string | null>(null);
  readonly revealed = signal(false);
  readonly hideable = signal(true);
  readonly flat = signal(false);
  readonly change = vi.fn((show: boolean) => this.revealed.set(show));
}

describe("common and advanced settings", () => {
  let host: TestGroups;
  let element: HTMLElement;
  beforeEach(() => {
    const fixture = TestBed.createComponent(TestGroups);
    host = fixture.componentInstance;
    element = document.body.appendChild(fixture.nativeElement);
    TestBed.tick();
  });
  afterEach(() => element.remove());

  const fields = () =>
    Array.from(element.querySelectorAll("input"), (field) => field.getAttribute("aria-label"));
  const details = () => element.querySelector("details");
  const settle = async () => {
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();
  };
  const press = async () => {
    details()?.querySelector("summary")?.click();
    await settle();
  };

  it("renders the advanced settings only while they are open", async () => {
    expect(element.querySelector(".settings-group [data-tier-prelude]")).not.toBeNull();
    expect(fields()).toEqual(["Host"]);
    await press();
    expect(host.change).toHaveBeenLastCalledWith(true);
    expect(fields()).toEqual(["Host", "Proxy"]);
    await press();
    expect(host.change).toHaveBeenLastCalledWith(false);
    expect(fields()).toEqual(["Host"]);
  });

  it("opens for a link without changing the choice of the owner", async () => {
    host.linked.set(configSettingId(["server", "proxy"]) ?? null);
    await settle();
    expect(details()?.open).toBe(true);
    expect(fields()).toEqual(["Host", "Proxy"]);
    await press();
    expect(fields()).toEqual(["Host"]);
    expect(host.change).not.toHaveBeenCalled();
    host.linked.set(configSettingId(["server", "host"]) ?? null);
    await settle();
    expect(fields()).toEqual(["Host"]);
  });

  it("stays open when the owner has nothing to close", async () => {
    host.hideable.set(false);
    host.revealed.set(true);
    await settle();
    // Angular may render before the browser reports that it is open again.
    details()?.addEventListener("toggle", () => TestBed.tick(), { once: true });
    await press();
    await settle();
    expect(details()?.open).toBe(true);
    expect(fields()).toEqual(["Host", "Proxy"]);
    expect(host.change).not.toHaveBeenCalled();
  });

  it("puts everything into one card, and lets one group differ", async () => {
    host.flat.set(true);
    host.tierParams.set((tier) => ({ disabled: "proxy" in (tier.properties ?? {}) }));
    await settle();
    expect(details()).toBeNull();
    expect(
      Array.from(element.querySelectorAll("input"), (field) => [
        field.getAttribute("aria-label"),
        field.disabled,
      ]),
    ).toEqual([
      ["Host", false],
      ["Proxy", true],
    ]);
  });
});
