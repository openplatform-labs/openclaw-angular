import {
  ChangeDetectionStrategy,
  Component,
  inject,
  Injector,
  type OnInit,
  runInInjectionContext,
} from "@angular/core";
import { registerRouteSubtitlesEnglish } from "@ui/i18n/locales/en-route-subtitles.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsNavRow } from "../../../shared/settings-kit/settings-nav-row";
import { SettingsGroup } from "../../../shared/settings-kit/settings-section";
import { reportShellLayout } from "../../../shell/frame/page-layout";
import { AgentPanel } from "../shell/agent-panel";
import { createAgentMemory, type AgentMemory as AgentMemoryState } from "../state/memory-panel";
import { injectPageContext } from "../state/page-context";
import { AgentWiki } from "./agent-wiki";

registerRouteSubtitlesEnglish();

/** What the agent remembers: the way to the settings and the import, and its wiki. */
@Component({
  selector: "app-agent-memory",
  imports: [AgentWiki, SettingsGroup, SettingsNavRow, TranslatePipe],
  template: `
    <app-settings-group>
      <button
        appSettingsNavRow
        setting="agentsPage.memorySettings"
        [label]="'tabs.memory' | t"
        [description]="'subtitles.memory' | t"
        (navigate)="page().onOpenMemorySettings()"
      ></button>
      <button
        appSettingsNavRow
        setting="agentsPage.memoryImport"
        [label]="'tabs.memoryImport' | t"
        [description]="'subtitles.memoryImport' | t"
        (navigate)="page().onOpenMemoryImport()"
      ></button>
    </app-settings-group>
    <app-agent-wiki [memory]="memory" />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentMemory extends AgentPanel implements OnInit {
  protected memory!: AgentMemoryState;
  private readonly application = injectPageContext();
  private readonly injector = inject(Injector);

  constructor() {
    super();
    reportShellLayout(() => ({ toolbarHeader: true }));
  }

  /** The target of the page never changes, but only now it is known. */
  ngOnInit(): void {
    this.memory = runInInjectionContext(this.injector, () =>
      createAgentMemory(this.application, this.page().memoryTarget),
    );
  }
}
