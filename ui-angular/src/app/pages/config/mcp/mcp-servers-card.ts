import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import add from "@carbon/icons/es/add/16.js";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { DocsLink, RetryAction } from "../../../shared/settings-kit/links";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsSectionHelp } from "../../../shared/settings-kit/settings-section-help";
import { SettingsEmpty, SettingsSkeleton } from "../../../shared/settings-kit/settings-status";
import { WizardLogin } from "../../../shared/step-dialog/wizard-login";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { McpServerDialog } from "./mcp-server-dialog";
import { type McpEditorConfig, McpServerEditor } from "./mcp-server-editor";
import { McpServerRow } from "./mcp-server-row";
import { createMcpServers } from "./mcp-servers";

export const MCP_DOCS_URL = "https://docs.openclaw.ai/tools/mcp";

/** The MCP servers with everything that can be done with them. */
@Component({
  selector: "openclaw-mcp-servers-card",
  imports: [
    Button,
    DocsLink,
    InlineAlert,
    McpServerDialog,
    McpServerEditor,
    McpServerRow,
    RetryAction,
    SettingsEmpty,
    SettingsSection,
    SettingsSectionHelp,
    SettingsSkeleton,
    TranslatePipe,
    WizardLogin,
  ],
  templateUrl: "./mcp-servers-card.html",
  styleUrl: "./mcp-servers.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "mcp-server-list" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class McpServersCard {
  /** The setting that the address points to. Opens its server. */
  readonly linkedSetting = input<string | null>();
  /** Without it the settings of a server cannot be edited. */
  readonly config = input<McpEditorConfig>();

  protected readonly docsUrl = MCP_DOCS_URL;
  protected readonly addIcon = add;
  protected readonly state = createMcpServers(inject(APPLICATION_CONTEXT), () =>
    this.linkedSetting(),
  );
  protected readonly signInTexts = computed(() => ({
    doneMessage: t("mcpServers.authenticationSaved"),
  }));

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly addButton = viewChild.required("addButton", {
    read: ElementRef<HTMLButtonElement>,
  });

  constructor() {
    let signingIn = false;
    afterRenderEffect({
      read: () => {
        const { auth, login } = this.state;
        const idle = login.state().phase === "idle";
        if (idle && (!signingIn || auth.pending())) return;
        if (idle && document.activeElement === document.body) {
          // The button was away while the gateway was asked again. It stays away when it worked.
          const find = (selector: string) => this.host.querySelector<HTMLElement>(selector);
          const row = ".mcp-server-row__summary[aria-expanded='true']";
          (find(".mcp-server-row__note button") ?? find(row))?.focus();
        }
        signingIn = !idle;
      },
    });
  }

  protected async remove(name: string): Promise<void> {
    if (!(await this.state.remove(name))) return;
    afterNextRender(
      () => {
        // The button that had the focus is gone with its row.
        if (document.activeElement === document.body) this.addButton().nativeElement.focus();
      },
      { injector: this.injector },
    );
  }
}
