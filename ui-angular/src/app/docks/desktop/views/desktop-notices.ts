import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { DesktopPresentation } from "../desktop-presentation";

/** The messages above the list, the forms and the screen. */
@Component({
  selector: "app-desktop-notices",
  imports: [InlineAlert, TranslatePipe],
  template: `
    @let notices = shown.notices();
    @if (notices.error; as error) {
      <app-inline-alert compact class="desktop-note" tone="danger">{{ error }}</app-inline-alert>
    } @else if (notices.text; as text) {
      <app-inline-alert compact class="desktop-note" tone="info">{{ text }}</app-inline-alert>
    }
    @if (notices.availability; as key) {
      <app-inline-alert compact class="desktop-note" tone="warning">{{ key | t }}</app-inline-alert>
    }
    @if (notices.audio; as key) {
      <app-inline-alert compact class="desktop-note" tone="danger">{{ key | t }}</app-inline-alert>
    }
    @if (notices.startup; as key) {
      <app-inline-alert compact class="desktop-note" tone="info">{{ key | t }}</app-inline-alert>
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DesktopNotices {
  protected readonly shown = inject(DesktopPresentation);
}
