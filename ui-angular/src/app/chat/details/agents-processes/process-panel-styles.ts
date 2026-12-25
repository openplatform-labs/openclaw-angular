import { ChangeDetectionStrategy, Component, ViewEncapsulation } from "@angular/core";
import { useSessionPanelRailStyles } from "../../side-panel/files/side-file-styles";
import { usePageStyles } from "../shell/page-styles";

@Component({
  selector: "app-session-panels-styles",
  template: "",
  styleUrl: "../../side-panel/region/styles/session-panels.css",
  encapsulation: ViewEncapsulation.None,
  host: { hidden: "" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class SessionPanelsStyles {}

@Component({
  selector: "app-processes-panel-styles",
  template: "",
  styleUrls: ["./styles/processes-panel.css", "./styles/processes-panel-mobile.css"],
  encapsulation: ViewEncapsulation.None,
  host: { hidden: "" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ProcessesPanelStyles {}

/** What the processes and the subagents panel have in common. The styles of each come after it. */
export function useSessionPanelsStyles(): void {
  useSessionPanelRailStyles();
  usePageStyles(SessionPanelsStyles);
}

export function useProcessesPanelStyles(): void {
  useSessionPanelsStyles();
  usePageStyles(ProcessesPanelStyles);
}
