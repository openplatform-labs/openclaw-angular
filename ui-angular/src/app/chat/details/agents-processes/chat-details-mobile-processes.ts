import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  viewChild,
  viewChildren,
} from "@angular/core";
import { registerChatDetailsEnglish } from "@ui/i18n/locales/en-chat-details.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerProcessesEnglish } from "@ui/i18n/locales/en-processes.ts";
import { registerSessionOrganizationEnglish } from "@ui/i18n/locales/en-session-organization.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { ProcessesPanelData } from "@ui/pages/chat/processes-panel-data.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { Button } from "../../../shared/ui/button";
import { ChatDetailsProcessRow } from "./chat-details-process-row";
import type { ProcessesPresentation } from "./chat-processes-presentation";
import { createKeyedListMotion } from "./keyed-list-motion";
import { useDetailsProcessesStyles } from "./process-styles";

registerEnglishCatalog(registerChatSessionEnglish);
registerEnglishCatalog(registerChatDetailsEnglish);
registerEnglishCatalog(registerProcessesEnglish);
registerEnglishCatalog(registerSessionOrganizationEnglish);

export type ChatDetailsMobileProcessesData = Pick<
  ProcessesPanelData["snapshot"],
  "rows" | "error" | "errorKind" | "loading" | "hasResult"
> &
  Pick<ProcessesPanelData, "refresh"> & { readonly presentation: ProcessesPresentation };

/** The first processes of the session in the details on a phone. */
@Component({
  selector: "app-chat-details-mobile-processes",
  imports: [Button, ChatDetailsProcessRow, TranslatePipe],
  template: `
    @if (motion.present() || error()) {
      <div #shell class="chat-details-processes__envelope">
        <div #content class="chat-details-processes__motion-content">
          @if (data().rows.length > 0 || error()) {
            <section
              class="chat-details-mobile-root__section"
              data-details-group="processes"
              [attr.aria-label]="'chat.sessionDetails.processes' | t"
            >
              <h3 class="chat-details-mobile-root__heading">
                {{ "chat.sessionDetails.processes" | t }}
              </h3>
              <div class="chat-details-mobile-root__group chat-details-mobile-processes">
                @if (error(); as error) {
                  <div class="chat-details-mobile-processes__error" role="alert">
                    <span>{{ error }}</span>
                    <button
                      appButton
                      kind="tertiary"
                      type="button"
                      [disabled]="!presented() || data().loading"
                      (click)="data().refresh()"
                    >
                      {{ "common.retry" | t }}
                    </button>
                  </div>
                }
                @if (data().rows.length > 0) {
                  <div role="list" [attr.aria-label]="'chat.sessionDetails.processes' | t">
                    @for (row of visibleRows(); track row.instanceId) {
                      <app-chat-details-process-row
                        [presentation]="data().presentation"
                        [row]="row"
                        [disabled]="!presented()"
                        [openable]="openable()"
                        (open)="open.emit($event)"
                      />
                    }
                  </div>
                  @if (openable()) {
                    <button
                      type="button"
                      class="chat-details-mobile-root__entry chat-details-mobile-processes__show-all"
                      [disabled]="!presented()"
                      (click)="open.emit(undefined)"
                    >
                      <span class="chat-details-mobile-root__copy">
                        @if (hidden() > 0) {
                          {{ "chat.sessionDetails.showMore" | t: { count: "" + hidden() } }}
                        } @else {
                          {{ "chat.processesPanel.viewAll" | t }}
                        }
                      </span>
                    </button>
                  }
                }
              </div>
            </section>
          }
        </div>
      </div>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDetailsMobileProcesses {
  readonly data = input.required<ChatDetailsMobileProcessesData>();
  readonly presented = input.required<boolean>();
  /** The processes panel can be opened. */
  readonly openable = input(false, { transform: flag });
  /** Undefined opens the list. */
  readonly open = output<string | undefined>();

  private readonly shell = viewChild<ElementRef<HTMLElement>>("shell");
  private readonly content = viewChild<ElementRef<HTMLElement>>("content");
  private readonly rows = viewChildren(ChatDetailsProcessRow);

  protected readonly visibleRows = computed(() => this.data().rows.slice(0, 2));
  protected readonly hidden = computed(() => this.data().rows.length - this.visibleRows().length);
  protected readonly error = computed(() =>
    this.data().errorKind !== "read" ? this.data().error : null,
  );
  protected readonly motion = createKeyedListMotion({
    ids: () => this.visibleRows().map((row) => row.instanceId),
    rows: this.rows,
    shell: () => this.shell()?.nativeElement,
    content: () => this.content()?.nativeElement,
    scope: () => this.data().presentation.scope(),
    ready: () => this.data().hasResult,
    active: () => this.presented() && this.data().errorKind !== "access",
  });

  constructor() {
    useDetailsProcessesStyles();
  }
}
