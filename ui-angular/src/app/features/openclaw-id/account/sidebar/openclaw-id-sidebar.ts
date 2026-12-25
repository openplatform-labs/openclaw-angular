import { NgComponentOutlet } from "@angular/common";
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  Directive,
  effect,
  inject,
  Injector,
  input,
  signal,
  type Type,
  untracked,
  ViewEncapsulation,
  type WritableSignal,
} from "@angular/core";
import { readGatewayOperatorAccess } from "@ui/app/operator-access.ts";
import { bindOwnerAlertLink } from "@ui/components/openclaw-id/owner-alert-link.ts";
import { startOpenClawIdFeatureLifetime } from "@ui/lib/openclaw-id/feature-lifetime.ts";
import { bindOwnerApprovalNotifications } from "@ui/lib/openclaw-id/owner-approval-notifications.ts";
import { subscribableSignal } from "../../../../core/adapters/owner-signal";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import type { SidebarHost } from "../../../../shell/sidebar/frame/sidebar-context";
import type { IdentityMenuExtension } from "../../../../shell/sidebar/menus/sidebar-identity-menu";
import { menusController } from "../../../../shell/sidebar/menus/sidebar-menus";
import { connectOpenClawIdDialogs } from "../dialogs/open-dialog";
import { bindJoinRequestPrompt } from "../join-request/join-request-prompt";
import { OpenClawIdMenuState } from "../menu/identity-menu-state";
import { loadRemoteSetupBanner } from "../../setup/remote/remote-setup-offer";

export type IdentityMenuExtensionSignal = WritableSignal<IdentityMenuExtension | undefined>;

/** Fills the identity menu as long as it exists. */
@Directive({ selector: "app-openclaw-id-menu-source" })
export class OpenClawIdMenuSource {
  readonly extension = input.required<IdentityMenuExtensionSignal>();

  constructor() {
    const state = new OpenClawIdMenuState();
    effect(() => {
      const current = state.extension();
      untracked(() => this.extension().set(current));
    });
    inject(DestroyRef).onDestroy(() => this.extension().set(undefined));
  }
}

/**
 * The OpenClaw ID in the sidebar, there while the feature is on: its part of the identity menu,
 * the notices about devices and about people who want to join, and the offer to set up the remote
 * access. Its dialogs close when it goes. Port of ui/src/components/openclaw-id/notifications.tsx.
 */
@Component({
  selector: "app-openclaw-id-sidebar",
  imports: [NgComponentOutlet, OpenClawIdMenuSource],
  template: `
    @if (banner(); as banner) {
      @for (owner of owners(); track owner) {
        <ng-container [ngComponentOutlet]="banner" [ngComponentOutletInputs]="{ owner }" />
      }
    }
    @if (menuOpen()) {
      <app-openclaw-id-menu-source [extension]="extension()" />
    }
  `,
  styleUrl: "../menu/account-menu.css",
  // The rows are in the menu of the sidebar.
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OpenClawIdSidebar {
  readonly host = input.required<SidebarHost>();
  /** Where the sidebar reads what the identity menu shows of the OpenClaw ID. */
  readonly extension = input.required<IdentityMenuExtensionSignal>();

  private readonly context = inject(APPLICATION_CONTEXT);
  protected readonly banner = signal<Type<unknown> | null>(null);
  protected readonly menuOpen = computed(
    () => menusController(this.host()).identityMenuPosition !== null,
  );
  private readonly admin = subscribableSignal(
    () => this.context.gateway,
    ({ snapshot, connectionRevision }) =>
      snapshot.phase === "connected" &&
      snapshot.client &&
      readGatewayOperatorAccess(snapshot).canAdmin
        ? { client: snapshot.client, revision: connectionRevision }
        : null,
    { equal: (a, b) => a?.client === b?.client && a?.revision === b?.revision },
  );
  /** Each connection gets a banner of its own. */
  protected readonly owners = computed(() => {
    const admin = this.admin();
    return admin ? [admin] : [];
  });

  constructor() {
    connectOpenClawIdDialogs(inject(Injector));
    const destroyRef = inject(DestroyRef);
    const { context } = this;
    afterNextRender(() => {
      const starts = [
        startOpenClawIdFeatureLifetime,
        () => bindOwnerApprovalNotifications(context.gateway),
        () => bindJoinRequestPrompt(context),
        () => bindOwnerAlertLink(context),
      ];
      const stops = starts.map((start) => start());
      destroyRef.onDestroy(() => {
        for (const stop of stops.toReversed()) {
          stop();
        }
      });
    });
    effect(() => {
      if (this.admin() && !this.banner()) {
        untracked(() => this.loadBanner());
      }
    });
  }

  /** The rest works without it. A new connection tries again. */
  private loadBanner(): void {
    loadRemoteSetupBanner().then(
      (banner) => this.banner.set(banner),
      () => undefined,
    );
  }
}
