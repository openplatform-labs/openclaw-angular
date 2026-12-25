import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { ThemeBrandIcon } from "../../../shared/brand/theme-brand-icon";
import { themeBranding } from "../../../shared/brand/theme-branding";
import { avatarPicture } from "../../../shared/identity/avatar-picture";

/** The picture of the agent, or the icon of OpenClaw where there is none. */
@Component({
  selector: "app-tab-icon-avatar",
  imports: [ThemeBrandIcon],
  template: `
    @if (picture.shown()) {
      <img
        class="identity-avatar__image"
        alt=""
        decoding="async"
        referrerpolicy="no-referrer"
        [attr.src]="picture.src()"
        (load)="picture.loaded()"
        (error)="picture.failed()"
      />
    }
    <span class="identity-avatar__fallback">
      @if (ownArtwork()) {
        <img alt="" [src]="fallbackUrl()" />
      } @else {
        <openclaw-theme-brand-icon />
      }
    </span>
  `,
  styleUrl: "../../../shared/identity/styles/identity-avatar.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "identity-avatar--agent settings-tab-icon__preview",
    "aria-hidden": "true",
    "[class.is-fallback]": 'state() === "none" || state() === "failed"',
    "[class.is-pending]": 'state() === "pending"',
    "[attr.data-avatar-state]": "state()",
    "[attr.data-avatar-shape]": "shape()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TabIconAvatar {
  readonly imageUrl = input<string | null>(null);
  readonly shape = input<"square" | "circle">("square");
  readonly fallbackUrl = input.required<string>();

  protected readonly picture = avatarPicture(() => ({ imageUrl: this.imageUrl(), pending: false }));
  protected readonly state = this.picture.state;
  private readonly branding = themeBranding();
  protected readonly ownArtwork = computed(() => {
    const { brandIcon } = this.branding();
    return brandIcon === "claw" || brandIcon === "mark";
  });
}
