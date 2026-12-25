import { ChangeDetectionStrategy, Component, ViewEncapsulation } from "@angular/core";
import { usePageStyles } from "./page-styles";

@Component({
  selector: "app-chat-details-mobile-styles",
  template: "",
  styleUrls: ["./styles/mobile-pages.css", "./styles/mobile-root.css"],
  // The rows of the first page are parts of several components that share these class names.
  encapsulation: ViewEncapsulation.None,
  host: { hidden: "" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class DetailsMobileStyles {}

/** Adds the styles of `chat-details-mobile-root*` and `chat-mobile-details-page*` to the page. */
export const useDetailsMobileStyles = () => usePageStyles(DetailsMobileStyles);
