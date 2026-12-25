import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { ControlUiSessionPullRequest } from "@openclaw-src/gateway/control-ui-contract.js";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { lazyComponent } from "../../../../shared/content-views/lazy-component";
import { ChatImportBoundary } from "../../../tools/cards/chat-import-boundary";

const details = lazyComponent(() =>
  import("./chat-ci-details").then((module) => module.ChatCiDetails),
);
const automation = lazyComponent(() =>
  import("./chat-ci-automation").then((module) => module.ChatCiAutomation),
);

const TEMPLATE = `
  <app-chat-import-boundary inline [source]="source" [inputs]="inputs()" [fallback]="loading" />
  <ng-template #loading>
    <div class="chat-ci__notice" role="status">{{ "common.loading" | t }}</div>
  </ng-template>
`;

/** `openclaw-chat-ci-details`, loaded when it is shown first. */
@Component({
  selector: "app-chat-ci-details-panel",
  imports: [ChatImportBoundary, TranslatePipe],
  template: TEMPLATE,
  styleUrl: "./styles/ci-details.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatCiDetailsPanel {
  readonly pullRequest = input.required<ControlUiSessionPullRequest>();
  readonly gateway = input<ApplicationGateway>();
  readonly sessionKey = input("");
  readonly presented = input(true, { transform: booleanAttribute });
  readonly menuControls = input(false, { transform: booleanAttribute });
  readonly close = input<() => void>();

  protected readonly source = details;
  protected readonly inputs = computed(() => ({
    pullRequest: this.pullRequest(),
    gateway: this.gateway(),
    sessionKey: this.sessionKey(),
    presented: this.presented(),
    menuControls: this.menuControls(),
    close: this.close(),
  }));
}

/** `openclaw-chat-ci-automation`, loaded when it is shown first. */
@Component({
  selector: "app-chat-ci-automation-panel",
  imports: [ChatImportBoundary, TranslatePipe],
  template: TEMPLATE,
  styleUrl: "./styles/ci-details.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatCiAutomationPanel {
  readonly pullRequest = input.required<ControlUiSessionPullRequest>();
  readonly gateway = input<ApplicationGateway>();
  readonly sessionKey = input("");
  readonly sessionId = input("");
  readonly presented = input(true, { transform: booleanAttribute });
  readonly menuPresentation = input(false, { transform: booleanAttribute });
  readonly close = input<() => void>();

  protected readonly source = automation;
  protected readonly inputs = computed(() => ({
    pullRequest: this.pullRequest(),
    gateway: this.gateway(),
    sessionKey: this.sessionKey(),
    sessionId: this.sessionId(),
    presented: this.presented(),
    menuPresentation: this.menuPresentation(),
    close: this.close(),
  }));
}
