import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from "@angular/core";
import type { PresentationValue } from "@ui/lib/presentation.ts";
import type { PullRequestListView } from "../pull-requests";
import { GitHubPublicationAction, GitHubPublicationDetails } from "./github-publication";

/** A publication that needs attention below the pull requests. A failure is history: closed. */
@Component({
  selector: "app-publication-recovery",
  imports: [GitHubPublicationAction, GitHubPublicationDetails, NgTemplateOutlet],
  template: `
    @let current = recovery();
    @if (current.summary) {
      <details class="chat-pr__publication-history">
        <summary>{{ current.summary }}</summary>
        <ng-container [ngTemplateOutlet]="content" />
      </details>
    } @else {
      <ng-container [ngTemplateOutlet]="content" />
    }
    <ng-template #content>
      <div class="chat-pr__publication-recovery">
        <app-github-publication-details
          [publication]="current.publication"
          [inline]="current.summary !== undefined"
        />
        @if (current.showsAction) {
          <div>
            <app-github-publication-action
              [publication]="current.publication"
              [presented]="presented()"
            />
          </div>
        }
      </div>
    </ng-template>
  `,
  styleUrl: "./styles/publication.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PublicationRecovery {
  readonly recovery = input.required<NonNullable<PullRequestListView["recovery"]>>();
  readonly presented = input<PresentationValue | undefined>(true);
}
