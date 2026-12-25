import { Component, signal } from "@angular/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clickOn, type Page, renderPage } from "../floating/testing/fixture";
import { prepareJsdomForPopovers } from "../floating/testing/popover-dom";
import { ChannelPicker, type ChannelPickerOption } from "./channel-picker";

prepareJsdomForPopovers();

@Component({
  imports: [ChannelPicker],
  template: `
    <openclaw-channel-picker
      label="Channel"
      triggerId="channel"
      [options]="options"
      [value]="value()"
      [disabled]="disabled()"
      (valueChange)="changed($event)"
    />
  `,
})
class Host {
  readonly options: ChannelPickerOption[] = [
    { value: "last", label: "Last used", kind: "neutral" },
    { value: "telegram", label: "Telegram" },
    { value: "slack", label: "Slack", disabled: true, disabledReason: "Not connected" },
  ];
  readonly value = signal<string | null>("telegram");
  readonly disabled = signal(false);
  readonly changed = vi.fn<(value: string) => void>((value) => this.value.set(value));
}

let page: Page<Host>;
const trigger = () => page.get("#channel") as HTMLButtonElement;
const row = (value: string) => page.get(`[role="option"][data-value="${value}"]`);

describe("ChannelPicker", () => {
  beforeEach(async () => {
    page = await renderPage(Host);
  });
  afterEach(() => page.fixture.destroy());

  it("shows the picture of a channel, and none for another choice", async () => {
    expect(trigger().querySelector("app-channel-icon")).not.toBeNull();
    clickOn(trigger());
    await page.settle();
    expect(row("telegram").querySelector("app-channel-icon")).not.toBeNull();
    expect(row("last").querySelector("app-channel-icon")).toBeNull();
    row("slack").click();
    expect(page.host.changed).not.toHaveBeenCalled();
    row("last").click();
    await page.settle();
    expect(page.host.changed.mock.calls).toEqual([["last"]]);
    expect(trigger().querySelector("app-channel-icon")).toBeNull();
    expect(trigger().textContent.trim()).toBe("Last used");
  });

  it("keeps a channel that is gone, with a stand-in for its picture", async () => {
    page.host.value.set("retired");
    await page.settle();
    expect(trigger().textContent).toContain("retired");
    expect(trigger().querySelector("app-channel-icon")).not.toBeNull();
  });

  it("can be disabled", async () => {
    page.host.disabled.set(true);
    await page.settle();
    expect(trigger().disabled).toBe(true);
  });
});
