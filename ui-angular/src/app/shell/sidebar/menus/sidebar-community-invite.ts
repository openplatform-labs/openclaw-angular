import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import { inferControlUiPublicAssetPath } from "@ui/app/public-assets.ts";
import {
  COMMUNITY_INVITE_KEY,
  dismissCommunityInvite,
  isCommunityInviteEligible,
} from "@ui/components/community-invite-state.ts";
import { buildExternalLinkRel, EXTERNAL_LINK_TARGET } from "@ui/lib/external-link.ts";
import { COMMUNITY_DISCORD_URL } from "@ui/lib/product-links.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { subscribableSignal } from "../../../core/adapters/owner-signal";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { ToastService } from "../../../core/toasts/toast.service";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { brandIcon, iconFor } from "../../../shared/ui/icons";

let instances = 0;

/** Invites to the community at the lower end of the sidebar, until it is dismissed for good. */
@Component({
  selector: "app-sidebar-community-invite",
  imports: [IconDirective, TranslatePipe],
  template: `
    @if (eligible()) {
      <div class="community-invite-card">
        <aside class="invite" [attr.aria-labelledby]="titleId">
          <div class="invite__header">
            <img
              class="invite__art"
              alt=""
              nopin="nopin"
              data-pin-nopin="true"
              width="1024"
              height="512"
              loading="lazy"
              decoding="async"
              [src]="art()"
            />
            <div class="invite__marks" dir="ltr" aria-hidden="true">
              <svg [appIcon]="discord"></svg>
            </div>
            <button
              type="button"
              class="invite__close"
              [attr.aria-label]="'communityInvite.dismissForever' | t"
              (click)="dismiss()"
            >
              <svg [appIcon]="closeIcon"></svg>
            </button>
          </div>
          <div class="invite__body">
            <h2 class="invite__title" [id]="titleId">{{ "communityInvite.title" | t }}</h2>
            <p class="invite__text">{{ "communityInvite.body" | t }}</p>
            <div class="invite__links" dir="ltr">
              <a class="invite__cta" [href]="link.href" [target]="link.target" [rel]="link.rel">
                <svg [appIcon]="discord"></svg>
                <span>{{ "communityInvite.joinDiscord" | t }}</span>
              </a>
            </div>
          </div>
        </aside>
      </div>
    }
  `,
  styleUrl: "./styles/community-invite-card.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarCommunityInvite {
  /** Unused; every slot of the sidebar has it. */
  readonly host = input<object>();
  /** Runs when the person dismisses the card, so that the focus finds a place. */
  readonly dismissed = input<() => void>(() => undefined);

  protected readonly titleId = `community-invite-${(instances += 1)}`;
  protected readonly discord = brandIcon("discord");
  protected readonly closeIcon = iconFor("x");
  protected readonly link = {
    href: COMMUNITY_DISCORD_URL,
    target: EXTERNAL_LINK_TARGET,
    rel: buildExternalLinkRel(),
  };
  protected readonly eligible = signal(isCommunityInviteEligible());
  private readonly toasts = inject(ToastService);
  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly mode = subscribableSignal(
    () => this.context.theme,
    (theme) => theme.resolvedMode,
  );
  protected readonly art = computed(() =>
    inferControlUiPublicAssetPath(`community-art/community-invite-${this.mode() ?? "dark"}.webp`),
  );

  constructor() {
    const stop = listen(window, "storage", ({ key }) => {
      if (key === COMMUNITY_INVITE_KEY || key === null) {
        this.eligible.set(isCommunityInviteEligible());
      }
    });
    inject(DestroyRef).onDestroy(stop);
  }

  protected dismiss(): void {
    const { ok } = dismissCommunityInvite();
    this.eligible.set(false);
    this.dismissed()();
    if (!ok) {
      this.toasts.show({ severity: "error", message: t("communityInvite.dismissFailed") });
    }
  }
}
