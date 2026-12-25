import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  viewChildren,
} from "@angular/core";
import chevronRight from "@carbon/icons/es/chevron--right/16.js";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SettingsValue } from "../../../shared/settings-kit/settings-status";
import type { AgentToolAccess } from "../state/tool-access";
import type { AgentToolAccessView } from "./tool-access-view";
import { AgentToolCard } from "./tool-card";

registerEnglishCatalog(registerSettingsEnglish);

export type AgentToolSection = ReturnType<AgentToolAccess["sections"]>[number];

/** Tools of the catalog that belong together. They are drawn when the group is opened. */
@Component({
  selector: "details[appAgentToolGroup]",
  imports: [AgentToolCard, IconDirective, SettingsValue, TranslatePipe],
  template: `
    @let section = this.section();
    <summary class="agent-tools-group__summary">
      <svg [appIcon]="chevron" class="agent-tools-chevron"></svg>
      <span class="agent-tools-group__summary-main">
        <span class="agent-tools-group__title">
          {{ section.label }}
          @if (section.plugin; as plugin) {
            <app-settings-value class="plugin" [value]="plugin" />
          }
        </span>
        <span class="agent-tools-group__preview" [attr.aria-label]="'agentTools.toolPreview' | t">
          @for (name of section.preview; track $index) {
            <span class="mono" translate="no" [title]="name">{{ name }}</span>&ngsp;
          }
          @if (section.more > 0) {
            <span>{{ "agentTools.more" | t: { count: "" + section.more } }}</span>
          }
        </span>
      </span>
      <span
        class="agent-tools-group__counts"
        [title]="
          'agentTools.enabledSummary'
            | t: { enabled: '' + section.enabled, total: '' + section.tools.length }
        "
        >{{ section.enabled }}/{{ section.tools.length }}</span
      >
    </summary>
    @if (drawn()) {
      <div class="agent-tools-list">
        @for (tool of section.tools; track tool.id) {
          <details appAgentToolCard [access]="access()" [tool]="tool"></details>
        }
      </div>
    }
  `,
  host: {
    class: "agent-tools-group",
    "[open]": "open()",
    "(toggle)": "follow()",
  },
  styleUrl: "./tool-group.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentToolGroup {
  readonly access = input.required<AgentToolAccessView>();
  readonly section = input.required<AgentToolSection>();
  /** The setting in the address. The page scrolls to it, so it has to be there. */
  readonly targetSetting = input<string | null>(null);

  protected readonly open = signal(false);
  protected readonly drawn = computed(
    () =>
      this.open() ||
      this.section().tools.some(({ settingId }) => settingId === this.targetSetting()),
  );
  protected readonly chevron = chevronRight;

  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLDetailsElement>>(ElementRef).nativeElement;
  private readonly cards = viewChildren(AgentToolCard);

  /** Opens the group and one tool in it. */
  reveal(anchorId: string): void {
    this.open.set(true);
    afterNextRender(
      () =>
        this.cards()
          .find((card) => card.tool().anchorId === anchorId)
          ?.reveal(),
      { injector: this.injector },
    );
  }

  protected follow(): void {
    this.open.set(this.host.open);
    if (!this.host.open) {
      for (const card of this.cards()) {
        card.open.set(false);
      }
    }
  }
}
