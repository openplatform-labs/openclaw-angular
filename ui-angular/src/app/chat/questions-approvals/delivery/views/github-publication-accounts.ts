import { NgTemplateOutlet } from "@angular/common";
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import type { PresentationValue } from "@ui/lib/presentation.ts";
import type { GitHubPublicationView } from "@ui/lib/sessions/github-publication-owner.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { Menu, type MenuItem } from "../../../../shared/floating/menu";
import { MenuTrigger } from "../../../../shared/floating/menu-trigger.directive";
import { TextOverflowDirective } from "../../../../shared/ui/scroll-state";
import { presentationSignal } from "../../../transcript/view/presentation-signal";
import {
  createPublicationControls,
  type PublicationAccountRow,
  type PublicationAccounts,
} from "../publication";
import { GitHubPublicationAvatar } from "./github-publication-avatar";

/** What a row of the account menu shows. */
@Component({
  selector: "app-publication-account-choice",
  imports: [GitHubPublicationAvatar],
  template: `
    @let choice = row();
    @switch (presentation()) {
      @case ("mobile") {
        <span class="github-publication-mobile__choice">
          <app-github-publication-avatar [account]="choice" />
          <span class="github-publication-mobile__choice-text">
            <span>{{ choice.label }}</span>
            <span class="github-publication-mobile__choice-login">{{ choice.name }}</span>
          </span>
        </span>
      }
      @case ("labels") {
        <span class="chat-pr-account-choice">
          <span>{{ choice.label }}</span>
          <span class="chat-pr-account-choice__login">{{ choice.name }}</span>
        </span>
      }
      @default {
        <span>{{ choice.text }}</span>
      }
    }
  `,
  styleUrls: ["./styles/publication.css", "./styles/publication-mobile.css"],
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PublicationAccountChoice {
  readonly row = input.required<PublicationAccountRow>();
  readonly presentation = input<"text" | "labels" | "mobile">("text");
}

/** The accounts as rows of any menu. The id of a row is what `select` of the controls takes. */
export function publicationAccountItems(
  accounts: PublicationAccounts,
  presentation: "text" | "labels" | "mobile" = "text",
): MenuItem[] {
  return accounts.rows.map((row) => ({
    id: row.source,
    label: row.text,
    type: "radio",
    checked: row.checked,
    disabled: accounts.disabled,
    content: { component: PublicationAccountChoice, inputs: { row, presentation } },
  }));
}

/** Who publishes: a choice when there are two accounts and nothing was sent yet. */
@Component({
  selector: "app-github-publication-account-selector",
  imports: [
    GitHubPublicationAvatar,
    IconDirective,
    Menu,
    MenuTrigger,
    NgTemplateOutlet,
    TextOverflowDirective,
    TranslatePipe,
  ],
  template: `
    @let view = controls.view();
    @if (view?.accounts; as accounts) {
      <button
        type="button"
        [class]="
          mobile() ? 'github-publication-mobile__account-trigger' : 'chat-pr__accounts-trigger'
        "
        [attr.aria-label]="accounts.triggerLabel"
        [appMenuTrigger]="menu"
        [disabled]="accounts.disabled"
      >
        @if (mobile()) {
          <ng-container [ngTemplateOutlet]="account" />
        } @else {
          <svg [appIcon]="icons.chevronDown"></svg>
        }
      </button>
      <app-menu
        #menu
        placement="top-end"
        [label]="accounts.triggerLabel"
        [panelClass]="
          mobile() ? 'github-publication-mobile__accounts-panel' : 'chat-pr__accounts-panel'
        "
        [items]="items()"
        [disabled]="!shown() || accounts.disabled"
        (itemSelect)="select($event.detail.id)"
      />
    } @else if (mobile() && view?.account) {
      <ng-container [ngTemplateOutlet]="account" />
    }

    <ng-template #account>
      <span class="github-publication-mobile__account-row">
        <span>{{ "githubPublication.publishAsLabel" | t }}</span>
        @if (controls.view()?.account; as publisher) {
          <span class="github-publication-mobile__account-identity">
            <app-github-publication-avatar [account]="publisher" />
            <span
              appTextOverflow
              class="github-publication-mobile__login"
              [attr.aria-label]="publisher.name"
              [title]="publisher.name"
              >{{ publisher.name }}</span
            >
          </span>
        }
        @if (controls.view()?.accounts) {
          <svg [appIcon]="icons.chevronsUpDown"></svg>
        }
      </span>
    </ng-template>
  `,
  styleUrls: ["./styles/publication.css", "./styles/publication-mobile.css"],
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GitHubPublicationAccountSelector {
  readonly publication = input.required<GitHubPublicationView>();
  readonly presented = input<PresentationValue | undefined>(true);
  readonly mobile = input(false, { transform: booleanAttribute });

  protected readonly icons = iconData;
  protected readonly shown = presentationSignal(() => this.presented() ?? true);
  protected readonly controls = createPublicationControls({
    publication: this.publication,
    presented: this.shown,
    mobile: this.mobile,
  });
  protected readonly items = computed(() => {
    const accounts = this.controls.view()?.accounts;
    return accounts ? publicationAccountItems(accounts, this.mobile() ? "mobile" : "text") : [];
  });

  protected select(id: string): void {
    if (id === "shared" || id === "personal") {
      this.controls.select(id);
    }
  }
}
