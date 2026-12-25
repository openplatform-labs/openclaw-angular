import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { registerSkillWorkshopEnglish } from "@ui/i18n/locales/en-skill-workshop.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { canRunWorkshopMutation } from "@ui/pages/skill-workshop/access.ts";
import type { WorkshopMutation } from "@ui/pages/skill-workshop/api.ts";
import { Button } from "../../../shared/ui/button";
import { iconFor, type IconName } from "../../../shared/ui/icons";
import { SkillWorkshopStore } from "../state/skill-workshop.store";
import { moveLabel, type WorkshopFilter } from "../state/workshop-library";

registerEnglishCatalog(registerSkillWorkshopEnglish);

/**
 * A button that changes a skill or draft. It is not there without the permission, and refuses clicks
 * while any change is on its way.
 */
@Component({
  selector: "app-workshop-action",
  imports: [Button],
  template: `
    @if (allowed()) {
      <button
        appButton
        type="button"
        [kind]="kind()"
        [size]="size()"
        [icon]="glyph()"
        [busy]="busy()"
        [disabled]="!busy() && store.pendingAction() !== null"
        [attr.aria-label]="busyLabel()"
        [attr.title]="hint()"
        (click)="run()"
      >
        {{ label() }}
      </button>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkshopAction {
  readonly label = input.required<string>();
  readonly hint = input<string>();
  readonly mutation = input.required<WorkshopMutation>();
  /** Names the action, so that only its own button shows that it runs. */
  readonly actionKey = input.required<string>();
  /** The list that the skill moves to. */
  readonly destination = input<WorkshopFilter>();
  readonly kind = input<"primary" | "tertiary">("tertiary");
  readonly size = input<"sm" | "md">("sm");
  readonly icon = input<IconName>();

  protected readonly store = inject(SkillWorkshopStore);
  protected readonly allowed = computed(() =>
    canRunWorkshopMutation(this.store.access(), this.mutation().method),
  );
  protected readonly busy = computed(() => this.store.pendingAction() === this.actionKey());
  protected readonly busyLabel = computed(() => {
    if (!this.busy()) {
      return null;
    }
    const move = this.store.move();
    return move ? moveLabel(move.destination) : t("skillWorkshop.viewer.loading");
  });
  protected readonly glyph = computed(() => {
    const name = this.icon();
    return name && iconFor(name);
  });

  protected run(): void {
    void this.store.mutate(this.mutation(), this.actionKey(), this.destination());
  }
}
