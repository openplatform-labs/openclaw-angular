import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { repositoryIssueText } from "@ui/pages/new-session/submit-gates.ts";
import type { NewSessionPlaceControlsOptions } from "@ui/pages/new-session/target-controls.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { iconFor } from "../../../shared/ui/icons";
import { SessionMenuItem, type SessionMenuItemData } from "./session-menu-item";
import { WorktreeFields } from "./worktree-fields";

registerEnglishCatalog(registerNewSessionSetupEnglish);

/** The panel of the checkout picker. */
@Component({
  selector: "app-checkout-picker-content",
  imports: [SessionMenuItem, TranslatePipe, WorktreeFields],
  template: `
    @if (notice(); as notice) {
      <div class="new-session-page__menu-note" role="status">{{ notice }}</div>
    }
    @for (item of items(); track item.value) {
      <app-session-menu-item [item]="item" [submitting]="params().submitting" />
    }
    @if (params().place.worktree || params().place.remoteRepository) {
      <app-worktree-fields [params]="params()" (closed)="close()()" (confirmed)="confirm()()" />
    }
    @if (params().place.remotePlacement) {
      <div class="new-session-page__menu-note">
        {{
          (params().place.remoteRepository
            ? "newSession.placementClonesRepository"
            : "newSession.placementSyncsFolder"
          ) | t: { folder: folderLabel() }
        }}
      </div>
    }
  `,
  styleUrl: "./styles/checkout.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "new-session-page__picker-root" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CheckoutPickerContent {
  readonly params = input.required<NewSessionPlaceControlsOptions>();
  readonly folderLabel = input.required<string>();
  readonly close = input.required<() => void>();
  /** Enter in a field. */
  readonly confirm = input.required<() => void>();

  private readonly icons = { branch: iconFor("gitBranch"), folder: iconFor("folder") };
  protected readonly notice = computed(() => {
    const { repository, repositoryState } = this.params().place;
    return repositoryState.refreshing ? t("common.refreshing") : repositoryIssueText(repository);
  });
  protected readonly items = computed((): readonly SessionMenuItemData[] => {
    const { place } = this.params();
    if (place.remoteRepository) {
      return [];
    }
    const available = place.worktreeAvailable();
    const unavailableReason = place.currentCheckoutUnavailableReason;
    return [
      {
        value: "checkout",
        label: t("newSession.checkoutCurrent"),
        icon: this.icons.folder,
        sub: place.repository.kind === "git" ? place.repository.headBranch : undefined,
        checked: !place.worktree,
        disabled: place.remotePlacement || Boolean(unavailableReason),
        title: place.remotePlacement ? t("newSession.checkoutRemoteLocked") : unavailableReason,
        keepOpen: true,
        onSelect: () => this.params().place.selectWorktree(false),
      },
      {
        value: "worktree",
        label: t("newSession.checkoutWorktree"),
        icon: this.icons.branch,
        checked: place.worktree,
        disabled: !available,
        title: available
          ? undefined
          : (unavailableReason ??
            repositoryIssueText(place.repository) ??
            t("newSession.worktreeUnavailable")),
        keepOpen: true,
        onSelect: () => this.params().place.selectWorktree(true),
      },
    ];
  });
}
