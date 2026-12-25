import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { personActivityLink, personActivityRouting } from "@ui/components/person-activity-link.ts";
import { profileAvatarUrl } from "@ui/lib/profile-directory.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { type FacepileUser, ViewerAvatar } from "../../../shared/identity/viewer-avatar";
import type { RoleProfile } from "../state/roles.state";

export function profileLabel(profile: RoleProfile): string {
  return profile.displayName ?? profile.githubIdentity?.login ?? profile.emails[0] ?? profile.id;
}

/** The picture of a person. Decoration: write the name next to it. */
@Component({
  selector: "app-role-avatar",
  imports: [ViewerAvatar],
  template: `<openclaw-viewer-avatar
    class="roles-avatar"
    variant="footer"
    decorative
    [user]="user()"
  />`,
  styleUrl: "../styles/role-person.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "roles-avatar-slot", "aria-hidden": "true" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleAvatar {
  readonly profile = input.required<RoleProfile>();

  protected readonly user = computed((): FacepileUser => {
    const profile = this.profile();
    return {
      id: profile.id,
      identity: { type: "profile", id: profile.id },
      name: profileLabel(profile),
      avatarUrl: profileAvatarUrl(profile),
      watchedSessions: [],
    };
  });
}

/** Someone who has the role, and why. The name leads to what they do. */
@Component({
  selector: "app-role-person",
  imports: [RoleAvatar, TranslatePipe],
  template: `
    <app-role-avatar [profile]="profile()" />
    <span class="roles-person__text">
      @if (link(); as target) {
        <a class="roles-person__name" [attr.href]="target.href" (click)="target.open($event)">{{
          name()
        }}</a>
      } @else {
        <span class="roles-person__name">{{ name() }}</span>
      }
      <span class="roles-person__source">{{ source() | t }}</span>
    </span>
  `,
  host: { class: "roles-person" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RolePerson {
  readonly profile = input.required<RoleProfile>();

  private readonly routing = personActivityRouting(inject(APPLICATION_CONTEXT));
  protected readonly name = computed(() => profileLabel(this.profile()));
  protected readonly link = computed(() =>
    personActivityLink(this.profile().id, this.routing, this.name()),
  );
  protected readonly source = computed(() => {
    switch (this.profile().roleSource) {
      case "githubLogin":
        return "rolesPage.sourceGithubLogin";
      case "default":
        return "rolesPage.sourceDefault";
      default:
        return "rolesPage.sourceAssigned";
    }
  });
}

/** The first three of the people who have a role. */
@Component({
  selector: "app-role-facepile",
  imports: [RoleAvatar],
  template: `
    @for (profile of people().slice(0, 3); track profile.id) {
      <app-role-avatar [profile]="profile" />
    }
  `,
  host: { class: "roles-facepile", "aria-hidden": "true" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleFacepile {
  readonly people = input.required<readonly RoleProfile[]>();
}
