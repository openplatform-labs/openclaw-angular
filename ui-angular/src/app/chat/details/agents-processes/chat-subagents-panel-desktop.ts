import { NgTemplateOutlet } from "@angular/common";
import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
  type TemplateRef,
  viewChild,
  viewChildren,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatDetailsEnglish } from "@ui/i18n/locales/en-chat-details.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { resolveSessionDisplayName } from "@ui/lib/session-display.ts";
import { isSessionRunStateActive } from "@ui/lib/session-run-state.ts";
import { endedWithoutFinishing } from "@ui/pages/chat/chat-spawned-subagent.ts";
import type { ChildView } from "@ui/pages/chat/subagents-panel-children.ts";
import type { SubagentsPanelData, SubagentsPanelRow } from "@ui/pages/chat/subagents-panel-data.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { PanelEmptyState } from "../../../shared/panel/empty-state";
import { PanelLoadingSkeleton } from "../../../shared/panel/loading-skeleton";
import { Button } from "../../../shared/ui/button";
import {
  SubagentDesktopAvatar,
  SubagentListName,
  SubagentModel,
} from "../../tools/cards/subagent-badge";
import { ChatSubagentsNative } from "./chat-subagents-native";
import type { SubagentsPresentation } from "./chat-subagents-presentation";
import {
  pausedSubagentStatus,
  subagentCalls,
  SubagentElapsed,
  type SubagentGroup,
  subagentGroup,
} from "./subagent-elapsed";
import { useSubagentsDesktopStyles } from "./subagent-styles";

registerEnglishCatalog(registerChatSessionOptionalEnglish);
registerEnglishCatalog(registerChatDetailsEnglish);

type Family = readonly [SubagentsPanelRow, ...SubagentsPanelRow[]];
type Branch = { hasChildren: boolean; rails: readonly number[] };

const GROUPS: readonly SubagentGroup[] = ["active", "waiting", "done", "stopped", "failed"];
const VIEWS: readonly ChildView[] = ["working", "finished"];
const FIRST_DONE = 10;
let instances = 0;

const groupLabel = (group: SubagentGroup) =>
  t(
    group === "stopped"
      ? "chat.sessionDetails.stopped"
      : group === "failed"
        ? "common.failed"
        : `chat.subagentsPanel.desktopFilter.${group}`,
  );

