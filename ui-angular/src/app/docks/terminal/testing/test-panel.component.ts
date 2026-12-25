import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  CUSTOM_ELEMENTS_SCHEMA,
  Directive,
  ElementRef,
  inject,
  Input,
  type OnDestroy,
  signal,
} from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { createPointerDrag } from "../../../core/adapters/pointer-drag";
import {
  createTerminalPanel,
  type TerminalPanelElement,
  type TerminalPanelInputs,
} from "../terminal-panel";
import { createTerminalPresentation } from "../terminal-presentation";

// The inputs use decorators, because the source tests compile these classes in the browser way.

@Directive({ selector: "[testElementRef]" })
export class TestElementRef implements OnDestroy {
  readonly #element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  #take: ((element: never) => void) | undefined;

  @Input({ required: true }) set testElementRef(take: (element: never) => void) {
    this.#take = take;
    take(this.#element as never);
  }

  ngOnDestroy(): void {
    this.#take?.(undefined as never);
  }
}

@Directive({ selector: "[testDivider]", host: { "(pointerdown)": "start($event)" } })
export class TestDivider {
  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly #drag = createPointerDrag();

  @Input({ required: true }) testDivider!: { finishResize(): void };

  protected start(event: PointerEvent): void {
    const finish = () => this.testDivider.finishResize();
    this.#drag.start(event, this.#host, { move: () => {}, end: finish, cancel: finish });
  }
}

/**
 * Test support only: draws a panel with bare elements that have the classes and labels of
 * terminal-panel-view.tsx and terminal-panel-view-chrome.tsx, so that the tests of ui/src find them.
 */
@Component({
  selector: "openclaw-terminal-panel",
  imports: [NgTemplateOutlet, TestDivider, TestElementRef],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span style="display: contents" [testElementRef]="adoptHostedActions">
      @if (view().mobile) {
        <button
          type="button"
          [attr.aria-label]="t('terminal.dockBottom')"
          [disabled]="view().dockDisabled"
          (click)="view().onDock('bottom')"
        ></button>
      }
    </span>

    <ng-template #sessionMenu let-inline="inline">
      @if (shown.sessions(); as list) {
        @if (list.open) {
          <div
            class="tp-session-menu"
            [class.tp-session-menu--inline]="inline"
            [testElementRef]="view().picker.menuRef"
            [id]="shown.ids.sessions"
            [attr.role]="inline ? 'region' : 'dialog'"
            [attr.aria-label]="t('terminal.sessions')"
            (focusout)="view().picker.onFocusOut($event)"
            (keydown)="dismissOnEscape($event, list.closesOnEscape)"
          >
            <button
              class="tp-session-refresh"
              type="button"
              [testElementRef]="view().picker.refreshRef"
              [disabled]="list.disabled"
              [attr.aria-label]="t('terminal.refreshSessions')"
              (click)="view().picker.onRefresh()"
            ></button>
            @if (list.dockBottom) {
              <button
                type="button"
                [attr.aria-label]="t('terminal.dockBottom')"
                [disabled]="list.dockDisabled"
                (click)="view().onDock('bottom')"
              ></button>
            }
            @if (list.loading) {
              <openclaw-panel-loading-skeleton
                data-panel-skeleton="terminal"
                [attr.aria-label]="t('terminal.loadingSessions')"
              />
            } @else {
              @for (row of list.rows; track row.session.sessionId) {
                <button
                  class="tp-session"
                  type="button"
                  [class.is-current]="row.current"
                  [disabled]="list.disabled"
                  [title]="row.title"
                  (click)="view().picker.onAttach(row.session.sessionId, row.session.owner)"
                >
                  <span class="tp-session__name">{{ row.name }}</span>
                  <span class="tp-session__cwd"
                    ><span [title]="row.session.agentId">{{ row.agent }}</span> ·
                    {{ row.cwd }}</span
                  >
                  <span class="tp-session__state">{{ row.state }}</span>
                </button>
              } @empty {
                <div class="tp-session-empty">{{ t("terminal.noSessions") }}</div>
              }
            }
          </div>
        }
      }
    </ng-template>

    @if (view().open) {
      <section
        [class]="'tp tp--' + view().mode + (view().mobile ? ' tp--mobile' : '')"
        [style]="view().style"
        [attr.aria-label]="t('terminal.title')"
      >
        @if (!view().embedded && view().dockLayout.resizer) {
          <div class="tp-resizer" [testDivider]="view().dockLayout"></div>
        }
        @if (!view().hosted) {
          <header class="tp-header">
            @for (tab of shown.tabs(); track tab.id) {
              <button
                role="tab"
                type="button"
                [class]="'tabstrip-tab ' + tab.className"
                [id]="tab.domId"
                [title]="tab.title ?? ''"
                [attr.aria-selected]="tab.id === view().activeId"
                [attr.aria-controls]="shown.ids.viewport"
                (click)="view().onSelect(tab.id)"
                (auxclick)="tab.closeDisabled || view().onClose(tab.id)"
              >
                <span class="tabstrip-tab__label">{{ tab.label }}</span>
                @if (tab.badge) {
                  <span class="tabstrip-tab__badge">{{ tab.badge }}</span>
                }
                @if (tab.statusLabel) {
                  <span class="tabstrip-tab__status">{{ tab.statusLabel }}</span>
                }
              </button>
              <button
                class="tabstrip-tab__close"
                type="button"
                [attr.aria-label]="tab.closeLabel"
                [disabled]="tab.closeDisabled"
                (click)="view().onClose(tab.id)"
              ></button>
            }
            <button
              class="tabstrip-new"
              type="button"
              [attr.aria-label]="t('terminal.newSession')"
              [disabled]="shown.newTabDisabled()"
              (click)="view().onNew()"
            ></button>
            @if (shown.actions(); as actions) {
              <div class="tp-actions">
                @if (actions.upload) {
                  <button
                    class="tp-upload"
                    type="button"
                    [attr.aria-label]="t('terminal.addFiles')"
                    [disabled]="actions.uploadDisabled"
                    (click)="view().upload.chooseFiles()"
                  ></button>
                }
                @if (actions.sessions) {
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    [testElementRef]="view().picker.triggerRef"
                    [attr.aria-label]="t('terminal.sessions')"
                    [attr.aria-expanded]="view().picker.open()"
                    (click)="view().picker.onToggle()"
                    (focusout)="view().picker.onFocusOut($event)"
                  ></button>
                  <ng-container
                    [ngTemplateOutlet]="sessionMenu"
                    [ngTemplateOutletContext]="{ inline: false }"
                  />
                }
                @for (destination of actions.destinations; track destination.dock) {
                  <button
                    type="button"
                    [attr.aria-label]="destination.label"
                    [disabled]="actions.dockDisabled"
                    (click)="view().onDock(destination.dock)"
                  ></button>
                }
                @if (actions.dockBottom) {
                  <button
                    type="button"
                    [attr.aria-label]="t('terminal.dockBottom')"
                    [disabled]="actions.dockDisabled"
                    (click)="view().onDock('bottom')"
                  ></button>
                }
                @if (actions.openWindow) {
                  <button
                    type="button"
                    [attr.aria-label]="t('terminal.openWindow')"
                    (click)="view().onOpenFullscreen()"
                  ></button>
                }
                @if (actions.hide) {
                  <button
                    type="button"
                    [attr.aria-label]="t('terminal.hide')"
                    (click)="view().onHide()"
                  ></button>
                }
              </div>
            }
          </header>
        }
        @if (shown.notices().inputPaused; as paused) {
          <div class="tp-error" role="status">{{ paused }}</div>
        }
        @if (shown.notices().error; as error) {
          <div class="tp-error" role="alert">
            <span>{{ error.text }}</span>
            @if (error.retry; as retry) {
              <button
                class="btn"
                type="button"
                [textContent]="t('common.retry')"
                [disabled]="error.retryDisabled"
                (click)="retry()"
              ></button>
            }
          </div>
        }
        <div class="tp-content">
          @if (view().embedded) {
            <ng-container
              [ngTemplateOutlet]="sessionMenu"
              [ngTemplateOutletContext]="{ inline: true }"
            />
          }
          @if (shown.rail(); as rail) {
            <div class="tp-rail">
              <button
                type="button"
                [testElementRef]="view().picker.hostedTriggerRef"
                [attr.aria-label]="t('terminal.sessions')"
                (click)="view().picker.onToggle()"
              ></button>
              <strong>{{ rail.name }}</strong>
              <span>{{ rail.cwd }}</span>
              @if (rail.dockBottom) {
                <button
                  type="button"
                  [attr.aria-label]="t('terminal.dockBottom')"
                  [disabled]="rail.dockDisabled"
                  (click)="view().onDock('bottom')"
                ></button>
              }
              @if (rail.upload) {
                <button
                  class="tp-upload"
                  type="button"
                  [attr.aria-label]="t('terminal.addFiles')"
                  [disabled]="rail.uploadDisabled"
                  (click)="view().upload.chooseFiles()"
                ></button>
              }
            </div>
          }
          @if (shown.viewport(); as viewport) {
            <div
              class="tp-viewport"
              role="tabpanel"
              [id]="viewport.id"
              [testElementRef]="view().viewportRef"
              [class.tp-viewport--covered]="viewport.covered"
              [class.tp-viewport--replay]="viewport.replay"
              [attr.inert]="viewport.covered ? '' : null"
              [attr.aria-hidden]="viewport.covered"
              [attr.aria-disabled]="viewport.disabled"
              [attr.aria-labelledby]="viewport.labelledBy"
              [attr.aria-label]="viewport.label"
              (touchstart)="shown.replay.start($event)"
              (touchmove)="shown.replay.move($event)"
              (touchend)="shown.replay.finish()"
              (touchcancel)="shown.replay.finish()"
              (dragenter)="view().upload.handleDragEnter($event)"
              (dragover)="view().upload.handleDragOver($event)"
              (dragleave)="view().upload.handleDragLeave($event)"
              (drop)="view().upload.handleDrop($event)"
            >
              @if (shown.notices().connecting; as connecting) {
                <openclaw-panel-loading-skeleton
                  data-panel-skeleton="terminal"
                  [attr.aria-label]="connecting"
                />
              }
              @if (shown.notices().empty; as empty) {
                <openclaw-panel-empty-state>{{ empty.heading }}</openclaw-panel-empty-state>
              }
              @if (viewport.acceptsFiles) {
                <input
                  class="tp-file-input"
                  type="file"
                  multiple
                  aria-hidden="true"
                  tabindex="-1"
                  [testElementRef]="view().fileInputRef"
                  (change)="view().upload.handleFileSelection($event)"
                />
              }
            </div>
          }
          @if (shown.dropActive()) {
            <div class="tp-drop-overlay">{{ t("terminal.dropFiles") }}</div>
          }
          @if (shown.uploadCard(); as card) {
            <div
              class="tp-upload-card"
              [class.tp-upload-card--failed]="card.failed"
              [attr.role]="card.failed ? 'alert' : 'status'"
            >
              <div>{{ card.label }}</div>
              <div>{{ card.fileName }}</div>
              @if (card.canRetry) {
                <button
                  class="tp-upload-retry"
                  type="button"
                  [disabled]="!view().connected"
                  (click)="view().upload.retry()"
                ></button>
              }
              <button
                class="tp-upload-cancel"
                type="button"
                (click)="view().upload.cancel()"
              ></button>
              <div
                class="tp-upload-progress"
                role="progressbar"
                [attr.aria-valuemax]="card.total"
                [attr.aria-valuenow]="card.completed"
              ></div>
              @if (card.error) {
                <div class="tp-upload-card__error">{{ card.error }}</div>
              }
              @if (card.canInsert) {
                <button
                  class="tp-upload-insert"
                  type="button"
                  [disabled]="!view().connected"
                  (click)="view().upload.insertCompleted()"
                ></button>
              }
            </div>
          }
          @if (shown.composer(); as composer) {
            @for (attachment of composer.attachments; track $index) {
              <span class="tp-attachment">
                {{ attachment.name }}
                <button
                  type="button"
                  [attr.aria-label]="attachment.removeLabel"
                  (click)="view().onRemoveAttachment($index)"
                ></button>
              </span>
            }
            <form class="tp-composer" (submit)="submit($event)">
              <input
                #draft
                [attr.aria-label]="t('terminal.inputLabel')"
                [value]="composer.draft"
                (input)="view().onDraft(draft.value)"
                (paste)="view().upload.handlePaste($event)"
              />
              @if (composer.attach) {
                <button
                  class="tp-upload"
                  type="button"
                  [attr.aria-label]="t('terminal.addFiles')"
                  [disabled]="composer.attachDisabled"
                  (click)="view().upload.chooseFiles()"
                ></button>
              }
              <button
                type="submit"
                [attr.aria-label]="t('terminal.sendInput')"
                [disabled]="composer.sendDisabled"
              ></button>
            </form>
          }
        </div>
      </section>
    }
  `,
})
export class TestTerminalPanel {
  readonly #inputs = signal<TerminalPanelInputs>({});

  @Input() set inputs(inputs: TerminalPanelInputs) {
    this.#inputs.set(inputs);
  }
  @Input() mounted?: (element: TerminalPanelElement) => (() => void) | void;

  readonly panel = createTerminalPanel({
    element: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    inputs: () => this.#inputs(),
    mounted: (element) => this.mounted?.(element),
  });
  protected readonly t = t;
  protected readonly view = this.panel.view;
  protected readonly shown = createTerminalPresentation(this.panel);
  /** The header of the chat panel shows them, not the panel. */
  protected readonly adoptHostedActions = (actions: HTMLElement | undefined) => {
    actions?.remove();
    this.panel.setHostedActions(actions);
  };

  protected dismissOnEscape(event: KeyboardEvent, closes: boolean): void {
    if (event.key === "Escape" && closes) {
      event.preventDefault();
      event.stopPropagation();
      this.view().picker.onDismiss(true);
    }
  }

  protected submit(event: Event): void {
    event.preventDefault();
    this.view().onSubmit();
  }
}
