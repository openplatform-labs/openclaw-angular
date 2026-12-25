import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import type { GitDiffView } from "../pull-requests";

/** `+12 −3`, from a view model. `app-session-git-diff` does the same for plain numbers. */
@Component({
  selector: "app-pull-request-diff-text",
  template: `
    @if (diff().additions; as additions) {
      <span class="chat-pr__additions">{{ additions }}</span>
    }
    {{ " " }}
    @if (diff().deletions; as deletions) {
      <span class="chat-pr__deletions">{{ deletions }}</span>
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PullRequestDiffText {
  readonly diff = input.required<GitDiffView>();
}
