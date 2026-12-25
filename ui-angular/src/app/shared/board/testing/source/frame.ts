import { drawable } from "./elements";
import { SourceFrame } from "./views.component";

export {
  type BoardWidgetFrameOwner,
  createBoardWidgetFrame,
} from "../../frame/widget-frame-owner";
export const BoardWidgetFrame = drawable("app-source-frame", SourceFrame);

/** Takes the place of projectOwner of lib/reactive/projection.ts: SourceFrame follows the owner. */
export function projectOwner<T>(owner: T) {
  return { read: () => owner };
}
