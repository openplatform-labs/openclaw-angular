import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { avatarPicture, identityAvatarView } from "./avatar-picture";

/**
 * The picture and the name of someone who is mentioned in a text. The "@" is there for copying
 * and searching only.
 */
@Component({
  selector: "openclaw-person-reference-label",
  template: `<span
      class="markdown-person-reference__avatar"
      aria-hidden="true"
      [class.is-pending]="picture.state() === 'pending'"
      [class.is-fallback]="picture.state() === 'none' || picture.state() === 'failed'"
      [attr.data-avatar-state]="picture.state()"
      [attr.data-initials]="view().fallback.initials"
    >
      @if (picture.shown()) {
        <img
          alt=""
          decoding="async"
          referrerpolicy="no-referrer"
          [attr.src]="picture.src()"
          (load)="picture.loaded()"
          (error)="picture.failed()"
        />
      }
    </span>
    @if (hasPrefix()) {
      <span class="markdown-person-reference__prefix" aria-hidden="true">&#64;</span>
    }
    <span>{{ name() }}</span>`,
  styleUrl: "./styles/person-reference.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PersonReferenceLabel {
  readonly profileId = input.required<string>();
  readonly label = input.required<string>();
  readonly avatarUrl = input<string>();

  protected readonly hasPrefix = computed(() => this.label().startsWith("@"));
  protected readonly name = computed(() => this.label().replace(/^@/u, ""));
  protected readonly view = identityAvatarView(() => ({
    id: this.profileId(),
    identity: { type: "profile", id: this.profileId() },
    name: this.name(),
    profileAvatarUrl: this.avatarUrl(),
  }));
  protected readonly picture = avatarPicture(this.view);
}
