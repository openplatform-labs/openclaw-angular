import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { McpServerForm } from "@ui/components/mcp-server-form.ts";
import { registerMcpManagementEnglish } from "@ui/i18n/locales/en-mcp-management.ts";
import {
  clearCompositionEnd,
  isComposingKeyboardEvent,
  recordCompositionEnd,
} from "@ui/lib/ime.ts";
import type { McpServerTransport } from "@ui/lib/config/mcp-servers.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { CdsTextInput } from "../../../shared/carbon/elements/text-input";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { SettingsSegmented } from "../../../shared/settings-kit/settings-segmented";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";

registerEnglishCatalog(registerMcpManagementEnglish);

type TextField = HTMLElementTagNameMap["cds-text-input"];

/**
 * Asks for a new MCP server. The owner checks the answer, adds the server and closes the dialog:
 *
 *     @if (open()) {
 *       <app-mcp-server-dialog
 *         [busy]="adding()"
 *         [blockedReason]="reason()"
 *         [error]="error()"
 *         (add)="add($event)"
 *         (dismissed)="open.set(false)"
 *       />
 *     }
 *
 * Content stands above the fields. While `busy` the dialog stays open.
 */
@Component({
  selector: "app-mcp-server-dialog",
  imports: [
    Button,
    CdsButton,
    CdsTextInput,
    DialogHeader,
    InlineAlert,
    ModalActions,
    ModalDialog,
    SettingsSegmented,
    TranslatePipe,
  ],
  templateUrl: "./mcp-server-dialog.html",
  styleUrl: "./mcp-server-dialog.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class McpServerDialog {
  /** By default "Add server". */
  readonly heading = input<string>();
  readonly description = input("");
  readonly busy = input(false, { transform: flag });
  /** Why no server can be added now. */
  readonly blockedReason = input<string | null>(null);
  readonly disabled = input(false, { transform: flag });
  readonly error = input<string | null>(null);
  readonly add = output<McpServerForm>();
  readonly dismissed = output();

  protected readonly title = computed(() => this.heading() ?? t("mcpServers.add"));
  protected readonly locked = computed(
    () => this.busy() || this.disabled() || this.blockedReason() !== null,
  );
  protected readonly name = signal("");
  protected readonly target = signal("");
  protected readonly transport = signal<McpServerTransport>("streamable-http");
  protected readonly transports = computed(() => [
    { value: "streamable-http" as const, label: t("mcpServers.transportStreamableHttp") },
    { value: "sse" as const, label: t("mcpServers.transportSse") },
    { value: "stdio" as const, label: t("mcpServers.transportStdio") },
  ]);
  /** A field that is still empty. The owner never gets it. */
  private readonly missing = signal<"name" | "target" | null>(null);
  protected readonly message = computed(() => {
    const missing = this.missing();
    return missing === null
      ? this.error()
      : t(missing === "name" ? "mcpServers.nameInvalid" : "mcpServers.targetInvalid");
  });

  protected readonly clearCompositionEnd = clearCompositionEnd;
  protected readonly recordCompositionEnd = recordCompositionEnd;
  private readonly form = viewChild.required<ElementRef<HTMLFormElement>>("form");
  private readonly nameField = viewChild.required<ElementRef<TextField>>("nameField");
  private readonly targetField = viewChild.required<ElementRef<TextField>>("targetField");

  constructor() {
    // The fields lose the focus while the server is being added.
    afterRenderEffect(() => {
      if (this.error() === null || this.busy()) return;
      const field = untracked(this.nameField).nativeElement;
      if (untracked(this.form).nativeElement.contains(document.activeElement)) return;
      void field.updateComplete.then(() => field.focus({ preventScroll: true }));
    });
  }

  protected edit(field: "name" | "target", value: string): void {
    this[field].set(value);
    if (this.missing() === field) this.missing.set(null);
  }

  protected submit(): void {
    if (this.locked()) return;
    const name = this.name().trim();
    const target = this.target().trim();
    const missing = !name ? "name" : !target ? "target" : null;
    this.missing.set(missing);
    if (missing) {
      const field = missing === "name" ? this.nameField() : this.targetField();
      field.nativeElement.focus();
    } else {
      this.add.emit({ name, transport: this.transport(), target });
    }
  }

  /** Carbon's field and button do not submit a form, so Enter is handled here. */
  protected keydown(event: KeyboardEvent): void {
    const fields: (EventTarget | null)[] = [
      this.nameField().nativeElement,
      this.targetField().nativeElement,
    ];
    if (event.key !== "Enter" || !fields.includes(event.target)) return;
    event.preventDefault();
    if (!isComposingKeyboardEvent(event)) this.submit();
  }

  protected dismiss(event?: Event): void {
    if (this.busy()) event?.preventDefault();
    else this.dismissed.emit();
  }
}
