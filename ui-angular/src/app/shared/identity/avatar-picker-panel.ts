import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { retryControlUiImport } from "@ui/app/stale-chunk-reload.ts";
import { canonicalLobsterLook, lobsterLookStyle } from "@ui/components/lobster-pet-identity.ts";
import { lobsterPaletteName } from "@ui/components/lobster-pet-lore.ts";
import { LOBSTER_PET_PALETTES } from "@ui/components/lobster-pet-palettes.ts";
import { i18nRevision, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import type { AvatarPicker, AvatarPickerMode } from "../../pages/agents/state/avatar-picker";
import { LobsterDirective } from "../brand/lobster.directive";
import { CdsButton } from "../carbon/elements/button";
import { CdsTextarea } from "../carbon/elements/textarea";
import { HubTabs, type HubTab } from "../settings-kit/hub-tabs";
import { AgentIdentityAvatar } from "./agent-identity-avatar";
import { LobsterGhost } from "./lobster-ghost";

/** Draws one of the ready-made characters: the `loadPreset` of `createAvatarPicker()`. */
export async function loadAvatarPreset(paletteId: string): Promise<HTMLImageElement | null> {
  const { loadLobsterImage } = await retryControlUiImport(
    () => import("@ui/components/lobster-image.ts"),
  );
  return loadLobsterImage(paletteId);
}

let instances = 0;

/**
 * Chooses the picture of an agent: a ready-made character, one that a model draws, or a file.
 * `picker` comes from `createAvatarPicker()` and holds the state. `embedded` leaves the preview,
 * the buttons for generating and the errors to a dialog around it.
 */
@Component({
  selector: "openclaw-avatar-picker",
  imports: [
    AgentIdentityAvatar,
    CdsButton,
    CdsTextarea,
    HubTabs,
    LobsterDirective,
    LobsterGhost,
    TranslatePipe,
  ],
  templateUrl: "./avatar-picker-panel.html",
  styleUrl: "./styles/avatar-picker.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "avatar-picker",
    "[class.avatar-picker--embedded]": "embedded()",
    role: "group",
    "[attr.aria-label]": "label()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AvatarPickerPanel {
  readonly picker = input.required<AvatarPicker>();
  readonly agentId = input.required<string>();
  /** The picture that the agent has now. */
  readonly avatar = input<string | null>(null);
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly embedded = input(false, { transform: booleanAttribute });

  protected readonly id = `avatar-picker-${(instances += 1)}`;
  protected readonly label = computed(() => t("agents.identity.avatarPicker"));
  protected readonly tabs = computed((): HubTab<AvatarPickerMode>[] => {
    const disabled = this.disabled();
    return [
      { value: "bot", label: t("agents.identity.avatarBot"), disabled },
      { value: "generate", label: t("agents.identity.avatarGenerate"), disabled },
      { value: "upload", label: t("agents.identity.avatarUpload"), disabled },
    ];
  });
  protected readonly presets = computed(() => {
    i18nRevision();
    return LOBSTER_PET_PALETTES.map((palette) => {
      const look = canonicalLobsterLook(palette);
      return {
        id: palette.id,
        look,
        style: lobsterLookStyle(look),
        name: lobsterPaletteName(palette.id),
      };
    });
  });
  protected readonly preview = computed(() => {
    const candidate = this.picker().candidate();
    const avatar = candidate?.dataUrl ?? this.avatar();
    return (
      avatar && {
        id: this.agentId(),
        avatar,
        name: candidate?.name ?? t("agents.identity.avatarPreview"),
      }
    );
  });

  protected upload(files: FileList | null, field: HTMLInputElement): void {
    const file = files?.[0];
    // The same file can be chosen again.
    field.value = "";
    if (file) {
      this.picker().upload(file);
    }
  }
}
