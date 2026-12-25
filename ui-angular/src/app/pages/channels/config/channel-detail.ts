import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { settingsDraftFor } from "@ui/lib/config/settings-drafts.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { channelDocsUrl } from "@ui/pages/channels/hub-meta.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { ModalDialogElement } from "../../../shared/dialogs/modal-dialog.element";
import { Button } from "../../../shared/ui/button";
import { ChannelIcon } from "../../../shared/ui/channel-icon";
import { PairingAccounts } from "../pairing/pairing-accounts";
import { resolveChannelLabel, resolveChannelPicture } from "../state/channel-display";
import type { ChannelsProps } from "../state/channel-props";
import { ChannelAccounts } from "./channel-accounts";
import { ChannelConfig, channelConfigFormId, isSavingChannelConfig } from "./channel-config";
import { ChannelDetailFacts } from "./channel-facts";
import { ChannelFeedback } from "./channel-feedback";
import { ChannelProblem } from "./channel-problem";
import { ChannelSettingsSlot } from "./channel-settings-slot";
import { ChannelStatusLine } from "./channel-status";

/** Everything about one channel: its state, accounts, settings and direct message requests. */
@Component({
  selector: "app-channel-detail",
  imports: [
    Button,
    ChannelAccounts,
    ChannelConfig,
    ChannelDetailFacts,
    ChannelFeedback,
    ChannelIcon,
    ChannelProblem,
    ChannelSettingsSlot,
    ChannelStatusLine,
    DialogHeader,
    ModalActions,
    ModalDialog,
    PairingAccounts,
    TranslatePipe,
  ],
  templateUrl: "./channel-detail.html",
  styleUrl: "./channel-detail.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChannelDetail {
  readonly channelId = input.required<string>();
  readonly view = input.required<ChannelsProps>();
  readonly returnFocus = input.required<(channelId: string) => HTMLElement | null>();

  private readonly dialog = viewChild.required(ModalDialog, { read: ElementRef });

  protected readonly formId = computed(() => channelConfigFormId(this.channelId()));
  protected readonly docsUrl = computed(() => channelDocsUrl(this.channelId()));
  protected readonly label = computed(() => resolveChannelLabel(this.view(), this.channelId()));
  protected readonly picture = computed(() => resolveChannelPicture(this.view(), this.channelId()));
  protected readonly edited = computed(() =>
    Boolean(settingsDraftFor(this.view().configEdits, this.channelId())),
  );
  protected readonly saving = computed(() => isSavingChannelConfig(this.channelId(), this.view()));
  protected readonly savedText = computed(() => {
    if (this.edited()) return t("channels.config.unsaved");
    return this.view().savedChannel === this.channelId() ? t("channels.config.saved") : "";
  });

  protected close(event?: Event): void {
    event?.preventDefault();
    const target = this.returnFocus()(this.channelId());
    const element: unknown = this.dialog().nativeElement;
    if (target && element instanceof ModalDialogElement) element.setReturnFocusTarget(target);
    this.view().onCloseDetail();
  }
}
