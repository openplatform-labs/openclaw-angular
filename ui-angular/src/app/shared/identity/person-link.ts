import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { NgTemplateOutlet } from "@angular/common";
import type { personActivityLink } from "@ui/components/person-activity-link.ts";

/** What `personActivityLink()` returns: null for someone without a profile. */
export type PersonLink = ReturnType<typeof personActivityLink>;

/** The name of a person, as a link to their activity when they have a profile. */
@Component({
  selector: "openclaw-person-name",
  template: `
    @if (link(); as link) {
      <a class="person-activity-link" [attr.href]="link.href" (click)="link.open($event)">{{
        label()
      }}</a>
    } @else {
      <span>{{ label() }}</span>
    }
  `,
  styles: `
    openclaw-person-name {
      min-width: 0;

      & > * {
        display: block;
        overflow: hidden;
        color: inherit;
        text-overflow: ellipsis;
        white-space: inherit;
      }
    }

    .person-activity-link {
      text-decoration: none;
    }

    .person-activity-link:is(:hover, :focus-visible) {
      text-decoration-line: underline;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PersonName {
  readonly label = input.required<string>();
  readonly link = input<PersonLink>(null);
}

/**
 * Makes the avatar in it a link to the person's activity. Beside a PersonName the keyboard and
 * assistive technology skip it, because both lead to the same page; `standalone` changes that.
 */
@Component({
  selector: "openclaw-person-avatar-link",
  imports: [NgTemplateOutlet],
  template: `
    @if (link(); as link) {
      <a
        class="person-activity-avatar-link"
        [attr.href]="link.href"
        [attr.tabindex]="standalone() ? null : -1"
        [attr.aria-hidden]="standalone() ? null : 'true'"
        (click)="link.open($event)"
        ><ng-container [ngTemplateOutlet]="avatar"
      /></a>
    } @else {
      <ng-container [ngTemplateOutlet]="avatar" />
    }
    <ng-template #avatar><ng-content /></ng-template>
  `,
  styles: `
    openclaw-person-avatar-link {
      display: inline-flex;
      flex: none;
    }

    .person-activity-avatar-link {
      display: block;
      border-radius: var(--radius-full);
      line-height: 0;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PersonAvatarLink {
  readonly link = input<PersonLink>(null);
  readonly standalone = input(false, { transform: booleanAttribute });
}
