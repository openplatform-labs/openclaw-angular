import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, inject, viewChild } from "@angular/core";
import filterIcon from "@carbon/icons/es/filter/16.js";
import { isComposingKeyboardEvent, recordCompositionEnd } from "@ui/lib/ime.ts";
import { TRANSCRIPT_QUERY_LIMIT } from "@ui/pages/meetings/route-state.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { CdsTextInput } from "../../../shared/carbon/elements/text-input";
import { Popover, PopoverBody, PopoverTrigger } from "../../../shared/floating/popover";
import {
  PhoneSheet,
  PhoneSheetLayout,
  PhoneSheetTrigger,
} from "../../../shared/select/phone-sheet";
import { IconButton } from "../../../shared/ui/icon-button";
import { SearchField } from "../../../shared/ui/search-field";
import { MeetingsStore } from "../state/meetings.store";
import { meetingsPhone } from "./meetings-phone";

const TEXT_FIELDS = [
  { key: "providerId", label: "transcripts.sourceFilter" },
  { key: "accountId", label: "transcripts.accountFilter" },
  { key: "agentId", label: "transcripts.agentFilter" },
] as const;
const DATE_FIELDS = [
  { key: "startedAfter", label: "transcripts.afterFilter" },
  { key: "startedBefore", label: "transcripts.beforeFilter" },
] as const;

/** Search and filters of the library. They count when Enter or "Filter" is pressed. */
@Component({
  selector: "app-meeting-filters",
  imports: [
    CdsButton,
    CdsTextInput,
    IconButton,
    NgTemplateOutlet,
    PhoneSheet,
    PhoneSheetTrigger,
    Popover,
    PopoverBody,
    PopoverTrigger,
    SearchField,
    TranslatePipe,
  ],
  template: `
    <form
      class="transcripts-filters"
      [attr.aria-label]="'transcripts.filters' | t"
      (submit)="submit($event)"
      (compositionend)="recordCompositionEnd($event)"
      (keydown.enter)="submitByKey($event)"
    >
      <app-search-field
        [label]="'transcripts.titleFilter' | t"
        [invalid]="
          store.queryTooLong() ? ('transcripts.queryTooLong' | t: { limit: limitText }) : ''
        "
        [query]="store.drafts().query"
        (queryChange)="store.setDraft('query', $event)"
      />
      @if (sheetLayout()) {
        <button
          appIconButton
          type="button"
          class="transcripts-filters__trigger"
          [class.active]="store.advancedFiltered()"
          [size]="36"
          [icon]="filterIcon"
          [label]="'transcripts.advancedFilters' | t"
          [appPhoneSheetTrigger]="sheet"
        ></button>
        <app-phone-sheet #sheet [label]="'transcripts.advancedFilters' | t">
          <ng-container [ngTemplateOutlet]="panel" />
        </app-phone-sheet>
      } @else {
        <button
          appIconButton
          type="button"
          class="transcripts-filters__trigger"
          [class.active]="store.advancedFiltered()"
          [size]="36"
          [icon]="filterIcon"
          [label]="'transcripts.advancedFilters' | t"
          [appPopoverTrigger]="popover"
        ></button>
        <app-popover
          #popover
          panelClass="transcripts-filter-popover"
          placement="bottom-end"
          [label]="'transcripts.advancedFilters' | t"
          (afterShow)="popover.overlay.surface.focus({ preventScroll: true })"
        >
          <ng-template appPopoverBody><ng-container [ngTemplateOutlet]="panel" /></ng-template>
        </app-popover>
      }
      <ng-template #panel>
        <div class="transcripts-filter-popover__panel">
          <div class="transcripts-filters__advanced">
            @for (field of textFields; track field.key) {
              <cds-text-input
                size="md"
                [name]="field.key"
                [label]="field.label | t"
                [maxCount]="limit"
                [value]="store.drafts()[field.key]"
                (valueChange)="store.setDraft(field.key, $event)"
              />
            }
            @for (field of dateFields; track field.key) {
              <label class="transcripts-filters__date">
                <span>{{ field.label | t }}</span>
                <input
                  #date
                  type="date"
                  [name]="field.key"
                  [value]="store.drafts()[field.key]"
                  (input)="store.setDraft(field.key, date.value)"
                />
              </label>
            }
          </div>
          <p class="transcripts-caption">
            {{ (phone() ? "transcripts.filterHintShort" : "transcripts.filterHint") | t }}
          </p>
          <div class="transcripts-filter-popover__actions">
            <cds-button kind="tertiary" size="md" (click)="clear()">{{
              "transcripts.clearFilters" | t
            }}</cds-button>
            <cds-button size="md" (click)="apply()">{{ "transcripts.filter" | t }}</cds-button>
          </div>
        </div>
      </ng-template>
    </form>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeetingFilters {
  protected readonly store = inject(MeetingsStore);
  protected readonly sheetLayout = inject(PhoneSheetLayout).active;
  protected readonly phone = meetingsPhone();
  protected readonly textFields = TEXT_FIELDS;
  protected readonly dateFields = DATE_FIELDS;
  protected readonly limit = TRANSCRIPT_QUERY_LIMIT;
  protected readonly limitText = String(TRANSCRIPT_QUERY_LIMIT);
  protected readonly filterIcon = filterIcon;
  protected readonly recordCompositionEnd = recordCompositionEnd;
  private readonly popover = viewChild(Popover);
  private readonly sheet = viewChild(PhoneSheet);

  protected apply(): void {
    if (this.store.applyFilters()) this.close();
  }

  protected clear(): void {
    this.close();
    this.store.clearFilters();
  }

  protected submit(event: Event): void {
    event.preventDefault();
    this.apply();
  }

  /** The fields of Carbon do not submit a form. */
  protected submitByKey(event: Event): void {
    if (!(event instanceof KeyboardEvent) || isComposingKeyboardEvent(event)) return;
    if (!(event.composedPath()[0] instanceof HTMLInputElement)) return;
    event.preventDefault();
    this.apply();
  }

  private close(): void {
    this.popover()?.close();
    this.sheet()?.hide();
  }
}
