import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  type ElementRef,
  inject,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { SessionParticipant } from "@openclaw/gateway-protocol/schema/session-participant";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatDetailsEnglish } from "@ui/i18n/locales/en-chat-details.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { sessionParticipantIdentityKey } from "@ui/lib/chat/sender-label.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Popover, PopoverBody } from "../../../shared/floating/popover";
import { ParticipantAvatar } from "../../../shared/identity/participant-avatar";
import { usePageStyles } from "./page-styles";

registerEnglishCatalog(registerChatSessionEnglish);
registerEnglishCatalog(registerChatDetailsEnglish);

@Component({
  selector: "app-chat-details-people-styles",
  template: "",
  styleUrl: "./styles/people.css",
  // The heading, its popover and the list are parts of several components.
  encapsulation: ViewEncapsulation.None,
  host: { hidden: "" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class PeopleStyles {}

/** The styles of `chat-details-people*` and of `participant-message-preview`. */
export const usePeopleStyles = () => usePageStyles(PeopleStyles);

export const personName = (person: SessionParticipant) => person.label || person.identity.id;

/** Somebody can be the owner and a participant too. */
export function uniquePeople(people: readonly SessionParticipant[]): SessionParticipant[] {
  const identities = new Set<string>();
  return people.filter(({ identity }) => {
    const key = sessionParticipantIdentityKey(identity);
    const isNew = !identities.has(key);
    identities.add(key);
    return isNew;
  });
}

@Component({
  selector: "app-people-avatar",
  imports: [ParticipantAvatar],
  template: `<openclaw-participant-avatar [user]="user()" [markAsViewer]="false" />`,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PeopleAvatar {
  readonly person = input.required<SessionParticipant>();

  protected readonly user = computed(() => {
    const person = this.person();
    return {
      id: person.identity.id,
      identity: person.identity,
      name: personName(person),
      avatarUrl: person.avatarUrl,
      watchedSessions: [],
    };
  });
}

/** In the heading of the people: how many, and the first of them while the section is closed. */
@Component({
  selector: "span[appChatDetailsPeopleSummary]",
  imports: [PeopleAvatar, TranslatePipe],
  template: `
    @if (!partial()) {
      <span class="sr-only">{{
        "chat.sessionDetails.peopleCount" | t: { count: "" + unique().length }
      }}</span>
    }
    @if (!expanded()) {
      <span class="chat-details-people__preview" aria-hidden="true">
        @for (person of preview(); track key(person)) {
          <span class="chat-details-people__preview-avatar" [attr.title]="name(person)">
            <app-people-avatar [person]="person" />
          </span>
        }
        @if (unique().length > preview().length) {
          <span class="chat-details-people__overflow"
            >+{{ unique().length - preview().length }}</span
          >
        }
      </span>
    }
  `,
  host: { class: "chat-details-people__summary" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDetailsPeopleSummary {
  readonly people = input.required<readonly SessionParticipant[]>();
  /** More people take part than are known by name. */
  readonly partial = input(false, { transform: flag });
  readonly expanded = input.required<boolean>();

  protected readonly unique = computed(() => uniquePeople(this.people()));
  protected readonly preview = computed(() =>
    this.unique().slice(0, this.unique().length > 3 ? 2 : 3),
  );
  protected readonly name = personName;
  protected readonly key = (person: SessionParticipant) =>
    sessionParticipantIdentityKey(person.identity);

  constructor() {
    usePeopleStyles();
  }
}

export type ParticipantMessages = {
  readonly person: SessionParticipant;
  readonly messages: number;
};

/** The number of messages, and who wrote them: on hover, or fixed by a click. */
@Component({
  selector: "app-participant-message-preview",
  imports: [IconDirective, PeopleAvatar, Popover, PopoverBody, TranslatePipe],
  template: `
    <button
      #anchor
      type="button"
      class="chat-details-people__messages"
      aria-haspopup="dialog"
      [attr.aria-label]="label()"
      [attr.aria-controls]="card.panelId"
      [attr.aria-expanded]="card.isOpen()"
      (pointerenter)="enter($event)"
      (pointerleave)="leave()"
      (click)="toggle($event)"
    >
      <svg [appIcon]="icon"></svg>
      {{ total() }}
    </button>
    <app-popover
      #card
      transient
      placement="bottom-end"
      panelClass="participant-message-preview"
      [label]="label()"
      (afterHide)="closed()"
    >
      <ng-template appPopoverBody>
        <div
          class="participant-message-preview__body"
          (pointerenter)="cancel()"
          (pointerleave)="leave()"
          (click)="keep($event)"
        >
          <strong>{{ label() }}</strong>
          <ul class="chat-details-people">
            @for (row of rows(); track row.person.identity.id) {
              <li class="chat-details-people__row">
                <span class="chat-details-people__avatar" aria-hidden="true">
                  <app-people-avatar [person]="row.person" />
                </span>
                <span class="chat-details-people__name">{{ name(row.person) }}</span>
                <span class="chat-details-people__message-count">{{
                  row.messages === 1
                    ? ("chat.sessionDetails.oneMessage" | t)
                    : ("chat.sessionDetails.messageCount" | t: { count: "" + row.messages })
                }}</span>
              </li>
            }
          </ul>
        </div>
      </ng-template>
    </app-popover>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ParticipantMessagePreview {
  readonly rows = input.required<readonly ParticipantMessages[]>();

  protected readonly icon = iconData.messageSquare;
  protected readonly name = personName;
  private readonly anchor = viewChild.required<ElementRef<HTMLButtonElement>>("anchor");
  private readonly card = viewChild.required(Popover);
  protected readonly total = computed(() =>
    this.rows().reduce((sum, row) => sum + row.messages, 0),
  );
  protected readonly label = computed(() =>
    t("chat.sessionDetails.userMessages", { count: String(this.total()) }),
  );
  private timer: number | undefined;
  private pinned = false;

  constructor() {
    usePeopleStyles();
    inject(DestroyRef).onDestroy(() => this.cancel());
  }

  protected cancel(): void {
    window.clearTimeout(this.timer);
  }

  protected enter(event: PointerEvent): void {
    this.cancel();
    if (event.pointerType === "mouse") {
      this.timer = window.setTimeout(() => this.show(), 150);
    }
  }

  protected leave(): void {
    this.cancel();
    if (!this.pinned) {
      this.timer = window.setTimeout(() => this.card().close("none"), 180);
    }
  }

  protected toggle(event: MouseEvent): void {
    this.keep(event);
    this.cancel();
    if (this.pinned) {
      this.card().close();
    } else {
      this.show();
      this.pinned = true;
    }
  }

  /** The heading around it opens and closes the section. */
  protected keep(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
  }

  protected closed(): void {
    this.cancel();
    this.pinned = false;
  }

  private show(): void {
    if (!this.card().isOpen()) {
      this.card().openFrom(this.anchor().nativeElement);
    }
  }
}
