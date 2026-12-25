import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  untracked,
  viewChild,
} from "@angular/core";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { PluginInstallProgress } from "@ui/pages/plugins/install-progress.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Popover, PopoverBody } from "../../../shared/floating/popover";
import { iconFor } from "../../../shared/ui/icons";
import { Spinner } from "../../../shared/ui/spinner";
import { PluginInstallProgressView } from "./plugin-install-progress";

registerEnglishCatalog(registerPluginManagementEnglish);

/** What Escape closes before it leaves the page. */
export type PluginInstallActionHandle = {
  readonly open: boolean;
  dismiss(): void;
};

/**
 * Installs a plugin, shows how far that is and offers a retry. Its progress appears beside the
 * button while the mouse or the focus is there, and stays after a click.
 *
 *     <app-plugin-install-action [progress]="progress()" [busy]="busy()" (install)="install()" />
 *
 * Without `rowRetry` the owner has one action for both, so a failed installation starts again
 * through `(install)`.
 */
@Component({
  selector: "app-plugin-install-action",
  imports: [IconDirective, Popover, PopoverBody, PluginInstallProgressView, Spinner, TranslatePipe],
  templateUrl: "./plugin-install-action.html",
  styleUrl: "./plugin-install-action.css",
  host: {
    "[attr.data-open]": 'shown() ? "" : null',
    "(mouseenter)": "enter()",
    "(mouseleave)": "leave()",
    "(focusin)": "focusIn($event)",
    "(focusout)": "focusOut($event)",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginInstallAction implements PluginInstallActionHandle {
  readonly progress = input<PluginInstallProgress>();
  readonly busy = input(false, { transform: flag });
  readonly disabled = input(false, { transform: flag });
  readonly tooltip = input<string>();
  /** Names the plugin where the button does not stand beside it. */
  readonly pluginName = input<string>();
  /** `row` is quiet, for a list with one button for each plugin. */
  readonly look = input<"primary" | "secondary" | "row">("secondary");
  readonly actionLabel = input<string>();
  readonly busyLabel = input<string>();
  /** The button of a list: a retry is one click away and the details keep their own button. */
  readonly rowRetry = input(false, { transform: flag });
  /** `page.registerInstallAction`, so that Escape closes the progress first. */
  readonly register = input<(action: PluginInstallActionHandle) => () => void>();
  readonly install = output();
  readonly retry = output();

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly popover = viewChild(Popover);
  private readonly button = viewChild.required<ElementRef<HTMLButtonElement>>("button");
  private hovering = false;

  protected readonly chevron = iconFor("chevronDown");
  protected readonly active = computed(() => this.progress() !== undefined || this.busy());
  protected readonly failed = computed(() => this.progress()?.finishedAt !== undefined);
  protected readonly canRetry = computed(() => {
    const intent = this.failed() ? this.progress()?.retry : undefined;
    return intent !== undefined && (this.rowRetry() || intent.kind === "install");
  });
  protected readonly retriesInRow = computed(() => this.rowRetry() && this.canRetry());
  protected readonly shown = computed(() => this.popover()?.isOpen() ?? false);
  protected readonly panelId = computed(() => this.popover()?.panelId ?? null);
  private readonly pinned = linkedSignal<boolean, boolean>({
    source: this.active,
    computation: (active, previous) => active && previous?.value === true,
  });

  protected readonly label = computed(() => {
    if (this.canRetry()) {
      return t(this.retriesInRow() ? "common.retry" : "pluginsPage.retryInstall");
    }
    if (this.failed()) {
      return t("pluginsPage.installProgress.viewStatus");
    }
    if (this.progress()?.operation === "reload") {
      return t("pluginsPage.installProgress.runtime.started");
    }
    return this.active()
      ? (this.busyLabel() ?? t("pluginsPage.installing"))
      : (this.actionLabel() ?? t("pluginsPage.install"));
  });
  protected readonly name = computed(() => {
    const name = this.pluginName();
    if (!name || this.retriesInRow() || (this.active() && !this.failed())) {
      return null;
    }
    return t(
      this.canRetry()
        ? "pluginsPage.retryInstallNamed"
        : this.failed()
          ? "pluginsPage.viewInstallStatusNamed"
          : "pluginsPage.installNamed",
      { name },
    );
  });

  constructor() {
    effect((onCleanup) => {
      const register = this.register();
      if (register) {
        onCleanup(untracked(() => register(this)));
      }
    });
    // The popover arrives with the first progress, perhaps under a resting mouse.
    afterRenderEffect(() => {
      if (this.popover()) {
        untracked(() => {
          if (this.hovering || this.pinned() || this.element.contains(document.activeElement)) {
            this.show();
          }
        });
      }
    });
  }

  get open(): boolean {
    return untracked(this.shown);
  }

  dismiss(): void {
    this.pinned.set(false);
    this.popover()?.close("return");
  }

  focus(options?: FocusOptions): void {
    this.button().nativeElement.focus(options);
  }

  protected press(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    if (this.canRetry()) {
      if (!this.disabled() && !this.busy()) {
        (this.rowRetry() ? this.retry : this.install).emit();
      }
    } else if (this.active()) {
      this.toggleDetails();
    } else if (!this.disabled()) {
      this.install.emit();
    }
  }

  protected toggleDetails(): void {
    this.pinned.update((pinned) => !pinned);
    if (this.pinned()) {
      this.show();
    } else {
      this.popover()?.close("none");
    }
  }

  protected openChanged(open: boolean): void {
    if (!open) {
      this.pinned.set(false);
    }
  }

  protected enter(): void {
    this.hovering = true;
    this.show();
  }

  protected leave(): void {
    this.hovering = false;
    if (!this.pinned() && !this.element.contains(document.activeElement)) {
      this.popover()?.close("none");
    }
  }

  protected focusIn(event: FocusEvent): void {
    if (this.closing() || this.keepsFocus(event)) {
      return;
    }
    this.show();
  }

  protected focusOut(event: FocusEvent): void {
    if (!this.pinned() && !this.hovering && !this.keepsFocus(event)) {
      this.popover()?.close("none");
    }
  }

  /** Dismissing returns the focus to the button, which must not open the progress again. */
  private closing(): boolean {
    const popover = this.popover();
    return popover?.trigger() !== undefined && popover.overlay.phase === "closing";
  }

  private keepsFocus({ relatedTarget }: FocusEvent): boolean {
    return relatedTarget instanceof Node && this.element.contains(relatedTarget);
  }

  private show(): void {
    this.popover()?.openFrom(this.button().nativeElement);
  }
}
