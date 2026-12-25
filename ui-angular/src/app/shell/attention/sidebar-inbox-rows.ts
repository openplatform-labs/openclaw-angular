import { linkedSignal, type Signal } from "@angular/core";
import type { MentionsCapability } from "@ui/app/mentions.ts";
import type { SidebarInboxEntry } from "@ui/components/sidebar-attention-entries.ts";
import type { SidebarAttentionFocus } from "../approvals/sidebar-attention-focus";

export type SidebarInboxRow = { readonly entry: SidebarInboxEntry; readonly identity: string };

/** Keeps a row, its focus and what was opened in it, for as long as it is about the same thing. */
export function inboxEntryIdentity(
  entry: SidebarInboxEntry,
  connectionRevision: number,
  recoveryScope: string | undefined,
): string {
  switch (entry.type) {
    case "approval":
      return JSON.stringify([entry.type, entry.approval.id]);
    case "mention":
      return JSON.stringify([entry.type, entry.mention.id]);
    case "attention":
      return JSON.stringify([entry.type, entry.kind, entry.signature]);
    case "outbox":
      return JSON.stringify([
        entry.type,
        entry.id,
        entry.sessionKey,
        entry.agentId,
        connectionRevision,
        recoveryScope,
      ]);
    case "update":
      return entry.type;
  }
}

const NO_EXITS: ReadonlySet<string> = new Set();

/** Lets a dismissed mention shrink away instead of vanishing under the pointer. */
export function createSidebarMentionExit(options: {
  mentions: () => MentionsCapability;
  focus: SidebarAttentionFocus;
  list: () => HTMLElement | undefined;
  /** Another value ends all exits: another tab, connection or person. */
  scope: () => unknown;
  rows: Signal<readonly SidebarInboxRow[]>;
  failed: () => boolean;
}) {
  const exits = linkedSignal<unknown, ReadonlySet<string>>({
    source: options.scope,
    computation: () => NO_EXITS,
  });
  const update = (id: string, leaving: boolean) =>
    exits.update((current) => {
      const next = new Set(current);
      if (leaving) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });

  /** The rows, with those that are still leaving in their old place. */
  const rendered = linkedSignal<readonly SidebarInboxRow[], readonly SidebarInboxRow[]>({
    source: options.rows,
    computation: (current, previous) => {
      const leaving = exits();
      if (leaving.size === 0 || options.failed()) {
        return current;
      }
      const rows = [...current];
      previous?.value.forEach((row, index) => {
        if (
          row.entry.type === "mention" &&
          leaving.has(row.entry.mention.id) &&
          !rows.some(({ identity }) => identity === row.identity)
        ) {
          rows.splice(index, 0, row);
        }
      });
      return rows;
    },
  });

  function dismiss(ids: readonly string[]): void {
    const rows = options.focus.rows();
    const departing = rows.flatMap((target) => {
      const row = target.closest<HTMLElement>("[data-mention-id]");
      const id = row?.dataset["mentionId"];
      return row && id && ids.includes(id) ? [{ target, row, id }] : [];
    });
    const leaves = (target: HTMLElement) => departing.some((entry) => entry.target === target);
    const focused = departing.find(({ row }) => row.contains(document.activeElement));
    if (focused) {
      const index = rows.indexOf(focused.target);
      const neighbour =
        rows.slice(index + 1).find((row) => !leaves(row)) ??
        rows.slice(0, index).findLast((row) => !leaves(row)) ??
        options.list();
      neighbour?.focus({ preventScroll: true });
    }
    const mentions = options.mentions();
    void mentions.dismiss(ids);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    for (const { row, id } of departing) {
      if (!row.animate || !mentions.snapshot.dismissing.includes(id)) {
        continue;
      }
      update(id, true);
      const animation = row.animate(
        [
          { opacity: 1, height: `${row.offsetHeight}px` },
          { opacity: 0, height: "0px" },
        ],
        { duration: 150, easing: "ease-out" },
      );
      const finish = () => update(id, false);
      void animation.finished.then(finish, finish);
    }
  }

  return {
    rows: rendered.asReadonly(),
    isLeaving: (id: string) => exits().has(id),
    dismiss,
  };
}
