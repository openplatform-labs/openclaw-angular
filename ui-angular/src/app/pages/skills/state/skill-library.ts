import { InjectionToken } from "@angular/core";
import type { SkillLibraryEntry } from "@openclaw/gateway-protocol";
import type { ApplicationConfigCapability } from "@ui/app/config.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import type { GatewayConnectionScope } from "@ui/lib/gateway-connection-lifecycle.ts";

/** The connection of the skills page. All members are tracked. */
export type SkillsGateway = {
  readonly snapshot: ApplicationGatewaySnapshot | null;
  capture(): GatewayConnectionScope | null;
  isCurrent(scope: GatewayConnectionScope): boolean;
};

export type SkillImportDraft = {
  importSlug: string;
  importSource: { slug: string; version?: string } | null;
};

/** What the skills page needs of the library state (`createSkillLibrary` in ui/src). */
export interface SkillLibraryOwner {
  readonly state: {
    readonly list: {
      readonly entries: readonly SkillLibraryEntry[];
      readonly profileId: string | null;
      readonly canManageWorkspace: boolean;
    } | null;
    readonly loading: boolean;
    readonly busy: boolean;
  };
  entries(): readonly SkillLibraryEntry[];
  /** The workspace inventory is chosen, or the choice is not known yet. */
  showWorkspace(): boolean;
  canWrite(): boolean;
  load(snapshot?: ApplicationGatewaySnapshot | null): Promise<void>;
  ensureLoaded(snapshot: ApplicationGatewaySnapshot | null): void;
  open(skillId: string): Promise<void>;
  edit(change: (state: SkillImportDraft) => void): void;
  setImportOpen(open: boolean): void;
  /** Ends optimistic presentation; requests continue. */
  retire(): void;
  invalidateRequests(): void;
  /** Drops everything that was read or drafted. */
  reset(): void;
}

export type SkillLibraryFactory = (
  gateway: SkillsGateway,
  config: () => ApplicationConfigCapability,
) => SkillLibraryOwner;

/**
 * Must be provided beside SkillsPageService. The provider can keep the full model it creates, so
 * that the library views inject it with its own type.
 */
export const SKILL_LIBRARY = new InjectionToken<SkillLibraryFactory>("SKILL_LIBRARY");
