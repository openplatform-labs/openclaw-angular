import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Popover, PopoverBody, PopoverTrigger } from "../../../shared/floating/popover";
import { iconFor } from "../../../shared/ui/icons";
import type { VisibilityControl } from "../submission/visibility-control";

/** Below the composer: what incognito means. Always there, so that it can be announced. */
@Component({
  selector: "app-new-session-incognito-notice",
  imports: [IconDirective, TranslatePipe],
  template: `
    <span class="new-session-page__incognito-notice-icon" aria-hidden="true">
      <svg [appIcon]="icon"></svg>
    </span>
    <span
      >{{ "sessionsView.incognitoDescription" | t }} {{ "sessionsView.incognitoLimits" | t }}</span
    >
  `,
  styleUrl: "./styles/incognito.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "new-session-page__incognito-notice",
    "[class.new-session-page__incognito-notice--visible]": "active()",
    role: "status",
    "[attr.aria-hidden]": "!active()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewSessionIncognitoNotice {
  readonly active = input.required<boolean>();
  readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly icon = iconFor("incognito");
}

/** Below the name of the agent: a hint, and on a phone the place that explains incognito. */
@Component({
  selector: "app-draft-welcome-hint",
  imports: [IconDirective, Popover, PopoverBody, PopoverTrigger, TranslatePipe],
  template: `
    @if (hint(); as hint) {
      <span class="new-session-page__welcome-hint-text">{{ hint }}</span>
    }
    <button type="button" class="new-session-page__incognito-status" [appPopoverTrigger]="note">
      <span>{{ "sessionsView.incognitoLabel" | t }}</span>
      <svg [appIcon]="info"></svg>
    </button>
    <app-popover
      #note
      transient
      panelId="new-session-incognito-note"
      panelClass="new-session-page__incognito-note"
      placement="bottom"
      [label]="'sessionsView.incognitoLabel' | t"
      [open]="control().noteOpen()"
      (openChange)="control().setNoteOpen($event)"
    >
      <ng-template appPopoverBody>
        <!-- A tap anywhere closes it, and so does Escape. -->
        <div (click)="control().setNoteOpen(false)">
          <p>{{ "sessionsView.incognitoDescription" | t }}</p>
          <p>{{ "sessionsView.incognitoLimits" | t }}</p>
        </div>
      </ng-template>
    </app-popover>
  `,
  styleUrl: "./styles/incognito.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "new-session-page__welcome-hint",
    "[class.new-session-page__welcome-hint--floating]": "!hint()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DraftWelcomeHint {
  readonly hint = input<string>();
  readonly control = input.required<VisibilityControl>();
  protected readonly info = iconFor("info");
}
