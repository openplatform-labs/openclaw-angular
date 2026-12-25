import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Button } from "../../../shared/ui/button";
import { iconFor } from "../../../shared/ui/icons";

registerEnglishCatalog(registerNewSessionSetupEnglish);

export type CatalogBarOptions = {
  /** The program in a terminal that the address names. */
  readonly runtime: { readonly label: string; readonly title: string } | null;
  /** The Gateway does not know what the address names. */
  readonly unavailable: boolean;
  readonly retrying: boolean;
  retry(): void;
};

/** The row above the composer: the program of the address, or the agent, and what else is in it. */
@Component({
  selector: "app-catalog-bar",
  imports: [Button, IconDirective, TranslatePipe],
  template: `
    @if (params().runtime; as runtime) {
      <span
        #runtimeLabel
        class="new-session-page__trigger new-session-page__runtime"
        [attr.title]="runtime.title"
      >
        <span class="new-session-page__target-icon" aria-hidden="true">
          <svg [appIcon]="terminal"></svg>
        </span>
        <span class="new-session-page__trigger-label">{{ runtime.label }}</span>
      </span>
    }
    <ng-content />
    @if (params().unavailable) {
      <span #unavailable class="new-session-page__catalog-unavailable">
        {{ "newSession.catalogUnavailable" | t }}
        <button
          appButton
          type="button"
          kind="secondary"
          [disabled]="params().retrying"
          (click)="params().retry()"
        >
          {{ (params().retrying ? "common.loading" : "lazyView.retry") | t }}
        </button>
      </span>
    }
  `,
  styleUrl: "./styles/trigger.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "new-session-page__triggers" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CatalogBar {
  readonly params = input.required<CatalogBarOptions>();

  protected readonly terminal = iconFor("terminal");
  private readonly runtime = viewChild<ElementRef<HTMLElement>>("runtimeLabel");
  private readonly unavailable = viewChild<ElementRef<HTMLElement>>("unavailable");

  elements(): readonly HTMLElement[] {
    return [this.runtime()?.nativeElement, this.unavailable()?.nativeElement].filter(
      (element): element is HTMLElement => element !== undefined,
    );
  }
}
