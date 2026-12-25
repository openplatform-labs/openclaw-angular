import {
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  input,
  output,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsSelect } from "../../../shared/settings-kit/settings-select";
import { SettingsEmpty } from "../../../shared/settings-kit/settings-status";
import { Button } from "../../../shared/ui/button";
import type { MeetingCapture } from "./meeting-capture-state";
import type { SourceDraft, SourceField } from "./source-draft";

/** The fields of one capture source. The browser checks them, as in every form of the page. */
@Component({
  selector: "app-capture-source-form",
  imports: [Button, SettingsEmpty, SettingsRow, SettingsSection, SettingsSelect, TranslatePipe],
  templateUrl: "./source-form.html",
  styleUrls: [
    "../../../shared/config-form/styles/field.css",
    "../../../shared/config-form/styles/row.css",
  ],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CaptureSourceForm {
  readonly capture = input.required<MeetingCapture>();
  readonly draft = input.required<SourceDraft>();
  /** Saved or cancelled. */
  readonly closed = output();

  private readonly form = viewChild.required<ElementRef<HTMLFormElement>>("form");
  private readonly provider = viewChild.required(SettingsSelect);

  focus(): void {
    this.form().nativeElement.scrollIntoView({ block: "start" });
    this.provider().focus({ preventScroll: true });
  }

  protected hint(key: SourceField): string | null {
    if (key === "title") return t("meetingCapture.titleHint");
    if (key !== "sessionId") return null;
    return t(
      this.draft().ignoresSessionId
        ? "meetingCapture.occupancySessionIdHint"
        : "meetingCapture.sessionIdHint",
    );
  }

  protected save(event: Event): void {
    event.preventDefault();
    if (this.capture().save(() => this.form().nativeElement.reportValidity())) this.closed.emit();
  }
}
