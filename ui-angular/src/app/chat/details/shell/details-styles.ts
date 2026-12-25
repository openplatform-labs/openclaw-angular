import { ChangeDetectionStrategy, Component, ViewEncapsulation } from "@angular/core";
import { usePageStyles } from "./page-styles";

@Component({
  selector: "app-chat-details-styles",
  template: "",
  // In the order of the source, because many rules have the same specificity.
  styleUrls: [
    "./styles/details.css",
    "./styles/details-rows.css",
    "./styles/details-desktop.css",
    "./styles/details-desktop-rows.css",
    "./styles/details-desktop-body.css",
  ],
  // The sections of the details are parts of several components that share these class names.
  encapsulation: ViewEncapsulation.None,
  host: { hidden: "" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class DetailsStyles {}

/**
 * Adds the styles of `chat-details*` to the page. Call it in the constructor or in a field of a
 * component that uses those classes itself. The components of these folders do so already.
 */
export const useDetailsStyles = () => usePageStyles(DetailsStyles);
