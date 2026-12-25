import type { ChatComposerViewProps } from "../../../../pages/chat/view";
import type { ComposerViewProps } from "./composer-view-props";

describe("the props of the composer", () => {
  it("are in the view model of a conversation", () => {
    const read = (props: ChatComposerViewProps): ComposerViewProps => props;
    expect(read).toBeTypeOf("function");
  });
});
