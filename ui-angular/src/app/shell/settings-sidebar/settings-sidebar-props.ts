import type { ShellView } from "@ui/app/app-shell-view-state.ts";
import type { GatewayStatusProps } from "@ui/components/gateway-status.ts";

/**
 * `view().settingsSidebarProps` of the shell. In the sidebar also the status of the gateway, from
 * `createFrameView(frame).footerStatus()`.
 */
export type SettingsSidebarProps = ShellView["settingsSidebarProps"] & {
  readonly footerStatus?: GatewayStatusProps | null;
};
