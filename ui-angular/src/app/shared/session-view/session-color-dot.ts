import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { normalizeSessionColorValue } from "@openclaw/gateway-protocol/session-agent-status";
import { t } from "@ui/lib/reactive/i18n.ts";

/** The color somebody gave a session. Draws nothing for a value that is not one of the colors. */
@Component({
  selector: "app-session-color-dot",
  template: `
    @if (color(); as color) {
      <span
        class="session-color-dot"
        role="img"
        style="forced-color-adjust: none"
        [style.--session-color]="'var(--session-color-' + color + ')'"
        [attr.aria-label]="label()"
      ></span>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionColorDot {
  readonly value = input.required<string | null | undefined>();

  protected readonly color = computed(() => normalizeSessionColorValue(this.value() ?? ""));
  protected readonly label = computed(() =>
    t("sessionsView.sessionColor", { color: t(`sessionsView.colors.${this.color()}`) }),
  );
}
