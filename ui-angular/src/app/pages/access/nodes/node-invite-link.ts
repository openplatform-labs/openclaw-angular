import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  signal,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { CreatedNodeInvite } from "@ui/pages/access/nodes.ts";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { focusCarbon } from "../people/focus-carbon";

/** The private link of a new node, and the commands that contain it. It takes the focus of the form. */
@Component({
  selector: "app-access-node-link",
  imports: [CdsButton, InlineAlert],
  template: `
    <p class="ocid-access__hint">
      Send this link to the computer you want to add. On that computer, run
      <code>openclaw node join '&lt;link&gt;'</code> to request access.
    </p>
    <pre class="ocid-node-dialog__command"><code>{{ invite().joinLink }}</code></pre>
    <cds-button #copyLink size="sm" (click)="copy(invite().joinLink)">Copy invite link</cds-button>
    @if (invite().commands !== undefined) {
      <details class="ocid-access__details">
        <summary>Use the command line</summary>
        @if (invite().commands; as commands) {
          <p class="ocid-access__hint">
            Run this in a POSIX shell on the computer you want to add. It installs and starts the
            node service after approval.
          </p>
          <pre class="ocid-node-dialog__command"><code>{{ commands.command }}</code></pre>
          <cds-button size="sm" kind="tertiary" (click)="copy(commands.command)"
            >Copy command</cds-button
          >
          <p class="ocid-access__hint">Already have OpenClaw installed?</p>
          <pre class="ocid-node-dialog__command"><code>{{ commands.installedCommand }}</code></pre>
          <cds-button size="sm" kind="tertiary" (click)="copy(commands.installedCommand)"
            >Copy installed command</cds-button
          >
        } @else {
          <app-inline-alert tone="info" role="none"
            >Configure the OpenClaw ID Discovery address on the Gateway to get a
            command.</app-inline-alert
          >
        }
      </details>
    }
    <p class="ocid-access__hint">
      Keep this link private. It works once and expires in {{ countdown() }}.
    </p>
    <p role="status">{{ copyStatus() }}</p>
  `,
  styleUrls: ["../styles/dialogs.css", "../styles/details.css"],
  encapsulation: ViewEncapsulation.None,
  host: { class: "ocid-node-dialog__part" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NodeInviteLink {
  readonly invite = input.required<CreatedNodeInvite>();
  readonly countdown = input.required<string>();
  protected readonly copyStatus = signal("");
  private readonly copyLink =
    viewChild.required<ElementRef<HTMLElementTagNameMap["cds-button"]>>("copyLink");

  constructor() {
    afterNextRender(() => focusCarbon(this.copyLink()));
  }

  protected async copy(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.copyStatus.set("Copied");
    } catch {
      this.copyStatus.set("Could not copy. Select and copy it above.");
    }
  }
}
