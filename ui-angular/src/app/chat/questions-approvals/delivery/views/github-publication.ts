import { NgTemplateOutlet } from "@angular/common";
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import type { PresentationValue } from "@ui/lib/presentation.ts";
import type { GitHubPublicationView } from "@ui/lib/sessions/github-publication-owner.ts";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../../shared/floating/tooltip.directive";
import { Spinner } from "../../../../shared/ui/spinner";
import { createPublicationControls } from "../publication";
import { GitHubPublicationAccountSelector } from "./github-publication-accounts";

/** Publish, confirm, check again or start anew: the one step that is possible now. */
@Component({
  selector: "app-github-publication-action",
  imports: [GitHubPublicationAccountSelector, IconDirective, Spinner, Tooltip],
  templateUrl: "./github-publication-action.html",
  styleUrls: ["./styles/publication.css", "./styles/pull-request-row.css"],
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GitHubPublicationAction {
  readonly publication = input.required<GitHubPublicationView>();
  readonly presented = input<PresentationValue | undefined>(true);
  readonly mobile = input(false, { transform: booleanAttribute });
  readonly accountSelector = input(true, { transform: booleanAttribute });
  readonly publishLabel = input<string>();
  readonly pendingLabel = input<string>();

  protected readonly icons = iconData;
  protected readonly controls = createPublicationControls({
    publication: this.publication,
    mobile: this.mobile,
    publishLabel: this.publishLabel,
    pendingLabel: this.pendingLabel,
  });
}

/** The outcome of a publication, what is in its way, and what the user confirms. */
@Component({
  selector: "app-github-publication-details",
  imports: [IconDirective, NgTemplateOutlet],
  templateUrl: "./github-publication-details.html",
  styleUrl: "./styles/publication.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GitHubPublicationDetails {
  readonly publication = input.required<GitHubPublicationView>();
  /** Without the disclosure around the message. */
  readonly inline = input(false, { transform: booleanAttribute });
  readonly mobile = input(false, { transform: booleanAttribute });
  /** In a menu, whose keys then reach the summaries. */
  readonly menuControls = input(false, { transform: booleanAttribute });

  protected readonly icons = iconData;
  protected readonly controls = createPublicationControls({
    publication: this.publication,
    mobile: this.mobile,
  });
}

/** Reads the publication again, from the heading of the phone view. */
@Component({
  selector: "app-github-publication-mobile-refresh",
  imports: [IconDirective],
  template: `
    @if (controls.view()?.refresh; as refresh) {
      <button
        type="button"
        class="chat-pr__publication-refresh"
        [attr.aria-label]="refresh.label"
        [disabled]="refresh.disabled"
        (click)="controls.run('refresh')"
      >
        <svg [appIcon]="icon"></svg>
      </button>
    }
  `,
  styleUrls: ["./styles/publication.css", "./styles/publication-mobile.css"],
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GitHubPublicationMobileRefresh {
  readonly publication = input.required<GitHubPublicationView>();

  protected readonly icon = iconData.refresh;
  protected readonly controls = createPublicationControls({
    publication: this.publication,
    mobile: true,
  });
}
