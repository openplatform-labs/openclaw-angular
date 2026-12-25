import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { lazyComponent } from "../../../../shared/content-views/lazy-component";
import { ChatImportBoundary } from "../../../tools/cards/chat-import-boundary";
import type { ComposerProgressCard } from "../progress-card";

const progressCard = lazyComponent(() =>
  import("../../../../shared/session-view/progress").then((module) => module.SessionProgressCard),
);

/**
 * The progress of the work above the composer: `createComposerProgressCard`. It is hidden and not
 * removed while a question is open, so that it stays as open or closed as it was.
 */
@Component({
  selector: "app-composer-progress-slot",
  imports: [ChatImportBoundary],
  template: `
    @if (inputs(); as inputs) {
      <div class="agent-chat__progress-float" [hidden]="!shown()">
        <app-chat-import-boundary inline [source]="card" [inputs]="inputs" />
      </div>
    } @else if (progress()) {
      <div
        class="agent-chat__progress-float agent-chat__progress-float--loading"
        aria-hidden="true"
        [hidden]="!shown()"
      ></div>
    }
  `,
  styles: `
    .agent-chat__progress-float {
      display: block;
      width: 100%;
      max-width: none;
    }

    .agent-chat__progress-float[hidden] {
      display: none;
    }

    .agent-chat__progress-float--loading {
      min-height: var(--chat-stack-header-height, 40px);
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposerProgressSlot {
  readonly progress = input.required<ComposerProgressCard | "loading" | null>();
  /** False while an open question takes the place: `showsComposerProgress`. */
  readonly shown = input(true);

  protected readonly card = progressCard;
  /** Those of `SessionProgressCard`. */
  protected readonly inputs = computed(() => {
    const progress = this.progress();
    if (!progress || progress === "loading") {
      return undefined;
    }
    const presented = this.shown();
    return {
      placement: "composer",
      card: progress.card,
      sessionStatus: progress.sessionStatus,
      startedAt: progress.startedAt,
      endedAt: progress.endedAt,
      hasActiveRun: progress.hasActiveRun,
      runtime: progress.runtime,
      collapseComposerByDefault: progress.startsCollapsed,
      composerDisclosureContext: { ...progress.disclosure, presented },
      refreshAction: progress.refresh,
      onDismiss: progress.onDismiss,
      onClearSaved: progress.onClearSaved,
      presented,
    };
  });
}
