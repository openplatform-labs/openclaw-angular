import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import { cronRunEntryMatchesLink } from "@openclaw-src/cron/run-link.js";
import { flattenMarkdownToPlainText } from "@openclaw/normalization-core/markdown-plain-text";
import type { CronRunLogEntry } from "@ui/api/types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { MarkdownView } from "../../../shared/content-views/markdown-view";
import type { CronProps } from "../cron-props";
import { describeRun } from "./run-text";

const LONG_ERROR = 160;
let instances = 0;

/** One run of the history. A click anywhere shows all that is known about it. */
@Component({
  selector: "app-cron-run-entry",
  imports: [MarkdownView, TranslatePipe],
  template: `
    <button
      type="button"
      class="cron-run-entry__header"
      [attr.aria-expanded]="expanded()"
      [attr.aria-controls]="detailsId"
      (click)="$event.stopPropagation(); toggle()"
    >
      <span class="cron-run-entry__dot" aria-hidden="true"></span>
      <span class="cron-run-entry__title">
        @if (showJobName()) {
          <span class="cron-run-entry__job">{{ entry().jobName ?? entry().jobId }}</span>{{ " · " }}
        }
        <span class="cron-run-entry__status">{{ text().status }}</span></span
      >
      <span class="cron-run-entry__facts">{{ text().facts }}</span>
      <span class="cron-run-entry__time">{{ formatTimestamp()(entry().ts) }}</span>
    </button>
    @if (text().summary; as summary) {
      @if (expanded()) {
        <app-markdown-view
          class="cron-run-entry__body cron-run-entry__summary"
          [source]="summary"
        />
      } @else {
        <div class="cron-run-entry__body cron-run-entry__summary cron-error--clamped">
          {{ plainSummary() }}
        </div>
      }
    }
    @if (text().error; as error) {
      <div class="cron-run-entry__body cron-run-entry__error">
        <div
          [class.cron-error--clamped]="longError() && !errorExpanded()"
          [title]="error"
          [textContent]="error"
        ></div>
        @if (longError()) {
          <button
            type="button"
            class="cron-text-button"
            [attr.aria-expanded]="errorExpanded()"
            (click)="errorExpanded.set(!errorExpanded())"
          >
            {{ (errorExpanded() ? "cron.runEntry.hideDetails" : "cron.runEntry.showDetails") | t }}
          </button>
        }
      </div>
    }
    <div class="cron-run-entry__details" [id]="detailsId" [hidden]="!expanded()">
      @if (entry().runAtMs !== undefined || entry().nextRunAtMs !== undefined) {
        <div class="cron-run-entry__meta">
          @if (entry().runAtMs !== undefined) {
            <span>{{ "cron.runEntry.runAt" | t }} {{ formatTimestamp()(entry().runAtMs) }}</span>
          }
          @if (entry().nextRunAtMs !== undefined) {
            <span>{{
              "cron.runEntry.next" | t: { rel: formatTimestamp()(entry().nextRunAtMs) }
            }}</span>
          }
        </div>
      }
      @if (text().deliveryError; as error) {
        <div class="cron-run-entry__delivery-error">
          {{
            (entry().deliveryStatus === "not-delivered"
              ? "cron.runEntry.deliveryFailed"
              : "cron.runEntry.deliveryNote"
            ) | t: { error }
          }}
        </div>
      }
    </div>
  `,
  styleUrl: "./run-entry.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "cron-run-entry",
    "[class.cron-run-entry--highlighted]": "highlighted()",
    "[class.cron-run-entry--expanded]": "expanded()",
    "[attr.data-tone]": "text().tone",
    "(click)": "press($event)",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronRunEntry {
  readonly entry = input.required<CronRunLogEntry>();
  readonly formatTimestamp = input.required<(ms: number | null | undefined) => string>();
  /** The run that a link points to. It is open from the start. */
  readonly highlightedRunId = input<string | null>();
  readonly showJobName = input(false, { transform: flag });
  /** Gets the row, to scroll to it and to mark its result as read once it was seen. */
  readonly onRunMount = input<CronProps["onRunMount"]>();

  protected readonly detailsId = `cron-run-${(instances += 1)}`;
  protected readonly text = computed(() => describeRun(this.entry()));
  protected readonly plainSummary = computed(() =>
    flattenMarkdownToPlainText(this.text().summary ?? ""),
  );
  protected readonly highlighted = computed(() => {
    const link = this.highlightedRunId();
    return Boolean(link && cronRunEntryMatchesLink(link, this.entry()));
  });
  private readonly chosen = signal<boolean | undefined>(undefined);
  protected readonly expanded = computed(() => this.chosen() ?? this.highlighted());
  protected readonly errorExpanded = signal(false);
  protected readonly longError = computed(() => {
    const { error } = this.text();
    return error.length > LONG_ERROR || error.includes("\n");
  });

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let release: (() => void) | void;
    afterNextRender(() => {
      release = this.onRunMount()?.(host, () => this.entry());
    });
    inject(DestroyRef).onDestroy(() => release?.());
  }

  protected toggle(): void {
    this.chosen.set(!this.expanded());
  }

  protected press(event: MouseEvent): void {
    if (event.target !== event.currentTarget) {
      const inside = event.target instanceof Element ? event.target : null;
      if (inside?.closest("a, button, summary, input, textarea")) return;
      if (window.getSelection()?.toString()) return;
    }
    this.toggle();
  }
}
