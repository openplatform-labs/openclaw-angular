import { ChangeDetectionStrategy, Component, ViewEncapsulation } from "@angular/core";
import { useDetailsStyles } from "../shell/details-styles";
import { usePageStyles } from "../shell/page-styles";

@Component({
  selector: "app-chat-environment-styles",
  template: "",
  styleUrls: ["./styles/environment.css", "./styles/environment-desktop.css"],
  // Several components share these class names, and those of the details have their own rules.
  encapsulation: ViewEncapsulation.None,
  host: { hidden: "" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class EnvironmentStyles {}

/** The styles of `chat-environment*`: the computer, the branch and the changes of a session. */
export function useEnvironmentStyles(): void {
  useDetailsStyles();
  usePageStyles(EnvironmentStyles);
}

@Component({
  selector: "app-chat-summary-automations-styles",
  template: "",
  styleUrl: "./styles/summary-automations.css",
  encapsulation: ViewEncapsulation.None,
  host: { hidden: "" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class SummaryAutomationsStyles {}

/** The styles of `chat-summary__automation*`. The error row of the processes uses them too. */
export function useSummaryAutomationsStyles(): void {
  useDetailsStyles();
  usePageStyles(SummaryAutomationsStyles);
}
