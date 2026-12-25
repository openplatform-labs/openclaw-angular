import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { channelDocsUrl } from "@ui/pages/channels/hub-meta.ts";
import type { ChannelWizardState } from "@ui/pages/channels/wizard-runner.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { StepControls } from "../../../shared/step-dialog/step-controls";
import { StepProgress } from "../../../shared/step-dialog/step-progress";
import { Button } from "../../../shared/ui/button";
import { ChannelIcon } from "../../../shared/ui/channel-icon";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { resolveChannelLabel, resolveChannelPicture } from "../state/channel-display";
import type { ChannelsProps } from "../state/channel-props";
import { WhatsAppSetup } from "./whatsapp-setup";

type StepState = Extract<ChannelWizardState, { phase: "step" }>;

const DEFAULT_ACCOUNT_ID = "default";

/** Sets a channel up, step by step as the gateway asks. */
@Component({
  selector: "app-channel-wizard",
  imports: [
    Button,
    ChannelIcon,
    DialogHeader,
    InlineAlert,
    ModalActions,
    ModalDialog,
    StepControls,
    StepProgress,
    TranslatePipe,
    WhatsAppSetup,
  ],
  templateUrl: "./channel-wizard.html",
  styleUrl: "./channel-wizard.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChannelWizard {
  readonly view = input.required<ChannelsProps>();

  private readonly dialog = viewChild.required(ModalDialog);

  protected readonly state = computed(() => this.view().wizardHost.state());
  protected readonly phase = computed(() => this.state().phase);
  protected readonly channel = computed(() => {
    const state = this.state();
    return state.phase === "idle" ? null : state.channel;
  });
  protected readonly label = computed(() => {
    const channel = this.channel();
    return channel ? resolveChannelLabel(this.view(), channel) : t("channels.setup.genericTitle");
  });
  protected readonly picture = computed(() => {
    const channel = this.channel();
    return channel ? resolveChannelPicture(this.view(), channel) : undefined;
  });
  protected readonly docsUrl = computed(() => {
    const channel = this.channel();
    return channel ? channelDocsUrl(channel) : null;
  });

  protected readonly step = computed((): StepState | null => {
    const state = this.state();
    return state.phase === "step" ? state : null;
  });
  protected readonly busy = computed(() =>
    Boolean(this.view().mutationBusy?.wizard || this.step()?.busy),
  );
  /** A step that only says something. It is answered with nothing. */
  protected readonly informational = computed(() => {
    const type = this.step()?.step.type;
    return type === "note" || type === "progress" || type === "action";
  });
  /** The gateway goes on by itself. */
  protected readonly gatewayOwned = computed(() => this.step()?.step.executor === "gateway");
  protected readonly message = computed(() => this.step()?.step.message?.trim() ?? "");
  protected readonly messageIsCode = computed(
    () => this.message().includes("{") || this.message().includes("  "),
  );
  protected readonly draft = computed(() => {
    const step = this.step()?.step;
    const draft = this.view().wizardHost.draft();
    if (step?.type === "multiselect") return draft.multiselect;
    return step?.type === "text" ? draft.textValue : step?.initialValue;
  });

  protected readonly failure = computed(() => {
    const state = this.state();
    return state.phase === "error" ? state.message : null;
  });
  /** The channels that this setup changed. Null before it is done. */
  protected readonly changed = computed(() => {
    const state = this.state();
    return state.phase === "done" ? state.channels : null;
  });
  protected readonly whatsAppAccount = computed(() =>
    this.changed()?.includes("whatsapp")
      ? (this.view().wizardHost.whatsappAccountId() ?? DEFAULT_ACCOUNT_ID)
      : null,
  );

  constructor() {
    // What had the focus is gone with the step before. The controls of a step ask by themselves.
    const stepId = computed(() => this.step()?.step.id);
    afterRenderEffect(() => {
      this.phase();
      stepId();
      untracked(() => this.dialog().focusContent());
    });
  }

  protected setText(value: unknown): void {
    if (this.step()?.step.type === "text") {
      this.view().wizardHost.setTextValue(typeof value === "string" ? value : "");
    }
  }

  protected close(): void {
    this.view().wizardHost.close();
  }
}
