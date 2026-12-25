import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, inject, Injector } from "@angular/core";
import {
  ChatProcessesPanel,
  ChatSubagentsPanel,
  SUBAGENT_PANE,
  SubagentReaderHeader,
} from "../../app/chat/details/agents-processes";
import { lazyComponent } from "../../app/shared/content-views/lazy-component";
import { DialogHost } from "../../app/shared/dialogs/dialog-host";
import { GalleryState } from "../gallery-state";
import {
  BROKEN,
  CHILDREN,
  detailsApp,
  EMPTY,
  FULL,
  KEY,
  LONG,
  nothing,
} from "./chat-details-fixtures";

@Component({
  selector: "openclaw-chat-pane",
  template: "<p>The conversation of the subagent.</p>",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class PaneDouble {}

/** Subagents and processes in the side region of a pane, and on a phone. */
@Component({
  selector: "gallery-chat-details-panels",
  imports: [
    ChatProcessesPanel,
    ChatSubagentsPanel,
    DialogHost,
    GalleryState,
    NgTemplateOutlet,
    SubagentReaderHeader,
  ],
  template: `
    <openclaw-dialog-host />
    <ng-template #subagents let-mobile>
      <openclaw-chat-subagents-panel presented [sessionKey]="key" [mobile]="mobile" />
    </ng-template>
    <ng-template #processes let-mobile>
      <openclaw-chat-processes-panel presented [sessionKey]="key" [mobile]="mobile === true" />
    </ng-template>
    <ng-template #output let-mobile>
      <openclaw-chat-processes-panel
        presented
        [sessionKey]="key"
        [mobile]="mobile === true"
        [showRequest]="showProcess"
      />
    </ng-template>
    <ng-template #readers>
      <app-subagent-reader-header
        class="reader"
        sessionKey="agent:worker:subagent:notes"
        title="Draft the release notes"
        [stop]="stop"
        [desktop]="{ sessionKey: 'agent:worker:subagent:notes' }"
        (back)="nothing()"
      />
      <app-subagent-reader-header
        class="reader"
        sessionKey="agent:worker:subagent:compare"
        [title]="long"
        [stop]="stop"
        (back)="nothing()"
      />
      <app-subagent-reader-header
        class="reader"
        mobile
        sessionKey="agent:worker:subagent:compare"
        [title]="long"
        [stop]="stop"
        (back)="nothing()"
      />
    </ng-template>

    <gallery-state label="The header of a pane that shows a subagent">
      <ng-container [ngTemplateOutlet]="readers" [ngTemplateOutletInjector]="states[0]!.injector" />
    </gallery-state>
    @for (
      view of [
        { label: "Subagents", template: subagents },
        { label: "Processes", template: processes },
        { label: "Output of a process", template: output },
      ];
      track view.label
    ) {
      @for (state of states; track state.label) {
        <gallery-state [label]="view.label + ', ' + state.label">
          <div class="panels">
            @for (mobile of [false, true]; track mobile) {
              <div class="panel" [class.panel--phone]="mobile">
                <ng-container
                  [ngTemplateOutlet]="view.template"
                  [ngTemplateOutletContext]="{ $implicit: mobile }"
                  [ngTemplateOutletInjector]="state.injector"
                />
              </div>
            }
          </div>
        </gallery-state>
      }
    }
    <gallery-state label="Subagents in a narrow column">
      <div class="panels">
        @for (state of states; track state.label) {
          <div class="panel">
            <ng-container
              [ngTemplateOutlet]="subagents"
              [ngTemplateOutletContext]="{ $implicit: undefined }"
              [ngTemplateOutletInjector]="state.injector"
            />
          </div>
        }
      </div>
    </gallery-state>
  `,
  styles: `
    .panels {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(340px, 100%), 1fr));
      gap: var(--space-4);
    }

    .panel {
      display: flex;
      flex-direction: column;
      min-width: 0;
      height: 420px;
      overflow: hidden;
      border: 1px solid var(--border);
      background: var(--panel);
    }

    .panel > * {
      flex: 1;
      min-height: 0;
    }

    .panel--phone {
      max-width: 400px;
    }

    .reader {
      margin-bottom: var(--space-2);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class ChatDetailsPanelsSection {
  private readonly injector = inject(Injector);
  private readonly pane = lazyComponent(async () => PaneDouble);
  private readonly parent = Injector.create({
    parent: this.injector,
    providers: [{ provide: SUBAGENT_PANE, useValue: this.pane }],
  });
  protected readonly key = KEY;
  protected readonly long = LONG;
  protected readonly nothing = nothing;
  protected readonly showProcess = () => ({ instanceId: "build-1", fromDetails: false });
  protected readonly stop = { target: String(CHILDREN[0]!.activeRunIds), onAbort: nothing };
  protected readonly states = [
    { label: "full", injector: detailsApp(this.parent, FULL) },
    { label: "empty", injector: detailsApp(this.parent, EMPTY) },
    { label: "failed", injector: detailsApp(this.parent, BROKEN) },
    { label: "loading", injector: detailsApp(this.parent, {}) },
  ];
}
