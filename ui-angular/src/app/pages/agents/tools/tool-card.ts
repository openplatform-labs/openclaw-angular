import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from "@angular/core";
import chevronRight from "@carbon/icons/es/chevron--right/16.js";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { resolveScrollBehavior } from "@ui/lib/scroll-behavior.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SettingsValue } from "../../../shared/settings-kit/settings-status";
import { Switch } from "../../../shared/ui/switch";
import type { AgentToolAccessView } from "./tool-access-view";
import { AgentFacts } from "./agent-facts";
import { AgentToolPolicy, type AgentToolEntry } from "./tool-policy";

registerEnglishCatalog(registerSettingsEnglish);

/** One tool of the catalog: a switch, and on demand the reasons for its state. */
@Component({
  selector: "details[appAgentToolCard]",
  imports: [AgentFacts, AgentToolPolicy, IconDirective, SettingsValue, Switch, TranslatePipe],
  template: `
    @let tool = this.tool();
    <summary #summary class="agent-tool-summary" [id]="tool.settingId">
      <svg [appIcon]="chevron" class="agent-tools-chevron"></svg>
      <div class="agent-tool-summary__main">
        <span class="agent-tool-title mono" translate="no">{{ tool.label }}</span>
        <div class="agent-tool-sub" [title]="tool.description">{{ tool.description }}</div>
        @if (tool.globalStatus; as status) {
          <app-settings-value class="global" [value]="status" />
        }
      </div>
      @if (tool.toggle; as toggle) {
        <span
          class="agent-tool-toggle"
          (click)="keepClosed($event)"
          (keydown)="$event.stopPropagation()"
        >
          <app-switch
            [label]="toggle.label"
            [checked]="tool.allowed"
            [disabled]="toggle.disabled && !access().saving()"
            [saving]="access().saving()"
            [accept]="change"
          />
        </span>
      }
    </summary>
    <div class="agent-tool-details">
      <dl appAgentFacts>
        @if (!tool.globalStatus) {
          <dt>{{ "agentTools.access" | t }}</dt>
          <dd>{{ tool.access }}</dd>
        }
        <dt>{{ "agentTools.source" | t }}</dt>
        <dd>{{ tool.source }}</dd>
        @if (tool.defaultProfiles.length > 0) {
          <dt>{{ "agentTools.defaultPresets" | t }}</dt>
          <dd class="agent-tool-badges">
            @for (profile of tool.defaultProfiles; track profile) {
              <app-settings-value [value]="profile" />
            }
          </dd>
        }
        <dt>{{ "agentTools.previewTitle" | t }}</dt>
        <dd>{{ tool.availability }}</dd>
      </dl>
      @if (tool.policy; as policy) {
        <app-agent-tool-policy [policy]="policy" />
      }
      <a class="agent-tool-jump" [href]="'#' + tool.anchorId">{{ "agentTools.linkTool" | t }}</a>
    </div>
  `,
  host: {
    class: "agent-tool-card",
    "[id]": "tool().anchorId",
    "[open]": "open()",
    "(toggle)": "open.set(host.open)",
  },
  styleUrl: "./tool-card.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentToolCard {
  readonly access = input.required<AgentToolAccessView>();
  readonly tool = input.required<AgentToolEntry>();
  readonly open = signal(false);

  protected readonly host = inject<ElementRef<HTMLDetailsElement>>(ElementRef).nativeElement;
  protected readonly chevron = chevronRight;
  private readonly summary = viewChild.required<ElementRef<HTMLElement>>("summary");

  /** The switch follows the config: a wildcard rule can keep a tool as it is. */
  protected readonly change = (enabled: boolean): boolean => {
    this.access().toggle(this.tool().id, enabled);
    return false;
  };

  /**
   * A click on the switch must not open the tool. That also holds back the label which the switch is
   * drawn in, so its click goes on to the button here.
   */
  protected keepClosed(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    const [origin] = event.composedPath();
    if (origin instanceof Element) {
      origin.closest("label")?.control?.click();
    }
  }

  /** Opens the tool, brings it into view and puts the focus on it. */
  reveal(): void {
    this.open.set(true);
    this.host.open = true;
    this.host.scrollIntoView?.({ block: "center", behavior: resolveScrollBehavior() });
    this.summary().nativeElement.focus({ preventScroll: true });
  }
}
