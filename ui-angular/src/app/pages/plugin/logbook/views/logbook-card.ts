import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  signal,
  untracked,
} from "@angular/core";
import type { LogbookCardPayload } from "@ui/pages/plugin/logbook-types.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import type { LogbookModel } from "../state/logbook-state";
import { categoryHue, injectLogbookFormat } from "./logbook-format";

/** The snapshot of an activity. Gone when the gateway has deleted it. */
@Component({
  selector: "app-logbook-keyframe",
  imports: [TranslatePipe],
  template: `
    @if (picture(); as picture) {
      <img class="logbook-card__keyframe" [src]="picture" [alt]="'logbook.card.keyframeAlt' | t" />
    } @else if (loading()) {
      <div class="logbook-card__keyframe logbook-card__keyframe--loading" role="status">
        {{ "common.loading" | t }}
      </div>
    }
  `,
  styleUrl: "./logbook-card.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LogbookKeyframe {
  readonly model = input.required<LogbookModel>();
  readonly frameId = input.required<number>();

  // Kept here, because the model remembers only the newest pictures.
  protected readonly picture = signal<string | undefined>(undefined);
  protected readonly loading = signal(false);

  constructor() {
    effect((onCleanup) => {
      const model = this.model();
      const frameId = this.frameId();
      untracked(() => {
        const known = model.state.framePreviews.get(frameId);
        this.picture.set(known);
        this.loading.set(known === undefined);
        if (known !== undefined) return;
        let current = true;
        onCleanup(() => (current = false));
        void model.loadFrame(frameId).then((picture) => {
          if (!current) return;
          this.picture.set(picture);
          this.loading.set(false);
        });
      });
    });
  }
}

let instances = 0;

/** One activity of the day. It opens to its picture, its text and what interrupted it. */
@Component({
  selector: "app-logbook-card",
  imports: [LogbookKeyframe, TranslatePipe],
  templateUrl: "./logbook-card.html",
  styleUrl: "./logbook-card.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LogbookCard {
  readonly card = input.required<LogbookCardPayload>();
  readonly model = input.required<LogbookModel>();
  /** Of the device that made the snapshots. */
  readonly timeZone = input.required<string>();

  protected readonly format = injectLogbookFormat();
  protected readonly bodyId = `logbook-card-${(instances += 1)}`;
  protected readonly expanded = signal(false);
  protected readonly hue = computed(() => categoryHue(this.card().category));
  protected readonly keyframeId = computed(() => {
    const { keyframeId } = this.card();
    return keyframeId === undefined || this.model().state.framePreviewFailed.has(keyframeId)
      ? undefined
      : keyframeId;
  });
}
