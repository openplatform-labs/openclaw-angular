import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  type OnChanges,
  signal,
  type SimpleChanges,
  untracked,
} from "@angular/core";
import type { ControlUiAction } from "@openclaw-src/plugin-sdk/control-ui.ts";
import { isIconName, type IconName } from "@ui/components/icon-data.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { findUiSessionRow } from "@ui/lib/sessions/route-navigation.ts";
import {
  type BindPluginActions,
  type ControlUiComposerDraft,
  type PluginActionItem,
  runControlUiPluginAction,
} from "@ui/plugins/control-ui-actions.ts";
import type { ControlUiRegistration } from "@ui/plugins/control-ui-capability.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { Button } from "../../ui/button";
import { IconButton } from "../../ui/icon-button";
import { iconFor } from "../../ui/icons";
import { PluginView } from "../view/plugin-view";

export type PluginContributionKind =
  "session-header" | "composer" | "composer-toolbar" | "header" | "message";

type ActionRegistration = ControlUiRegistration<ControlUiAction>;
type ActionState = ReturnType<NonNullable<ControlUiAction["resolve"]>>;
type Action = {
  readonly entry: ActionRegistration;
  readonly state: ActionState | undefined;
  /** Ends with the action, or with the session or message that it was offered for. */
  readonly signal: AbortSignal;
};

/**
 * What native plugins add to a place of a session: buttons for their actions, or in the header of
 * a session the small views that they draw themselves. Actions that are hidden, removed or offered
 * for another session end at once, also those that are still running.
 *
 * With `bindActionMenu` it draws no buttons and hands the actions to the owner of a menu. The
 * entries of plugins in the sidebar are SidebarPluginEntry.
 */
