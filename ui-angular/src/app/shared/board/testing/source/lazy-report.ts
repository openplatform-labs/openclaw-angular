import { ReportWidget as Report } from "../../widgets/report-widget";
import { ReportWidget } from "./report";

/**
 * What `await import()` gives: the class, but only as long as the test does not say that it cannot
 * be loaded. A module cannot do that with its exports.
 */
export function then(resolve: (module: object) => void): void {
  resolve({
    get ReportWidget() {
      ReportWidget({});
      return Report;
    },
  });
}
