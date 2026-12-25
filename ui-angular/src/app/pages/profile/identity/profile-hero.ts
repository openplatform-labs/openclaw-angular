import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import {
  AgentIdentityAvatar,
  type AgentIdentity,
} from "../../../shared/identity/agent-identity-avatar";
import { ViewerAvatar, type FacepileUser } from "../../../shared/identity/viewer-avatar";
import { SettingsGroup } from "../../../shared/settings-kit/settings-section";
import { ProfileIdentityStore } from "../state/identity.store";

/** Who is signed in, or the default agent while the gateway does not know. */
@Component({
  selector: "app-profile-hero",
  imports: [AgentIdentityAvatar, SettingsGroup, ViewerAvatar],
  template: `
    @if (hero(); as hero) {
      <app-settings-group>
        <section class="profile-hero">
          <div class="profile-hero__avatar">
            @if (user(); as user) {
              <openclaw-viewer-avatar variant="profile" [user]="user" />
            } @else if (agent(); as agent) {
              <openclaw-agent-identity-avatar [agent]="agent" />
            }
          </div>
          <div class="profile-hero__name">{{ hero.name }}</div>
          <div class="profile-hero__handle">
            @if (hero.handle) {
              <span class="profile-hero__email">{{ hero.handle }}</span>
            }
            <span class="profile-hero__badge">{{ hero.brandName }}</span>
          </div>
        </section>
      </app-settings-group>
    }
  `,
  styleUrl: "./profile-hero.css",
  host: { "[style.display]": "hero() ? 'block' : 'none'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfileHero {
  protected readonly hero = inject(ProfileIdentityStore).hero;
  protected readonly user = computed((): FacepileUser | null => {
    const hero = this.hero();
    return hero?.kind === "user" ? { ...hero.user, name: hero.name, watchedSessions: [] } : null;
  });
  protected readonly agent = computed((): AgentIdentity | null => {
    const hero = this.hero();
    return hero?.kind === "agent"
      ? {
          id: hero.id,
          name: hero.name,
          avatar: hero.avatar,
          textAvatar: hero.textAvatar,
        }
      : null;
  });
}
