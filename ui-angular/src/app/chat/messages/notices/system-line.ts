import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { IconName } from "@ui/components/icon-data.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";

/** A line across the transcript with a text in the middle. The text is the content of the tag. */
@Component({
  selector: "app-chat-system-line",
  imports: [IconDirective],
  template: `
    <div
      class="chat-divider__rule"
      role="separator"
      [attr.title]="detail()"
      [attr.aria-label]="name()"
    >
      <span class="chat-divider__line"></span>
      <span class="chat-divider__label">
        @if (glyph(); as glyph) {
          <span class="chat-divider__icon" aria-hidden="true"><svg [appIcon]="glyph"></svg></span>
        }
        <span class="chat-divider__title"><ng-content /></span>
        @if (metric()) {
          <span class="chat-divider__separator" aria-hidden="true">·</span>
          <span class="chat-divider__metric">{{ metric() }}</span>
        }
      </span>
      <span class="chat-divider__line"></span>
    </div>
  `,
  styleUrl: "./styles/divider.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSystemLine {
  readonly label = input.required<string>();
  readonly icon = input<IconName>();
  readonly metric = input<string>();
  /** Shown on hover, and part of the accessible name. */
  readonly detail = input<string>();

  protected readonly glyph = computed(() => {
    const icon = this.icon();
    return icon ? iconFor(icon) : undefined;
  });
  protected readonly name = computed(() =>
    [this.label(), this.metric(), this.detail()].filter(Boolean).join(", "),
  );
}
