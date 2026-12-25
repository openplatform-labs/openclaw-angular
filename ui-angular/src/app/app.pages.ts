import type { Type } from "@angular/core";

/**
 * Page folders under src/app/pages, one lazy chunk each. `mock/screens.mjs` builds the app with a
 * version of this file that holds one page, so keep nothing else here.
 */
export const PAGES = {
  about: () => import("./pages/about/about.page").then((m) => m.AboutPage),
  access: () => import("./pages/access/access.page").then((m) => m.AccessPage),
  activity: () => import("./pages/activity/activity.page").then((m) => m.ActivityPage),
  agents: () => import("./pages/agents/agents.page").then((m) => m.AgentsPage),
  approval: () => import("./pages/approval/approval.page").then((m) => m.ApprovalPage),
  approvals: () => import("./pages/approvals/approvals.page").then((m) => m.ApprovalsPage),
  apps: () => import("./pages/apps/apps.page").then((m) => m.AppsPage),
  channels: () => import("./pages/channels/channels.page").then((m) => m.ChannelsPage),
  chat: () => import("./pages/chat/chat.page").then((m) => m.ChatPage),
  "cloud-workers": () =>
    import("./pages/cloud-workers/cloud-workers.page").then((m) => m.CloudWorkersPage),
  config: () => import("./pages/config/config.page").then((m) => m.ConfigPage),
  connection: () => import("./pages/connection/connection.page").then((m) => m.ConnectionPage),
  cron: () => import("./pages/cron/cron.page").then((m) => m.CronPage),
  custodian: () => import("./pages/custodian/custodian.page").then((m) => m.CustodianPage),
  dashboards: () => import("./pages/dashboards/dashboards.page").then((m) => m.DashboardsPage),
  debug: () => import("./pages/debug/debug.page").then((m) => m.DebugPage),
  device: () => import("./pages/device/device.page").then((m) => m.DevicePage),
  devices: () => import("./pages/devices/devices.page").then((m) => m.DevicesPage),
  focus: () => import("./pages/focus/focus.page").then((m) => m.FocusPage),
  labs: () => import("./pages/labs/labs.page").then((m) => m.LabsPage),
  lobsterdex: () => import("./pages/lobsterdex/lobsterdex.page").then((m) => m.LobsterdexPage),
  logs: () => import("./pages/logs/logs.page").then((m) => m.LogsPage),
  meetings: () => import("./pages/meetings/meetings.page").then((m) => m.MeetingsPage),
  "memory-import": () =>
    import("./pages/memory-import/memory-import.page").then((m) => m.MemoryImportPage),
  "model-providers": () =>
    import("./pages/model-providers/model-providers.page").then((m) => m.ModelProvidersPage),
  "model-setup": () => import("./pages/model-setup/model-setup.page").then((m) => m.ModelSetupPage),
  "new-session": () => import("./pages/new-session/new-session.page").then((m) => m.NewSessionPage),
  "not-found": () => import("./pages/not-found/not-found.page").then((m) => m.NotFoundPage),
  plugin: () => import("./pages/plugin/plugin.page").then((m) => m.PluginPage),
  plugins: () => import("./pages/plugins/plugins.page").then((m) => m.PluginsPage),
  portals: () => import("./pages/portals/portals.page").then((m) => m.PortalsPage),
  profile: () => import("./pages/profile/profile.page").then((m) => m.ProfilePage),
  projects: () => import("./pages/projects/projects.page").then((m) => m.ProjectsPage),
  question: () => import("./pages/question/question.page").then((m) => m.QuestionPage),
  roles: () => import("./pages/roles/roles.page").then((m) => m.RolesPage),
  search: () => import("./pages/search/search.page").then((m) => m.SearchPage),
  secrets: () => import("./pages/secrets/secrets.page").then((m) => m.SecretsPage),
  sessions: () => import("./pages/sessions/sessions.page").then((m) => m.SessionsPage),
  "skill-workshop": () =>
    import("./pages/skill-workshop/skill-workshop.page").then((m) => m.SkillWorkshopPage),
  skills: () => import("./pages/skills/skills.page").then((m) => m.SkillsPage),
  systems: () => import("./pages/systems/systems.page").then((m) => m.SystemsPage),
  templates: () => import("./pages/templates/templates.page").then((m) => m.TemplatesPage),
  terminal: () => import("./pages/terminal/terminal.page").then((m) => m.TerminalPage),
  usage: () => import("./pages/usage/usage.page").then((m) => m.UsagePage),
  workboard: () => import("./pages/workboard/workboard.page").then((m) => m.WorkboardPage),
  worktrees: () => import("./pages/worktrees/worktrees.page").then((m) => m.WorktreesPage),
} satisfies Record<string, () => Promise<Type<unknown>>>;
