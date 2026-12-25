import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  type OnInit,
  runInInjectionContext,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { registerRouteElement } from "@ui/app/route-elements.ts";
import type { SessionChatRouteData } from "@ui/pages/chat/session-route-data.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { PanelDivider } from "../../../shared/panel/resizable-divider";
import { ShellFrame } from "../../../shell/frame/shell-frame";
import { ROUTE_PAGE } from "../../../shell/outlet/route-page";
import { type ChatPageState, createChatPageState } from "../route-page";
import { ChatDropPreview } from "./drop-preview";
import { ChatSplitCell } from "./split-cell";

const MIN_RATIO = 0.15;
const MAX_RATIO = 0.85;

/**
 * The open sessions, one beside the other. It stays while the address goes from one session to the
 * next. Port of chat-page.tsx and chat-page-pane-render.tsx in ui/src/pages/chat.
 */
@Component({
  selector: "openclaw-chat-page",
  imports: [ChatDropPreview, ChatSplitCell, PanelDivider, TranslatePipe],
  template: `
    @let shown = state.snapshot();
    @let options = shown.options;
    @let narrow = options.pane.narrow;
    <div #container class="chat-split-view__drop-container">
      <div
        class="chat-split-view"
        [class.chat-split-view--narrow]="narrow"
        [class.chat-split-view--active-cell]="marksActivePane()"
      >
        @for (column of shown.columns; track column.id; let columnIndex = $index) {
          <div
            class="chat-split-view__column"
            [class.chat-split-view__column--narrow-hidden]="narrow && !column.holdsActivePane"
            [style.flex]="(narrow ? 1 : column.weight) + ' 1 0'"
          >
            @for (cell of column.cells; track cell.options.pane.id; let paneIndex = $index) {
              <div appChatSplitCell [options]="cell.options"></div>
              @if (!narrow && cell.dividerRatio !== undefined) {
                <app-resizable-divider
                  orientation="horizontal"
                  [splitRatio]="cell.dividerRatio"
                  [minRatio]="minRatio"
                  [maxRatio]="maxRatio"
                  [label]="'nav.resize' | t"
                  (resized)="options.onResizePanes(column.id, paneIndex, $event)"
                  (resizeEnded)="options.onResizeEnd()"
                />
              }
            }
          </div>
          @if (!narrow && column.dividerRatio !== undefined) {
            <app-resizable-divider
              orientation="vertical"
              [splitRatio]="column.dividerRatio"
              [minRatio]="minRatio"
              [maxRatio]="maxRatio"
              [label]="'nav.resize' | t"
              (resized)="options.onResizeColumns(columnIndex, $event)"
              (resizeEnded)="options.onResizeEnd()"
            />
          }
        }
      </div>
      @if (state.indicator(); as indicator) {
        <app-chat-drop-preview [indicator]="indicator" [container]="container" />
      }
    </div>
  `,
  styleUrls: ["./styles/split-view.css", "./styles/drop-preview.css"],
  // The panes and their headers look at the classes of the cells around them.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSessionPage implements OnInit {
  readonly data = input.required<SessionChatRouteData>();

  protected state!: ChatPageState;
  protected readonly minRatio = MIN_RATIO;
  protected readonly maxRatio = MAX_RATIO;
  protected readonly marksActivePane = computed(() => {
    const { options, columns } = this.state.snapshot();
    const { splitMode, presented } = options.pane;
    return splitMode && presented && columns.some((column) => column.holdsActivePane);
  });

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly page = inject(ROUTE_PAGE);
  private readonly frame = inject(ShellFrame, { optional: true });

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      // The native apps ask the shell for this page.
      const release = registerRouteElement(this.element);
      if (release) {
        destroyRef.onDestroy(release);
      }
    });
  }

  ngOnInit(): void {
    const { element, frame, injector } = this;
    this.state = runInInjectionContext(injector, () =>
      createChatPageState(
        element,
        {
          data: this.data,
          presented: this.page.presented,
          navDrawerOpen: computed(() => frame?.pageChrome().navDrawerOpen ?? false),
          gatewayStatus: computed(() => frame?.pageChrome().gatewayStatus ?? null),
        },
        this.context,
      ),
    );
    Object.defineProperty(element, "sessionSplitAvailable", {
      configurable: true,
      get: this.state.sessionSplitAvailable,
    });
  }
}
