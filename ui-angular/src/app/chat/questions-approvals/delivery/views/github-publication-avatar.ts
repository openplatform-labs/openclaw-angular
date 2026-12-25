import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  ViewEncapsulation,
} from "@angular/core";
import type { PublicationIdentity } from "../publication";

/** The picture of a GitHub account, or its initials when the picture cannot be loaded. */
@Component({
  selector: "app-github-publication-avatar",
  template: `
    <span class="github-publication-mobile__avatar" aria-hidden="true">
      @if (url(); as url) {
        <img alt="" referrerpolicy="no-referrer" [src]="url" (error)="failed.set(true)" />
      } @else {
        {{ account().initials }}
      }
    </span>
  `,
  styleUrl: "./styles/publication-mobile.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GitHubPublicationAvatar {
  readonly account = input.required<PublicationIdentity>();

  protected readonly failed = linkedSignal({
    source: () => this.account().avatarUrl,
    computation: () => false,
  });
  protected readonly url = computed(() => (this.failed() ? undefined : this.account().avatarUrl));
}
