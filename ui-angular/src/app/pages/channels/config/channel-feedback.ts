import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import type { ChannelsProps } from "../state/channel-props";
import { channelConfigFieldLabel, isSavingChannelConfig } from "./channel-config";

/** What became of a save, above the buttons of the dialog. */
@Component({
  selector: "app-channel-feedback",
  imports: [Button, InlineAlert, TranslatePipe],
  template: `
    @if (feedback() || blocksSetup()) {
      <div class="channels-detail__feedback" role="alert">
        @if (conflict(); as fields) {
          <app-inline-alert tone="danger" role="none">
            {{ "channels.config.conflict" | t: { fields } }}
            <button
              data-alert-action
              appButton
              type="button"
              kind="tertiary"
              [disabled]="busy()"
              (click)="view().onConfigConflict(channelId(), 'latest')"
            >
              {{ "common.reload" | t }}
            </button>
            <button
              data-alert-action
              appButton
              type="button"
              kind="tertiary"
              [disabled]="busy() || !view().channels.connected"
              (click)="view().onConfigConflict(channelId(), 'keep')"
            >
              {{ "agents.files.overwrite" | t }}
            </button>
          </app-inline-alert>
        }
        @if (message(); as message) {
          <app-inline-alert role="none" [tone]="message.tone">{{ message.text }}</app-inline-alert>
        }
        @if (blocksSetup()) {
          <app-inline-alert tone="warning" role="none">{{
            "channels.hub.saveBeforeSetup" | t
          }}</app-inline-alert>
        }
      </div>
    }
  `,
  host: { "[style.display]": "'contents'" },
  styles: `
    .channels-detail__feedback {
      display: grid;
      flex: none;
      gap: var(--space-2);
      max-height: 30dvh;
      padding: var(--space-2) var(--overlay-modal-padding) 0;
      overflow-y: auto;
      overflow-wrap: anywhere;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChannelFeedback {
  readonly channelId = input.required<string>();
  readonly view = input.required<ChannelsProps>();

  protected readonly busy = computed(() => isSavingChannelConfig(this.channelId(), this.view()));
  protected readonly blocksSetup = computed(() => {
    const { config, configEdits, wizardHost } = this.view();
    return (
      wizardHost.blockedByDirtyConfig() &&
      (config.configFormDirty || Object.keys(configEdits).length > 0)
    );
  });
  protected readonly feedback = computed(() => {
    const feedback = this.view().saveFeedback;
    return feedback?.channelId === this.channelId() ? feedback : null;
  });
  /** The names of the fields that were changed elsewhere. */
  protected readonly conflict = computed(() => {
    const feedback = this.feedback();
    return feedback?.kind === "conflict"
      ? feedback.paths.map((path) => channelConfigFieldLabel(this.view(), path)).join(", ")
      : null;
  });
  protected readonly message = computed(() => {
    const feedback = this.feedback();
    switch (feedback?.kind) {
      case "error":
        return { tone: "danger" as const, text: feedback.message };
      case "notSaved":
        return { tone: "danger" as const, text: t("channels.config.saveNotSaved") };
      case "interrupted":
        return { tone: "info" as const, text: t("channels.config.saveInterrupted") };
      default:
        return null;
    }
  });
}
