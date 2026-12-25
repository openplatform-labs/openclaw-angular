import { NgTemplateOutlet } from "@angular/common";
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  Directive,
  inject,
  input,
  TemplateRef,
  ViewEncapsulation,
} from "@angular/core";
import type { ControlUiSessionPullRequest } from "@openclaw-src/gateway/control-ui-contract.js";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { iconData } from "@ui/components/icon-data.ts";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { Button } from "../../../../shared/ui/button";
import { createCiDetails, type CiJobView } from "../ci";
import { CiCheckStatus } from "./check-status";

@Directive({ selector: "ng-template[appCiJob]" })
class CiJobTemplate {
  readonly template = inject<TemplateRef<{ $implicit: CiJobView }>>(TemplateRef);

  static ngTemplateContextGuard(
    _directive: CiJobTemplate,
    context: unknown,
  ): context is { $implicit: CiJobView } {
    return true;
  }
}

/** The jobs and steps behind the checks of a pull request. Reads them only while `presented`. */
@Component({
  selector: "openclaw-chat-ci-details",
  imports: [Button, CiCheckStatus, CiJobTemplate, IconDirective, NgTemplateOutlet],
  templateUrl: "./chat-ci-details.html",
  styleUrl: "./styles/ci-details.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatCiDetails {
  readonly gateway = input<ApplicationGateway>();
  readonly pullRequest = input<ControlUiSessionPullRequest>();
  readonly sessionKey = input("");
  /** On screen, in an open menu or page. */
  readonly presented = input(true, { transform: booleanAttribute });
  /** In a menu, whose keys then reach the summaries. */
  readonly menuControls = input(false, { transform: booleanAttribute });
  /** Closes what holds the details, because they belong to another session now. */
  readonly close = input<() => void>();

  protected readonly icons = iconData;
  protected readonly details = createCiDetails({
    gateway: this.gateway,
    pullRequest: this.pullRequest,
    sessionKey: this.sessionKey,
    visible: this.presented,
    close: () => this.close()?.(),
  });
}
