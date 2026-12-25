import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, inject, Injector, input } from "@angular/core";
import type { ChatDetailsProps } from "@ui/pages/chat/components/chat-details-types.ts";
import { ChatDetails } from "../../app/chat/details/shell";
import { ChatDetailsDesktopContent } from "../../app/chat/details/shell/chat-details-desktop-body";
import { ChatDetailsProgress } from "../../app/chat/details/shell/chat-details-progress";
import { ChatDetailsSession } from "../../app/chat/details/shell/chat-details-session";
import { DialogHost } from "../../app/shared/dialogs/dialog-host";
import { GalleryState } from "../gallery-state";
import {
  type Answers,
  BRANCH_DETAILS,
  BROKEN,
  detailsApp,
  EMPTY,
  FULL,
  FULL_DETAILS,
  PENDING_DETAILS,
  PLAIN_DETAILS,
  withGateway,
} from "./chat-details-fixtures";

/** A pane with a conversation, which leaves room for the details when it is wide enough. */
@Component({
  selector: "gallery-details-pane",
  imports: [ChatDetails],
  template: `
    <div #pane class="pane sidebar-region">
      <header #header class="chat-pane__header">
        <span>Release notes</span>
        <span class="chat-pane__header-trailing">
          <openclaw-chat-details
            [chat]="details()"
            [elements]="{ pane, header, frame, footer }"
            [presentation]="true"
            [mobile]="false"
            [nativePresentation]="desktop() ? 'desktop' : undefined"
            [conversationVisible]="true"
            [conversationMain]="true"
            [emptySidebar]="true"
          />
        </span>
      </header>
      <div #frame class="frame">
        <p>
          The notes are ready for a first review. They name every change that a reader notices, and
          they leave out what only concerns the build.
        </p>
        <div #footer class="footer">Message</div>
      </div>
    </div>
  `,
  styles: `
    .pane {
      --desktop-side-reserve: 0px;
      --desktop-divider-reserve: 0px;
      position: relative;
      display: flex;
      flex-direction: column;
      height: 640px;
      overflow: hidden;
      border: 1px solid var(--border);
      background: var(--bg);
    }

    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: var(--space-2) var(--space-3);
    }

    .frame {
      position: relative;
      display: flex;
      flex: 1;
      flex-direction: column;
      justify-content: space-between;
      padding: var(--space-4);
      padding-inline-end: calc(var(--chat-details-space, 0px) + var(--space-4));
    }

    .footer {
      padding: var(--space-3);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      color: var(--muted);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class DetailsPane {
  readonly details = input.required<ChatDetailsProps>();
  readonly desktop = input(false);
}

/** The details of a session on a computer, in every state. */
@Component({
  selector: "gallery-chat-details",
  imports: [
    ChatDetailsDesktopContent,
    ChatDetailsProgress,
    ChatDetailsSession,
    DetailsPane,
    DialogHost,
    GalleryState,
    NgTemplateOutlet,
  ],
  template: `
    <openclaw-dialog-host />
    <ng-template #panel let-details>
      <div
        class="chat-details"
        data-desktop
        data-open
        data-instant
        style="position: relative; width: 300px"
      >
        <app-chat-details-desktop-content
          [chat]="details"
          [presented]="true"
          [dismissed]="false"
          [cachedReady]="false"
        />
      </div>
    </ng-template>
    <ng-template #plain let-details>
      <div class="chat-details" style="position: relative; width: 300px">
        <openclaw-chat-details-session presented [props]="details" />
        <openclaw-chat-details-progress presented [props]="details" />
      </div>
    </ng-template>

    <gallery-state label="Beside the conversation, or over it when there is no room">
      <ng-container [ngTemplateOutlet]="docked" [ngTemplateOutletInjector]="full" />
      <ng-template #docked
        ><gallery-details-pane [desktop]="true" [details]="fullDetails"
      /></ng-template>
    </gallery-state>

    <gallery-state label="On a computer">
      <div class="panels">
        @for (state of states; track state.label) {
          <div>
            <h3>{{ state.label }}</h3>
            <ng-container
              [ngTemplateOutlet]="panel"
              [ngTemplateOutletContext]="{ $implicit: state.details }"
              [ngTemplateOutletInjector]="state.injector"
            />
          </div>
        }
      </div>
    </gallery-state>

    <gallery-state label="In the browser">
      <div class="panels">
        @for (state of states; track state.label) {
          <div>
            <h3>{{ state.label }}</h3>
            <ng-container
              [ngTemplateOutlet]="plain"
              [ngTemplateOutletContext]="{ $implicit: state.details }"
              [ngTemplateOutletInjector]="state.injector"
            />
          </div>
        }
      </div>
    </gallery-state>
  `,
  styles: `
    .panels {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-4);
      align-items: flex-start;
    }

    h3 {
      margin: 0 0 var(--space-2);
      font-size: var(--control-ui-text-sm);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class ChatDetailsSection {
  private readonly injector = inject(Injector);
  protected readonly full = detailsApp(this.injector, FULL);
  protected readonly fullDetails = withGateway(FULL_DETAILS, this.full);
  protected readonly states = [
    this.state("Everything", FULL_DETAILS, FULL),
    this.state("Nothing special", PLAIN_DETAILS, EMPTY),
    this.state("Offline and failed", BRANCH_DETAILS, BROKEN),
    this.state("Loading", PENDING_DETAILS, {}),
  ];

  private state(label: string, details: ChatDetailsProps, answers: Answers) {
    const injector = detailsApp(this.injector, answers);
    return { label, details: withGateway(details, injector), injector };
  }
}
