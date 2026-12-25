import { floatingSidebarAttentionVisible } from "@ui/app/navigation-surface.ts";

export type FloatingNoticeInputs = Parameters<typeof floatingSidebarAttentionVisible>[0] & {
  /** The gateway serves a newer build than this page. */
  readonly refreshRequired: boolean;
};

/**
 * What floats over the page because the sidebar cannot show it. The card of an update must work
 * without its lazy code, which a newer build may no longer serve: load it with a LazyPart that has
 * `reloadsWhenStale`, and until it is ready show `connection.workspace.reload.*` with a button.
 */
export function selectFloatingNotices(inputs: FloatingNoticeInputs) {
  return {
    attention: floatingSidebarAttentionVisible(inputs),
    update: !inputs.compact && inputs.refreshRequired,
  };
}
