import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  type Type,
  untracked,
} from "@angular/core";
import { createIdleImport } from "@ui/lib/idle-import.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { ToastService } from "../../../core/toasts/toast.service";
import type { SidebarHost } from "../frame/sidebar-context";
import type { IdentityMenuExtension } from "./sidebar-identity-menu";
import { menusController } from "./sidebar-menus";

/**
 * The menus of the sidebar. Their code comes in an idle moment or with the first menu, which opens
 * as soon as it is there.
 */
@Component({
  selector: "app-sidebar-menus-view",
  imports: [NgComponentOutlet],
  template: `
    @if (panels(); as panels) {
      <ng-container [ngComponentOutlet]="panels" [ngComponentOutletInputs]="inputs()" />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarMenusView {
  readonly host = input.required<SidebarHost>();
  /** The account outside the Gateway, in the identity menu. */
  readonly identityExtension = input<IdentityMenuExtension>();

  private readonly toasts = inject(ToastService);
  private readonly menus = computed(() => menusController(this.host()));
  protected readonly panels = signal<Type<unknown> | null>(null);
  protected readonly inputs = computed(() => ({
    host: this.host(),
    identityExtension: this.identityExtension(),
  }));
  private readonly code = createIdleImport(
    () => import("./sidebar-menu-panels"),
    ({ SidebarMenuPanels }) => this.panels.set(SidebarMenuPanels),
  );

  constructor() {
    this.code.schedule();
    inject(DestroyRef).onDestroy(() => this.code.dispose());
    effect(() => {
      if (this.menus().needsView && !this.panels()) {
        untracked(() => void this.load());
      }
    });
  }

  private async load(): Promise<void> {
    try {
      await this.code.load();
    } catch {
      const menus = this.menus();
      const waiting = menus.needsView;
      menus.viewFailed();
      if (waiting) {
        this.toasts.show({
          severity: "error",
          message: `${t("lazyView.errorTitle")} ${t("lazyView.genericSubtitle")}`,
        });
      }
    }
  }
}
