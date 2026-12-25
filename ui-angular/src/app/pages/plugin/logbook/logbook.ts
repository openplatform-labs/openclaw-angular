import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  viewChild,
} from "@angular/core";
import previous from "@carbon/icons/es/chevron--left/16.js";
import next from "@carbon/icons/es/chevron--right/16.js";
import { registerLogbookEnglish } from "@ui/i18n/locales/en-logbook.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import { IconButton } from "../../../shared/ui/icon-button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { RefreshButton } from "../../../shared/ui/refresh-button";
import { createLogbookActions } from "./state/logbook-actions";
import { LogbookConnection } from "./state/logbook-connection";
import { localDayKey, shiftDay } from "./state/logbook-days";
import { createLogbook } from "./state/logbook-state";
import { LogbookAsk } from "./views/logbook-ask";
import { LogbookCard } from "./views/logbook-card";
import { LogbookStandup } from "./views/logbook-standup";
import { LogbookStats } from "./views/logbook-stats";
import { LogbookStatusChips } from "./views/logbook-status-chips";

registerEnglishCatalog(registerLogbookEnglish);

/**
 * The day as a timeline, built by the Logbook plugin from screen snapshots, with a summary, a
 * standup text and answers about the day. It belongs to one connection: see LogbookHost.
 */
@Component({
  selector: "app-logbook",
  imports: [
    Button,
    IconButton,
    InlineAlert,
    LogbookAsk,
    LogbookCard,
    LogbookStandup,
    LogbookStats,
    LogbookStatusChips,
    RefreshButton,
    TranslatePipe,
  ],
  templateUrl: "./logbook.html",
  styleUrl: "./logbook.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Logbook {
  private readonly connection = inject(LogbookConnection);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly previousButton = viewChild.required("previousButton", {
    read: ElementRef<HTMLButtonElement>,
  });

  protected readonly model = createLogbook(this.connection.client, () => this.connection.retired());
  protected readonly actions = createLogbookActions(this.model, () => this.connection.retired());
  protected readonly icons = { previous, next };
  protected readonly isToday = computed(() => {
    const { day, status } = this.model.state;
    return day === (status?.today ?? localDayKey());
  });
  protected readonly stats = computed(() => {
    const stats = this.model.state.timeline?.stats;
    return stats && stats.trackedMs > 0 ? stats : undefined;
  });
  /** The status shows a capture change that the gateway has not confirmed yet. */
  protected readonly captureChanging = computed(
    () => this.actions.status()?.capturePaused !== this.model.state.status?.capturePaused,
  );

  constructor() {
    void this.model.load();
  }

  protected showDay(distance: -1 | 1): void {
    if (distance > 0 && this.isToday()) return;
    void this.model.load({ day: shiftDay(this.model.state.day, distance) });
  }

  protected async showToday(event: Event): Promise<void> {
    const focused = document.activeElement === event.currentTarget;
    await this.model.load({ today: true });
    if (!focused || this.destroyRef.destroyed) return;
    // The button is gone once today is shown. The focus stays with the days.
    afterNextRender(
      () => {
        const { activeElement, body } = document;
        if (!activeElement || activeElement === body) {
          this.previousButton().nativeElement.focus({ preventScroll: true });
        }
      },
      { injector: this.injector },
    );
  }

  protected toggleCapture(): void {
    void this.actions.setCapturePaused(!this.actions.status()?.capturePaused);
  }
}
