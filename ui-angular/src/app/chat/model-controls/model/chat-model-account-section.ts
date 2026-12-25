import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { createIntersectionObserver } from "../../../core/adapters/observers";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Popover, PopoverBody, PopoverTrigger } from "../../../shared/floating/popover";
import { iconFor } from "../../../shared/ui/icons";
import { Spinner } from "../../../shared/ui/spinner";
import type { ModelPicker } from "./model-picker";
import type { AccountRow, AccountSection } from "./model-picker-rows";
import { PickerRowDirective } from "./picker-row.directive";

/** An account that pays for the models, or the way to its settings. */
@Component({
  selector: "app-chat-model-account-option",
  imports: [IconDirective, PickerRowDirective],
  template: `
    @let account = row();
    <button
      type="button"
      role="option"
      class="chat-controls__inline-select-option chat-controls__model-option"
      [class.chat-controls__account-row]="!account.manage"
      [class.chat-controls__account-manage]="account.manage"
      [class.chat-controls__inline-select-option--selected]="account.selected"
      [picker]="picker()"
      [appPickerRow]="account.key"
      [id]="account.id"
      [attr.data-has-description]="account.description ? '' : null"
      [attr.data-chat-account-option]="account.value"
      [attr.data-chat-model-option]="account.key"
      [attr.data-chat-model-key]="account.key"
      [attr.data-chat-model-rank]="account.rank"
      [attr.data-chat-model-highlighted]="account.highlighted ? '' : null"
      [attr.data-chat-model-name]="account.label.toLocaleLowerCase()"
      data-chat-model-provider-label="account"
      [attr.aria-selected]="account.selected"
      [attr.aria-posinset]="account.position"
      [attr.aria-setsize]="account.size"
      [attr.aria-disabled]="account.disabled ? 'true' : null"
      [style.--chat-model-rank]="account.rank"
      [disabled]="account.disabled"
      (click)="account.select($event)"
    >
      @if (account.manage) {
        <span class="chat-controls__account-gear" aria-hidden="true"
          ><svg [appIcon]="icons.settings"></svg
        ></span>
      }
      <span class="chat-controls__model-option-copy">
        <span class="chat-controls__model-option-name">{{ account.label }}</span>
        @if (account.description) {
          <span class="chat-controls__auth-meta"
            ><span class="chat-controls__model-option-name">{{ account.description }}</span></span
          >
        }
      </span>
      <span class="chat-controls__model-option-action">
        @if (account.selected) {
          <span class="chat-controls__inline-select-check" aria-hidden="true"
            ><svg [appIcon]="icons.check"></svg
          ></span>
        }
      </span>
    </button>
  `,
  styleUrls: ["./styles/model-row.css", "./styles/account-section.css"],
  encapsulation: ViewEncapsulation.None,
  host: {
    "[class.chat-controls__account-footer]": "row().manage",
    "[style.display]": "'block'",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatModelAccountOption {
  readonly row = input.required<AccountRow>();
  readonly picker = input.required<ModelPicker>();
  protected readonly icons = { check: iconFor("check"), settings: iconFor("settings") };
}

/** Says that the accounts could not be read, and tries again. */
@Component({
  selector: "app-chat-model-account-error",
  imports: [CdsButton, TranslatePipe],
  template: `
    <span role="alert">{{ accounts().error }}</span>
    @if (accounts().retry; as retry) {
      <cds-button kind="tertiary" size="xs" (click)="retry($event)">{{
        "common.retry" | t
      }}</cds-button>
    }
  `,
  styleUrl: "./styles/account-section.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "chat-controls__account-error" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatModelAccountError {
  readonly accounts = input.required<AccountSection>();
}

/**
 * The account of a provider with the list to choose another one.
 *
 * Port of ChatModelAccountSectionView in ui/src/pages/chat/components/chat-model-account-control.tsx.
 */
@Component({
  selector: "app-chat-model-account-section",
  imports: [
    ChatModelAccountError,
    ChatModelAccountOption,
    IconDirective,
    Popover,
    PopoverBody,
    PopoverTrigger,
    Spinner,
    TranslatePipe,
  ],
  templateUrl: "./chat-model-account-section.html",
  styleUrls: ["./styles/settings-popover.css", "./styles/account-section.css"],
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "chat-controls__account-section",
    "[attr.data-chat-account-selection]": "accounts().selectionKind",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatModelAccountSection {
  readonly accounts = input.required<AccountSection>();
  readonly picker = input.required<ModelPicker>();

  private readonly sentinel = viewChild<ElementRef<HTMLElement>>("sentinel");
  protected readonly choices = computed(() => this.accounts().rows.filter((row) => !row.manage));
  protected readonly manage = computed(() => this.accounts().rows.filter((row) => row.manage));
  protected readonly chevron = iconFor("chevronDown");

  constructor() {
    createIntersectionObserver(
      () => {
        const sentinel = this.sentinel()?.nativeElement;
        return sentinel ? [sentinel] : [];
      },
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          untracked(this.accounts).nextPage?.();
        }
      },
    );
  }
}
