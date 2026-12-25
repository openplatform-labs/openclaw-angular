import { NgComponentOutlet } from "@angular/common";
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  linkedSignal,
  type Type,
  untracked,
} from "@angular/core";
import {
  CUSTODIAN_PANEL_TOGGLE_EVENT,
  HOME_PANEL_TOGGLE_EVENT,
} from "@ui/components/panel-toggle-contract.ts";
import { I18nService } from "../../core/i18n/i18n.service";
import { LazyElementModal } from "../../shared/dialogs/lazy-element-modal";
import type { LazyElementState } from "../../shared/ui/lazy-view-error";
import { createPanelViews } from "../../shell/frame/panel-views";
import { ShellFrame } from "../../shell/frame/shell-frame";
import { LazyPart } from "../../shell/outlet/lazy-part";
import type { AssistantPanelElement, AssistantPanelInputs } from "./assistant-panel";
import type { AssistantPanelComponentInputs } from "./assistant-panel-host";

const OPENING_EVENTS: readonly string[] = [HOME_PANEL_TOGGLE_EVENT, CUSTODIAN_PANEL_TOGGLE_EVENT];

/**
 * The assistant panel of the shell, on every page:
 *
 *     <app-shell-assistant />
 *
 * A panel that was open before a reload opens again, and plugins may open a session in it at any
 * time, so its frame loads right after the first drawing of the shell. The conversations load when
 * it opens. The frame of the shell keeps an action that comes earlier and repeats it. Import this
 * from here: nothing else of the folder may be part of the shell.
 */
@Component({
  selector: "app-shell-assistant",
  imports: [LazyElementModal, NgComponentOutlet],
  template: `
    @let state = part.state();
    @if (state.status === "ready") {
      <ng-container [ngComponentOutlet]="state.value" [ngComponentOutletInputs]="inputs" />
    } @else {
      <openclaw-lazy-element-modal
        [state]="failure()"
        (retry)="part.retry()"
        (dismiss)="dismissed.set(true)"
      />
    }
  `,
  styles: ":host { display: contents; }",
  host: { "[attr.inert]": "frame.view().navDrawerOpen ? '' : null" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellAssistant {
  private readonly i18n = inject(I18nService);
  protected readonly frame = inject(ShellFrame);
  private readonly view = createPanelViews(this.frame).assistant;
  protected readonly part = new LazyPart<Type<unknown>>({
    load: async () => (await import("./assistant-panel-host")).AssistantPanelHost,
    retryStale: (canReload) => this.frame.retryPendingLazyAction(canReload),
  });
  protected readonly inputs: AssistantPanelComponentInputs = {
    inputs: assistantInputs(this.view),
    mounted: (element: AssistantPanelElement) => this.frame.mountElement("assistantPanel", element),
  };

  /** What the person asked for before the panel was there. */
  private readonly request = computed(() => {
    this.frame.shellRevision();
    const action = this.frame.pendingShellAction;
    return action && OPENING_EVENTS.includes(action.eventType) ? action : null;
  });
  protected readonly dismissed = linkedSignal({ source: this.request, computation: () => false });
  /** Nobody misses the panel until they ask for it. */
  protected readonly failure = computed((): LazyElementState | undefined => {
    const state = this.part.state();
    return state.status === "error" && this.request() && !this.dismissed()
      ? {
          status: "error",
          element: { label: this.i18n.t("assistantPanel.title") },
          error: state.error,
          stale: state.stale,
        }
      : undefined;
  });

  constructor() {
    afterNextRender(() => this.part.open());
    // The panel may have failed to load long before.
    effect(() => {
      if (this.request()) {
        untracked(() => {
          const state = this.part.state();
          if (state.status === "error" && !state.stale) {
            void this.part.retry();
          }
        });
      }
    });
  }
}

function assistantInputs(
  view: ReturnType<typeof createPanelViews>["assistant"],
): AssistantPanelInputs {
  return {
    get custodianAvailable() {
      return view().custodianAvailable;
    },
    get homeAvailable() {
      return view().homeAvailable;
    },
    get custodianSuppressed() {
      return view().custodianSuppressed;
    },
    get firstUse() {
      return view().firstUse;
    },
    get pageSessionKey() {
      return view().pageSessionKey;
    },
    get pageAgentId() {
      return view().pageAgentId;
    },
    get pageRouteId() {
      return view().pageRouteId;
    },
    get pageRouteFailed() {
      return view().pageRouteFailed;
    },
    get minimizeRequestId() {
      return view().minimizeRequestId;
    },
    get onNavigate() {
      return view().onNavigate;
    },
    get getPrimaryChatPane() {
      return view().getPrimaryChatPane;
    },
  };
}
