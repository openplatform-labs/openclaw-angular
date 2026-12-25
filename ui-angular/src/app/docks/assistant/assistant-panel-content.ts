import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import {
  buildHomeWorkContext,
  subscribeChatWorkContext,
} from "@ui/pages/chat/chat-work-context.ts";
import { custodianSessionStore } from "@ui/pages/custodian/custodian-session-store.ts";
import { ownerSignal } from "../../core/adapters/owner-signal";
import { CustodianSurface } from "../../pages/custodian/views/custodian-surface";
import type { AssistantPanelContentInputs } from "./content-inputs";
import { HomeSession } from "./home/home-session";

/**
 * The conversation in the assistant panel. While the panel is closed it has none, so that nothing
 * is read for it. Port of ui/src/components/assistant-panel-content-solid.tsx.
 */
@Component({
  selector: "openclaw-assistant-panel-content",
  imports: [CustodianSurface, HomeSession],
  template: `
    @if (active()) {
      @if (destination() === "custodian") {
        <openclaw-custodian-surface
          [store]="sessionStore()"
          [onboarding]="variant() === 'onboarding'"
          [newAgentIntent]="variant() === 'new-agent'"
        />
      } @else {
        <openclaw-home-session
          [sessionKey]="sessionKey()"
          [agentId]="agentId()"
          [homeDock]="destination() === 'home'"
          [workContext]="workContext()"
          [workContextAttachment]="sessionContext()"
          [onClose]="onClose()"
        />
      }
    }
  `,
  styleUrl: "./styles/assistant-panel-content.css",
  // It also places the conversation inside.
  encapsulation: ViewEncapsulation.None,
  host: {
    "[attr.destination]": "destination()",
    "[hidden]": "!active()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssistantPanelContent {
  readonly active = input.required<AssistantPanelContentInputs["active"]>();
  readonly destination = input.required<AssistantPanelContentInputs["destination"]>();
  readonly sessionKey = input.required<AssistantPanelContentInputs["sessionKey"]>();
  readonly agentId = input.required<AssistantPanelContentInputs["agentId"]>();
  readonly sessionContext = input.required<AssistantPanelContentInputs["sessionContext"]>();
  readonly context = input.required<AssistantPanelContentInputs["context"]>();
  readonly pageRouteId = input.required<AssistantPanelContentInputs["pageRouteId"]>();
  readonly pageSessionKey = input.required<AssistantPanelContentInputs["pageSessionKey"]>();
  readonly pageAgentId = input.required<AssistantPanelContentInputs["pageAgentId"]>();
  readonly store = input.required<AssistantPanelContentInputs["store"]>();
  readonly onStore = input.required<AssistantPanelContentInputs["onStore"]>();
  readonly onClose = input.required<AssistantPanelContentInputs["onClose"]>();

  protected readonly sessionStore = computed(() => this.store() ?? custodianSessionStore);
  protected readonly variant = ownerSignal(this.sessionStore, {
    read: (store) => store.activeVariant,
    subscribe: (store, notify) => store.subscribe(notify),
    equal: Object.is,
  });
  private readonly application = ownerSignal(this.context, {
    read: (context) => context,
    subscribe: (context, notify) => {
      if (!context) {
        return undefined;
      }
      const { sessions, agents, gateway } = context;
      const stops = [
        subscribeChatWorkContext(context, notify),
        ...[sessions, agents, gateway].map((source) => source.subscribe(notify)),
      ];
      return () => stops.forEach((stop) => stop());
    },
  });
  protected readonly workContext = computed(() => {
    const context = this.application();
    return (
      context &&
      buildHomeWorkContext(context, this.pageRouteId(), this.pageSessionKey(), this.pageAgentId())
    );
  });

  constructor() {
    effect(() => {
      const store = this.sessionStore();
      const onStore = this.onStore();
      untracked(() => onStore(store));
    });
    // Once the conversation has connected its session.
    const shown = computed(() =>
      this.active() && this.destination() === "custodian" ? this.sessionStore() : undefined,
    );
    afterRenderEffect(() => {
      const store = shown();
      untracked(() => void store?.refreshTranscriptIfIdle());
    });
  }
}
