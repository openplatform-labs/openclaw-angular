import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  effect,
  input,
  linkedSignal,
  signal,
  untracked,
} from "@angular/core";
import close from "@carbon/icons/es/close/16.js";
import edit from "@carbon/icons/es/edit/16.js";
import maximize from "@carbon/icons/es/maximize/16.js";
import minimize from "@carbon/icons/es/minimize/16.js";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { Button } from "../../../shared/ui/button";
import { IconButton } from "../../../shared/ui/icon-button";
import { LazyViewError } from "../../../shared/ui/lazy-view-error";
import { Spinner } from "../../../shared/ui/spinner";
import type { AgentFilesPanel } from "../state/files-panel";

registerEnglishCatalog(registerSettingsEnglish);

export type AgentFilePreviewContent = NonNullable<ReturnType<AgentFilesPanel["preview"]>>;

/** Shows the draft of a file as a formatted document, in a dialog. */
@Component({
  selector: "app-agent-file-preview",
  imports: [
    Button,
    DialogHeader,
    IconButton,
    LazyViewError,
    ModalActions,
    ModalDialog,
    NgComponentOutlet,
    Spinner,
    TranslatePipe,
  ],
  templateUrl: "./agent-file-preview.html",
  styleUrl: "./agent-file-preview.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentFilePreview {
  readonly file = input.required<AgentFilePreviewContent | null>();
  /** Names the file. The dialog keeps its content while it closes, unless this changes. */
  readonly scope = input.required<string>();
  /** Gets the focus when the reader goes on to edit. */
  readonly editor = input<HTMLElement>();

  protected readonly icons = { close, edit, maximize, minimize };
  protected readonly open = signal(false);
  /** From the first frame of the dialog to the last. */
  protected readonly mounted = signal(false);
  protected readonly fullscreen = signal(false);
  protected readonly returnTarget = signal<HTMLElement | undefined>(undefined);
  protected readonly shown = linkedSignal<
    { scope: string; file: AgentFilePreviewContent | null; open: boolean },
    AgentFilePreviewContent | null
  >({
    source: () => ({ scope: this.scope(), file: this.file(), open: this.open() }),
    computation: (next, previous) =>
      next.open || previous?.source.scope !== next.scope ? next.file : previous.value,
  });
  protected readonly reader = lazyComponent(() =>
    import("./agent-file-reader").then((m) => m.AgentFileReader),
  );

  constructor() {
    effect(() => {
      if (this.open() && !this.file()) {
        untracked(() => this.hide());
      }
    });
  }

  show(): void {
    if (this.file()) {
      this.reader.load();
      this.returnTarget.set(undefined);
      this.mounted.set(true);
      this.open.set(true);
    }
  }

  protected hide(focus?: HTMLElement): void {
    this.returnTarget.set(focus);
    this.open.set(false);
    this.fullscreen.set(false);
  }

  protected unmount(): void {
    if (!this.open()) {
      this.mounted.set(false);
    }
  }
}
