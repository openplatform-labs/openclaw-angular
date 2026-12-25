import { ReportWidget as Report } from "../../widgets/report-widget";
import { defineElement } from "./elements";

defineElement("openclaw-report-widget", Report);

/** Tests replace it with one that fails. lazy-report.ts calls it before the report is drawn. */
export function ReportWidget(_props: unknown): void {}
