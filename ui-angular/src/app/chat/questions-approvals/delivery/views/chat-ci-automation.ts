import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { ControlUiSessionPullRequest } from "@openclaw-src/gateway/control-ui-contract.js";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { Button } from "../../../../shared/ui/button";
import { Checkbox } from "../../../../shared/ui/checkbox";
import { iconFor } from "../../../../shared/ui/icons";
import { SwitchIndicator } from "../../../../shared/ui/switch-indicator";
import { createCiAutomation } from "../ci";

let instances = 0;

/** Fix the checks, merge and archive by themselves: the automations of one pull request. */
@Component({
  selector: "openclaw-chat-ci-automation",
  imports: [Button, Checkbox, IconDirective, SwitchIndicator],
  templateUrl: "./chat-ci-automation.html",
  styleUrl: "./styles/ci-automation.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatCiAutomation {
  readonly gateway = input<ApplicationGateway>();
  readonly pullRequest = input<ControlUiSessionPullRequest>();
  readonly sessionKey = input("");
  readonly sessionId = input("");
  /** On screen, in an open menu or page. */
  readonly presented = input(true, { transform: booleanAttribute });
  /** Rows with an icon, a description and a switch, for a menu and for a phone. */
  readonly menuPresentation = input(false, { transform: booleanAttribute });
  /** Closes what holds the panel, because it belongs to another session now. */
  readonly close = input<() => void>();

  protected readonly id = `ci-automation-${(instances += 1)}-`;
  protected readonly iconFor = iconFor;
  protected readonly automation = createCiAutomation({
    gateway: this.gateway,
    pullRequest: this.pullRequest,
    sessionKey: this.sessionKey,
    sessionId: this.sessionId,
    visible: this.presented,
    close: () => this.close()?.(),
  });

  /** The box always follows the view model, which shows the change until it is refused. */
  protected readonly changeBox = {
    autoFix: (enabled: boolean) => this.changed("autoFix", enabled),
    autoMerge: (enabled: boolean) => this.changed("autoMerge", enabled),
    autoArchive: (enabled: boolean) => this.changed("autoArchive", enabled),
  };

  private changed(option: "autoFix" | "autoMerge" | "autoArchive", enabled: boolean): boolean {
    this.automation.change(option, enabled);
    return false;
  }
}
