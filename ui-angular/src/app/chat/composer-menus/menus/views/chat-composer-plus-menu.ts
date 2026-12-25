import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  effect,
  type ElementRef,
  inject,
  Injector,
  input,
  model,
  output,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { SessionToolOverrides } from "@ui/lib/sessions/patch.ts";
import type { ChatAttachmentControlsProps } from "@ui/pages/chat/components/chat-attachment-controls.types.ts";
import type { ChatAttachmentInputHandle } from "@ui/pages/chat/components/chat-attachment-inputs.ts";
import type {
  ChatComposerCapabilityMenuProps,
  ChatComposerPlusMenuView,
} from "@ui/pages/chat/composer-capability-types.ts";
import type { MicrophonePickerProps } from "@ui/pages/chat/composer-microphone-picker.ts";
import type { PluginActionItem } from "@ui/plugins/control-ui-actions.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { flag } from "../../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { Menu, MenuBody, type MenuSelectEvent } from "../../../../shared/floating/menu";
import { PhoneSheetLayout } from "../../../../shared/floating/menu-sheet";
import { MenuTrigger } from "../../../../shared/floating/menu-trigger.directive";
import { iconFor } from "../../../../shared/ui/icons";
import { createPlusMenu } from "../plus-menu/plus-menu";
import type { PlusMenuResourceCatalog, PlusMenuRootToggle } from "../plus-menu/plus-menu-options";
import type { PlusMenuFocus } from "../plus-menu/resource-search";
import { PlusMenuBody } from "./plus-menu-body";

registerEnglishCatalog(registerChatComposerEnglish);

/**
 * The plus button of a composer with its menu: files, skills, MCP servers, resources of apps, and
 * what plugins and the page add. It draws nothing while there is nothing to offer.
 *
 *     <app-chat-composer-plus-menu
 *       [attachments]="attachments()"
 *       [inputHandle]="inputs"
 *       [capabilities]="capabilities()"
 *       [toolOverrides]="overrides()"
 *       [(open)]="open"
 *     />
 *
 * Port of ui/src/pages/chat/components/chat-composer-plus-menu{,-content,-body,-frame}.tsx.
 */
