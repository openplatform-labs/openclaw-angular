import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  type Type,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import { beginNativeWindowDrag } from "@ui/app/native-window-drag.ts";
import { askBrandLabel } from "@ui/components/theme-brand-label.ts";
import { resolveAgentIdentity } from "@ui/lib/agents/display.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { projectAgentRowContext } from "@ui/lib/reactive/agent-row-context.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { OpenclawMascot } from "../../shared/brand/openclaw-mascot";
import { createMediaQuery } from "../../shared/content/platform";
import { AgentIdentityAvatar } from "../../shared/identity/agent-identity-avatar";
import { DockResizer } from "../../shared/panel/dock";
import { IconButton } from "../../shared/ui/icon-button";
import { iconFor } from "../../shared/ui/icons";
import { LazyViewError } from "../../shared/ui/lazy-view-error";
import { LazyPart } from "../../shell/outlet/lazy-part";
import {
  type AssistantPanelElement,
  type AssistantPanelInputs,
  connectAssistantPanel,
} from "./assistant-panel";
import { AssistantPanelLoading } from "./assistant-panel-loading";
import type { AssistantPanelContentInputs } from "./content-inputs";

/** The inputs of AssistantPanelHost, for the code that loads it. */
export type AssistantPanelComponentInputs = {
  readonly inputs: AssistantPanelInputs;
  readonly mounted?: (element: AssistantPanelElement) => () => void;
};

const ICONS = {
  bottom: iconFor("panelBottomOpen"),
  collapse: iconFor("panelBottomClose"),
  right: iconFor("panelRightOpen"),
};

/**
 * The panel beside every page with Home, the custodian or one session that a plugin opened:
 *
 *     <openclaw-assistant-panel [inputs]="inputs" [mounted]="mounted" />
 *
 * `app-shell-assistant` loads and draws it. The conversations are large, so their code loads when
 * the panel first opens. Port of ui/src/components/assistant-panel-{solid,view}.tsx.
 */
@Component({
  selector: "openclaw-assistant-panel",
  imports: [
    AgentIdentityAvatar,
    AssistantPanelLoading,
    DockResizer,
    IconButton,
    LazyViewError,
    NgComponentOutlet,
    OpenclawMascot,
    TranslatePipe,
  ],
  templateUrl: "./assistant-panel-host.html",
  styleUrls: [
    "../../chat/side-panel/region/styles/rail-header.css",
    "./styles/assistant-panel.css",
    "./styles/assistant-panel-home.css",
    "./styles/assistant-panel-loading.css",
  ],
  // The look of Home also changes the transcript in it.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssistantPanelHost {
  readonly inputs = input<AssistantPanelInputs>({});
  readonly mounted = input<AssistantPanelComponentInputs["mounted"]>();

  private readonly application = inject(APPLICATION_CONTEXT, { optional: true }) ?? undefined;
  private readonly panel = connectAssistantPanel({
    element: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    inputs: () => this.inputs(),
    context: this.application,
    mounted: (element) => this.mounted()?.(element),
  });
  private readonly state = this.panel.state;
  protected readonly dock = this.panel.dock;
  protected readonly phone = createMediaQuery("(max-width: 640px)");
  protected readonly closeIcon = iconFor("x");
  protected readonly drag = beginNativeWindowDrag;

  protected readonly contentPart = new LazyPart<Type<unknown>>({
    load: async () => (await import("./assistant-panel-content")).AssistantPanelContent,
  });

  protected readonly shown = computed(() => {
    const state = this.state();
    const destination = state.destination();
    const visible = state.available() && state.dockLayout.open;
    const session = typeof destination === "string" ? undefined : destination.params;
    const home = visible && destination === "home" ? state.homePage() : undefined;
    return {
      visible,
      kind: typeof destination === "string" ? destination : ("session" as const),
      session,
      homeHref: home?.href ?? null,
      homeAgentId: home?.agentId,
      waitingForHome: destination === "home" && !state.homeStarted(),
      thinking: destination === "custodian" && state.props.store?.sending === true,
      tabs: [
        { destination: "home" as const, label: t("assistantPanel.home") },
        { destination: "custodian" as const, label: askBrandLabel(t) },
      ].filter((tab) => state.availableFor(tab.destination)),
    };
  });

  private readonly agents = computed(() =>
    projectAgentRowContext(this.panel.element.context ?? this.application),
  );
  protected readonly homeAgent = computed(() => {
    const id = this.shown().homeAgentId;
    const context = this.agents().read();
    return id !== undefined && context ? resolveAgentIdentity(context, id) : undefined;
  });
  protected readonly homeName = computed(() => this.homeAgent()?.name ?? t("assistantPanel.home"));

  /** On a phone the bottom dock and the whole window are two sizes of one sheet. */
  protected readonly placementAction = computed(() => {
    const phone = this.phone();
    if (this.dock().placement === "bottom") {
      return {
        icon: phone ? ICONS.collapse : ICONS.right,
        label: t(phone ? "assistantPanel.expand" : "assistantPanel.dockRight"),
      };
    }
    return {
      icon: ICONS.bottom,
      label: t(phone ? "assistantPanel.collapse" : "assistantPanel.dockBottom"),
    };
  });

  protected readonly contentInputs = computed((): AssistantPanelContentInputs => {
    const state = this.state();
    const { visible, waitingForHome, kind, session } = this.shown();
    const { sessionKey, agentId } = session ?? state.homeTarget();
    const { pageRouteId, pageSessionKey, pageAgentId, store } = state.props;
    return {
      active: visible && !waitingForHome,
      destination: kind,
      sessionKey,
      agentId,
      sessionContext: session?.context,
      context: state.context(),
      pageRouteId,
      pageSessionKey,
      pageAgentId,
      store,
      onStore: this.acceptStore,
      onClose: this.closePanel,
    };
  });
  private readonly acceptStore: AssistantPanelContentInputs["onStore"] = (store) =>
    this.state().acceptStore(store);
  private readonly closePanel = () => this.close();

  constructor() {
    effect(() => {
      const wanted = this.state().shouldLoadContent();
      untracked(() => {
        if (wanted) {
          this.contentPart.open();
        } else if (this.contentPart.state().status === "error") {
          // The next opening tries again.
          this.contentPart.close();
        }
      });
    });
  }

  protected claimInput(): void {
    this.state().claimInput("dock");
  }

  protected open(destination: "home" | "custodian"): void {
    this.state().openDestination(destination);
  }

  protected openHomePage(event: MouseEvent): void {
    handleNavigationClick(event, () => this.state().openHomePage());
  }

  protected changePlacement(): void {
    const { dockLayout } = this.state();
    dockLayout.setDock(this.dock().placement === "bottom" ? "right" : "bottom");
  }

  protected close(): void {
    this.state().setOpen(false);
  }
}
