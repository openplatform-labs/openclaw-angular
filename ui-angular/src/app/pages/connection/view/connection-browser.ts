import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  inject,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import close from "@carbon/icons/es/close/16.js";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { Button } from "../../../shared/ui/button";
import { ConnectionPageStore } from "../state/connection-page.store";

/** What this browser keeps: the session it opens first, and its sign-in. */
@Component({
  selector: "app-connection-browser",
  imports: [Button, SettingsRow, SettingsSection, TranslatePipe],
  templateUrl: "./connection-browser.html",
  styleUrls: ["../../../shared/config-form/styles/field.css", "../connection.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectionBrowser {
  protected readonly view = inject(ConnectionPageStore).view;
  protected readonly close = close;
  protected readonly saved = computed(() => this.view().sessionSaved && !this.view().sessionDirty);
  private readonly session = viewChild.required<ElementRef<HTMLInputElement>>("session");

  /** Both buttons go away, so the keyboard continues in the field. */
  protected complete(event: MouseEvent, finish: () => void): void {
    if (event.detail === 0) this.session().nativeElement.focus();
    finish();
  }
}
