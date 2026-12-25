import { ChangeDetectionStrategy, Component } from "@angular/core";
import { buildExternalLinkRel, EXTERNAL_LINK_TARGET } from "@ui/lib/external-link.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";

@Component({
  selector: "app-update-guide-link",
  imports: [TranslatePipe],
  template: `
    {{ "newSession.reconnectAction" | t }}
    <a
      href="https://docs.openclaw.ai/install/updating/automatic-updates#update-a-node-by-hand"
      [target]="target"
      [rel]="rel"
      >{{ "common.learnMore" | t }}</a
    >
  `,
  host: { "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UpdateGuideLink {
  protected readonly target = EXTERNAL_LINK_TARGET;
  protected readonly rel = buildExternalLinkRel();
}

/** How to update another computer without the button. */
@Component({
  selector: "app-update-commands",
  imports: [TranslatePipe, UpdateGuideLink],
  template: `
    <div>{{ "newSession.updateAction" | t }}</div>
    <code class="new-session-page__command">openclaw node stop</code>
    <code class="new-session-page__command">openclaw update</code>
    <code class="new-session-page__command">openclaw node start</code>
    <app-update-guide-link />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UpdateCommands {}
