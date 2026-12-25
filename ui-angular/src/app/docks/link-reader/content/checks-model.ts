import type { ControlUiLinkReaderDocument } from "@openclaw-src/shared/control-ui-link-reader.js";
import { iconFor } from "../../../shared/ui/icons";

export type ReaderChecksData = NonNullable<ControlUiLinkReaderDocument["checks"]>;
export type ReaderCheck = ReaderChecksData["items"][number];
type ChecksState = ReaderChecksData["state"];

const FAILING_NAMES = 2;
const RING_MIN_SHARE = 5;
const RING_GAP = 2;
const RING_INCOMPLETE_MAX = 85;

export const CHECK_ICONS = {
  success: iconFor("circleCheck"),
  failure: iconFor("circleX"),
  pending: iconFor("clock"),
  unavailable: iconFor("circleQuestionMark"),
  neutral: iconFor("circleDashed"),
} satisfies Record<ChecksState, unknown>;

export const RING_ICONS = {
  success: iconFor("check"),
  failure: iconFor("x"),
  pending: iconFor("clock"),
  unavailable: iconFor("moreHorizontal"),
  neutral: iconFor("moreHorizontal"),
} satisfies Record<ChecksState, unknown>;

export const CHECK_LABELS = {
  success: "linkReader.checkSuccess",
  failure: "linkReader.checkFailure",
  pending: "linkReader.checkPending",
  neutral: "linkReader.checkNeutral",
} as const;

export const CHECKS_LABELS = {
  success: "linkReader.checksSuccess",
  failure: "linkReader.checksFailure",
  pending: "linkReader.checksPending",
  neutral: "linkReader.checksNeutral",
  unavailable: "linkReader.checksUnavailable",
} as const;

const GROUPS = [
  {
    state: "failure",
    label: CHECK_LABELS.failure,
    count: "linkReader.checksCountFailure",
    open: true,
  },
  {
    state: "pending",
    label: CHECK_LABELS.pending,
    count: "linkReader.checksCountPending",
    open: true,
  },
  {
    state: "success",
    label: CHECK_LABELS.success,
    count: "linkReader.checksCountSuccess",
    open: false,
  },
  {
    state: "neutral",
    label: "linkReader.checksGroupNeutral",
    count: "linkReader.checksCountNeutral",
    open: false,
  },
] as const;

export type CheckGroup = (typeof GROUPS)[number] & { readonly items: readonly ReaderCheck[] };

export function groupChecks({ items }: ReaderChecksData): CheckGroup[] {
  return GROUPS.flatMap((group) => {
    const members = items.filter((item) => item.state === group.state);
    return members.length ? [{ ...group, items: members }] : [];
  });
}

/** "lint, types +3" */
export function failingNames(groups: readonly CheckGroup[]): string | undefined {
  const names = groups.find((group) => group.state === "failure")?.items.map((item) => item.name);
  return names && names.length > FAILING_NAMES
    ? `${names.slice(0, FAILING_NAMES).join(", ")} +${names.length - FAILING_NAMES}`
    : names?.join(", ");
}

export function countChecks({ total, items }: ReaderChecksData): number {
  return Math.max(total, items.length);
}

export type RingSegment = {
  readonly state: CheckGroup["state"];
  /** Both in hundredths of the ring. */
  readonly start: number;
  readonly length: number;
};

/** Each group has its share of the ring, but a small one stays visible. Unknown checks leave a gap. */
export function ringSegments(
  checks: ReaderChecksData,
  groups: readonly CheckGroup[],
): RingSegment[] {
  const total = countChecks(checks);
  const listed = (checks.items.length / total) * 100;
  const known = checks.truncated ? Math.min(listed, RING_INCOMPLETE_MAX) : listed;
  const shares = groups.map((group) =>
    Math.max((group.items.length / total) * 100, RING_MIN_SHARE),
  );
  const scale = known / shares.reduce((sum, share) => sum + share, 0);
  const gap = shares.length > 1 || known < 100 ? RING_GAP : 0;
  let start = 0;
  return groups.map((group, index) => {
    const share = (shares[index] ?? 0) * scale;
    const segment = { state: group.state, start, length: Math.max(share - gap, 1) };
    start += share;
    return segment;
  });
}
