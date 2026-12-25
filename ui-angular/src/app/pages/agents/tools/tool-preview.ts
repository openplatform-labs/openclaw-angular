import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsEmpty, SettingsSkeleton } from "../../../shared/settings-kit/settings-status";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import type { AgentsPageView } from "../state/agents-page-state";
import type { AgentToolAccessView } from "./tool-access-view";

registerEnglishCatalog(registerSettingsEnglish);

/** The tools that the open session of this agent really has. */
@Component({
  selector: "app-agent-tool-preview",
  imports: [InlineAlert, SettingsEmpty, SettingsSection, SettingsSkeleton, TranslatePipe],
  template: `
    @let preview = access().preview();
    <app-settings-section
      [heading]="'agentTools.previewTitle' | t"
      [description]="'agentTools.previewSubtitle' | t"
    >
      @if (session(); as session) {
        <span data-section-description class="agent-tools-preview-session" [title]="session.name">
          {{ session.label }}
          @if (session.name) {
            <bdi [class.mono]="session.isKey" translate="no">{{ session.name }}</bdi>
          }
        </span>
      }
      <span data-section-action class="status" role="status">{{
        retained() ? preview.status : null
      }}</span>
      @if (preview.notices.length > 0) {
        <div class="agent-tools-notices">
          @for (notice of preview.notices; track $index) {
            <app-inline-alert [tone]="notice.warning ? 'warning' : 'info'">{{
              notice.text
            }}</app-inline-alert>
          }
        </div>
      }
      @if (preview.loading && !retained()) {
        <app-settings-skeleton [rows]="2" [label]="preview.message ?? undefined" />
      } @else if (preview.message) {
        <app-settings-empty [message]="preview.message" />
      } @else {
        <div class="agent-tools-runtime" [attr.aria-busy]="preview.loading">
          @for (tool of preview.tools; track tool.id) {
            @if (linked().has(tool.anchorId)) {
              <a
                class="agent-tools-runtime-chip"
                [href]="'#' + tool.anchorId"
                (click)="follow($event, tool.anchorId)"
              >
                <span class="mono" translate="no">{{ tool.label }}</span>&ngsp;<span
                  class="agent-tools-runtime-chip__meta"
                  >{{ tool.source }}</span
                >
              </a>
            } @else {
              <span class="agent-tools-runtime-chip">
                <span class="mono" translate="no">{{ tool.label }}</span>&ngsp;<span
                  class="agent-tools-runtime-chip__meta"
                  >{{ tool.source }}</span
                >
              </span>
            }
          }
          @if (preview.more > 0) {
            <span class="agent-tools-runtime-chip agent-tools-runtime-chip--more">{{
              "agentTools.morePreview" | t: { count: "" + preview.more }
            }}</span>
          }
        </div>
      }
    </app-settings-section>
  `,
  styleUrl: "./tool-preview.css",
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentToolPreview {
  readonly access = input.required<AgentToolAccessView>();
  readonly tools = input.required<AgentsPageView["tools"]>();
  /** The anchors of the tools that stand in the catalog of the page. */
  readonly linked = input.required<ReadonlySet<string>>();
  readonly jump = output<string>();

  /** A list from before the newest read, or the newest list. */
  protected readonly retained = computed(() => {
    const { effectiveTools, runtimeSessionMatchesSelectedAgent } = this.tools();
    return runtimeSessionMatchesSelectedAgent && effectiveTools.result !== null;
  });
  protected readonly session = computed(() => {
    const { runtimeSessionKey, runtimeSessionMatchesSelectedAgent, runtimeSessionTitle } =
      this.tools();
    if (!runtimeSessionMatchesSelectedAgent) {
      return null;
    }
    const name = runtimeSessionKey && (runtimeSessionTitle || runtimeSessionKey);
    return {
      name,
      isKey: !runtimeSessionTitle,
      label: t(
        !runtimeSessionKey
          ? "agentTools.noSession"
          : runtimeSessionTitle
            ? "agentTools.previewSession"
            : "agentTools.previewSessionKey",
      ),
    };
  });

  protected follow(event: MouseEvent, anchorId: string): void {
    event.preventDefault();
    this.jump.emit(anchorId);
    const url = new URL(window.location.href);
    url.hash = anchorId;
    window.history.replaceState(null, "", url);
  }
}
