import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import { shellLayoutOwnerForHost } from "@ui/app/shell-layout-owner.ts";
import {
  custodianSessionStore,
  type CustodianSessionStore,
} from "@ui/pages/custodian/custodian-session-store.ts";
import { ownerSignal } from "../../../core/adapters/owner-signal";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { OpenclawMascot } from "../../../shared/brand/openclaw-mascot";
import { flag } from "../../../shared/carbon/carbon-element";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { FloatingHeaderActions } from "../../../shared/settings-kit/floating-header-actions";
import { Button } from "../../../shared/ui/button";
import { IconButton } from "../../../shared/ui/icon-button";
import { iconFor } from "../../../shared/ui/icons";
import { SidebarAttention } from "../../../shell/attention/sidebar-attention";
import { createCustodianActions } from "../surface/custodian-actions";
import { CustodianChangeHistory } from "../views/custodian-history";
import { CustodianChannelOnboardingNudge } from "../views/custodian-nudge";
import { CustodianSurface } from "../views/custodian-surface";
import { createChannelOnboarding } from "./custodian-channel-onboarding";
import { createCustodianHistory } from "./custodian-history-state";

/** The page of the custodian: its conversation, the recent changes and the way out of onboarding. */
@Component({
  selector: "openclaw-custodian-page",
  imports: [
    Button,
    CdsButton,
    CustodianChangeHistory,
    CustodianChannelOnboardingNudge,
    CustodianSurface,
    FloatingHeaderActions,
    IconButton,
    OpenclawMascot,
    SidebarAttention,
    TranslatePipe,
  ],
  templateUrl: "./custodian-page-content.html",
  styleUrl: "./custodian-page.css",
  // The button in the header of the shell stands outside of this page.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustodianPageContent {
  readonly onboarding = input(false, { transform: flag });
  readonly newAgentIntent = input(false, { transform: flag });
  readonly store = input<CustodianSessionStore>(custodianSessionStore);

  protected readonly historyIcon = iconFor("history");
  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly presentation = createCustodianActions(() => this.store());
  protected readonly actions = this.presentation.actions;
  private readonly session = ownerSignal(this.store, {
    read: (store) => store,
    subscribe: (store, notify) => store.subscribe(notify),
  });
  protected readonly setupRequired = computed(() => this.session().setupRequired);
  protected readonly thinking = computed(() => this.session().sending);
  protected readonly history = createCustodianHistory(this.context);
  protected readonly channels = createChannelOnboarding({
    context: this.context,
    store: this.store,
    onboarding: this.onboarding,
  });
  /** The header of the shell takes the button, so that the page needs none. */
  protected readonly actionsInTopbar = signal(false);

  constructor() {
    effect((onCleanup) => {
      this.store();
      this.onboarding();
      this.newAgentIntent();
      onCleanup(this.presentation.retire);
    });
    // After the conversation has connected its session.
    afterRenderEffect(() => {
      const store = this.store();
      untracked(() => void store.refreshTranscriptIfIdle());
    });
    afterRenderEffect(() => {
      this.actionsInTopbar.set(
        !this.onboarding() && shellLayoutOwnerForHost(this.host)?.headerActionsSlot() !== undefined,
      );
    });
  }

  protected exitSetup(): void {
    void untracked(this.store).exitSetup();
  }
}
