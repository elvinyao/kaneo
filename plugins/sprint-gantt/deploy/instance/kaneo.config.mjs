// The plugins this Kaneo runs. @kaneo/config is not on npm yet and its
// defineConfig only returns its argument, so this exports the plain object.
import sprintGantt from "kaneo-plugin-sprint-gantt";

export default {
  plugins: [sprintGantt()],
};
