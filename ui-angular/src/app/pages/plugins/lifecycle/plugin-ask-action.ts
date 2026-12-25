import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { askBrandLabel } from "@ui/components/theme-brand-label.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { themeBranding } from "../../../shared/brand/theme-branding";
import { flag } from "../../../shared/carbon/carbon-element";
import { CdsButton } from "../../../shared/carbon/elements/button";

/** "Ask OpenClaw", with the name of the current theme: a question about the plugin on this page. */
@Component({
  selector: "app-plugin-ask-action",
  imports: [CdsButton],
  template: `<cds-button
    size="sm"
    [kind]="primary() ? 'primary' : 'tertiary'"
    (click)="ask.emit()"
    >{{ label() }}</cds-button
  >`,
  styles: `
    :host {
      display: inline-flex;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginAskAction {
  readonly primary = input(true, { transform: flag });
  readonly ask = output();
  private readonly branding = themeBranding();
  protected readonly label = computed(() => {
    this.branding();
    return askBrandLabel(t);
  });
}
