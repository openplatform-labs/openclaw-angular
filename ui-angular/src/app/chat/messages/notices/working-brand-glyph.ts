import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { ThemeBranding } from "@openclaw/gateway-protocol/theme";
import { registerChatToolLabelsEnglish } from "@ui/i18n/locales/en-chat-tool-labels.ts";
import { formatCompactTokenCount } from "@ui/lib/format.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { ThemeBrandIcon } from "../../../shared/brand/theme-brand-icon";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";

registerEnglishCatalog(registerChatToolLabelsEnglish);

export function outputTokensLabel(outputTokens: number): string {
  return outputTokens === 1
    ? t("chat.turnRecap.tokensOne")
    : t("chat.turnRecap.tokens", { count: formatCompactTokenCount(outputTokens) });
}

/** The brand of the theme while the agent works: a claw, the neutral mark or a plugin's icon. */
@Component({
  selector: "app-working-brand-glyph",
  imports: [IconDirective, ThemeBrandIcon],
  template: `
    @if (icon(); as icon) {
      <svg [appIcon]="icon"></svg>
    } @else {
      <openclaw-theme-brand-icon [branding]="branding()" />
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkingBrandGlyph {
  readonly branding = input.required<ThemeBranding>();
  readonly claw = input.required<"workingClaw" | "lobster">();

  protected readonly icon = computed(() => {
    const { brandIcon } = this.branding();
    return brandIcon === "claw"
      ? iconFor(this.claw())
      : brandIcon === "mark"
        ? iconFor("mark")
        : undefined;
  });
}
