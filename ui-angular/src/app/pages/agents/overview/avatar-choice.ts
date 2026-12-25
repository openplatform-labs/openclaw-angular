import { ChangeDetectionStrategy, Component, input, output } from "@angular/core";
import { AvatarPickerPanel, loadAvatarPreset } from "../../../shared/identity/avatar-picker-panel";
import type { AgentsPageView } from "../state/agents-page-state";
import { createAvatarPicker } from "../state/avatar-picker";

/** Chooses the picture of an agent. Create a new one for another agent or connection. */
@Component({
  selector: "app-agent-avatar-choice",
  imports: [AvatarPickerPanel],
  template: `
    <openclaw-avatar-picker
      [picker]="picker"
      [agentId]="agentId()"
      [avatar]="avatar()"
      [disabled]="disabled()"
    />
  `,
  host: { "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AvatarChoice {
  readonly page = input.required<AgentsPageView>();
  readonly agentId = input.required<string>();
  /** The picture that the agent has now. */
  readonly avatar = input.required<string | null>();
  readonly disabled = input.required<boolean>();
  /** A picture was handed over. */
  readonly chosen = output();

  protected readonly picker = createAvatarPicker({
    disabled: () => this.disabled(),
    loadPreset: loadAvatarPreset,
    generate: (prompt) => this.page().overview.onIdentityAvatarGenerate(prompt),
    select: (dataUrl) => {
      this.page().overview.onIdentityAvatarSet(dataUrl);
      this.chosen.emit();
    },
    upload: (file) => {
      this.page().overview.onIdentityAvatarSelect(file);
      this.chosen.emit();
    },
  });
}