@Component({
  selector: "openclaw-plugin-contributions",
  imports: [Button, IconButton, PluginView],
  template: `
    @if (error(); as message) {
      <span role="alert">{{ message }}</span>
    }
    @if (kind() === "session-header") {
      @for (entry of accessories(); track entry.signal) {
        <openclaw-plugin-view
          kind="accessories"
          [contributionKey]="entry.key"
          [props]="session()"
          [presented]="presented()"
        />
      }
    } @else if (!bindActionMenu()) {
      @for (item of items(); track item.signal) {
        @if (kind() === "composer-toolbar") {
          <button
            appIconButton
            class="agent-chat__composer-action"
            [label]="item.label"
            [icon]="item.running ? stop : item.icon"
            [pressed]="item.running"
            [disabled]="item.disabled"
            (click)="item.run()"
          ></button>
        } @else {
          <button
            appButton
            type="button"
            kind="tertiary"
            size="sm"
            [disabled]="item.disabled"
            (click)="item.run()"
          >
            {{ item.label }}
          </button>
        }
      }
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    span {
      color: var(--danger);
      font-size: var(--control-ui-text-sm, 0.8125rem);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginContributions implements OnChanges {
  readonly kind = input.required<PluginContributionKind>();
  readonly sessionKey = input.required<string>();
  readonly agentId = input<string>();
  /** The message that an action is about. */
  readonly messageId = input<string>();
  /** False while the place is kept, but not on screen. Nothing starts then. */
  readonly presented = input(true);
  readonly composer = input<ControlUiComposerDraft>();
  /** Whether the composer shows actions with an icon in its toolbar. Above it are the others. */
  readonly composerToolbar = input(true);
  readonly bindActionMenu = input<BindPluginActions>();

  private readonly context = inject(APPLICATION_CONTEXT, { optional: true });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly stop = iconFor("square");
  protected readonly error = signal("");
  private readonly revision = signal(0);
  private readonly actions = signal<readonly Action[]>([]);
  protected readonly session = computed(() => ({
    sessionKey: this.sessionKey(),
    agentId: this.agentId(),
  }));
  protected readonly accessories = computed(() => {
    this.revision();
    return untracked(() => this.context?.plugins.registrations("accessories") ?? []).filter(
      (entry) => entry.value.placement === "session-header",
    );
  });
  protected readonly items = computed(() => {
    const card = this.composer()?.tasks()?.card;
    const working = card?.kind === "working" ? card.actionKey : undefined;
    return this.actions().map((action) => {
      const { entry, state, signal } = action;
      const icon = actionIcon(entry.value.icon);
      return {
        signal: entry.signal,
        ended: signal,
        key: entry.key,
        pluginId: entry.pluginId,
        pluginName: entry.pluginName ?? entry.pluginId,
        label: state?.label ?? entry.value.label,
        iconName: icon,
        icon: iconFor(icon),
        disabled: state?.disabled ?? false,
        running: working === entry.key,
        run: () => this.run(action),
      };
    });
  });

  /** Ends when the place shows another session, message or agent, or hides. */
  private lifetime = new AbortController();
  private readonly offered = new Map<
    AbortSignal,
    { readonly entry: ActionRegistration; readonly abort: AbortController }
  >();

  constructor() {
    effect((onCleanup) => {
      const kind = this.kind();
      onCleanup(untracked(() => this.observe(kind)));
    });
    effect(() => {
      this.revision();
      this.session();
      this.messageId();
      this.presented();
      this.composerToolbar();
      this.kind();
      const draft = this.composer()?.draft;
      untracked(() => this.actions.set(this.resolveActions(draft)));
    });
    effect((onCleanup) => {
      const bind = this.bindActionMenu();
      if (bind) {
        const menu = computed(() =>
          this.items().map(({ signal: _signal, ended: _ended, iconName, ...item }) => ({
            ...item,
            icon: iconName,
          })),
        );
        onCleanup(untracked(() => bind(menu satisfies () => readonly PluginActionItem[])));
      }
    });
    inject(DestroyRef).onDestroy(() => this.endLifetime());
  }

  ngOnChanges(changes: SimpleChanges<PluginContributions>): void {
    if (changes.sessionKey || changes.agentId || changes.messageId || changes.presented) {
      this.endLifetime();
      this.lifetime = new AbortController();
      if (changes.sessionKey || changes.agentId || changes.messageId) {
        this.error.set("");
      }
    }
  }

  private endLifetime(): void {
    this.lifetime.abort();
    this.offered.clear();
  }

  private observe(kind: PluginContributionKind): () => void {
    const changed = () => {
      untracked(() => {
        this.retireHidden();
        this.revision.update((value) => value + 1);
      });
    };
    const { context } = this;
    const sources = [context?.plugins, kind === "session-header" ? undefined : context?.sessions];
    const stops = sources.map((source) => source?.subscribe(changed));
    // Covers what was published between the first rendering and here.
    changed();
    return () => stops.forEach((stop) => stop?.());
  }

  private currentSession() {
    return this.context
      ? findUiSessionRow(this.context, this.sessionKey(), this.agentId())
      : undefined;
  }

  private resolve(entry: ActionRegistration, draft: string | undefined): ActionState | undefined {
    const session = this.currentSession();
    try {
      return entry.value.resolve?.({
        sessionKey: this.sessionKey(),
        agentId: this.agentId() ?? session?.agentId,
        session: session ? structuredClone(session) : undefined,
        ...(this.kind() === "message" ? { messageId: this.messageId() } : {}),
        draft,
      });
    } catch (error) {
      this.retire(entry.signal);
      this.context?.plugins.reportError(entry.pluginId, error);
      return { hidden: true };
    }
  }

  private retire(signal: AbortSignal): void {
    const action = this.offered.get(signal);
    this.offered.delete(signal);
    action?.abort.abort();
  }

  private retireHidden(): void {
    for (const [signal, { entry }] of this.offered) {
      if (signal.aborted || this.resolve(entry, this.composer()?.draft)?.hidden) {
        this.retire(signal);
      }
    }
  }

  private isShownHere({ value }: ActionRegistration): boolean {
    const kind = this.kind();
    if (value.placement !== (kind === "composer-toolbar" ? "composer" : kind)) {
      return false;
    }
    if (kind === "composer") {
      return !value.icon || !this.composerToolbar();
    }
    return kind !== "composer-toolbar" || Boolean(value.icon);
  }

  private resolveActions(draft: string | undefined): Action[] {
    if (this.kind() === "session-header") {
      return [];
    }
    const entries = this.context?.plugins.registrations("actions") ?? [];
    return entries
      .filter((entry) => this.isShownHere(entry))
      .flatMap((entry) => {
        const state = this.resolve(entry, draft);
        if (state?.hidden) {
          this.retire(entry.signal);
          return [];
        }
        let offered = this.offered.get(entry.signal);
        const attach = !offered;
        if (!offered) {
          offered = { entry, abort: new AbortController() };
          this.offered.set(entry.signal, offered);
        }
        const action: Action = {
          entry,
          state,
          signal: AbortSignal.any([this.lifetime.signal, entry.signal, offered.abort.signal]),
        };
        if (attach && entry.value.placement === "composer" && entry.value.attach) {
          queueMicrotask(() => untracked(() => this.attach(action)));
        }
        return [action];
      });
  }

  private invoke(action: Action, phase: "run" | "attach"): Promise<void> | undefined {
    const { context, host } = this;
    if (!context || action.signal.aborted || !this.presented() || !host.isConnected) {
      return undefined;
    }
    const { key, value } = action.entry;
    return runControlUiPluginAction({
      runtime: context.plugins,
      phase,
      id: key,
      placement: value.placement,
      messageId: this.messageId(),
      sessionKey: this.sessionKey(),
      agentId: this.agentId(),
      session: this.currentSession(),
      composer: this.composer(),
      signal: action.signal,
      isCurrent: () => host.isConnected && untracked(this.presented),
      retry: () => {
        const next = untracked(this.actions).find((candidate) => candidate.entry.key === key);
        if (next) {
          this.run(next);
        }
      },
    });
  }

  private attach(action: Action): void {
    if (!this.composer()) {
      return;
    }
    this.invoke(action, "attach")?.catch((error: unknown) => {
      if (!action.signal.aborted) {
        this.context?.plugins.reportError(action.entry.pluginId, error);
      }
    });
  }

  private run(action: Action): void {
    untracked(() => {
      const tasks = this.composer()?.tasks();
      if (tasks?.card?.kind === "working" && tasks.card.actionKey === action.entry.key) {
        tasks.cancel();
        return;
      }
      const work = this.invoke(action, "run");
      if (!work) {
        return;
      }
      this.error.set("");
      work.catch((error: unknown) => {
        if (!action.signal.aborted) {
          untracked(() => this.reportFailure(action, formatUiError(error)));
        }
      });
    });
  }

  private reportFailure({ entry, state }: Action, message: string): void {
    const label = state?.label ?? entry.value.label;
    const reported =
      this.kind() === "composer-toolbar" && this.composer()?.tasks()?.report(label, message);
    if (!reported) {
      this.error.set(message);
    }
  }
}

function actionIcon(icon: string | undefined): IconName {
  return isIconName(icon) ? icon : "plug";
}
