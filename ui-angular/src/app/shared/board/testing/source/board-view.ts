import { BoardView } from "../../view/board-view";
import "./cell";
import { defineElement } from "./elements";

defineElement("openclaw-board-view", BoardView, {
  methods: ["selectPageWidgetMenuItem", "teardown"],
});
