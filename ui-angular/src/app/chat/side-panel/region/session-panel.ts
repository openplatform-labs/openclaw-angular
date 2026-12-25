import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  ViewEncapsulation,
  type Signal,
  type TemplateRef,
} from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { IconDirective } from "../../../shared/carbon/icon.directive";

registerEnglishCatalog(registerChatSessionEnglish);

export type SessionPanelInputs = { sessionKey: string; agentId: string; presented: boolean };

type SessionPanelData = {
  dispose(): void;
  sync(input: SessionPanelInputs): void;
  refresh(): Promise<void>;
};

/**
 * The data of a panel about the work of one session, ProcessesPanelData or SubagentsPanelData of
 * ui/src, for as long as the component that creates it lives:
 *
 *     readonly data = createSessionPanel(
 *       () => ({ sessionKey: this.sessionKey(), agentId: this.agentId(), presented: this.presented() }),
 *       ProcessesPanelData,
 *       (identityChanged) => { … },
 *     );
 *
 * `syncSelection` runs after the data got its inputs. The data changes in place, so the signal
 * reports each change. Source: useSessionPanel in chat-session-panel.tsx.
 */
export function createSessionPanel<
  Data extends SessionPanelData,
  Inputs extends SessionPanelInputs,
>(
  readInputs: () => Inputs,
  DataType: new (
    context: ApplicationContext,
    changed: () => void,
  ) => Data & {
    sync(input: Inputs): void;
  },
  syncSelection: (identityChanged: boolean) => void,
  options?: AdapterOptions,
): Signal<Data> {
  const injector = adapterInjector(createSessionPanel, options);
  const revision = signal(0);
  let disposed = false;
  const data = new DataType(injector.get(APPLICATION_CONTEXT), () => {
    if (!disposed) {
      untracked(() => revision.update((value) => value + 1));
    }
  });
  let identity = "";
  effect(
    () => {
      const inputs = readInputs();
      const next = JSON.stringify([inputs.sessionKey, inputs.agentId]);
      const identityChanged = next !== identity;
      identity = next;
      untracked(() => {
        data.sync(inputs);
        syncSelection(identityChanged);
      });
    },
    { injector },
  );
  injector.get(DestroyRef).onDestroy(() => {
    disposed = true;
    data.dispose();
  });
  return computed(
    () => {
      revision();
      return data;
    },
    { equal: () => false },
  );
}

/**
 * The running and the finished work of a session, one below the other. The template gets the row
 * as `$implicit`. The panel registers the texts of its kind:
 *
 *     <app-session-panel-groups kind="processes" [running]="running()" [finished]="finished()"
 *       [keyFor]="key" [row]="row" [finishedOpen]="open()" (toggleFinished)="toggle()" />
 *
 * Source: SessionPanelGroups in chat-session-panel.tsx.
 */
@Component({
  selector: "app-session-panel-groups",
  imports: [IconDirective, NgTemplateOutlet],
  template: `
    <section class="chat-{{ kind() }}__running">
      <h3 [class.chat-subagents__section-title]="kind() === 'subagents'">
        {{ heading("running", running().length) }}
      </h3>
      <div role="list">
        @for (item of running(); track keyFor()(item)) {
          <ng-container
            [ngTemplateOutlet]="row()"
            [ngTemplateOutletContext]="{ $implicit: item }"
          />
        }
      </div>
      @if (running().length === 0) {
        <div class="chat-{{ kind() }}__empty">{{ text("noRunning") }}</div>
      }
      <ng-container [ngTemplateOutlet]="runningMore() ?? null" />
    </section>
    <section class="chat-{{ kind() }}__finished">
      <button
        class="chat-{{ kind() }}__finished-toggle"
        type="button"
        [attr.aria-expanded]="finishedOpen()"
        [attr.aria-controls]="finishedId() ?? null"
        (click)="toggleFinished.emit()"
      >
        <span>{{ heading("finished", finished().length) }}</span>
        <svg [appIcon]="finishedOpen() ? icons.chevronDown : icons.chevronRight"></svg>
      </button>
      <div role="list" [id]="finishedId() ?? ''" [hidden]="!finishedOpen()">
        @if (finishedOpen()) {
          @for (item of finished(); track keyFor()(item)) {
            <ng-container
              [ngTemplateOutlet]="row()"
              [ngTemplateOutletContext]="{ $implicit: item }"
            />
          }
        }
      </div>
      <ng-container [ngTemplateOutlet]="finishedMore() ?? null" />
    </section>
  `,
  styleUrl: "./styles/session-panels.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionPanelGroups<Row> {
  readonly kind = input.required<"processes" | "subagents">();
  readonly running = input.required<readonly Row[]>();
  readonly finished = input.required<readonly Row[]>();
  readonly keyFor = input.required<(row: Row) => unknown>();
  readonly row = input.required<TemplateRef<{ $implicit: Row }>>();
  readonly finishedOpen = input.required<boolean>();
  readonly formatCount = input<(count: number) => string>(String);
  readonly runningMore = input<TemplateRef<unknown>>();
  readonly finishedMore = input<TemplateRef<unknown>>();
  readonly finishedId = input<string>();
  readonly toggleFinished = output();

  protected readonly icons = iconData;

  protected text(name: string): string {
    return t(`chat.${this.kind()}Panel.${name}`);
  }

  protected heading(name: "running" | "finished", count: number): string {
    return t(`chat.${this.kind()}Panel.${name}`, { count: this.formatCount()(count) });
  }
}
