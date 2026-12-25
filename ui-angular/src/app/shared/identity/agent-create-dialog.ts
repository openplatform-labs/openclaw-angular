import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { AgentsAvatarGenerateResult } from "@openclaw/gateway-protocol";
import { pathForRoute } from "@ui/app-route-paths.ts";
import { registerAgentCreationEnglish } from "@ui/i18n/locales/en-agent-creation.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import {
  clearCompositionEnd,
  isComposingKeyboardEvent,
  recordCompositionEnd,
} from "@ui/lib/ime.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { projectSource } from "@ui/lib/reactive/projection.ts";
import { fileToAvatarDataUrl } from "@ui/pages/agents/avatar-image.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { createAvatarPicker } from "../../pages/agents/state/avatar-picker";
import { CdsButton } from "../carbon/elements/button";
import { CdsTextInput } from "../carbon/elements/text-input";
import { IconDirective } from "../carbon/icon.directive";
import { DialogHeader } from "../dialogs/dialog-header";
import { ModalActions } from "../dialogs/modal-actions";
import { ModalDialog } from "../dialogs/modal-dialog";
import { iconFor } from "../ui/icons";
import { InlineAlert } from "../ui/inline-alert";
import { agentCreationRefusal } from "./agent-creation-access";
import { AgentIdentityAvatar } from "./agent-identity-avatar";
import { AvatarPickerPanel, loadAvatarPreset } from "./avatar-picker-panel";
import { LobsterGhost } from "./lobster-ghost";

registerAgentCreationEnglish();

/** What `createApplicationAgent()` takes. */
export type NewAgentIdentity = { name: string; avatar: string | null };

const NAME_LIMIT = 64;
const GENERATE_TIMEOUT_MS = 100_000;
let instances = 0;

/**
 * Asks for the name and the picture of a new agent. It creates nothing itself:
 *
 *     @if (isOpen()) {
 *       <openclaw-agent-create-dialog (dismissed)="isOpen.set(false)" (create)="create($event)" />
 *     }
 *
 * `create` comes once. Close the dialog then and call `createApplicationAgent(context, identity)`.
 * Without the permission to create agents the dialog says why and its button stays disabled.
 */
