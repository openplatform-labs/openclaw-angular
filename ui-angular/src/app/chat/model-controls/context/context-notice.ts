import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { ChatPickerOverlay } from "../picker/chat-picker-overlay";
import { ChatComposerContextPanel } from "./chat-composer-context-panel";
import {
  createContextUsage,
  type ContextRing,
  type ContextUsage,
  type ContextUsageOptions,
} from "./context-usage";

const RADIUS = 6.5;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** The ring and its overlay. It lives as long as there is something to show. */
@Component({
  selector: "app-context-ring",
  imports: [ChatComposerContextPanel],
  template: `
    <details #details (click)="overlay.activate($event)" (toggle)="overlay.toggled()">
      <summary
        #trigger
        class="context-ring"
        [class.context-ring--warning]="ring().warning"
        [id]="overlay.triggerId"
        aria-haspopup="dialog"
        aria-expanded="false"
        [attr.aria-controls]="overlay.id"
        [attr.aria-label]="ring().label"
        [title]="ring().title"
      >
        <svg
          class="context-ring__dial"
          viewBox="0 0 16 16"
          width="16"
          height="16"
          aria-hidden="true"
        >
          <circle class="context-ring__track" cx="8" cy="8" [attr.r]="radius" />
          <circle
            class="context-ring__fill"
            cx="8"
            cy="8"
            [attr.r]="radius"
            [attr.stroke-dasharray]="length"
            [attr.stroke-dashoffset]="offset()"
          />
        </svg>
      </summary>
      <div
        #surface
        class="oc-overlay chat-picker-overlay"
        data-anchored-overlay
        popover="manual"
        role="dialog"
        [id]="overlay.id"
        [attr.aria-labelledby]="overlay.triggerId"
      >
        @if (overlay.mounted()) {
          <app-chat-composer-context-panel [usage]="usage()" (openContext)="openContext()" />
        }
      </div>
    </details>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContextRingDetails {
  readonly usage = input.required<ContextUsage>();
  readonly ring = input.required<ContextRing>();

  private readonly details = viewChild.required<ElementRef<HTMLDetailsElement>>("details");
  private readonly trigger = viewChild.required<ElementRef<HTMLElement>>("trigger");
  private readonly surface = viewChild.required<ElementRef<HTMLElement>>("surface");
  protected readonly overlay = new ChatPickerOverlay({
    details: () => this.details().nativeElement,
    trigger: () => this.trigger().nativeElement,
    surface: () => this.surface().nativeElement,
    opening: () => this.usage().setOpen(true),
    opened: (open) => this.usage().setOpen(open),
  });

  protected readonly radius = RADIUS;
  protected readonly length = CIRCUMFERENCE.toFixed(2);
  protected readonly offset = computed(() =>
    (CIRCUMFERENCE * (1 - this.ring().percent / 100)).toFixed(2),
  );

  protected openContext(): void {
    const open = this.usage().openContext();
    this.overlay.close("none");
    open?.();
  }
}

/**
 * How full the context of the session is, as a ring with a panel: the parts of the context, the
 * use of the last run and the limits of the account. Nothing while none of them is known.
 *
 *     <app-context-notice [options]="contextUsage()" />
 *
 * Port of ContextNotice in ui/src/pages/chat/components/chat-composer-context.tsx.
 */
@Component({
  selector: "app-context-notice",
  imports: [ContextRingDetails],
  template: `
    @if (usage.ring(); as ring) {
      <app-context-ring [usage]="usage" [ring]="ring" />
    }
  `,
  styleUrls: [
    "../../../shared/floating/styles/overlay.css",
    "../picker/styles/picker.css",
    "../picker/styles/toolbar.css",
    "./styles/context-ring.css",
  ],
  encapsulation: ViewEncapsulation.None,
  host: {
    "[class.context-usage]": "usage.ring() !== null",
    "[style.--ctx-color]": "usage.ring()?.color",
    "[style.--ctx-bg]": "usage.ring()?.background",
    "[style.display]": "usage.ring() ? null : 'none'",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContextNotice {
  readonly options = input.required<ContextUsageOptions>();
  protected readonly usage = createContextUsage(this.options);
}
