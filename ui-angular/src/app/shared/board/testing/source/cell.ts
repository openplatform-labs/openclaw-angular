import { BoardWidgetCell } from "../../cell/board-widget-cell";
import { defineElement } from "./elements";

defineElement("openclaw-board-widget-cell", BoardWidgetCell, {
  getters: ["presentationReady"],
  methods: ["focusWidget", "restartAfterTeardown", "selectMenuItem", "teardown"],
});
