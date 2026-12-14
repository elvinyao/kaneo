// @kaneo/config is not on npm yet (checked 2026-12-15) and its defineConfig only
// returns its argument, so this config exports the plain object.
import sprintGantt from "kaneo-plugin-sprint-gantt";

export default {
  plugins: [sprintGantt()],
};
