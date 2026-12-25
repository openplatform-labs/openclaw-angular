import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import type { GitHubPublicationView } from "@ui/lib/sessions/github-publication-owner.ts";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { GitHubPublicationAction, GitHubPublicationDetails } from "./github-publication";

/** `ChatFooter.publications`: those that wait for an answer first, and three until asked. */
export interface PublicationConfirmationsView {
  readonly rows: readonly {
    readonly key: unknown;
    readonly branch: string | undefined;
    readonly publication: GitHubPublicationView;
  }[];
  readonly toggle: { readonly expanded: boolean; readonly label: string; run(): void } | undefined;
}

/** The publications of a session and its tasks, above the composer. */
@Component({
  selector: "app-chat-publication-confirmations",
  imports: [GitHubPublicationAction, GitHubPublicationDetails, IconDirective],
  template: `
    @for (row of publications().rows; track row.key) {
      <article class="chat-pr" [attr.data-publication-task]="row.publication.result?.requestId">
        <span class="chat-pr__link chat-pr__link--static">
          <span class="chat-pr__icon" aria-hidden="true"><svg [appIcon]="icon"></svg></span>
          <span class="chat-pr__identity">
            <span class="chat-pr__branch">{{ row.branch }}</span>
          </span>
        </span>
        <div class="chat-pr__meta">
          <app-github-publication-action
            [publication]="row.publication"
            [presented]="presented()"
          />
        </div>
        <app-github-publication-details [publication]="row.publication" />
      </article>
    }
    @if (publications().toggle; as toggle) {
      <button
        type="button"
        class="session-suggestions__more"
        [attr.aria-expanded]="toggle.expanded"
        (click)="toggle.run()"
      >
        {{ toggle.label }}
      </button>
    }
  `,
  styleUrls: ["./styles/pull-request-row.css", "./styles/publication-list.css"],
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPublicationConfirmations {
  readonly publications = input.required<PublicationConfirmationsView>();
  readonly presented = input(true, { transform: booleanAttribute });

  protected readonly icon = iconData.gitPullRequest;
}
