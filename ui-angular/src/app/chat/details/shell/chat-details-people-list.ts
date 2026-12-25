import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  viewChild,
} from "@angular/core";
import type {
  SessionParticipant,
  SessionParticipantIdentity,
} from "@openclaw/gateway-protocol/schema/session-participant";
import {
  personActivityLink,
  type PersonActivityRouting,
} from "@ui/components/person-activity-link.ts";
import { sessionParticipantIdentityKey } from "@ui/lib/chat/sender-label.ts";
import type { ChatSessionToolGrantRow } from "@ui/pages/chat/components/chat-session-tool-grants-data.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { createLayoutMeasurement } from "../../../shell/sidebar/sessions/layout-measurement";
import { ChatSessionToolGrants } from "../../questions-approvals";
import { PeopleAvatar, personName, uniquePeople, usePeopleStyles } from "./chat-details-people";

@Component({
  selector: "span[appPeopleName]",
  template: "<span #text>{{ name() }}</span>",
  host: { class: "chat-details-people__name" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class PeopleName {
  readonly name = input.required<string>({ alias: "appPeopleName" });
  private readonly text = viewChild.required<ElementRef<HTMLElement>>("text");

  constructor() {
    const viewport = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    createLayoutMeasurement(
      this.name,
      (name) => {
        const overflowing =
          viewport.clientWidth > 0 && this.text().nativeElement.scrollWidth > viewport.clientWidth;
        return () => {
          viewport.toggleAttribute("data-overflow", overflowing);
          if (overflowing) {
            viewport.title = name;
          } else {
            viewport.removeAttribute("title");
          }
        };
      },
      { targets: () => [viewport, this.text().nativeElement] },
    );
  }
}

/** Everybody who takes part in a session, with a link to what they do and the tools they allowed. */
@Component({
  selector: "app-chat-details-people",
  imports: [ChatSessionToolGrants, NgTemplateOutlet, PeopleAvatar, PeopleName, TranslatePipe],
  template: `
    <ul class="chat-details-people">
      @for (row of rows(); track row.key) {
        <li class="chat-details-people__person">
          <ng-template #content>
            <span class="chat-details-people__avatar" aria-hidden="true">
              <app-people-avatar [person]="row.person" />
            </span>
            <span [appPeopleName]="row.name"></span>
            @if (row.isOwner) {
              <span class="chat-details-people__role">{{ "chat.sessionDetails.owner" | t }}</span>
            }
          </ng-template>
          @if (row.link; as link) {
            <a
              class="chat-details-people__row"
              [attr.aria-label]="row.label"
              [attr.href]="link.href"
              (click)="link.open($event)"
            >
              <ng-container [ngTemplateOutlet]="content" />
            </a>
          } @else {
            <span class="chat-details-people__row">
              <ng-container [ngTemplateOutlet]="content" />
            </span>
          }
          @if (row.grants?.length) {
            <app-chat-session-tool-grants
              [person]="row.person.identity.id"
              [name]="row.name"
              [grants]="row.grants!"
              [disabledReason]="revokeToolGrantDisabledReason()"
              [onRevoke]="row.revoke"
              [onClearGrants]="row.clear"
            />
          }
        </li>
      }
    </ul>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDetailsPeople {
  readonly people = input.required<readonly SessionParticipant[]>();
  readonly ownerIdentity = input<SessionParticipantIdentity>();
  readonly personActivity = input<PersonActivityRouting>();
  readonly toolGrants = input<ReadonlyMap<string, readonly ChatSessionToolGrantRow[]>>();
  readonly revokeToolGrantDisabledReason = input<string>();
  readonly onRevokeToolGrant = input<(identityId: string, tool: string) => void>();
  readonly onClearToolGrants =
    input<(identityId: string, tools: readonly string[]) => Promise<boolean>>();

  protected readonly rows = computed(() => {
    const owner = this.ownerIdentity();
    const ownerKey = owner && sessionParticipantIdentityKey(owner);
    const revoke = this.onRevokeToolGrant();
    const clear = this.onClearToolGrants();
    return uniquePeople(this.people()).map((person) => {
      const { identity } = person;
      const key = sessionParticipantIdentityKey(identity);
      const name = personName(person);
      const isOwner = key === ownerKey;
      const isProfile = identity.type === "profile";
      return {
        key,
        person,
        name,
        isOwner,
        label: isOwner ? `${name} ${t("chat.sessionDetails.owner")}` : name,
        link: isProfile ? personActivityLink(identity.id, this.personActivity(), name) : null,
        grants: isProfile ? this.toolGrants()?.get(identity.id) : undefined,
        revoke: revoke && ((tool: string) => revoke(identity.id, tool)),
        clear: clear && ((tools: readonly string[]) => clear(identity.id, tools)),
      };
    });
  });

  constructor() {
    usePeopleStyles();
  }
}