@Component({
  selector: "openclaw-agent-create-dialog",
  imports: [
    AgentIdentityAvatar,
    AvatarPickerPanel,
    CdsButton,
    CdsTextInput,
    DialogHeader,
    IconDirective,
    InlineAlert,
    LobsterGhost,
    ModalActions,
    ModalDialog,
    TranslatePipe,
  ],
  template: `
    @let title = "agentChip.createDialogTitle" | t;
    <openclaw-modal-dialog width="440px" [label]="title" (modalCancel)="dismissed.emit()">
      <form
        class="oc-dialog agent-create-dialog"
        (submit)="$event.preventDefault()"
        (keydown)="keydown($event)"
        (keyup)="clearCompositionEnd($event)"
        (focusout)="clearCompositionEnd($event)"
        (compositionend)="recordCompositionEnd($event)"
      >
        <openclaw-dialog-header [title]="title" (closeRequest)="dismissed.emit()">
          @if (browsable()) {
            <a
              dialogAction
              class="agent-create-dialog__templates"
              [attr.href]="templatesHref"
              (click)="browse($event)"
              ><svg [appIcon]="templatesIcon"></svg>
              <span>{{ "agentChip.browseAgentTemplates" | t }}</span></a
            >
          }
        </openclaw-dialog-header>
        <div class="oc-dialog__body agent-create-dialog__body">
          <div class="agent-create-dialog__preview">
            @if (avatar() && !picker.busy()) {
              <openclaw-agent-identity-avatar [agent]="draft()" />
            } @else {
              <app-lobster-ghost [busy]="picker.busy() && picker.mode() === 'generate'" />
            }
          </div>
          <cds-text-input
            #field
            data-modal-primary-focus
            hideLabel
            name="name"
            autocomplete="off"
            size="lg"
            [maxCount]="nameLimit"
            [label]="'agents.identity.name' | t"
            [placeholder]="'agentChip.createDialogName' | t"
            [value]="name()"
            (valueChange)="name.set($event)"
          />
          <openclaw-avatar-picker
            embedded
            [picker]="picker"
            [agentId]="draftId"
            [avatar]="avatar()"
            [disabled]="uploading()"
          />
        </div>
        <div class="agent-create-dialog__alert">
          @if (uploadError() ?? picker.error(); as message) {
            <app-inline-alert compact tone="danger">{{ message }}</app-inline-alert>
          } @else if (refusal(); as reason) {
            <app-inline-alert compact tone="warning">{{ reason }}</app-inline-alert>
          }
        </div>
        <openclaw-modal-actions class="oc-dialog__footer agent-create-dialog__actions">
          @if (isGenerated()) {
            <cds-button data-action="reset" kind="secondary" size="md" (click)="picker.reset()">{{
              "common.reset" | t
            }}</cds-button>
          } @else {
            <cds-button
              data-action="cancel"
              kind="secondary"
              size="md"
              (click)="dismissed.emit()"
              >{{ "common.cancel" | t }}</cds-button
            >
          }
          <cds-button data-action="submit" size="md" [disabled]="!canSubmit()" (click)="submit()">{{
            submitLabel()
          }}</cds-button>
        </openclaw-modal-actions>
      </form>
    </openclaw-modal-dialog>
  `,
  styleUrl: "./styles/agent-create-dialog.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentCreateDialog {
  /** Shows the link to the templates. */
  readonly browsable = input(false, { transform: booleanAttribute });
  readonly dismissed = output();
  readonly browseTemplates = output();
  readonly create = output<NewAgentIdentity>();

  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly gateway = projectSource(this.context.gateway, {
    read: (gateway) => gateway.snapshot,
    subscribe: (gateway, notify) => gateway.subscribe(notify),
    equality: Object.is,
  });
  private readonly field =
    viewChild.required<ElementRef<HTMLElementTagNameMap["cds-text-input"]>>("field");
  private submitted = false;

  protected readonly nameLimit = NAME_LIMIT;
  protected readonly templatesHref = pathForRoute("templates", this.context.basePath);
  protected readonly templatesIcon = iconFor("blobster");
  protected readonly clearCompositionEnd = clearCompositionEnd;
  protected readonly recordCompositionEnd = recordCompositionEnd;

  /** Not an id of an agent, so that no picture of one shows up. */
  protected readonly draftId = `bot-draft-${(instances += 1)}`;
  protected readonly name = signal("");
  protected readonly avatar = signal<string | null>(null);
  private readonly uploads = signal<object | null>(null);
  protected readonly uploading = computed(() => this.uploads() !== null);
  protected readonly uploadError = signal<string | null>(null);

  protected readonly picker = createAvatarPicker({
    disabled: this.uploading,
    loadPreset: loadAvatarPreset,
    selectGenerated: true,
    generate: (prompt) => this.generate(prompt),
    select: (avatar) => this.take(avatar),
    upload: (file) => void this.upload(file),
    onReset: () => this.take(null),
  });

  protected readonly refusal = computed(() => agentCreationRefusal(this.gateway.read()));
  protected readonly draft = computed(() => ({
    id: this.draftId,
    name: this.name().trim() || t("agentChip.createDialogTitle"),
    avatar: this.avatar(),
  }));
  protected readonly isGenerated = computed(
    () => this.picker.mode() === "generate" && this.picker.candidate() !== null,
  );
  private readonly needsGeneration = computed(
    () => this.picker.mode() === "generate" && this.picker.candidate() === null,
  );
  protected readonly canSubmit = computed(() => {
    if (this.picker.busy() || this.uploading()) {
      return false;
    }
    return this.needsGeneration()
      ? this.picker.canGenerate()
      : this.name().trim() !== "" && this.refusal() === null;
  });
  protected readonly submitLabel = computed(() => {
    if (this.needsGeneration()) {
      return t(
        this.picker.busy() ? "agents.identity.avatarGenerating" : "agents.identity.avatarGenerate",
      );
    }
    return t(this.isGenerated() ? "common.save" : "common.create");
  });

  protected submit(): void {
    if (!this.canSubmit() || this.submitted) {
      return;
    }
    if (this.needsGeneration()) {
      void this.picker.generate();
      return;
    }
    this.submitted = true;
    this.create.emit({ name: this.name().trim(), avatar: this.avatar() });
  }

  /** Carbon's field does not submit a form, so Enter is handled here. */
  protected keydown(event: KeyboardEvent): void {
    if (event.key !== "Enter" || event.target !== this.field().nativeElement) {
      return;
    }
    event.preventDefault();
    if (!isComposingKeyboardEvent(event)) {
      this.submit();
    }
  }

  /** No expression in the template: Angular prevents an event whose listener returns false. */
  protected browse(event: MouseEvent): void {
    handleNavigationClick(event, () => this.browseTemplates.emit());
  }

  private take(avatar: string | null): void {
    this.avatar.set(avatar);
    this.uploadError.set(null);
  }

  private async upload(file: File): Promise<void> {
    const upload = {};
    this.uploads.set(upload);
    this.uploadError.set(null);
    try {
      const result = await fileToAvatarDataUrl(file, this.context.config);
      if (!result.ok) {
        throw new Error(
          t(
            result.reason === "too-detailed"
              ? "agents.identity.imageTooDetailed"
              : "agents.identity.imageUnusable",
          ),
        );
      }
      this.avatar.set(result.dataUrl);
    } catch (error) {
      this.uploadError.set(formatUiError(error));
    } finally {
      this.uploads.set(null);
    }
  }

  private async generate(prompt: string): Promise<AgentsAvatarGenerateResult> {
    const { snapshot } = this.context.gateway;
    const agentId = this.context.agents.state.agentsList?.defaultId;
    if (
      !snapshot.client ||
      !agentId ||
      !canCallGatewayMethod(snapshot, "agents.avatar.generate", "operator.admin")
    ) {
      throw new Error(t("agents.identity.avatarPermission"));
    }
    return snapshot.client.request<AgentsAvatarGenerateResult>(
      "agents.avatar.generate",
      { agentId, prompt },
      { timeoutMs: GENERATE_TIMEOUT_MS },
    );
  }
}
