import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  Directive,
  type ElementRef,
  input,
  output,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { registerActivityEnglish } from "@ui/i18n/locales/en-activity.ts";
import {
  presenceViewerActivity,
  type PresenceActivity,
  type PresenceViewer,
} from "@ui/lib/presence-users.ts";
import { i18nRevision, registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { MenuHeading } from "../../../shared/floating/menu-heading";
import { Popover, PopoverBody, PopoverTrigger } from "../../../shared/floating/popover";
import { AvatarStatus } from "../../../shared/identity/avatar-status";
import { ViewerAvatar } from "../../../shared/identity/viewer-avatar";
import { iconFor } from "../../../shared/ui/icons";
import { compactPersonLabel, isUnresolvedPerson } from "../row/person-label";
import { UnknownPersonAvatar } from "../row/unknown-person-avatar";

registerEnglishCatalog(registerActivityEnglish);

export type ActivityPerson = PresenceViewer & { readonly count: number };

type PersonRow = {
  readonly id: string;
  readonly viewer: ActivityPerson;
  readonly label: string;
  readonly unresolved: boolean;
  /** Only for somebody who is connected. */
  readonly activity: PresenceActivity | undefined;
};

@Directive({ selector: "ng-template[appPersonRow]" })
class PersonRowTemplate {
  static ngTemplateContextGuard(
    _directive: PersonRowTemplate,
    context: unknown,
  ): context is { $implicit: PersonRow } {
    return true;
  }
}

/** Opens a list of the people in this period, with the number of their sessions. */
@Component({
  selector: "app-activity-people-control",
  imports: [
    AvatarStatus,
    IconDirective,
    MenuHeading,
    NgTemplateOutlet,
    PersonRowTemplate,
    Popover,
    PopoverBody,
    PopoverTrigger,
    TranslatePipe,
    UnknownPersonAvatar,
    ViewerAvatar,
  ],
  templateUrl: "./people-control.html",
  styleUrls: ["../styles/controls.css", "../styles/people.css"],
  encapsulation: ViewEncapsulation.None,
  host: { class: "activity-feed__people-control" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivityPeopleControl {
  readonly people = input.required<readonly ActivityPerson[]>();
  readonly personId = input<string | null>(null);
  readonly totalSessions = input<number>();
  /** The Gateway did not look at every session. */
  readonly incomplete = input(false);
  /** Changes when somebody counts as idle, which happens without a message. */
  readonly revision = input<unknown>();
  readonly personSelect = output<string | null>();

  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>("trigger");
  private readonly popover = viewChild.required(Popover);
  protected readonly chevron = iconFor("chevronDown");

  private readonly rows = computed(() => {
    i18nRevision();
    this.revision();
    return this.people().map((viewer): PersonRow => ({
      id: viewer.id,
      viewer,
      label: compactPersonLabel(viewer),
      unresolved: isUnresolvedPerson(viewer),
      activity: viewer.entries?.length ? presenceViewerActivity(viewer) : undefined,
    }));
  });
  protected readonly resolved = computed(() => this.rows().filter((row) => !row.unresolved));
  protected readonly unresolved = computed(() => this.rows().filter((row) => row.unresolved));

  focus(options?: FocusOptions): void {
    this.trigger().nativeElement.focus(options);
  }

  protected select(personId: string | null): void {
    this.popover().close("return");
    this.personSelect.emit(personId);
  }
}
