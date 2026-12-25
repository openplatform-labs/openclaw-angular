import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from "@angular/core";

/**
 * The place of the text in a composer that has its own field, as on the pages for a new session and
 * for the custodian. The field gives itself the same placeholder, which stays invisible; the one
 * that is seen can be cut off at the end of the line.
 *
 *     <app-composer-field composerEditor [placeholder]="hint">
 *       <textarea rows="1" [placeholder]="hint" [attr.aria-label]="hint" …></textarea>
 *       <span class="sr-only" role="status">…</span>
 *     </app-composer-field>
 *
 * The field can be a password field. This component neither reads nor keeps what is in it.
 */
@Component({
  selector: "app-composer-field",
  template: `
    <ng-content select="textarea, input" />
    <span class="agent-chat__composer-placeholder" aria-hidden="true">{{ placeholder() }}</span>
    <ng-content />
  `,
  styleUrls: ["../../editor/composer-editor.css", "./styles/field.css"],
  encapsulation: ViewEncapsulation.None,
  host: { class: "agent-chat__composer-combobox" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposerField {
  readonly placeholder = input.required<string>();
}
