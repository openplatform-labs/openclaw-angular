/**
 * Runs the original ui/src tests of the new-session modules that this project imports unchanged,
 * through the import graph and the substitutes of the build. From ui-angular:
 * `pnpm exec vitest run --config src/app/pages/new-session/submission/testing/source-tests.config.mjs`.
 *
 * Solid is not installed. Its modules and the .tsx views are empty here, so a test that renders
 * one fails; NEEDS_VIEW names those.
 */
import path from "node:path";
import { createImportGraph, repoRoot } from "../../../../../../scripts/import-graph.mjs";
import base from "../../../chat/send-engine/testing/source-tests.config.mjs";

const files = [
  "catalog-target",
  "create-params",
  "creation-composer",
  "device-placement",
  "draft-cloud-machine-state",
  "draft-dictation-session",
  "draft-native-terminal-start",
  "draft-persistence",
  "draft-place-browser",
  "draft-place-browser.remote-search",
  "draft-place-default-repository",
  "draft-place-state",
  "draft-preference-migration",
  "draft-session-placement",
  "draft-session-startup",
  "draft-submission-background",
  "draft-submission-flow",
  "draft-submission-title",
  "draft-submission-worktree-preferences",
  "draft-title",
  "draft.catalog-reconnect",
  "draft.model-defaults",
  "folder-validation",
  "hosted-environment",
  "initial-session-turn-handoff",
  "instant-thread-handoff",
  "location",
  "model-control",
  "model-control.metadata-lifecycle",
  "new-session-runtime",
  "palette-identity-preferences",
  "palette-session-starts",
  "path",
  "permission-selection",
  "place-browser-state",
  "place-browser-view",
  "place-labels",
  "preferences",
  "project-chip",
  "rejected-initial-turn",
  "required-placement",
  "route",
  "session-placement-recovery",
  "session-placement-recovery-state",
  "session-placement-submit",
  "started-session-navigation",
  "submit-gates",
];

/**
 * NOT RUN: they work a Solid view, which this project has as Angular components, or will have.
 * draft-native-terminal-start needs the terminal panel, creation-composer the follow-up composer,
 * required-placement, placement-invalidation and two of hosted-environment the row under the
 * composer, the palette or a Solid memo (submission-action.spec.ts has that one), and all others
 * the model picker. What the picker changes in the draft is tested only as far as the tests that run
 * and model-control-view.spec.ts go.
 */
