import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  signal,
  viewChild,
} from "@angular/core";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import type { SessionMenuItemData } from "./session-menu-item-data";
import { UpdateCommands, UpdateGuideLink } from "./update-commands";

registerEnglishCatalog(registerNewSessionSetupEnglish);

/** Keeps an open card from shrinking out from under the pointer. Its next opening resets the size. */
function holdCardSize(content: HTMLElement): void {
  const card = content.closest<HTMLElement>(".new-session-page__environment-card");
  if (card) {
    const { width, height } = card.getBoundingClientRect();
    card.style.minWidth = `${width}px`;
    card.style.minHeight = `${height}px`;
  }
}

/** Updates OpenClaw on another computer, in the card of that computer. */
@Component({
  selector: "app-device-update-action",
  imports: [Button, TranslatePipe, UpdateCommands, UpdateGuideLink],
  template: `
    <div #statusLine role="status" class="new-session-page__update-status" tabindex="-1">
      {{ progress() ?? result() }}
    </div>
    @if (item().onUpdate && !progress()) {
      <button appButton type="button" kind="tertiary" (click)="update()">
        {{ "newSession.updateDevice" | t }}
      </button>
    }
    @if (needsCommands()) {
      <app-update-commands />
    }
    @if (needsGuide()) {
      <app-update-guide-link />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeviceUpdateAction {
  readonly item =
    input.required<Pick<SessionMenuItemData, "remediation" | "updateStatus" | "onUpdate">>();

  private readonly sending = signal(false);
  private readonly requestError = signal<{ text: string; after?: string } | undefined>(undefined);
  private readonly statusLine = viewChild.required<ElementRef<HTMLElement>>("statusLine");

  protected readonly progress = computed(() => {
    const status = this.item().updateStatus;
    switch (status?.phase) {
      case "preparing":
        return t("newSession.updatePreparing");
      case "waiting":
        return status.reason ?? t("newSession.updateWaiting");
      case "restarting":
        return t("newSession.updateRestarting", { version: status.targetVersion ?? "" });
      default:
        return this.sending() ? t("newSession.updatePreparing") : undefined;
    }
  });
  /** An answer to the request before the status that is shown now. */
  private readonly refusal = computed(() => {
    const refused = this.requestError();
    return refused?.after === this.item().updateStatus?.requestId ? refused?.text : undefined;
  });
  protected readonly needsCommands = computed(() => {
    const { remediation, updateStatus } = this.item();
    return (
      remediation === "update-device" && !this.progress() && Boolean(this.refusal() || updateStatus)
    );
  });
  protected readonly needsGuide = computed(
    () =>
      !this.needsCommands() &&
      !this.progress() &&
      Boolean(this.refusal() || this.item().updateStatus?.phase === "failed"),
  );
  protected readonly result = computed(() => {
    const { onUpdate, remediation, updateStatus: status } = this.item();
    const reason = this.refusal() ?? (status?.phase === "failed" && status.reason);
    if (reason) {
      return t("newSession.updateFailed", { reason });
    }
    if (status?.phase === "done") {
      return status.reason ?? t("newSession.updateDone", { version: status.targetVersion ?? "" });
    }
    return onUpdate
      ? t(remediation === "update-device" ? "newSession.updateNeeded" : "newSession.updateOlder")
      : undefined;
  });

  protected update(): void {
    const { onUpdate, updateStatus } = this.item();
    const after = updateStatus?.requestId;
    const line = this.statusLine().nativeElement;
    holdCardSize(line);
    line.focus({ preventScroll: true });
    this.sending.set(true);
    this.requestError.set(undefined);
    void onUpdate?.()
      .catch((error: unknown) => this.requestError.set({ text: formatUiError(error), after }))
      .finally(() => this.sending.set(false));
  }
}
