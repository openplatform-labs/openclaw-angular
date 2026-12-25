import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import edit from "@carbon/icons/es/edit/20.js";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { resolveAgentTextAvatar } from "@ui/lib/agents/display.ts";
import { resolveAgentAvatarUrl } from "@ui/lib/avatar.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { uploadsEnabled } from "@ui/lib/uploads.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_RUNTIME } from "../../../core/runtime/application-runtime.token";
import { storeSignal } from "../../../core/state/store-signal";
import { CdsTextInput } from "../../../shared/carbon/elements/text-input";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Popover, PopoverBody, PopoverTrigger } from "../../../shared/floating/popover";
import { AgentEmojiPicker } from "../../../shared/identity/agent-emoji-picker";
import { AgentIdentityAvatar } from "../../../shared/identity/agent-identity-avatar";
import type { AgentsPageAgent } from "../shell/agent-panel";
import type { AgentsPageView } from "../state/agents-page-state";
import { AvatarChoice } from "./avatar-choice";
import { limitEmoji } from "./limit-emoji";

registerEnglishCatalog(registerSettingsEnglish);

const NAME_LIMIT = 64;

/** Picture, name and emoji of an agent. They are saved a moment after an edit, and on leaving a field. */
@Component({
  selector: "app-agent-identity-editor",
  imports: [
    AgentEmojiPicker,
    AgentIdentityAvatar,
    AvatarChoice,
    CdsTextInput,
    IconDirective,
    Popover,
    PopoverBody,
    PopoverTrigger,
    TranslatePipe,
  ],
  templateUrl: "./identity-editor.html",
  styleUrl: "./identity-editor.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentIdentityEditor {
  readonly page = input.required<AgentsPageView>();
  readonly agent = input.required<AgentsPageAgent>();

  private readonly config = inject(APPLICATION_RUNTIME).config;
  protected readonly uploads = storeSignal(this.config, () => uploadsEnabled(this.config), {
    equal: Object.is,
  });
  protected readonly nameLimit = NAME_LIMIT;
  protected readonly editIcon = edit;

  private readonly data = computed(() => this.page().readData(), { equal: () => false });
  private readonly draft = computed(() => this.data().identityDraft);
  private readonly stored = computed(() => this.page().agentIdentityById[this.agent().id] ?? null);
  protected readonly locked = computed(() => !this.page().access.canUpdateIdentity);

  protected readonly name = computed(() => {
    const { identity, name } = this.agent();
    return this.draft().name ?? this.stored()?.name ?? identity?.name ?? name ?? "";
  });
  protected readonly emoji = computed(
    () => this.draft().emoji ?? this.stored()?.emoji ?? this.agent().identity?.emoji ?? "",
  );
  protected readonly avatar = computed(
    () => this.draft().avatar ?? resolveAgentAvatarUrl(this.agent(), this.stored()),
  );
  protected readonly face = computed(() => ({
    id: this.agent().id,
    avatar: this.avatar(),
    textAvatar: this.draft().emoji ?? resolveAgentTextAvatar(this.agent(), this.stored()),
  }));
  /** What was started in the picker ends with the agent and the connection that it was meant for. */
  protected readonly choiceOwner = computed(
    () => `${this.agent().id}:${this.data().requestGeneration}`,
  );

  protected rename(name: string): void {
    this.page().overview.onIdentityFieldChange("name", name);
  }

  protected changeEmoji(value: string, field?: { value: string }): void {
    const emoji = limitEmoji(value);
    if (field && field.value !== emoji) {
      field.value = emoji;
    }
    this.page().overview.onIdentityFieldChange("emoji", emoji);
  }

  protected save(): void {
    this.page().overview.onIdentitySave();
  }
}
