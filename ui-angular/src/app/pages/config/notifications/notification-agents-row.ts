import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from "@angular/core";
import chevronDown from "@carbon/icons/es/chevron--down/16.js";
import type { WebPushAgentSelection } from "@ui/app/web-push.runtime.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import type { SettingIdentifier } from "../../../shared/settings-kit/row-inputs";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { AgentSelectionDialog } from "./agent-selection-dialog";
import {
  type AgentSelection,
  type NotificationAgentCatalog,
  selectionOf,
  summarizeAgents,
} from "./notification-agents";

registerEnglishCatalog(registerSettingsEnglish);

/** Which agents may notify. Opens a dialog, because there can be many. */
@Component({
  selector: "app-notification-agents-row",
  imports: [AgentSelectionDialog, IconDirective, SettingsRow, Tooltip, TranslatePipe],
  template: `
    <app-settings-row
      [setting]="setting()"
      [label]="'configView.notifications.agents' | t"
      [status]="saving() ? 'saving' : null"
    >
      <button
        type="button"
        class="settings-input notification-agents__trigger"
        aria-haspopup="dialog"
        [disabled]="disabled()"
        [attr.aria-label]="'configView.notifications.chooseAgents' | t"
        [appTooltip]="summary().full"
        (click)="open()"
      >
        <span>{{ summary().compact }}</span>
        <svg [appIcon]="chevronDown"></svg>
      </button>
    </app-settings-row>
    @if (draft(); as initial) {
      <app-notification-agent-dialog
        [initial]="initial"
        [catalog]="catalog()"
        [savedIds]="agentIds()"
        [inherit]="inherit()"
        [disabled]="disabled()"
        [writePending]="writePending()"
        [saving]="saving()"
        (saveSelection)="save($event)"
        (loadAgents)="load()?.()"
        (closed)="draft.set(null)"
      />
    }
  `,
  styleUrls: ["../../../shared/config-form/styles/field.css", "./notification-agents-row.css"],
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotificationAgentsRow {
  readonly setting = input.required<SettingIdentifier>();
  readonly agentIds = input.required<readonly string[] | undefined>();
  /** What a device follows as long as it has no choice of its own. */
  readonly inheritedAgentIds = input<readonly string[]>();
  readonly inherit = input(false);
  readonly disabled = input(false);
  readonly writePending = input(false);
  readonly catalog = input<NotificationAgentCatalog>();
  readonly load = input<() => void>();
  /** Changes with the page and the connection. A choice that is not saved ends with it. */
  readonly scope = input<Promise<void>>();
  readonly submission = input<WebPushAgentSelection>();
  /** Saves the choice. A refusal comes back as a submission that failed. */
  readonly change = input.required<(ids: string[] | undefined) => Promise<void> | void>();

  protected readonly chevronDown = chevronDown;
  protected readonly saving = computed(() => this.submission()?.state === "pending");
  protected readonly summary = computed(() =>
    summarizeAgents(
      this.catalog(),
      this.saving() ? this.submission()?.agentIds : this.agentIds(),
      this.inheritedAgentIds(),
    ),
  );
  protected readonly draft = linkedSignal<Promise<void> | undefined, AgentSelection | null>({
    source: this.scope,
    computation: () => null,
  });

  protected open(): void {
    const submission = this.submission();
    this.draft.set(selectionOf(submission ? submission.agentIds : this.agentIds()));
    this.load()?.();
  }

  protected save(ids: string[] | undefined): void {
    this.draft.set(null);
    void Promise.resolve(this.change()(ids)).catch(() => {});
  }
}
