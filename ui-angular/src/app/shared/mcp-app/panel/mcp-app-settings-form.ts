import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  Directive,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
} from "@angular/core";
import type { McpAppSettings } from "@openclaw-src/shared/mcp-app-extensions.js";
import { registerMcpAppEnglish } from "@ui/i18n/locales/en-mcp-app.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../carbon/carbon-element";
import { Button } from "../../ui/button";
import { Checkbox } from "../../ui/checkbox";

registerEnglishCatalog(registerMcpAppEnglish);

export type McpAppSettingValues = McpAppSettings["values"];

/**
 * The text of a field. A text that is there already is not written again: the browser checks the
 * lengths only while the person was the last to change the field.
 */
@Directive({ selector: "input[appMcpAppFieldText]" })
export class McpAppFieldText {
  readonly appMcpAppFieldText = input.required<unknown>();

  constructor() {
    const field = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;
    const text = computed(() => String(this.appMcpAppFieldText() ?? ""));
    effect(() => {
      if (field.value !== text()) {
        field.value = text();
      }
    });
  }
}

/**
 * The settings that an app describes. Only what differs from the saved values is sent.
 *
 * The fields are native ones with the look of Carbon: the browser checks the lengths, the range,
 * the step and the pattern of the app, which Carbon's fields do not take.
 */
@Component({
  selector: "app-mcp-app-settings-form",
  imports: [Button, Checkbox, McpAppFieldText, NgTemplateOutlet, TranslatePipe],
  templateUrl: "./mcp-app-settings-form.html",
  styleUrl: "./mcp-app-settings-form.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class McpAppSettingsForm {
  readonly settings = input.required<McpAppSettings>();
  readonly busy = input(false, { transform: flag });
  readonly save = output<McpAppSettingValues>();
  /** The name of the tool behind a button of the app. */
  readonly tool = output<string>();

  protected readonly values = linkedSignal<McpAppSettingValues>(() => ({
    ...this.settings().values,
  }));
  private readonly changes = computed(() => {
    const saved = this.settings().values;
    return Object.fromEntries(
      Object.entries(this.values()).filter(([key, value]) => saved[key] !== value),
    );
  });
  protected readonly hasChanges = computed(() => Object.keys(this.changes()).length > 0);
  protected readonly ungrouped = computed(() => {
    const { layout, schema } = this.settings();
    const grouped = new Set(
      layout?.flatMap(({ items }) =>
        items.flatMap((item) => (item.kind === "property" ? [item.property] : [])),
      ),
    );
    return Object.keys(schema.properties).filter((key) => !grouped.has(key));
  });

  protected isRequired(key: string): boolean {
    return this.settings().schema.required?.includes(key) ?? false;
  }

  protected change(key: string, value: string | number | boolean): void {
    this.values.update((values) => ({ ...values, [key]: value }));
  }

  /** An empty or unfinished number keeps the last value, and the browser marks the field. */
  protected changeNumber(key: string, value: number): void {
    if (Number.isFinite(value)) {
      this.change(key, value);
    }
  }

  protected submit(event: Event, form: HTMLFormElement): void {
    event.preventDefault();
    if (!this.busy() && this.hasChanges() && form.reportValidity()) {
      this.save.emit(this.changes());
    }
  }
}