const NEEDS_VIEW = {
  "placement-invalidation": [
    "preserves draft intent through failed defaults refresh and agent replacement",
    "releases retired native startup presentation before its owner receives the late PTY",
    "retains environment heading and device artwork through unrelated refreshes",
    "retains project artwork while current labels and selection remain live",
  ],
  "creation-composer": [
    "replaces the input owner and keeps its background fade through replacement and removal",
  ],
  "draft-native-terminal-start": [
    "primary submission retains claude output and exit that precede the native start response",
    "primary submission retains codex output and exit that precede the native start response",
  ],
  "draft-place-state": [
    "keeps a route-selected model in the unsent composer instead of restoring a remembered model",
  ],
  "draft-submission-title": [
    "keeps a title handoff on the selected draft account before update",
    "pauses personal title inference for a different provider preview without disabling ordinary naming",
    "pauses personal title inference for a pending preview without disabling ordinary naming",
    "pauses personal title inference for a unconfirmed preview without disabling ordinary naming",
  ],
  "draft-submission-worktree-preferences": [
    "keeps accepted names retired when older model saves commit last",
    "preserves newer model controls when accepting an older draft (identity=false)",
    "preserves newer model controls when accepting an older draft (identity=true)",
    "reconciles independent intent: model",
    "reconciles independent intent: repository",
  ],
  "hosted-environment": [
    "describes Auto using the eligible host runtime while a hosted workspace is selected",
    "keeps terminal placement when a hosted draft changes to a same-agent catalog target",
    "retains the explicit API-key account through hosted selection and rejects a late unavailable account preview",
    "returns to the Gateway's implicit host runtime without pinning it",
    "uses model-picker changes and configured defaults as the environment authority",
  ],
  "model-control": [
    "applies supported speed choices when switching a Fast draft to Daybreak blue",
    "applies supported speed choices when switching a Fast draft to Daybreak red",
    "clears an Ultrafast draft only on an explicit unsupported model switch",
    "clears an Ultrafast draft only on an explicit unsupported runtime switch",
    "clears speed when switching to a provider without a wire mapping",
    "clears xhigh when an interactive model switch targets a profile ending at high",
    "does not borrow a provider for an ambiguous draft target",
    "does not restore a stale preference when picker-open recovery succeeds",
    "hydrates late Fast Mode preferences independently of a restored model",
    "ignores a late catalog response after the same client switches agents",
    "keeps a fresh explicit speed choice in the create request after catalog refresh",
    "keeps a saved Fast preference without offering it on a route that excludes priority",
    "keeps an all-cold catalog disabled with provider setup",
    "omits a completed CLI group with no terminal-capable targets",
    "persists the same-name runtime and its capabilities, then restores the configured runtime",
    "preserves an explicitly remembered Off effort",
    "restores a standalone speed preference auto",
    "restores a standalone speed preference ultrafast",
    "retires a consumed restored choice but preserves a newer deliberate choice",
    "retires the first discovery when the same client switches A to B to A",
    "retries failed discovery from the error action without refreshing models",
    "submits the literal namespaced model ID chosen in the picker",
    "waits for selected-agent defaults after catalog hydration",
  ],
  "model-control.metadata-lifecycle": [
    "clears retained display and fences its late replacement after changing agent",
    "clears retained display and fences its late replacement after changing client",
    "clears retained display and fences its late replacement after changing disconnect",
    "clears retained display and fences its late replacement after changing handshake",
    "clears retained display and fences its late replacement after changing identity",
    "displays invalidated models on remount without restoring preferences before empty",
    "displays invalidated models on remount without restoring preferences before rejection",
    "does not complete a retained account preview before its replacement is accepted",
    "enables a cooled-down model on reopen without a catalog event",
    "handles chat.metadata.changed while replacement fails (clears: false)",
    "handles chat.metadata.changed while replacement fails (clears: true)",
    "keeps a deliberate provider switch when leaving a personal account for a cached catalog",
    "keeps a personal account when Default uses the role-permitted provider rather than the agent default",
    "keeps an explicit account blocked after a preview with unconfirmed account",
    "keeps an explicit account blocked after a preview with unknown availability",
    "requires a permitted choice when URL intent is forbidden and policy has no default",
    "retains its neutral auth gate through pending, rejected and failed refreshes, isolated from a session projection",
    "retires a consumed personal-account model before the next configured draft",
    "retires a control immediately and gives its remount a fresh result",
    "retires a pending personal-account preview when the user identity changes",
    "selects a usable retained account after refresh failure without changing saved preferences",
    "withholds retained selection and default across a new connection until its first receipt (error)",
    "withholds retained selection and default across a new connection until its first receipt (policy)",
  ],
  "required-placement": [
    "renders required placement as a readonly indicator, not a machine or workspace picker",
  ],
};

const EMPTY = "\0solid-free:";
const graph = createImportGraph();
/** The base configuration replaces it. */
const toastHost = path.join(repoRoot, "ui/src/lib/toast-host.tsx");

function solidFree() {
  return {
    name: "solid-free",
    enforce: "pre",
    resolveId(id, importer) {
      if (/^(?:solid-js|@solidjs|@zag-js)(?:\/|$)/u.test(id)) {
        return EMPTY + id;
      }
      if (!importer || importer.startsWith("\0") || !id.startsWith(".")) {
        return undefined;
      }
      const target = graph.resolve(id.split("?")[0], importer.split("?", 1)[0]);
      return target?.endsWith(".tsx") && target !== toastHost ? EMPTY + target : undefined;
    },
    load(id) {
      return id.startsWith(EMPTY) ? "export {};" : undefined;
    },
  };
}

const escape = (name) => name.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

export default {
  ...base,
  oxc: { ...base.oxc, jsx: { runtime: "classic" } },
  plugins: [solidFree(), ...base.plugins],
  test: {
    ...base.test,
    include: [
      ...files.map((file) => `ui/src/pages/new-session/${file}.test.ts`),
      // Its tests of the question for notifications draw nothing.
      "ui/src/pages/new-session/placement-invalidation.test.tsx",
    ],
    testNamePattern: new RegExp(
      `^(?!.*(?:${Object.values(NEEDS_VIEW).flat().map(escape).join("|")})$)`,
      "u",
    ),
  },
};
