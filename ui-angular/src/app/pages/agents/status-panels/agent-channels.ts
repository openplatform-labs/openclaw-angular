import { ChangeDetectionStrategy, Component, computed } from "@angular/core";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { DocsLink } from "../../../shared/settings-kit/links";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsEmpty, SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { RefreshButton } from "../../../shared/ui/refresh-button";
import { AgentPanel } from "../shell/agent-panel";
import { describeAgentChannels } from "../state/agent-sections";
import { createSettledRead } from "../state/settled-read";
import { AgentContextSection } from "./agent-context";

registerEnglishCatalog(registerSettingsEnglish);

/** Where people can reach the agent. */
@Component({
  selector: "app-agent-channels",
  imports: [
    AgentContextSection,
    DocsLink,
    InlineAlert,
    RefreshButton,
    SettingsEmpty,
    SettingsRow,
    SettingsSection,
    SettingsStatus,
    TranslatePipe,
  ],
  template: `
    <app-agent-context
      [page]="page()"
      [facts]="context()"
      [subtitle]="'agents.context.configurationSubtitle' | t"
    />
    @if (error(); as error) {
      <app-inline-alert tone="danger" class="agent-channel-read-error">{{
        error
      }}</app-inline-alert>
    } @else if (!known()) {
      <app-inline-alert tone="info">{{
        (read().pending ? "common.loading" : "agents.channels.loadHint") | t
      }}</app-inline-alert>
    }
    <app-settings-section
      [heading]="'agents.channels.title' | t"
      [description]="'agents.channels.subtitle' | t"
    >
      <app-refresh-button
        data-section-action
        [label]="'common.refresh' | t"
        [busy]="read().pending"
        (refresh)="page().channels.onRefresh()"
      />
      @for (channel of channels(); track channel.id) {
        <app-settings-row
          info
          stacked="narrow"
          [label]="channel.label"
          [description]="channel.details.join(' · ')"
        >
          @if (channel.needsSetup) {
            <app-docs-link class="settings-row__value" [url]="docs">{{
              "agents.channels.setupGuide" | t
            }}</app-docs-link>
          }
          <app-settings-status [kind]="channel.status.kind" [label]="channel.status.label" />
        </app-settings-row>
      } @empty {
        @if (known()) {
          <app-settings-empty [message]="'agents.channels.empty' | t" />
        }
      }
    </app-settings-section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentChannels extends AgentPanel {
  protected readonly docs = "https://docs.openclaw.ai/channels";

  private readonly state = computed(() => this.page().readChannels(), { equal: () => false });
  protected readonly known = computed(() => this.state().channelsSnapshot !== null);
  protected readonly channels = computed(() =>
    describeAgentChannels(this.state().channelsSnapshot, this.configForm()),
  );
  protected readonly read = createSettledRead(() => this.state().channelsRead?.completion);
  /** The last failure stays until a newer read has answered. */
  protected readonly error = computed(() => {
    const { pending, value, error } = this.read();
    if (error !== undefined) {
      return formatUiError(error);
    }
    return pending || !this.state().channelsRead ? this.state().channelsError : (value ?? null);
  });
}
