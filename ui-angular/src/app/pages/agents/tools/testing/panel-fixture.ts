import { effect, signal, type Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { onTestFinished } from "vitest";
import type { ApplicationContext } from "@ui/app/context.ts";
import { NavigationService } from "../../../../core/routing/navigation.service";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { APPLICATION_RUNTIME } from "../../../../core/runtime/application-runtime.token";
import { mount } from "../../../../features/github-connections/testing/view-queries";
import type { AgentPanel } from "../../shell/agent-panel";
import { createAgentsPageState, type AgentsPageView } from "../../state/agents-page-state";
import { loadAgentsRouteData } from "../../state/route";
import { createPageFixture, settle, type Handlers } from "../../state/testing/page-fixture";

export { eventually, settle } from "../../state/testing/page-fixture";

const METHODS = [
  "agents.files.list",
  "agents.files.get",
  "agent.identity.get",
  "skills.status",
  "tools.catalog",
  "tools.effective",
  "cron.list",
  "cron.status",
  "cron.run",
  "channels.status",
];

type Adjust = (page: AgentsPageView) => AgentsPageView;

/** Test support only. Draws one panel with the real state of the page around it. */
export async function openPanel(
  component: Type<AgentPanel>,
  options: {
    panel: string;
    hash?: string;
    agentId?: string;
    config?: Record<string, unknown>;
    handlers?: Handlers;
    methods?: readonly string[];
    scopes?: readonly string[];
    /** Replaces parts of what the page gives to the panel. */
    adjust?: Adjust;
  },
) {
  const { agentId = "main", hash = "", panel } = options;
  const location = signal({ pathname: "", search: "", hash });
  let context: ApplicationContext | undefined;
  TestBed.configureTestingModule({
    providers: [
      { provide: NavigationService, useValue: { location } },
      { provide: APPLICATION_CONTEXT, useFactory: () => context },
      { provide: APPLICATION_RUNTIME, useFactory: () => context },
    ],
  });
  const fixture = await createPageFixture({
    ...options,
    path: `/settings/agents/${agentId}/${panel}`,
    methods: options.methods ?? METHODS,
  });
  context = fixture.context;
  onTestFinished(() => fixture.dispose());
  const { value: page } = fixture.open(() => createAgentsPageState(fixture.context));
  const go = async (nextPanel = panel, nextHash = "") => {
    fixture.visit(`/settings/agents/${agentId}/${nextPanel}`);
    const current = { ...fixture.context.router.getState().location!, hash: nextHash };
    location.set(current);
    page.setRouteData(await loadAgentsRouteData(fixture.context, current));
  };
  await go(panel, hash);

  const adjust = signal<Adjust>(options.adjust ?? ((view) => view));
  const inputs = () => {
    const view = adjust()(page.read());
    const agent = view.readData().agentsList?.agents.find(({ id }) => id === view.selectedAgentId);
    if (!agent) {
      throw new Error("The page shows no agent");
    }
    return { page: view, agent };
  };
  const view = mount(component, inputs());
  fixture.open(() =>
    effect(() => {
      const next = inputs();
      view.fixture.componentRef.setInput("page", next.page);
      view.fixture.componentRef.setInput("agent", next.agent);
    }),
  );
  await settle();
  return { ...view, gateway: fixture, page, go, adjust: (next: Adjust) => adjust.set(next) };
}
