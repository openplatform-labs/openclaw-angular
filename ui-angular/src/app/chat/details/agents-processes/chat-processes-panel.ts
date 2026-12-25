import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  untracked,
  viewChild,
  viewChildren,
} from "@angular/core";
import type { SessionProcessSummary } from "@openclaw/gateway-protocol/schema/session-processes";
import { iconData } from "@ui/components/icon-data.ts";
import { registerProcessesEnglish } from "@ui/i18n/locales/en-processes.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { ChatProcessShowRequest } from "@ui/pages/chat/components/chat-details-types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { createProcessesPanel } from "../../../pages/chat/panels/session-panels";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { PanelEmptyState } from "../../../shared/panel/empty-state";
import { PanelLoadingSkeleton } from "../../../shared/panel/loading-skeleton";
import { ScrollStateDirective } from "../../../shared/ui/scroll-state";
import { ScrollPortDirective } from "../../side-panel/region/mobile-panel-launcher";
import { createProcessesPresentation } from "./chat-processes-presentation";
import { ProcessDetail, type ScrollPosition } from "./process-detail";
import { useProcessesPanelStyles } from "./process-panel-styles";
import { ProcessError, ProcessItem, TakePanelFocus } from "./process-parts";

registerEnglishCatalog(registerProcessesEnglish);

/**
 * What a session runs in the background: a list, and the output of one process in its place. The
 * list is read while the panel is presented. The rows come from `createProcessesPanel`.
 */
@Component({
  selector: "openclaw-chat-processes-panel",
  imports: [
    IconDirective,
    PanelEmptyState,
    PanelLoadingSkeleton,
    ProcessDetail,
    ProcessError,
    ProcessItem,
    ScrollPortDirective,
    ScrollStateDirective,
    TakePanelFocus,
    TranslatePipe,
  ],
  templateUrl: "./chat-processes-panel.html",
  host: { "[attr.presented]": "presented() ? '' : null", "[attr.mobile]": "mobile() ? '' : null" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatProcessesPanel {
  readonly sessionKey = input("");
  readonly agentId = input("main");
  readonly presented = input(true, { transform: flag });
  readonly mobile = input(false, { transform: flag });
  /** Gives the process to open, once. Undefined afterwards. */
  readonly showRequest = input<() => ChatProcessShowRequest | undefined>();
  readonly onScrollPortRef = input<(element: HTMLElement) => () => void>();
  /** The reader came from the session details and goes back there. */
  readonly backToDetails = output<{ instanceId: string; source: HTMLButtonElement }>();

  protected readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly list = viewChild<ElementRef<HTMLElement>>("list");
  private readonly items = viewChildren(ProcessItem);
  private readonly panel = createProcessesPanel(inject(APPLICATION_CONTEXT), () => ({
    sessionKey: this.sessionKey(),
    agentId: this.agentId(),
    presented: this.presented(),
    showRequest: this.showRequest(),
  }));

  protected readonly icons = iconData;
  protected readonly presentation = createProcessesPresentation(this.panel.data);
  /** A copy, since the data changes in place. */
  protected readonly data = computed(() => {
    const { loading, hasResult, truncated, error, readError, rows, stopping } =
      this.panel.data().snapshot;
    return {
      loading,
      hasResult,
      truncated,
      error,
      readError,
      rows: readError ? [] : rows,
      stopping: new Set(stopping),
    };
  });
  protected readonly selected = computed(() => this.panel.selection().instanceId);
  protected readonly fromDetails = computed(() => this.panel.selection().fromDetails);
  protected readonly selectedRow = computed(() =>
    this.data().rows.find((row) => row.instanceId === this.selected()),
  );
  protected readonly running = computed(() =>
    this.data().rows.filter((row) => row.status === "running"),
  );
  protected readonly finished = computed(() =>
    this.data().rows.filter((row) => row.status !== "running"),
  );
  protected readonly finishedOpen = signal(false);
  protected readonly positions = new Map<string, ScrollPosition>();
  private listTop = 0;
  private returnInstance: string | null = null;

  constructor() {
    useProcessesPanelStyles();
    const session = computed(() => JSON.stringify([this.sessionKey(), this.agentId()]));
    effect(() => {
      session();
      untracked(() => {
        this.forget();
        const list = this.list()?.nativeElement;
        if (list) {
          list.scrollTop = 0;
        }
      });
    });
    effect(() => {
      if (this.data().error && this.data().rows.length === 0) {
        untracked(() => {
          this.forget();
          this.panel.showList();
        });
      }
    });
  }

  /** While a read runs its error is no news. */
  protected visibleError(loading: boolean): string | null {
    const { error, readError } = this.data();
    return readError ? (loading ? null : readError) : error;
  }

  protected heading(kind: "running" | "finished"): string {
    return t(`chat.processesPanel.${kind}Desktop`, { count: "" }).trim();
  }

  protected retry(): void {
    void this.panel.data().refresh();
  }

  /** The button goes away while the list is read, and the panel keeps the focus for its return. */
  protected retryRead(button: HTMLButtonElement): void {
    if (button.ownerDocument.activeElement === button) {
      this.host.tabIndex = -1;
      this.host.focus({ preventScroll: true });
    }
    this.retry();
  }

  protected open(row: SessionProcessSummary): void {
    this.listTop = this.list()?.nativeElement.scrollTop ?? 0;
    this.returnInstance = row.instanceId;
    this.panel.open(row.instanceId);
  }

  protected back(source: HTMLButtonElement): void {
    const instanceId = this.selected();
    const fromDetails = this.fromDetails();
    this.panel.showList();
    if (fromDetails && instanceId) {
      this.backToDetails.emit({ instanceId, source });
      return;
    }
    afterNextRender(
      () => {
        const list = this.list()?.nativeElement;
        if (!list) {
          return;
        }
        list.scrollTop = this.listTop;
        const opener = this.items().find((item) => item.row().instanceId === this.returnInstance);
        (opener?.opener().nativeElement ?? list).focus({ preventScroll: true });
        this.returnInstance = null;
      },
      { injector: this.injector },
    );
  }

  private forget(): void {
    this.listTop = 0;
    this.returnInstance = null;
    this.positions.clear();
  }
}
