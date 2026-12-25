import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { createResizeObserver } from "../../../core/adapters/observers";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";

/** Below this much hidden text a button to show it is not worth its place. */
const TOLERANCE = 24;
let instances = 0;

/** A long text that shows its beginning, and all of it after "Show more". */
@Component({
  selector: "app-plugin-readme-well",
  imports: [IconDirective, TranslatePipe],
  template: `
    <div #body class="plugin-catalog-detail__readme-body" [id]="bodyId"><ng-content /></div>
    <button
      type="button"
      class="plugin-catalog-detail__readme-toggle"
      [hidden]="!open() && !overflows() && !alwaysExpandable()"
      [attr.aria-expanded]="open()"
      [attr.aria-controls]="bodyId"
      (click)="toggle()"
    >
      {{ (open() ? "chat.messages.showLess" : "chat.messages.showMore") | t }}
      <svg [appIcon]="open() ? icons.less : icons.more"></svg>
    </button>
  `,
  styleUrl: "./styles/readme.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "plugin-catalog-detail__readme-well",
    "[class.is-clamped]": "clamped()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginReadmeWell {
  readonly expanded = input(false, { transform: flag });
  /** More text arrives only after the button, so its height says nothing about it. */
  readonly alwaysExpandable = input(false, { transform: flag });
  readonly toggled = output<boolean>();

  private readonly body = viewChild.required<ElementRef<HTMLElement>>("body");
  protected readonly bodyId = `plugin-readme-${(instances += 1)}`;
  protected readonly icons = { less: iconFor("chevronUp"), more: iconFor("chevronDown") };
  protected readonly open = linkedSignal(() => this.expanded());
  protected readonly overflows = signal(false);
  protected readonly clamped = computed(() => this.overflows() && !this.open());

  constructor() {
    const well = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    createResizeObserver(
      () => [this.body().nativeElement],
      () => {
        const clamp = getComputedStyle(well).getPropertyValue("--plugin-readme-clamp");
        const limit = Number.parseFloat(clamp) || 170;
        this.overflows.set(this.body().nativeElement.scrollHeight > limit + TOLERANCE);
      },
    );
  }

  protected toggle(): void {
    this.open.update((open) => !open);
    this.toggled.emit(this.open());
  }
}
