import { Component, signal, viewChild } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { configSettingId } from "@ui/lib/config-setting-id.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { type ConfigField, ConfigFieldRow } from "./config-field-row";

@Component({
  imports: [ConfigFieldRow],
  template: `
    <app-config-field-row
      [field]="field()"
      [errorId]="errorId()"
      [unsupported]="unsupported()"
      [onOpenRaw]="onOpenRaw()"
    >
      <input />
    </app-config-field-row>
  `,
})
class TestRow {
  readonly field = signal<ConfigField>({ label: "Name", path: ["user", "name"], showLabel: true });
  readonly errorId = signal<string | undefined>(undefined);
  readonly unsupported = signal<string | undefined>(undefined);
  readonly onOpenRaw = signal<(() => void) | undefined>(undefined);
  readonly row = viewChild.required(ConfigFieldRow);
}

describe("a row of the form", () => {
  let host: TestRow;
  let row: HTMLElement;
  beforeEach(() => {
    const fixture = TestBed.createComponent(TestRow);
    TestBed.tick();
    host = fixture.componentInstance;
    row = fixture.nativeElement.querySelector("app-config-field-row");
  });
  const text = (selector: string) =>
    row.querySelector(selector)?.textContent?.replaceAll(/\s+/gu, " ").trim();

  it("is a target of links to its setting", () => {
    expect(row.id).toBe(configSettingId(["user", "name"]));
    host.field.set({ label: "Name", path: ["user", "name"], showLabel: false });
    TestBed.tick();
    expect(row.hasAttribute("id")).toBe(false);
    expect(row.hasAttribute("data-settings-info")).toBe(true);
  });

  it("says that a value is needed, with and without a label", () => {
    host.field.update((field) => ({ ...field, required: true }));
    TestBed.tick();
    expect(text(".settings-row__title")).toBe("Name · Required");
    host.field.update((field) => ({ ...field, showLabel: false }));
    TestBed.tick();
    expect(text(".settings-row__control > .settings-row__desc")).toBe("Required");
  });

  it("keeps a place for the message of the control, wherever that is", () => {
    expect(host.row().errorElement()).toBeUndefined();
    host.errorId.set("message");
    TestBed.tick();
    expect(host.row().errorElement()?.nativeElement.id).toBe("message");
    expect(row.querySelector(".settings-row__text #message")).not.toBeNull();
    host.field.update((field) => ({ ...field, showLabel: false }));
    TestBed.tick();
    expect(row.querySelector(".settings-row__control > #message")).not.toBeNull();
    expect(row.querySelectorAll("[role=alert]")).toHaveLength(1);
  });

  it("leads to the raw editor when there is no control for a setting", () => {
    const open = vi.fn();
    host.unsupported.set("Unsupported schema node. Use Raw mode.");
    host.onOpenRaw.set(open);
    TestBed.tick();
    expect(text(".settings-row__text > .settings-row__desc")).toBe(
      "Unsupported schema node. Use Raw mode.",
    );
    row.querySelector<HTMLElement>(".config-field__raw-link")?.click();
    expect(open).toHaveBeenCalledOnce();
    host.onOpenRaw.set(undefined);
    TestBed.tick();
    expect(row.querySelector(".config-field__raw-link")).toBeNull();
    expect(text(".settings-row__text > .settings-row__desc")).toBe(
      "Edit this setting in the Raw tab of Advanced settings.",
    );
  });
});