@Component({
  selector: "div[appSubagentDesktopRow]",
  imports: [
    IconDirective,
    SubagentDesktopAvatar,
    SubagentElapsed,
    SubagentListName,
    SubagentModel,
    TranslatePipe,
  ],
  template: `
    @let session = row().session;
    @for (level of branch()?.rails; track level) {
      <span
        class="subagents-desktop__branch-rail"
        aria-hidden="true"
        [attr.data-current-depth]="level === depth() ? '' : null"
        [style.--subagent-rail-depth]="level"
      ></span>
    }
    <button #opener class="subagents-desktop__open" type="button" (click)="open.emit(opener)">
      <app-subagent-desktop-avatar [sessionKey]="session.key" [working]="group() === 'active'" />
      <span class="subagents-desktop__identity">
        <span class="subagents-desktop__name"><app-subagent-list-name [name]="name()" /></span>
        @if (group() !== "done" || row().modelLabel) {
          <span class="subagents-desktop__status">
            @if (group() === "active") {
              <span>
                <span class="subagents-desktop__working text-shimmer">{{
                  "chat.subagentsPanel.desktopWorking" | t
                }}</span>
                @if (session.runtimeMs != null || session.startedAt != null) {
                  <span
                    >&ngsp;{{ "chat.subagentsPanel.desktopFor" | t }}
                    <app-subagent-elapsed [session]="session"
                  /></span>
                }
              </span>
            } @else if (group() !== "done") {
              <span>{{ status() }}</span>
            }
            @if (row().modelLabel; as label) {
              @if (group() !== "done") {
                <span aria-hidden="true">·</span>
              }
              <app-subagent-model
                [label]="label"
                [compactLabel]="row().modelCompactLabel"
                [provider]="row().modelProvider"
              />
            }
          </span>
        }
        <span class="sr-only">{{ metadata() }}</span>
      </span>
      @if (group() !== "active") {
        <span class="subagents-desktop__elapsed" [attr.title]="'chat.subagentsPanel.duration' | t"
          ><app-subagent-elapsed [session]="session"
        /></span>
      }
      <svg class="subagents-desktop__chevron" [appIcon]="icons.chevronRight"></svg>
    </button>
    @if (stoppable()) {
      <button
        class="subagents-desktop__stop"
        type="button"
        [attr.aria-label]="stopLabel()"
        [attr.title]="stopTitle()"
        [disabled]="stop().stopping() || !row().canStop"
        (click)="stop().stop()"
      >
        <svg [appIcon]="icons.stop"></svg>
        <span>{{
          (stop().stopping() ? "chat.subagentsPanel.stopping" : "chat.runControls.stop") | t
        }}</span>
      </button>
    }
  `,
  host: {
    class: "subagents-desktop__row",
    role: "listitem",
    "[attr.data-session-key]": "row().session.key",
    "[attr.data-depth]": "depth()",
    "[attr.data-family]": "familyPosition() ?? null",
    "[attr.data-has-children]": "branch()?.hasChildren ? '' : null",
    "[attr.data-branch-continues]": "branch()?.rails?.includes(depth()) ? '' : null",
    "[attr.data-group]": "group()",
    "[style.--subagent-depth]": "depth()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class DesktopRow {
  readonly row = input.required<SubagentsPanelRow>({ alias: "appSubagentDesktopRow" });
  readonly familyPosition = input<"first" | "middle" | "last">();
  readonly branch = input<Branch>();
  readonly createStop = input.required<SubagentsPresentation["createStop"]>();
  readonly open = output<HTMLButtonElement>();

  readonly opener = viewChild.required<ElementRef<HTMLButtonElement>>("opener");
  protected readonly icons = iconData;
  protected readonly stop = computed(() => this.createStop()(this.row));
  protected readonly depth = computed(() => this.row().depth ?? 0);
  protected readonly group = computed(() => subagentGroup(this.row()));
  protected readonly name = computed(() =>
    resolveSessionDisplayName(this.row().session.key, this.row().session),
  );
  protected readonly status = computed(() => {
    const { session } = this.row();
    if (this.group() !== "waiting") {
      return groupLabel(this.group());
    }
    return session.status === "queued"
      ? t("common.queued")
      : (pausedSubagentStatus(session) ?? t("chat.subagentsPanel.desktopWaiting"));
  });
  protected readonly metadata = computed(() => {
    const row = this.row();
    const ended = endedWithoutFinishing(row.session);
    return [
      subagentCalls(row),
      row.activity || row.toolDisplayName,
      ended && t(ended === "failed" ? "common.failed" : "chat.sessionDetails.stopped"),
    ]
      .filter(Boolean)
      .join(" · ");
  });
  protected readonly stoppable = computed(() => {
    const { session } = this.row();
    return isSessionRunStateActive(session) && session.activeRunIds?.length === 1;
  });
  protected readonly stopLabel = computed(() =>
    this.stop().stopping()
      ? t("chat.subagentsPanel.stopping")
      : t("chat.subagentsPanel.stop", { name: this.name() }),
  );
  protected readonly stopTitle = computed(() => {
    const { stopAccess } = this.row();
    return stopAccess.allowed ? this.stopLabel() : stopAccess.reason;
  });
}

/** The subagents of a session on a computer, in groups, each under the one that started it. */
@Component({
  selector: "div[appChatSubagentsPanelDesktop]",
  imports: [
    Button,
    ChatSubagentsNative,
    DesktopRow,
    IconDirective,
    NgTemplateOutlet,
    PanelEmptyState,
    PanelLoadingSkeleton,
    TranslatePipe,
  ],
  templateUrl: "./chat-subagents-panel-desktop.html",
  host: {
    class: "subagents-desktop",
    "[hidden]": "!active()",
    "[attr.aria-busy]": "loading()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSubagentsPanelDesktop {
  readonly sessionKey = input.required<string>();
  readonly agentId = input.required<string>();
  readonly rows = input.required<readonly SubagentsPanelRow[]>();
  readonly loading = input.required<boolean>();
  readonly emptyLoading = input(false, { transform: flag });
  readonly error = input.required<string | null>();
  readonly hasResult = input.required<boolean>();
  readonly nextPageViews = input.required<readonly ChildView[]>();
  readonly canShowEmpty = input.required<boolean>();
  readonly formatCount = input.required<(count: number) => string>();
  /** Below the rows. Gets the element that scrolls, for its focus. */
  readonly pageNotice = input<TemplateRef<{ $implicit: HTMLElement }>>();
  readonly moreLabel = input.required<(view: ChildView) => string>();
  readonly loadingMore = input.required<boolean>();
  readonly onLoadMore = input.required<(view: ChildView) => Promise<void>>();
  readonly nativeSnapshot = input<SubagentsPanelData["nativeSnapshot"]>();
  readonly nativeError = input<SubagentsPanelData["nativeError"]>(null);
  /** False hides it while a subagent is open. */
  readonly active = input.required<boolean>();
  /** All finished subagents are shown, when the owner keeps that. */
  readonly doneExpanded = input<boolean>();
  readonly createStop = input.required<SubagentsPresentation["createStop"]>();
  readonly doneExpandedChange = output<boolean>();
  readonly refresh = output();
  readonly open = output<SubagentsPanelRow>();

  private readonly injector = inject(Injector);
  private readonly content = viewChild.required<ElementRef<HTMLElement>>("content");
  private readonly rowViews = viewChildren(DesktopRow);
  protected readonly icons = iconData;
  protected readonly views = VIEWS;
  protected readonly doneId = `subagents-desktop-${++instances}-done`;
  protected readonly groupLabel = groupLabel;

  private readonly scope = computed(() => JSON.stringify([this.sessionKey(), this.agentId()]));
  protected readonly doneOpen = linkedSignal({ source: this.scope, computation: () => true });
  private readonly showAllDone = linkedSignal({ source: this.scope, computation: () => false });
  private readonly allDone = computed(() => this.doneExpanded() ?? this.showAllDone());
  private returnTarget: { scope: string; button: HTMLButtonElement; scrollTop: number } | undefined;

  protected readonly branches = computed(() => {
    const layout = new Map<string, Branch>();
    const continuing = new Set<number>();
    let nextDepth = 0;
    for (const row of this.rows().toReversed()) {
      const depth = row.depth ?? 0;
      for (const level of continuing) {
        if (level > depth) {
          continuing.delete(level);
        }
      }
      layout.set(row.session.key, { hasChildren: nextDepth > depth, rails: [...continuing] });
      if (depth > 0) {
        continuing.add(depth);
      }
      nextDepth = depth;
    }
    return layout;
  });
  private readonly families = computed(() => {
    const families: [SubagentsPanelRow, ...SubagentsPanelRow[]][] = [];
    for (const row of this.rows()) {
      const family = families.at(-1);
      if (!row.depth || !family) {
        families.push([row]);
      } else {
        family.push(row);
      }
    }
    return Map.groupBy(families, ([root]) => subagentGroup(root));
  });
  protected readonly groups = computed(() =>
    GROUPS.flatMap((group) => {
      const all: readonly Family[] = this.families().get(group) ?? [];
      return all.length === 0
        ? []
        : [
            {
              group,
              count: all.length,
              families: group === "done" && !this.allDone() ? all.slice(0, FIRST_DONE) : all,
            },
          ];
    }),
  );
  protected readonly firstHiddenDone = computed(() =>
    this.doneOpen() && !this.allDone()
      ? this.families().get("done")?.[FIRST_DONE]?.[0].session.key
      : undefined,
  );

  private destroyed = false;

  constructor() {
    useSubagentsDesktopStyles();
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
    afterRenderEffect(() => {
      if (!this.active() || !this.returnTarget) {
        return;
      }
      const { scope, button, scrollTop } = this.returnTarget;
      this.returnTarget = undefined;
      if (scope === this.scope()) {
        const content = this.content().nativeElement;
        content.scrollTop = scrollTop;
        (button.isConnected ? button : content).focus({ preventScroll: true });
      }
    });
  }

  protected position(index: number, count: number): "first" | "middle" | "last" | undefined {
    return count === 1
      ? undefined
      : index === 0
        ? "first"
        : index === count - 1
          ? "last"
          : "middle";
  }

  protected openRow(row: SubagentsPanelRow, button: HTMLButtonElement): void {
    const { scrollTop } = this.content().nativeElement;
    this.returnTarget = { scope: this.scope(), button, scrollTop };
    this.open.emit(row);
  }

  /** The focus goes to the first subagent that appears, unless the reader went elsewhere. */
  protected async showMore(source: HTMLButtonElement, view: ChildView): Promise<void> {
    const scope = this.scope();
    const hidden = view === "finished" ? this.firstHiddenDone() : undefined;
    const shown = new Set(this.rowViews().map((row) => row.row().session.key));
    if (view === "finished") {
      this.doneOpen.set(true);
      this.showAllDone.set(true);
      this.doneExpandedChange.emit(true);
    }
    if (!hidden) {
      await this.onLoadMore()(view);
    }
    if (this.destroyed) {
      return;
    }
    afterNextRender(
      () => {
        const focused = source.ownerDocument.activeElement;
        if (
          this.scope() !== scope ||
          !this.active() ||
          (focused !== source && focused !== source.ownerDocument.body)
        ) {
          return;
        }
        const next = this.rowViews().find(({ row }) => {
          const { key } = row().session;
          return hidden ? key === hidden : !shown.has(key);
        });
        const target =
          next?.opener().nativeElement ??
          (source.isConnected ? source : this.content().nativeElement);
        target.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }
}
