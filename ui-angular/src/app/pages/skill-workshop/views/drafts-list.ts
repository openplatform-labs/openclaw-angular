import {
  ChangeDetectionStrategy,
  Component,
  input,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import type { SkillWorkshopDraft } from "@openclaw/gateway-protocol";
import { registerSkillWorkshopEnglish } from "@ui/i18n/locales/en-skill-workshop.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsEmpty } from "../../../shared/settings-kit/settings-status";
import { WorkshopDraftRow } from "./draft-row";

registerEnglishCatalog(registerSkillWorkshopEnglish);

/** The changes that the agent proposes. One of them is open at a time. */
@Component({
  selector: "app-workshop-drafts",
  imports: [SettingsEmpty, TranslatePipe, WorkshopDraftRow],
  template: `
    @for (draft of drafts(); track draft.id) {
      <app-workshop-draft-row
        [draft]="draft"
        [closed]="closed() === draft.id"
        (toggled)="closed.set($event ? null : draft.id)"
      />
    } @empty {
      <app-settings-empty live [message]="'skillWorkshop.skills.noneDrafts' | t" />
    }
  `,
  styleUrl: "../styles/row.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "sw-list__rows sw-queue" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkshopDrafts {
  readonly drafts = input.required<readonly SkillWorkshopDraft[]>();

  /** The draft that was closed by hand, although it is the selected one. */
  protected readonly closed = signal<string | null>(null);
}
