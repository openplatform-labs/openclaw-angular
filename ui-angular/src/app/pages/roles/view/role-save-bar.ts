import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import type { RoleDraft } from "../state/role-draft";
import type { RolesState } from "../state/roles.state";

/** Stays in view while a role has changes, and says who a save reconnects. */
@Component({
  selector: "app-role-save-bar",
  imports: [Button, TranslatePipe],
  template: `
    <div class="roles-savebar__text">
      <strong>{{ "rolesPage.unsaved" | t }}</strong>
      <span>{{ note() }}</span>
    </div>
    <button
      appButton
      type="button"
      kind="tertiary"
      [disabled]="roles().busy()"
      (click)="draft().discard()"
    >
      {{ "rolesPage.discard" | t }}
    </button>
    <button
      appButton
      type="button"
      [busy]="roles().busy()"
      [disabled]="blocked()"
      (click)="draft().save()"
    >
      {{ (roles().busy() ? "rolesPage.saving" : "rolesPage.save") | t }}
    </button>
  `,
  styleUrl: "../styles/role-save-bar.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "roles-savebar",
    role: "region",
    "[attr.aria-label]": "label()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleSaveBar {
  readonly roles = input.required<RolesState>();
  readonly draft = input.required<RoleDraft>();
  /** How many people have the role. */
  readonly people = input.required<number>();

  protected readonly label = computed(() => t("rolesPage.unsaved"));
  private readonly unusable = computed(() => this.draft().issues().length > 0);
  /** While saving, the button keeps the focus and refuses clicks by itself. */
  protected readonly blocked = computed(
    () => this.unusable() || (!this.roles().editable() && !this.roles().busy()),
  );
  protected readonly note = computed(() => {
    if (this.unusable()) return t("rolesPage.issuesTitle");
    const people = this.people();
    if (people === 0) return t("rolesPage.unsavedNobody");
    return people === 1
      ? t("rolesPage.unsavedReconnectOne")
      : t("rolesPage.unsavedReconnect", { count: String(people) });
  });
}
