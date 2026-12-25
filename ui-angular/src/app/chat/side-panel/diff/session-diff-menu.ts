import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  Injector,
  input,
  type OnInit,
  output,
  signal,
  type TemplateRef,
  viewChild,
} from "@angular/core";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { Menu, type MenuItemContext, type MenuSelectEvent } from "../../../shared/floating/menu";
import { AttachmentFileIcon } from "../../media/attachments/attachment-file-icon";
import { sessionDiffMenuItems } from "./session-diff-menu-items";
import type { SessionDiffMenuAction, SessionDiffMenuData } from "./session-diff-menu-types";
import { useSessionDiffStyles } from "./session-diff-styles";

registerEnglishCatalog(registerChatSessionOptionalEnglish);

const WIDTHS: Partial<Record<SessionDiffMenuData["kind"], number>> = { sync: 360, scope: 340 };
const DEFAULT_WIDTH = 240;

/**
 * A menu of the review, open from the start at the control in `menu.trigger`. One component is for
 * one opening: draw another one for another menu, and none after `close`.
 */
@Component({
  selector: "openclaw-session-diff-menu",
  imports: [AttachmentFileIcon, Menu],
  template: `
    <div
      class="session-diff-menu session-diff-menu--{{ menu().kind }}"
      [class.session-diff-menu--desktop]="isDesktop()"
      [class.session-diff-menu--mobile]="isMobile()"
      [style.--session-diff-menu-width.px]="width()"
    >
      <app-menu
        #view
        panelClass="session-diff-menu__surface"
        [placement]="placement()"
        [label]="label()"
        [items]="items"
        (openChange)="changed($event)"
        (beforeHide)="waitForCopy($event)"
      />
      <ng-template #fileIcon let-item>
        <app-attachment-file-icon mode="preview-with-favicon" [filename]="item.label" />
      </ng-template>
    </div>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionDiffMenu implements OnInit {
  readonly menu = input.required<SessionDiffMenuData>();
  readonly action = output<SessionDiffMenuAction>();
  readonly close = output();

  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly view = viewChild.required<Menu>("view");
  private readonly fileIcon = viewChild.required<TemplateRef<MenuItemContext>>("fileIcon");
  private readonly query = signal("");
  private readonly canEdit = signal(false);

  protected readonly isDesktop = computed(() => {
    const menu = this.menu();
    return "desktop" in menu && menu.desktop === true;
  });
  protected readonly isMobile = computed(() => {
    const menu = this.menu();
    return "mobile" in menu && menu.mobile === true;
  });
  protected readonly width = computed(() => WIDTHS[this.menu().kind] ?? DEFAULT_WIDTH);
  protected readonly placement = computed(() => {
    const menu = this.menu();
    return menu.kind === "scope" ? (menu.placement ?? "top-start") : "bottom-end";
  });
  protected readonly label = computed(() => {
    const menu = this.menu();
    switch (menu.kind) {
      case "file":
        return t("chat.sessionDiff.fileActions", { path: menu.path });
      case "scope":
        return t("chat.sessionDiff.scopeMenu");
      case "jump":
        return t("chat.sessionDiff.jumpToFile");
      case "sync":
        return t("chat.sessionDiff.syncLocally");
      case "view":
        return t("chat.sessionDiff.viewOptions");
    }
  });
  protected readonly items = computed(() =>
    sessionDiffMenuItems(this.menu(), {
      run: this.run,
      canEdit: this.canEdit(),
      query: this.query,
      fileIcon: this.fileIcon(),
    }),
  );

  constructor() {
    useSessionDiffStyles();
  }

  ngOnInit(): void {
    const menu = this.menu();
    if (menu.kind === "file" && menu.canEdit) {
      let destroyed = false;
      this.destroyRef.onDestroy(() => (destroyed = true));
      Promise.resolve(menu.canEdit).then(
        (canEdit) => {
          if (!destroyed) {
            this.canEdit.set(canEdit);
          }
        },
        // Without an answer the menu does not offer to change the file.
        () => undefined,
      );
    }
    afterNextRender(
      () => {
        if (menu.trigger.isConnected) {
          this.view().openFrom(menu.trigger);
        } else {
          this.close.emit();
        }
      },
      { injector: this.injector },
    );
  }

  private readonly run = (event: MenuSelectEvent, action: SessionDiffMenuAction) => {
    // The focus goes back to the trigger first. What the action does can then move it on.
    event.preventDefault();
    this.view().close();
    this.action.emit(action);
  };

  protected changed(open: boolean): void {
    if (!open) {
      this.close.emit();
    }
  }

  /** A button that copies is off for a moment and loses the focus, which must not close the menu. */
  protected waitForCopy(event: Event): void {
    const { document } = this.menu().trigger.ownerDocument.defaultView ?? window;
    if (
      document.activeElement === document.body &&
      this.view().overlay.surface.querySelector('[data-copy-state="copying"]')
    ) {
      event.preventDefault();
    }
  }
}
