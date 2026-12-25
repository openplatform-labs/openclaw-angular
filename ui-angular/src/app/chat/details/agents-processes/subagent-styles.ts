import { ChangeDetectionStrategy, Component, ViewEncapsulation } from "@angular/core";
import { useDetailsStyles } from "../shell/details-styles";
import { usePageStyles } from "../shell/page-styles";
import { useSessionPanelsStyles } from "./process-panel-styles";

@Component({
  selector: "app-details-subagents-styles",
  template: "",
  styleUrl: "./styles/details-subagents.css",
  encapsulation: ViewEncapsulation.None,
  host: { hidden: "" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class DetailsSubagentsStyles {}

/** The styles of `chat-details-subagents*`: the subagents in the details of a session. */
export function useDetailsSubagentsStyles(): void {
  useDetailsStyles();
  usePageStyles(DetailsSubagentsStyles);
}

@Component({
  selector: "app-subagents-mobile-styles",
  template: "",
  styleUrl: "./styles/subagents-mobile.css",
  encapsulation: ViewEncapsulation.None,
  host: { hidden: "" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class SubagentsMobileStyles {}

/** The styles of `chat-subagents-mobile*`: the subagents panel and its reader on a phone. */
export const useSubagentsMobileStyles = () => usePageStyles(SubagentsMobileStyles);

@Component({
  selector: "app-subagents-desktop-styles",
  template: "",
  styleUrls: ["./styles/subagents-desktop.css", "./styles/subagents-panel.css"],
  encapsulation: ViewEncapsulation.None,
  host: { hidden: "" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class SubagentsDesktopStyles {}

/** The styles of `subagents-desktop*`, `chat-subagents__*` and `chat-subagent-detail*`. */
export function useSubagentsDesktopStyles(): void {
  useSessionPanelsStyles();
  usePageStyles(SubagentsDesktopStyles);
}
