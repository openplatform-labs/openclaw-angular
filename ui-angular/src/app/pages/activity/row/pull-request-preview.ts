import type { ControlUiSessionPullRequest } from "@openclaw-src/gateway/control-ui-contract.ts";
import type { ControlUiLinkReaderPreview } from "@openclaw-src/shared/control-ui-link-reader.js";
import { t } from "@ui/lib/reactive/i18n.ts";

type Tone = NonNullable<ControlUiLinkReaderPreview["badge"]>["tone"];

const TONES: Partial<Record<ControlUiSessionPullRequest["state"], Tone>> = {
  merged: "accent",
  open: "positive",
  closed: "negative",
};

/** What the list already knows about a pull request, for the card of its link. */
export function pullRequestPreview(pr: ControlUiSessionPullRequest): ControlUiLinkReaderPreview {
  const login = pr.author?.login;
  return {
    url: pr.url,
    title: pr.title,
    subtitle: `${pr.owner}/${pr.repo} #${pr.number}`,
    badge: { label: t(`activity.git.${pr.state}`), tone: TONES[pr.state] ?? "neutral" },
    author: login,
    authorUrl: login ? `https://github.com/${encodeURIComponent(login)}` : undefined,
    metadata: [
      ...(pr.additions === undefined
        ? []
        : [{ label: "", value: `+${pr.additions}`, tone: "positive" as const }]),
      ...(pr.deletions === undefined
        ? []
        : [{ label: "", value: `−${pr.deletions}`, tone: "negative" as const }]),
    ],
  };
}
