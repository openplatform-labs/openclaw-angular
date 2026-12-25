import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  type OnChanges,
  ViewEncapsulation,
} from "@angular/core";
import add from "@carbon/icons/es/add/20.js";
import chevronRight from "@carbon/icons/es/chevron--right/16.js";
import { retryStaleChunkReloadWhenReachable } from "@ui/app/stale-chunk-reload.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { channelSnapshotEntryIsActive } from "@ui/lib/channels/index.ts";
import { formatUiExternalText } from "@ui/lib/format-error.ts";
import { focusProgrammatically } from "@ui/lib/programmatic-focus.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { OpenclawMascot } from "../../../shared/brand/openclaw-mascot";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { SettingsPage } from "../../../shared/settings-kit/settings-page";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsEmpty } from "../../../shared/settings-kit/settings-status";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { LazyViewError } from "../../../shared/ui/lazy-view-error";
import { LoadingState } from "../../../shared/ui/loading-state";
import { ChannelsDialogs } from "../channels-dialogs";
import { PairingQueue } from "../pairing/pairing-queue";
import { resolveChannelOrder } from "../state/channel-display";
import type { ChannelsProps } from "../state/channel-props";
import { AvailableChannel } from "./available-channel";
import { ChannelRefresh } from "./channel-refresh";
import { ConnectedChannel } from "./connected-channel";

registerEnglishCatalog(registerSettingsEnglish);

/** The channels that are set up, those that can be, and the people who wait for direct messages. */
@Component({
  selector: "app-channels-view",
  imports: [
    AvailableChannel,
    ChannelRefresh,
    ChannelsDialogs,
    ConnectedChannel,
    IconDirective,
    InlineAlert,
    LazyViewError,
    LoadingState,
    ModalDialog,
    OpenclawMascot,
    PairingQueue,
    SettingsEmpty,
    SettingsPage,
    SettingsSection,
    TranslatePipe,
  ],
  templateUrl: "./channels-view.html",
  // The rows with a picture use the classes of the settings kit.
  styleUrls: ["../../../shared/settings-kit/styles/row.css", "./channels-view.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChannelsView implements OnChanges {
  readonly view = input.required<ChannelsProps>();

  protected readonly add = add;
  protected readonly chevronRight = chevronRight;

  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  #opener: HTMLButtonElement | undefined;
  #focusedRow: { readonly button: HTMLButtonElement; readonly channelId: string } | undefined;
  #destroyed = false;

  protected readonly loading = computed(() => {
    const { channelsError, channelsLoading, channelsSnapshot } = this.view().channels;
    return channelsLoading && !channelsSnapshot && !channelsError;
  });
  protected readonly showsStaleStatus = computed(() => {
    const { channelsLastSuccess, channelsLoading, channelsSnapshot } = this.view().channels;
    return Boolean(channelsLoading && channelsSnapshot && channelsLastSuccess);
  });
  protected readonly warnings = computed(
    () =>
      this.view()
        .channels.channelsSnapshot?.warnings?.filter((warning) => warning.trim())
        .slice(0, 3)
        .map((warning) => formatUiExternalText(warning))
        .join("; ") ?? "",
  );
  /** The open details say it themselves. */
  protected readonly setupBlocked = computed(() => {
    const { config, configEdits, selectedChannel, wizardHost } = this.view();
    return (
      wizardHost.blockedByDirtyConfig() &&
      !selectedChannel &&
      (config.configFormDirty || Object.keys(configEdits).length > 0)
    );
  });
  protected readonly groups = computed(() => {
    const snapshot = this.view().channels.channelsSnapshot;
    const connected: string[] = [];
    const available: string[] = [];
    for (const id of resolveChannelOrder(snapshot)) {
      (channelSnapshotEntryIsActive(snapshot, id) ? connected : available).push(id);
    }
    return { connected, available };
  });
  protected readonly dialogOpen = computed(() => {
    const { pairingPrompt, selectedChannel, wizardHost } = this.view();
    return Boolean(selectedChannel || pairingPrompt || wizardHost.state().phase !== "idle");
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.#destroyed = true));
    // A channel that changes between the two lists gets a new row, which takes over the focus.
    afterRenderEffect(() => {
      this.groups();
      const row = this.#focusedRow;
      this.#focusedRow = undefined;
      if (!row || row.button.isConnected || document.activeElement !== document.body) return;
      const replacement = this.#detailButton(row.channelId);
      if (replacement) focusProgrammatically(replacement, { preventScroll: true });
    });
  }

  /** Runs before the lists change, while the row that has the focus is still there. */
  ngOnChanges(): void {
    const button = document.activeElement;
    const channelId =
      button instanceof HTMLButtonElement ? button.dataset["channelDetail"] : undefined;
    if (button instanceof HTMLButtonElement && channelId !== undefined) {
      this.#focusedRow = { button, channelId };
    }
  }

  protected showDetail(channelId: string, button: HTMLButtonElement): void {
    this.#opener = button;
    this.view().onShowDetail(channelId);
  }

  /** What opened the details of a channel, or the row that is in its place by now. */
  protected readonly returnFocus = (channelId: string): HTMLElement | null => {
    const opener = this.#opener;
    if (opener?.dataset["channelDetail"] !== channelId) return null;
    return opener.isConnected ? opener : (this.#detailButton(channelId) ?? null);
  };

  protected closeDialogs(event?: Event): void {
    event?.preventDefault();
    const { onCloseDetail, onPairingPromptCancel, wizardHost } = this.view();
    onCloseDetail();
    onPairingPromptCancel();
    wizardHost.close();
  }

  protected reloadPage(): void {
    void retryStaleChunkReloadWhenReachable({ canReload: () => !this.#destroyed });
  }

  #detailButton(channelId: string): HTMLButtonElement | undefined {
    return [...this.#host.querySelectorAll<HTMLButtonElement>("[data-channel-detail]")].find(
      (button) => button.dataset["channelDetail"] === channelId,
    );
  }
}
