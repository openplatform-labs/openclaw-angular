import { ChangeDetectionStrategy, Component, computed, input, viewChild } from "@angular/core";
import { retryControlUiImport } from "@ui/app/stale-chunk-reload.ts";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { isWorktreeNameValid } from "@ui/pages/new-session/create-params.ts";
import type { NewSessionPlaceControlsOptions } from "@ui/pages/new-session/target-controls.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { iconFor } from "../../../shared/ui/icons";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { SessionPicker } from "./session-picker";

registerEnglishCatalog(registerNewSessionSetupEnglish);

const content = lazyComponent(() =>
  retryControlUiImport(() => import("./checkout-picker-content")).then(
    (module) => module.CheckoutPickerContent,
  ),
);

/** The branch, or the worktree that the session gets for itself. */
@Component({
  selector: "app-checkout-chip",
  imports: [IconDirective, InlineAlert, SessionPicker, TranslatePipe],
  template: `
    <app-session-picker
      kind="checkout"
      [label]="label()"
      [value]="name()"
      [triggerTitle]="label()"
      [triggerAttributes]="{ 'data-worktree': params().place.worktree + '' }"
      [params]="params()"
      [content]="content"
      [contentInputs]="{ params: params(), folderLabel: folderLabel(), close, confirm }"
      (afterHide)="hidden()"
    >
      <svg pickerIcon [appIcon]="branch"></svg>
      @if (nameInvalid()) {
        <app-inline-alert
          pickerNotice
          class="new-session-page__alert"
          tone="danger"
          compact
          role="status"
          >{{ "newSession.worktreeNameInvalid" | t }}</app-inline-alert
        >
      }
    </app-session-picker>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CheckoutChip {
  readonly params = input.required<NewSessionPlaceControlsOptions>();
  readonly folderLabel = input.required<string>();

  private readonly picker = viewChild.required(SessionPicker);
  protected readonly content = content;
  protected readonly branch = iconFor("gitBranch");
  private confirmed = false;

  protected readonly name = computed(() => {
    const { place } = this.params();
    const worktreeName = place.worktreeName.trim();
    if (place.worktree && !place.remoteRepository && worktreeName) {
      return t("newSession.checkoutWorktreeNamed", { name: worktreeName });
    }
    if (!place.cloudProfileId && !place.remoteRepository && !place.worktree) {
      const head = place.repository.kind === "git" ? place.repository.headBranch : undefined;
      return head || t("newSession.checkoutCurrent");
    }
    const key = place.cloudProfileId
      ? "newSession.checkoutCloud"
      : place.remoteRepository
        ? "newSession.checkoutRepository"
        : "newSession.checkoutWorktree";
    return place.baseRef ? t(`${key}From`, { branch: place.baseRef }) : t(key);
  });
  protected readonly label = computed(() => `${t("newSession.checkout")}: ${this.name()}`);
  /** Said here while the panel with the field is not loaded. */
  protected readonly nameInvalid = computed(() => {
    const { pendingPlacement, place, submitting } = this.params();
    return (
      place.browser.popoverOpen("checkout") &&
      !submitting &&
      !pendingPlacement &&
      place.worktree &&
      !isWorktreeNameValid(place.worktreeName)
    );
  });

  protected readonly close = (): void => {
    this.picker().close();
  };
  /** Enter in a field: the focus goes to the composer once the picker is gone. */
  protected readonly confirm = (): void => {
    if (this.picker().close()) {
      this.confirmed = true;
    }
  };

  protected hidden(): void {
    if (this.confirmed) {
      this.confirmed = false;
      this.params().onFocusComposer();
    }
  }

  elements(): readonly HTMLElement[] {
    return this.picker().elements();
  }
}
