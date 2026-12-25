import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { roleText } from "@ui/pages/access/access-text.ts";
import type { NodeInvite } from "@ui/pages/access/types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { InlineAlert } from "../../../shared/ui/inline-alert";

/** What gives a node files, commands or approvals of its computer. */
function isSensitive(name: string): boolean {
  return (
    name === "system.run" ||
    name === "browser.proxy" ||
    name.startsWith("fs.") ||
    name.includes("exec.approval") ||
    name.includes("execApproval") ||
    name.startsWith("system.execApprovals")
  );
}

/** A node that wants to join: the whole code to compare, and everything that it declares. */
@Component({
  selector: "app-access-node-review",
  imports: [InlineAlert, TranslatePipe],
  template: `
    <div class="ocid-access__title">
      {{ pending().description.display_name }} · {{ pending().description.platform }}
    </div>
    <p class="ocid-access__hint">
      Name and platform are self-reported. Review every command and capability before allowing
      access.
    </p>
    @if (linked()) {
      <app-inline-alert tone="info" role="none">{{
        "accessPage.linkedNodeReview" | t
      }}</app-inline-alert>
    }
    <div class="ocid-node-dialog__compare">
      <strong class="ocid-node-dialog__code" dir="ltr">{{ code() }}</strong>
      <p>{{ instruction() }}</p>
    </div>
    @for (group of surface(); track group.title) {
      <section>
        <h3>{{ group.title }}</h3>
        <ul class="ocid-node-dialog__surface">
          @for (entry of group.entries; track entry.name) {
            <li [class.ocid-node-dialog__sensitive]="entry.sensitive">
              <code>{{ entry.name }}</code>{{ entry.sensitive ? " · Sensitive access" : "" }}
            </li>
          } @empty {
            <li>None declared</li>
          }
        </ul>
      </section>
    }
    <p class="ocid-access__hint">
      Only this declared surface is approved. Execution policy and local approvals still apply;
      additional capabilities need separate approval.
    </p>
  `,
  styleUrl: "../styles/dialogs.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "ocid-node-dialog__part" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NodeReview {
  readonly pending = input.required<NonNullable<NodeInvite["pending"]>>();
  /** The node replaces the tools of a device of the owner. */
  readonly linked = input(false, { transform: flag });

  /** Never shortened. */
  protected readonly code = computed(() =>
    this.pending().verificationCode.replace(/^(\d{3})(\d{3})$/u, "$1-$2"),
  );
  protected readonly instruction = computed(() =>
    this.pending().verificationCode.includes("-")
      ? roleText("compareNode")
      : "Compare all 6 digits with the node’s terminal. Approve only if they match.",
  );
  protected readonly surface = computed(() => {
    const { commands, caps } = this.pending().description;
    const entries = (names: readonly string[]) =>
      [...new Set(names)].map((name) => ({ name, sensitive: isSensitive(name) }));
    return [
      { title: "Commands", entries: entries(commands) },
      { title: "Capabilities", entries: entries(caps) },
    ];
  });
}
