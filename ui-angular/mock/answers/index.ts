import { accessAnswers } from "./access.ts";
import { agentAnswers } from "./agents.ts";
import { approvalAnswers } from "./approvals.ts";
import { boardAnswers } from "./boards.ts";
import { configAnswers } from "./config.ts";
import { deviceAnswers } from "./devices.ts";
import { draftAnswers } from "./drafts.ts";
import { environmentAnswers } from "./environments.ts";
import type { Answers, World } from "./kit.ts";
import { logbookAnswers } from "./logbook.ts";
import { meetingAnswers } from "./meetings.ts";
import { memoryAnswers } from "./memory.ts";
import { pluginAnswers } from "./plugins.ts";
import { portalAnswers } from "./portals.ts";
import { projectAnswers } from "./projects.ts";
import { secretAnswers } from "./secrets.ts";
import { sessionAnswers } from "./sessions.ts";
import { setupAnswers } from "./setup.ts";
import { skillAnswers } from "./skills.ts";
import { storageAnswers } from "./storage.ts";
import { systemAnswers } from "./system.ts";
import { templateAnswers } from "./templates.ts";
import { toolAnswers } from "./tools.ts";
import { updateAnswers } from "./updates.ts";
import { usageAnswers } from "./usage.ts";
import { userAnswers } from "./users.ts";

const BOARDS = [
  "board.action",
  "board.data.read",
  "board.event",
  "board.get",
  "board.prompt.authorize",
  "board.update",
  "board.widget.appView",
  "board.widget.grant",
  "board.widget.put",
];
const UPDATE = ["update.hold", "update.run", "update.status"];

/** Answers that a fixture of the original mock gives itself. Those stay. */
const FIXTURE_METHODS: Record<string, readonly string[]> = {
  meetings: ["transcripts.export", "transcripts.get", "transcripts.list", "transcripts.summarize"],
  "sessions-hub": [
    "agent.identity.get",
    "agents.list",
    "projects.list",
    "worktrees.list",
    "worktrees.sessionOwners",
  ],
  "update-available": UPDATE,
  "update-blocked": UPDATE,
  "update-failed": UPDATE,
  workboard: BOARDS,
};

/** The original mock answers these, but does not say so. Many pages ask only for named methods. */
export const ORIGINAL_METHODS: readonly string[] = [
  "artifacts.download",
  "artifacts.list",
  "channels.pairing.approve",
  "channels.pairing.dismiss",
  "channels.pairing.list",
  "channels.status",
  "commands.list",
  "config.apply",
  "config.get",
  "cron.listSuspended",
  "device.pair.setupCode",
  "diagnostics.lanes",
  "environments.session.status",
  "exec.approval.list",
  "fs.listDir",
  "logs.tail",
  "models.list",
  "openclaw.approval.list",
  "plugin.approval.list",
  "plugins.catalog.browse",
  "plugins.catalog.categories",
  "plugins.credentials.inspect",
  "projects.checkoutOptions",
  "session.members.listEvidence",
  "sessions.abort",
  "sessions.catalog.resolve",
  "sessions.describe",
  "sessions.dispatch",
  "sessions.files.get",
  "sessions.files.list",
  "sessions.github.options",
  "sessions.groups.defaults",
  "sessions.groups.update",
  "sessions.list",
  "sessions.messages.subscribe",
  "sessions.messages.unsubscribe",
  "sessions.resolve",
  "sessions.subscribe",
  "talk.catalog",
  "terminal.close",
  "terminal.input",
  "terminal.list",
  "terminal.resize",
  "themes.get",
  "themes.list",
  "usage.status",
  "users.prefs.get",
  "users.prefs.set",
  "users.self",
  "web.login.start",
  "web.login.wait",
  "webSearch.status",
  "webSearch.test",
  "wizard.start",
];

/** What the original mock leaves out, or answers with an empty object. */
export function createAnswers(world: World, origin: string, fixture?: string): Answers {
  const answers: Answers = {
    ...configAnswers(world),
    ...agentAnswers(world),
    ...toolAnswers(world),
    ...skillAnswers(world),
    ...pluginAnswers(world),
    ...portalAnswers(world, origin),
    ...secretAnswers(world),
    ...templateAnswers(world),
    ...draftAnswers(),
    ...accessAnswers(world),
    ...userAnswers(world),
    ...updateAnswers(world),
    ...storageAnswers(world),
    ...memoryAnswers(world),
    ...usageAnswers(world),
    ...sessionAnswers(world),
    ...setupAnswers(world),
    ...deviceAnswers(world),
    ...projectAnswers(world),
    ...meetingAnswers(world),
    ...systemAnswers(world),
    ...environmentAnswers(world),
    ...approvalAnswers(world),
    ...logbookAnswers(world),
    ...boardAnswers(world),
  };
  for (const method of fixture ? (FIXTURE_METHODS[fixture] ?? []) : []) {
    delete answers[method];
  }
  return answers;
}
