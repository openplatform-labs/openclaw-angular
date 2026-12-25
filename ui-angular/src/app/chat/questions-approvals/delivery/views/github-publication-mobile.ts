import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type {
  ControlUiSessionBranch,
  ControlUiSessionPullRequests,
} from "@openclaw-src/gateway/control-ui-contract.js";
import { iconData } from "@ui/components/icon-data.ts";
import type { PresentationValue } from "@ui/lib/presentation.ts";
import type { GitHubPublicationView } from "@ui/lib/sessions/github-publication-owner.ts";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { presentationSignal } from "../../../transcript/view/presentation-signal";
import { createPublicationReview } from "../publication";
import { PullRequestDiffText } from "./git-diff-text";
import {
  GitHubPublicationAction,
  GitHubPublicationDetails,
  GitHubPublicationMobileRefresh,
} from "./github-publication";
import { GitHubPublicationAccountSelector } from "./github-publication-accounts";

/** The page of a phone on which the user reviews a publication before it is sent. */
@Component({
  selector: "app-github-publication-mobile",
  imports: [
    GitHubPublicationAccountSelector,
    GitHubPublicationAction,
    GitHubPublicationDetails,
    GitHubPublicationMobileRefresh,
    IconDirective,
    PullRequestDiffText,
  ],
  template: `
    @let view = review.view();
    <div class="github-publication-mobile">
      @if (view.context; as context) {
        <div class="github-publication-mobile__context">
          <div class="github-publication-mobile__repository">{{ context.repository }}</div>
          @if (context.branch) {
            <div class="github-publication-mobile__branch-group">
              <div class="github-publication-mobile__branch">
                <svg [appIcon]="icons.gitBranch"></svg>
                <span>{{ context.branch }}</span>
                @if (context.baseBranch) {
                  <svg [appIcon]="icons.arrowRight"></svg>
                  <span>{{ context.baseBranch }}</span>
                }
              </div>
              @if (context.diff; as diff) {
                <span class="chat-pr__diff"><app-pull-request-diff-text [diff]="diff" /></span>
              }
            </div>
          }
        </div>
      }
      <section class="github-publication-mobile__publication" [attr.aria-label]="view.title">
        <div class="github-publication-mobile__heading">
          <h3>{{ view.title }}</h3>
          <app-github-publication-mobile-refresh [publication]="publication()" />
        </div>
        <app-github-publication-account-selector
          mobile
          [publication]="publication()"
          [presented]="presented()"
        />
        <div class="github-publication-mobile__status" aria-live="polite">
          <app-github-publication-details inline mobile [publication]="publication()" />
          @if (view.unavailable; as unavailable) {
            <div role="alert" class="github-publication-mobile__unavailable">
              <span>{{ unavailable.title }}</span>
              @if (unavailable.error) {
                <span>{{ unavailable.error }}</span>
              }
            </div>
          }
        </div>
        @if (!view.unavailable) {
          <div class="github-publication-mobile__actions">
            <app-github-publication-action
              mobile
              [publication]="publication()"
              [presented]="presented()"
            />
          </div>
        }
      </section>
      @if (view.hide; as hide) {
        <div class="chat-pr-mobile__group chat-pr-mobile__actions">
          <button
            type="button"
            class="chat-pr-mobile__hide"
            [attr.aria-label]="hide.label"
            [disabled]="hide.disabled"
            (click)="review.hideBranch()"
          >
            <svg [appIcon]="icons.eyeOff"></svg>
            <span>{{ hide.text }}</span>
          </button>
        </div>
      }
    </div>
  `,
  styleUrls: [
    "./styles/publication-mobile.css",
    "./styles/publication.css",
    "./styles/pull-request-row.css",
    "./styles/pull-request-mobile.css",
  ],
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GitHubPublicationMobile {
  readonly publication = input.required<GitHubPublicationView>();
  readonly presented = input.required<PresentationValue>();
  readonly branch = input<ControlUiSessionBranch | null>();
  readonly repository = input<ControlUiSessionPullRequests["repository"]>();
  /** Without it the page has no button to hide the branch. */
  readonly onDismissBranch = input<(branch: ControlUiSessionBranch) => void>();

  protected readonly icons = iconData;
  private readonly shown = presentationSignal(this.presented);
  protected readonly review = createPublicationReview(
    computed(() => ({
      publication: this.publication(),
      presented: this.shown(),
      branch: this.branch(),
      repository: this.repository(),
      onDismissBranch: this.onDismissBranch(),
    })),
  );
}
