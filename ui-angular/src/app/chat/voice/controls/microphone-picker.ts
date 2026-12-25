import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import {
  isStaleChunkImportError,
  reloadControlUiDocument,
  retryControlUiImport,
} from "@ui/app/stale-chunk-reload.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { MicrophonePickerProps } from "@ui/pages/chat/composer-microphone-picker.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Menu, type MenuEntry, type MenuSelectEvent } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { iconFor } from "../../../shared/ui/icons";

registerEnglishCatalog(registerChatComposerEnglish);

type MenuCode = typeof import("./microphone-menu");

/**
 * The arrow beside the microphone button, with the menu of the microphones and of what Talk and
 * dictation need. It takes no room until the button is hovered, focused or in use, except on touch
 * screens. The rows are loaded when the menu opens for the first time.
 *
 * Port of renderMicrophonePickerSolid in ui/src/pages/chat/components/chat-composer-controls.tsx.
 */
@Component({
  selector: "app-microphone-picker",
  imports: [IconDirective, Menu, MenuTrigger, TranslatePipe],
  template: `
    <button
      type="button"
      class="chat-talk-input-picker__trigger"
      appMenuTriggerFocus="trigger"
      [appMenuTrigger]="menu"
      [attr.aria-label]="'chat.composer.microphoneInput' | t"
    >
      <svg [appIcon]="chevron"></svg>
    </button>
    <app-menu
      #menu
      placement="top-end"
      panelClass="chat-talk-input-picker__menu"
      [label]="'chat.composer.microphoneInput' | t"
      [items]="items"
      [loadError]="loadError()"
      [open]="picker().open"
      (openChange)="changed($event)"
      (itemSelect)="select($event)"
      (retry)="retry()"
    />
  `,
  styleUrls: ["./styles/microphone-picker.css", "./styles/microphone-menu.css"],
  // The frame of the composer hides it while someone dictates.
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "chat-talk-input-picker",
    "[attr.open]": "menu().isOpen() ? '' : null",
    "(keydown)": "openingFocus = $event.key === 'ArrowUp' ? 'last' : 'first'",
    "(click)": "openingFocus = $event.detail === 0 ? 'first' : undefined",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MicrophonePicker {
  readonly picker = input.required<MicrophonePickerProps>();

  protected readonly chevron = iconFor("chevronDown");
  protected readonly menu = viewChild.required<Menu>("menu");
  protected readonly loadError = signal<unknown>(undefined);
  /** How the menu was opened. The focus follows into rows that were not loaded yet. */
  protected openingFocus: "first" | "last" | undefined;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly code = signal<MenuCode | undefined>(undefined);
  private loading = false;
  private destroyed = false;
  private pointerSelection = false;

  protected readonly items = (): readonly MenuEntry[] => {
    const code = this.code();
    if (code) {
      return code.microphoneMenuEntries(this.picker());
    }
    return this.loadError()
      ? []
      : [{ id: "microphone-menu-loading", label: t("common.loading"), disabled: true }];
  };

  constructor() {
    afterRenderEffect(() => {
      if (this.menu().isOpen()) {
        void untracked(() => this.load());
      }
    });
    // Before the row is chosen, which closes the menu.
    const stop = listen(
      this.host,
      "click",
      (event) => (this.pointerSelection = event.detail > 0),
      true,
    );
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      stop();
    });
  }

  protected changed(open: boolean): void {
    if (open) {
      untracked(this.picker).onOpen();
    } else {
      untracked(this.picker).onClose();
    }
  }

  protected select(event: MenuSelectEvent): void {
    const { id } = event.detail;
    const trigger = untracked(this.menu().trigger);
    untracked(this.code)?.selectMicrophoneItem(untracked(this.picker), id);
    if (id.startsWith("device:") && this.pointerSelection) {
      // Otherwise the focus that comes back to the arrow would keep it on screen.
      setTimeout(() => trigger?.blur());
    }
  }

  protected retry(): void {
    if (isStaleChunkImportError(untracked(this.loadError))) {
      reloadControlUiDocument();
    } else {
      void this.load();
    }
  }

  private async load(): Promise<void> {
    if (this.loading || untracked(this.code)) {
      return;
    }
    this.loading = true;
    this.loadError.set(undefined);
    try {
      const code = await retryControlUiImport(() => import("./microphone-menu"));
      if (!this.destroyed) {
        this.code.set(code);
        afterNextRender(() => this.enterRows(), { injector: this.injector });
      }
    } catch (error) {
      this.loadError.set(error);
    } finally {
      this.loading = false;
    }
  }

  private enterRows(): void {
    const menu = untracked(this.menu);
    const { surface } = menu.overlay;
    const active = this.host.ownerDocument.activeElement;
    if (
      this.openingFocus &&
      untracked(menu.isOpen) &&
      (active === surface || this.host.contains(active))
    ) {
      menu.navigation.focusEdge(this.openingFocus);
    }
  }
}
