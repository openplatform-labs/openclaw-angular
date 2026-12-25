import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { readStringField } from "@openclaw/normalization-core/record-coerce";
import { formatUiError } from "@ui/lib/format-error.ts";
import { formatRelativeTimestamp } from "@ui/lib/format.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsDisclosure } from "../../../shared/settings-kit/settings-disclosure";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import {
  booleanChannelFact,
  type ChannelStatusKind,
  resolveChannelDisplayState,
} from "../state/channel-display";
import type { ChannelsProps } from "../state/channel-props";
import {
  type ChannelDetailPresentation,
  channelDetailPresentations,
} from "../state/detail-presentation";
import { channelIssues, channelLastError, failedProbeDetail } from "./detail-data";

export type ChannelFact = {
  readonly label: string;
  readonly value: string;
  /** Shows the value as a state. */
  readonly kind?: ChannelStatusKind;
};

/** Names with their values below each other. */
@Component({
  selector: "app-channel-facts",
  imports: [SettingsStatus],
  template: `
    <dl class="settings-kv">
      @for (fact of facts(); track fact.label) {
        <dt>{{ fact.label }}</dt>
        <dd>
          @if (fact.kind; as kind) {
            <app-settings-status [kind]="kind" [label]="fact.value" />
          } @else {
            {{ fact.value }}
          }
        </dd>
      }
    </dl>
  `,
  styles: `
    :host {
      display: block;
    }

    dl {
      display: grid;
      grid-template-columns: minmax(120px, max-content) minmax(0, 1fr);
      gap: var(--space-1) var(--space-5);
      margin: 0;
      padding: var(--space-2) 0;
      font-size: var(--control-ui-text-sm);
    }

    dt {
      color: var(--muted);
      overflow-wrap: anywhere;
    }

    dd {
      margin: 0;
      color: var(--text);
      overflow-wrap: anywhere;
    }

    @media (max-width: 640px) {
      dl {
        grid-template-columns: minmax(0, 1fr);
      }

      dd + dt {
        margin-top: var(--space-3);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChannelFacts {
  readonly facts = input.required<readonly ChannelFact[]>();
}

/** What a channel reports about itself, behind "Details". */
@Component({
  selector: "app-channel-detail-facts",
  imports: [ChannelFacts, SettingsDisclosure, TranslatePipe],
  template: `
    @if (facts().length > 0) {
      <app-settings-disclosure info [label]="'channels.hub.details' | t">
        <app-channel-facts [facts]="facts()" />
      </app-settings-disclosure>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChannelDetailFacts {
  readonly channelId = input.required<string>();
  readonly view = input.required<ChannelsProps>();

  protected readonly facts = computed((): ChannelFact[] => {
    const id = this.channelId();
    const view = this.view();
    const { connected, status } = resolveChannelDisplayState(id, view);
    const presentation = channelDetailPresentations.get(id);
    const time = (field: string) => {
      const value = status?.[field];
      return typeof value === "number" && value > 0 ? formatRelativeTimestamp(value) : undefined;
    };
    const hasIssue = channelIssues(id, view).length > 0;
    const lastError = channelLastError(id, view);
    const rows = [
      ...(presentation?.extraFacts ?? []).map((fact) => extraFact(fact, status)),
      { label: t("common.lastStart"), value: time("lastStartAt") },
      { label: t("common.lastProbe"), value: time("lastProbeAt") },
      {
        label: t("common.probeFailed"),
        // Otherwise the problem at the top of the dialog says it.
        value: hasIssue || lastError ? (failedProbeDetail(id, view) ?? undefined) : undefined,
      },
      {
        label: t("channels.lastError"),
        value: hasIssue && lastError ? formatUiError(lastError) : undefined,
      },
    ];
    return [
      ...(connected !== null && !presentation ? [booleanChannelFact("connected", connected)] : []),
      ...rows.flatMap(({ label, value }) => (value ? [{ label, value }] : [])),
    ];
  });
}

function extraFact(
  fact: NonNullable<ChannelDetailPresentation["extraFacts"]>[number],
  status: Record<string, unknown> | undefined,
): { label: string; value: string | undefined } {
  const text = (field: string) => readStringField(status, field);
  switch (fact) {
    case "credential":
      return { label: t("common.credential"), value: text("credentialSource") };
    case "audience":
      return {
        label: t("common.audience"),
        value:
          text("audienceType") &&
          [text("audienceType"), text("audience")].filter(Boolean).join(" · "),
      };
    case "baseUrl":
      return { label: t("common.baseUrl"), value: text("baseUrl") };
    case "mode":
      return { label: t("common.mode"), value: text("mode") };
  }
}
