import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  type TemplateRef,
  viewChild,
} from "@angular/core";
import { NgTemplateOutlet } from "@angular/common";
import draggable from "@carbon/icons/es/draggable/16.js";
import logout from "@carbon/icons/es/logout/16.js";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsTag } from "../../../shared/carbon/elements/tag";
import { SettingsSelect } from "../../../shared/settings-kit/settings-select";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { Button } from "../../../shared/ui/button";
import { IconButton } from "../../../shared/ui/icon-button";
import type {
  ProfileRow,
  ProviderProfiles,
  ProviderProfilesInput,
} from "../state/provider-profiles";
import { AccountLimits } from "./account-limits";
import { AccountNameEditor } from "./account-name-editor";
import { keepMovedFocus } from "./moved-focus";

/** One account of a provider. The classes for dragging come from the reused drag helper. */
@Component({
  selector: "div[appAccountRow]",
  imports: [
    AccountLimits,
    AccountNameEditor,
    Button,
    CdsTag,
    IconButton,
    NgTemplateOutlet,
    SettingsSelect,
    SettingsStatus,
    TranslatePipe,
  ],
  templateUrl: "./account-row.html",
  styleUrl: "./account-row.css",
  host: {
    class: "model-providers__profile",
    role: "listitem",
    "data-settings-info": "",
    "[class.model-providers__profile--ordered]": "ordered()",
    "[class.model-providers__profile--movable]": "row().reorder.grip",
    "[attr.data-profile-id]": "row().profile.profileId",
    "[attr.data-profile-provider]": "row().provider",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountRow {
  readonly row = input.required<ProfileRow>();
  readonly profiles = input.required<ProviderProfiles>();
  readonly access =
    input.required<
      Pick<ProviderProfilesInput, "canMutate" | "loginBusy" | "mutationBlockedReason">
    >();
  /** Replaces the API key. Shown on the first account that uses one. */
  readonly keyAction = input<TemplateRef<unknown>>();

  protected readonly draggable = draggable;
  protected readonly logout = logout;
  protected readonly ordered = computed(() => {
    const { position, reorder } = this.row();
    return reorder.grip || (position !== null && !reorder.slots);
  });
  protected readonly blocked = computed(() =>
    this.access().canMutate ? null : this.access().mutationBlockedReason,
  );
  protected readonly disconnectLabel = computed(
    () => this.row().logout?.account?.disconnect?.label || t("modelProviders.disconnect.action"),
  );
  protected readonly slots = computed(
    () =>
      this.row().reorder.slots?.map(({ profileId, label }) => ({ value: profileId, label })) ??
      null,
  );

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly renameButton = viewChild<unknown, ElementRef<HTMLButtonElement>>(
    "renameButton",
    {
      read: ElementRef,
    },
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => this.profiles().releaseRow(this.host.nativeElement));
  }

  protected startDrag(event: PointerEvent): void {
    this.profiles().startRowDrag(event, this.row().profile.profileId, this.host.nativeElement);
  }

  protected moveByKey(event: KeyboardEvent): void {
    this.profiles().moveRowByKey(event, this.row().profile.profileId);
    keepMovedFocus(event.currentTarget, this.injector);
  }

  protected moveTo(targetId: string): void {
    this.profiles().move(this.row().profile.profileId, targetId);
    keepMovedFocus(document.activeElement, this.injector);
  }

  protected cancelRename(): void {
    this.profiles().cancelRename(this.row().profile.profileId);
    this.focusRename();
  }

  protected async saveRename(): Promise<void> {
    if (await this.profiles().saveRename(this.row().profile.profileId)) {
      this.focusRename();
    }
  }

  private focusRename(): void {
    afterNextRender(() => this.renameButton()?.nativeElement.focus(), { injector: this.injector });
  }
}
