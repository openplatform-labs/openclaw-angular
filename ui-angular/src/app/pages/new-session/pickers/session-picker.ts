import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  type OnInit,
  output,
  runInInjectionContext,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { NewSessionPlaceControlsOptions } from "@ui/pages/new-session/target-controls.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import type { LazyComponent } from "../../../shared/content-views/lazy-component";
import { AttributesDirective } from "../../../shared/floating/attributes.directive";
import { Popover, PopoverBody, PopoverTrigger } from "../../../shared/floating/popover";
import { iconFor } from "../../../shared/ui/icons";
import { LazyViewError } from "../../../shared/ui/lazy-view-error";
import { PICKER_NAVIGATION } from "../places/picker-navigation";
import {
  createSessionPicker,
  type SessionPickerKind,
  type SessionPicker as SessionPickerState,
} from "../places/session-picker";
import { PickerSkeleton } from "./picker-skeleton";

export type { SessionPickerKind };

/**
 * A chip below the composer that opens a panel. The draft knows which one is open.
 *
 *     <app-session-picker kind="where" [label]="…" [value]="…" [params]="params()"
 *       [content]="content" [contentInputs]="{ params: params() }">
 *       <svg pickerIcon [appIcon]="home"></svg>
 *     </app-session-picker>
 *
 * The code of the panel is loaded when the picker opens for the first time. What is marked with
 * `pickerNotice` is shown until it is here. A click on something with `data-popover="close"`
 * closes the picker.
 */
@Component({
  selector: "app-session-picker",
  imports: [
    AttributesDirective,
    IconDirective,
    LazyViewError,
    NgComponentOutlet,
    PickerSkeleton,
    Popover,
    PopoverBody,
    PopoverTrigger,
  ],
  template: `
    <span #chip class="new-session-page__select new-session-page__select--{{ kind() }}">
      <button
        #trigger
        type="button"
        class="new-session-page__trigger"
        [id]="picker().triggerId"
        [appPopoverTrigger]="popover"
        [appAttributes]="triggerAttributes()"
        [attr.aria-label]="summary() ? label() + ', ' + summary() : label()"
        [attr.aria-busy]="value() === undefined ? 'true' : null"
        [attr.title]="triggerTitle() || null"
        [disabled]="picker().disabled()"
      >
        <span class="new-session-page__target-icon" aria-hidden="true">
          <ng-content select="[pickerIcon]" />
        </span>
        <span class="new-session-page__trigger-label">{{ value() }}</span>
        @if (summary(); as summary) {
          <span class="new-session-page__trigger-summary">{{ summary }}</span>
        }
        <svg class="new-session-page__picker-chevron" [appIcon]="chevrons"></svg>
      </button>
    </span>
    <app-popover
      #popover
      placement="bottom-start"
      panelClass="new-session-page__select new-session-page__{{
        kind()
      }}-popover new-session-page__picker-popover"
      [label]="label()"
      [panelId]="picker().popoverId"
      [open]="picker().open()"
      (openChange)="picker().openChanged($event)"
      (beforeShow)="beforeShow.emit($event)"
      (afterHide)="hidden()"
    >
      <ng-template appPopoverBody>
        <div class="new-session-page__picker-panel" (click)="closeFrom($event)">
          @if (picker().failure(); as failure) {
            <app-lazy-view-error
              inline
              [error]="failure.error"
              [stale]="failure.stale"
              (retry)="picker().retry()"
            />
          } @else if (content().component(); as component) {
            <ng-container
              *ngComponentOutlet="component; inputs: contentInputs(); injector: contentInjector"
            />
          } @else {
            <app-picker-skeleton />
          }
          @if (picker().failure() || !content().component()) {
            <ng-content select="[pickerNotice]" />
          }
        </div>
      </ng-template>
    </app-popover>
  `,
  styleUrls: ["./styles/trigger.css", "./styles/popover.css", "./styles/rows.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionPicker implements OnInit {
  private readonly injector = inject(Injector);

  readonly kind = input.required<SessionPickerKind>();
  readonly label = input.required<string>();
  /** `undefined` while it is not known yet. */
  readonly value = input<string>();
  readonly summary = input<string>();
  readonly triggerTitle = input<string>();
  /** `data-` and `aria-` attributes. */
  readonly triggerAttributes = input<Readonly<Record<string, string | undefined>>>();
  readonly params = input.required<NewSessionPlaceControlsOptions>();
  /** The panel, made with lazyComponent(). */
  readonly content = input.required<LazyComponent<unknown>>();
  readonly contentInputs = input<Record<string, unknown>>({});

  readonly beforeShow = output<Event>();
  /** After the closing animation, when the focus is back. */
  readonly afterHide = output();

  private readonly state = signal<SessionPickerState | null>(null);
  protected readonly picker = computed(() => {
    const picker = this.state();
    if (!picker) {
      throw new Error("The picker is not ready.");
    }
    return picker;
  });
  protected contentInjector = this.injector;
  protected readonly chevrons = iconFor("chevronsUpDown");
  private readonly chip = viewChild.required<ElementRef<HTMLElement>>("chip");
  private readonly trigger = viewChild.required<ElementRef<HTMLElement>>("trigger");
  private readonly popover = viewChild.required(Popover);

  constructor() {
    effect(() => {
      const picker = this.state();
      const content = this.content();
      if (picker?.open() && !picker.failure() && !content.component()) {
        untracked(() => content.load());
      }
    });
    effect(() => {
      const failure = this.content().failure();
      if (failure) {
        untracked(() => this.state()?.fail(failure.error));
      }
    });
  }

  ngOnInit(): void {
    const picker = runInInjectionContext(this.injector, () =>
      createSessionPicker({ kind: untracked(this.kind), params: this.params }),
    );
    this.contentInjector = Injector.create({
      parent: this.injector,
      providers: [{ provide: PICKER_NAVIGATION, useValue: picker.navigation }],
    });
    this.state.set(picker);
  }

  /** False when something kept it open. */
  close(): boolean {
    return this.popover().close();
  }

  /** The chip and its panel, for what must not cover them. */
  elements(): readonly HTMLElement[] {
    return [this.chip().nativeElement, this.popover().overlay.surface].filter(
      (element): element is HTMLElement => element !== undefined,
    );
  }

  protected closeFrom(event: Event): void {
    if (
      !event.defaultPrevented &&
      event.target instanceof Element &&
      event.target.closest('[data-popover="close"]')
    ) {
      this.close();
    }
  }

  protected hidden(): void {
    const { surface } = this.popover().overlay;
    if (surface) {
      this.picker().afterHide(surface, this.trigger().nativeElement);
    }
    this.afterHide.emit();
  }
}
