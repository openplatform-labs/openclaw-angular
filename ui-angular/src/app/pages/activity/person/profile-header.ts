import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { hasOperatorAdminAccess } from "@ui/app/operator-access.ts";
import { registerActivityEnglish } from "@ui/i18n/locales/en-activity.ts";
import {
  presenceViewerLabel,
  profilePresenceViewer,
  type PresenceViewer,
} from "@ui/lib/presence-users.ts";
import { projectApplicationConfig, projectGateway } from "@ui/lib/reactive/application.ts";
import { i18nRevision, registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { accessPageHref } from "@ui/pages/access/access-location.ts";
import { roleName } from "@ui/pages/access/people-format.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { ViewerAvatar } from "../../../shared/identity/viewer-avatar";
import { iconFor } from "../../../shared/ui/icons";
import { ActivityPersonPresence } from "./person-presence";
import { injectPersonProfile } from "./profile-viewer";

registerEnglishCatalog(registerActivityEnglish);

/** Who the page is about: picture, name, role and presence. */
@Component({
  selector: "app-activity-profile-header",
  imports: [ActivityPersonPresence, IconDirective, TranslatePipe, ViewerAvatar],
  template: `
    <header class="activity-profile__header" [attr.data-activity-identity]="person().id">
      <span class="activity-profile__avatar">
        <openclaw-viewer-avatar
          variant="profile"
          [identity]="{ type: 'profile', id: person().id }"
          [user]="shown()"
        />
      </span>
      <div class="activity-profile__identity">
        <div class="activity-profile__name-line">
          <h1 class="activity-profile__name">
            <span class="activity-profile__label" [attr.title]="label()">{{ label() }}</span>
            @if (role(); as role) {
              <span class="activity-profile__role" [attr.data-role]="role">
                @if (role === "admin") {
                  <svg [appIcon]="icons.admin"></svg>
                }
                {{ roleName(role) }}
              </span>
            }
          </h1>
          @if (canManage()) {
            <a
              class="activity-profile__manage"
              data-app-route
              [href]="manageHref()"
              [attr.aria-label]="'activity.profile.manageAccess' | t"
            >
              <svg [appIcon]="icons.manage"></svg>
              <span>{{ "activity.profile.manageAccess" | t }}</span>
            </a>
          }
        </div>
        <app-activity-person-presence [person]="person()" [revision]="revision()" />
      </div>
    </header>
  `,
  styleUrl: "../styles/profile.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivityProfileHeader {
  readonly person = input.required<PresenceViewer>();
  readonly revision = input<unknown>();

  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly profile = injectPersonProfile(() => this.person().id);
  protected readonly icons = { admin: iconFor("shield"), manage: iconFor("keyRound") };
  protected readonly roleName = roleName;

  protected readonly role = computed(() => this.profile()?.effectiveRole ?? this.profile()?.role);
  protected readonly shown = computed(() => {
    const profile = this.profile();
    return this.person().name || !profile ? this.person() : profilePresenceViewer(profile);
  });
  protected readonly label = computed(() => {
    i18nRevision();
    return presenceViewerLabel(this.shown());
  });
  protected readonly canManage = computed(
    () =>
      projectApplicationConfig(this.context.config).read().openclawIdEnabled === true &&
      hasOperatorAdminAccess(
        projectGateway(this.context.gateway).read().snapshot.hello?.auth ?? null,
      ),
  );
  protected readonly manageHref = computed(() =>
    accessPageHref(this.context.basePath, { member: this.person().id }),
  );
}