@Component({
  selector: "app-chat-composer-plus-menu",
  imports: [IconDirective, Menu, MenuBody, MenuTrigger, PlusMenuBody, TranslatePipe],
  template: `
    @if (state.available()) {
      <button
        #trigger
        type="button"
        class="agent-chat__input-btn agent-chat__input-btn--attach"
        appMenuTriggerFocus="trigger"
        [class.agent-chat__input-btn--has-overrides]="state.customized()"
        [appMenuTrigger]="menu"
        [attr.aria-label]="'chat.composer.addAttachment' | t"
        [attr.title]="'chat.composer.addAttachment' | t"
        [disabled]="disabled()"
      >
        <svg [appIcon]="plus"></svg>
      </button>
    }
    <app-menu
      #menu
      placement="top-start"
      panelClass="agent-chat__capability-menu-panel"
      [label]="'chat.composer.addAttachment' | t"
      [phoneSheet]="state.view() === 'resources'"
      [disabled]="disabled() || !state.available()"
      [navigate]="stay"
      [open]="state.open()"
      (beforeShow)="state.setOpen(true)"
      (openChange)="change($event)"
      (itemSelect)="select($event)"
    >
      <ng-template appMenuBody>
        <app-plus-menu-body [menu]="state" [trigger]="menu.trigger()" />
      </ng-template>
    </app-menu>
  `,
  styleUrl: "./styles/plus-menu-trigger.css",
  // The frame of the composer places and sizes the button by its classes.
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "agent-chat__attach-menu agent-chat__capability-menu",
    "[attr.data-view]": "state.view()",
    "[attr.open]": "menu().isOpen() ? '' : null",
    "[hidden]": "!state.available()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatComposerPlusMenu {
  readonly attachments = input.required<ChatAttachmentControlsProps>();
  /** Shared with the file fields of the composer. */
  readonly inputHandle = input.required<ChatAttachmentInputHandle>();
  /** Left out for a session without skills and MCP servers. */
  readonly capabilities = input<ChatComposerCapabilityMenuProps | null>();
  readonly toolOverrides = input<SessionToolOverrides | null>();
  readonly disabled = input(false, { transform: flag });
  /** The apps of the session whose resources can be attached. */
  readonly resourceCatalog = input<PlusMenuResourceCatalog>();
  /** What plugins add on a phone, where they have no room in the toolbar. */
  readonly pluginActions = input<readonly PluginActionItem[]>();
  /** Given on a phone, where the microphone is chosen in this menu. */
  readonly microphoneOptions = input<MicrophonePickerProps>();
  readonly rootToggles = input<readonly PlusMenuRootToggle[]>();
  readonly open = model(false);
  readonly viewChange = output<ChatComposerPlusMenuView>();

  protected readonly plus = iconFor("plus");
  protected readonly menu = viewChild.required<Menu>("menu");
  private readonly trigger = viewChild<ElementRef<HTMLButtonElement>>("trigger");
  private readonly injector = inject(Injector);
  private readonly phone = inject(PhoneSheetLayout).active;
  protected readonly state = createPlusMenu({
    attachments: this.attachments,
    inputHandle: { open: (kind, close) => untracked(this.inputHandle).open(kind, close) },
    capabilities: this.capabilities,
    toolOverrides: this.toolOverrides,
    disabled: this.disabled,
    resources: this.resourceCatalog,
    pluginActions: this.pluginActions,
    microphone: this.microphoneOptions,
    rootToggles: this.rootToggles,
    closePanel: () => this.closeAtOnce(),
    focus: (target) => this.focusAfterRender(target),
  });

  constructor() {
    const { state } = this;
    effect(() => {
      const open = this.open();
      untracked(() => {
        if (open !== state.open()) {
          state.setOpen(open);
          this.open.set(state.open());
        }
      });
    });
    effect(() => this.open.set(state.open()));
    let shown = untracked(state.view);
    effect(() => {
      const view = state.view();
      if (view !== shown) {
        shown = view;
        this.viewChange.emit(view);
      }
    });
    effect((onCleanup) => {
      const trigger = this.trigger()?.nativeElement;
      const handle = this.inputHandle();
      if (trigger) {
        onCleanup(untracked(() => handle.bindAnchor(trigger)));
      }
    });
  }

  /** The state goes to pages of the application itself. */
  protected readonly stay = (): void => undefined;

  protected change(open: boolean): void {
    this.state.setOpen(open);
  }

  protected select(event: MenuSelectEvent): void {
    if (!this.state.select(event.detail.id)) {
      event.preventDefault();
    }
  }

  /** The dialog of the browser would keep a panel on screen that still fades out. */
  private closeAtOnce(): boolean {
    const menu = untracked(this.menu);
    const { surface } = menu.overlay;
    const { animationName, transitionProperty } = surface.style;
    surface.style.animationName = "none";
    surface.style.transitionProperty = "none";
    const closed = menu.close("none") && !surface.matches(":popover-open");
    surface.style.animationName = animationName;
    surface.style.transitionProperty = transitionProperty;
    return closed;
  }

  private focusAfterRender(target: PlusMenuFocus): void {
    const menu = untracked(this.menu);
    const { surface } = menu.overlay;
    const { ownerDocument } = surface;
    if (typeof target === "object" && surface.contains(ownerDocument.activeElement)) {
      // What has the focus may be about to go, and the focus with it.
      menu.itemElement(target.item)?.focus({ preventScroll: true });
    }
    const before = ownerDocument.activeElement;
    afterNextRender(
      () => {
        const active = ownerDocument.activeElement;
        const lost = active === ownerDocument.body && !before?.isConnected;
        // The user went elsewhere in the meantime.
        if (!untracked(menu.isOpen) || (active !== before && !lost)) {
          return;
        }
        if (target === "first") {
          menu.focusFirst();
        } else if (target !== "search") {
          menu.itemElement(target.item)?.focus({ preventScroll: true });
        } else if (untracked(this.phone) && untracked(this.state.view) === "resources") {
          menu.focusFirst();
        } else {
          menu.navigation.search()?.focus({ preventScroll: true });
        }
      },
      { injector: this.injector },
    );
  }
}
