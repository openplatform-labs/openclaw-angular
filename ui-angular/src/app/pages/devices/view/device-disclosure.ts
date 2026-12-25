import { NgTemplateOutlet } from "@angular/common";
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChild,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  TemplateRef,
  ViewEncapsulation,
} from "@angular/core";
import chevronDown from "@carbon/icons/es/chevron--down/16.js";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import type { SettingIdentifier } from "../../../shared/settings-kit/row-inputs";

/** Short facts in one line, with a dot between them. */
@Component({
  selector: "app-device-meta",
  template: `
    @for (part of parts(); track $index) {
      <span class="device-entry__part">{{ part }}</span>&ngsp;
    }
  `,
  styleUrl: "./styles/entries.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "device-entry__meta" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeviceMeta {
  readonly parts = input.required<readonly string[]>();
}

/**
 * A row that opens to show more. A native `<details>`: links to a setting open it, and rows can be
 * nested. Its body is drawn when it is opened for the first time and stays after that.
 *
 *     <details appDeviceDisclosure setting="devices.gateway" [name]="name" [meta]="meta">
 *       <app-settings-status data-device-status kind="ok" [label]="…" />
 *       <ng-template #body>…</ng-template>
 *     </details>
 */
@Component({
  selector: "details[appDeviceDisclosure]",
  imports: [DeviceMeta, IconDirective, NgTemplateOutlet],
  template: `
    <summary class="settings-row settings-row--nav device-entry__summary" [attr.id]="setting()">
      <span class="settings-row__text">
        <span class="settings-row__title">{{ name() }}</span>
        <span class="device-entry__line">
          <app-device-meta class="settings-row__desc" [parts]="meta()" />
          <ng-content select="[data-device-alerts]" />
        </span>
      </span>
      <span class="settings-row__control">
        <ng-content select="[data-device-status]" />
        <span class="settings-row__chevron"><svg [appIcon]="chevron"></svg></span>
      </span>
    </summary>
    @if (drawn()) {
      <div class="device-entry__body"><ng-container [ngTemplateOutlet]="body()" /></div>
    }
  `,
  styleUrls: ["../../../shared/settings-kit/styles/row.css", "./styles/entries.css"],
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "device-entry",
    "[attr.data-device-id]": "deviceId()",
    "(toggle)": "follow()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeviceDisclosure {
  readonly setting = input.required<SettingIdentifier>();
  readonly name = input.required<string>();
  readonly meta = input<readonly string[]>([]);
  readonly deviceId = input<string>();
  /** The address names something in the body, which therefore has to be there. */
  readonly revealed = input(false, { transform: flag });

  protected readonly body = contentChild.required<TemplateRef<unknown>>("body");
  protected readonly chevron = chevronDown;
  private readonly opened = signal(false);
  protected readonly drawn = computed(() => this.opened() || this.revealed());
  private readonly host = inject<ElementRef<HTMLDetailsElement>>(ElementRef).nativeElement;

  constructor() {
    // The toggle event comes a task later. A link to a setting in the body cannot wait for it.
    const observer = new MutationObserver(() => this.follow());
    afterNextRender(() =>
      observer.observe(this.host, { attributes: true, attributeFilter: ["open"] }),
    );
    inject(DestroyRef).onDestroy(() => observer.disconnect());
  }

  protected follow(): void {
    if (this.host.open) {
      this.opened.set(true);
    }
  }
}
