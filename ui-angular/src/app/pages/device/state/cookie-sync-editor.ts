import { computed, DestroyRef, inject, signal } from "@angular/core";
import {
  pendingCookieSyncEdits,
  retainCookieSyncEdits,
  settleCookieSyncEdit,
} from "@ui/pages/device/cookie-sync-edits.ts";
import { NativeSettings } from "./native-settings";

const TYPING_MS = 400;

/** Edits of the cookie sync. They wait with the app, so that leaving the page loses nothing. */
export class CookieSyncEditor {
  private readonly native = inject(NativeSettings);
  private readonly revision = signal(0);
  private timer: ReturnType<typeof setTimeout> | null = null;

  private readonly edits = computed(() => {
    this.native.snapshot();
    this.revision();
    const { capability } = this.native;
    const edits = capability ? pendingCookieSyncEdits.get(capability) : undefined;
    // A copy, because the stored edits change in place.
    return { domains: edits?.domains ?? null, targetProfile: edits?.targetProfile ?? null };
  });
  private readonly saved = computed(() => this.native.snapshot()?.browser?.cookieSync);
  readonly domains = computed(() => this.edits().domains ?? this.saved()?.domains ?? []);
  readonly targetProfile = computed(
    () => this.edits().targetProfile?.value ?? this.saved()?.targetProfile ?? "",
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => this.flushTargetProfile());
  }

  addDomain(domain: string): void {
    this.setDomains([...this.domains(), domain]);
  }

  removeDomain(domain: string): void {
    this.setDomains(this.domains().filter((entry) => entry !== domain));
  }

  /** Sent once typing stops, or with flushTargetProfile. */
  editTargetProfile(value: string): void {
    const { capability } = this.native;
    if (!capability) {
      return;
    }
    if (this.timer) {
      clearTimeout(this.timer);
    }
    retainCookieSyncEdits(capability).targetProfile = { value, sent: false };
    this.timer = setTimeout(() => this.flushTargetProfile(), TYPING_MS);
    this.changed();
  }

  flushTargetProfile(): void {
    const { capability } = this.native;
    if (this.timer === null || !capability) {
      return;
    }
    clearTimeout(this.timer);
    this.timer = null;
    const profile = pendingCookieSyncEdits.get(capability)?.targetProfile;
    if (profile && !profile.sent) {
      profile.sent = true;
      void capability.set("browser.cookieSync.targetProfile", profile.value, () => {
        settleCookieSyncEdit(capability, "targetProfile", profile);
        this.changed();
      });
    }
  }

  private setDomains(entered: readonly string[]): void {
    const { capability } = this.native;
    if (!capability || !this.saved()) {
      return;
    }
    const domains = [
      ...new Set(entered.map((domain) => domain.trim().toLowerCase()).filter(Boolean)),
    ];
    retainCookieSyncEdits(capability).domains = domains;
    this.changed();
    void capability.set("browser.cookieSync.domains", domains, () => {
      settleCookieSyncEdit(capability, "domains", domains);
      this.changed();
    });
  }

  private changed(): void {
    this.revision.update((revision) => revision + 1);
  }
}
