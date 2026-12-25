import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { normalizeAgentTargetLabel } from "@ui/lib/agents/display.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { normalizeAgentId } from "@ui/lib/sessions/session-key.ts";
import type { AgentSelectOptions } from "@ui/pages/new-session/target-controls.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { AgentSelect } from "../../../shared/identity/agent-select";

registerEnglishCatalog(registerNewSessionSetupEnglish);

/** Whom the session is with. The options come from the draft or from a dialog like it. */
@Component({
  selector: "app-new-session-agent-select",
  imports: [AgentSelect, TranslatePipe],
  template: `
    <openclaw-agent-select
      [variant]="params().variant ?? 'compact'"
      [options]="options()"
      [identities]="identities()"
      [value]="value()"
      [label]="'newSession.agent' | t"
      [menuLabel]="'newSession.agents' | t"
      [disabled]="params().disabled"
      (valueChange)="params().onSelect($event)"
      (shownAgents)="show($event)"
    />
  `,
  styleUrl: "./styles/trigger.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "new-session-page__select new-session-page__select--agent" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewSessionAgentSelect {
  readonly params = input.required<AgentSelectOptions>();
  /** The select itself, to open it and to move the focus to it. */
  readonly select = viewChild.required(AgentSelect);
  readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  private shown: readonly string[] = [];
  protected readonly value = computed(() => normalizeAgentId(this.params().agentId));
  protected readonly options = computed(() => {
    const { agentIdentity, agents } = this.params();
    return agents.map((agent) => ({
      value: normalizeAgentId(agent.id),
      label: normalizeAgentTargetLabel(agent, agentIdentity?.get(agent.id)),
      agent,
    }));
  });
  protected readonly identities = computed(() => {
    const { agentIdentity, agents } = this.params();
    return Object.fromEntries(
      agents.flatMap((agent) => {
        const identity = agentIdentity?.get(agent.id);
        return identity ? [[agent.id, identity]] : [];
      }),
    );
  });
  private readonly targetsRef = computed(() => this.params().identityTargetsRef);

  constructor() {
    effect(() => {
      const register = this.targetsRef();
      untracked(() => register(() => this.shown));
    });
  }

  protected show(agents: readonly string[]): void {
    this.shown = agents;
    this.params().onIdentityTargetsChange();
  }
}
