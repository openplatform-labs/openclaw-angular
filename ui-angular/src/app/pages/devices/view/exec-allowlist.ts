import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  inject,
  Injector,
  input,
  viewChildren,
  ViewEncapsulation,
} from "@angular/core";
import close from "@carbon/icons/es/close/16.js";
import { registerDevicesEnglish } from "@ui/i18n/locales/en-devices.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { IconButton } from "../../../shared/ui/icon-button";
import { DevicesPageStore } from "../state/devices-page.store";
import type { AgentPolicyRow, AllowlistRow } from "../state/exec-approval-rows";
import { DeviceMeta } from "./device-disclosure";

registerEnglishCatalog(registerDevicesEnglish);

/** The commands that an agent may run without asking. */
@Component({
  selector: "app-exec-allowlist",
  imports: [CdsButton, DeviceMeta, IconButton, TranslatePipe],
  template: `
    <div class="settings-row__text">
      <span class="settings-row__title" [id]="id() + '-title'">{{
        "devices.execApprovals.allowlist" | t
      }}</span>
      <span class="settings-row__desc">{{ "devices.execApprovals.allowlistHint" | t }}</span>
    </div>
    @for (entry of allowlist().entries; track $index) {
      <div class="device-allowlist__entry">
        <div class="device-allowlist__line">
          <textarea
            #pattern
            class="settings-input device-allowlist__input"
            rows="1"
            spellcheck="false"
            autocapitalize="off"
            [attr.aria-label]="'devices.execApprovals.pattern' | t"
            [placeholder]="'devices.execApprovals.newPattern' | t"
            [value]="entry.pattern"
            [disabled]="disabled()"
            (keydown.enter)="$event.preventDefault()"
            (input)="edit(entry, pattern)"
          ></textarea>
          <button
            appIconButton
            [icon]="close"
            [label]="'devices.execApprovals.remove' | t"
            [tooltip]="false"
            [disabled]="disabled()"
            (click)="store.removeExecApprovalsValue([...entry.removePath])"
          ></button>
        </div>
        <app-device-meta class="settings-row__desc" [parts]="entry.meta" />
      </div>
    }
    <div>
      <cds-button
        size="sm"
        kind="tertiary"
        data-policy-action="add-pattern"
        [disabled]="disabled()"
        (click)="add()"
        >{{ "devices.execApprovals.addPattern" | t }}</cds-button
      >
    </div>
  `,
  styleUrls: [
    "../../../shared/settings-kit/styles/row.css",
    "../../../shared/config-form/styles/field.css",
    "./styles/policy.css",
  ],
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "device-allowlist",
    "[class.device-allowlist--inactive]": "allowlist().inactive",
    "[id]": "id()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExecAllowlist {
  readonly agentId = input.required<string>();
  readonly allowlist = input.required<AgentPolicyRow["allowlist"]>();
  readonly disabled = input.required<boolean>();

  protected readonly store = inject(DevicesPageStore);
  protected readonly close = close;
  protected readonly id = computed(() => `devices.execApprovals.allowlist.${this.agentId()}`);
  private readonly injector = inject(Injector);
  private readonly fields = viewChildren<ElementRef<HTMLTextAreaElement>>("pattern");

  /** A pattern is one line. The field only grows because a long one wraps. */
  protected edit(entry: AllowlistRow, field: HTMLTextAreaElement): void {
    const pattern = field.value.replace(/[\r\n]+/gu, "");
    if (pattern !== field.value) {
      field.value = pattern;
    }
    this.store.patchExecApprovals([...entry.path], pattern);
  }

  protected add(): void {
    const { path, stored } = this.allowlist();
    this.store.patchExecApprovals([...path], [...stored, { pattern: "" }]);
    afterNextRender(() => this.fields().at(-1)?.nativeElement.focus(), {
      injector: this.injector,
    });
  }
}
