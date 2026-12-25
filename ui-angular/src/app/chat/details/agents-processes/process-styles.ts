import { ChangeDetectionStrategy, Component, ViewEncapsulation } from "@angular/core";
import { useDetailsStyles } from "../shell/details-styles";
import { usePageStyles } from "../shell/page-styles";

@Component({
  selector: "app-details-processes-styles",
  template: "",
  styleUrl: "./styles/details-processes.css",
  encapsulation: ViewEncapsulation.None,
  host: { hidden: "" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class DetailsProcessesStyles {}

/** The styles of `chat-details-processes*`: the processes in the details of a session. */
export function useDetailsProcessesStyles(): void {
  useDetailsStyles();
  usePageStyles(DetailsProcessesStyles);
}
