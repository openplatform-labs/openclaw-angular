import { computed, Directive, input } from "@angular/core";
import type { AgentsListResult } from "@ui/api/types.ts";
import { buildAgentContext } from "@ui/lib/agents/display.ts";
import { currentConfigObject } from "@ui/lib/config/config-state-model.ts";
import type { AgentsPageView } from "../state/agents-page-state";

export type AgentsPageAgent = AgentsListResult["agents"][number];

const always = { equal: () => false };

/**
 * What the page gives to every panel. A panel is a component that extends this class:
 *
 *     @Component({ selector: "app-agent-skills", ... })
 *     export class AgentSkills extends AgentPanel {
 *       protected readonly skills = createAgentSkillsPanel(() => ({ ...this.page().agentSkills, … }));
 *     }
 *
 * The page puts it into the tab panel `#agent-panel` as soon as its code has arrived, and takes it
 * away when another panel is chosen or the reader loses access to it. The checks of
 * `page().access.settings.panels`, the tabs, the config error above the panel and the message about
 * the list of agents are done there. When only the agent changes, the panel stays and its inputs change.
 * It draws its own sections. They stand directly in the column of the page, which puts the space
 * between them. A read that failed as a whole is shown with `<app-agent-panel-failure>`.
 *
 * `panels.ts` names the file and the class of each panel.
 */
@Directive({ host: { "[style.display]": "'contents'" } })
export abstract class AgentPanel {
  /** Everything the page knows, with its actions. A new object after every publication. */
  readonly page = input.required<AgentsPageView>();
  /** The agent that is open. */
  readonly agent = input.required<AgentsPageAgent>();

  protected readonly data = computed(() => this.page().readData(), always);
  /** The config with the edits that are not saved yet. Null until it was read. */
  protected readonly configForm = computed(() => currentConfigObject(this.page().config), always);
  /** The agent that answers without a choice. Null while the gateway asks for one. */
  protected readonly defaultId = computed(() => {
    const { agentsList } = this.data();
    return agentsList?.selectionRequired ? null : (agentsList?.defaultId ?? null);
  });
  /** Workspace, model, runtime, identity and skills of the agent as texts. */
  protected readonly context = computed(() =>
    buildAgentContext(
      this.agent(),
      this.configForm(),
      this.data().agentFilesList,
      this.defaultId(),
      this.page().agentIdentityById[this.agent().id] ?? null,
    ),
  );
}
