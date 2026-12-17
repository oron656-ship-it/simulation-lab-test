/* Application entry point. */
(function () {
  "use strict";

  function startApplication() {
    const workspace = document.getElementById("workspace");
    if (!workspace) {
      console.error("לא נמצא אזור העבודה.");
      return;
    }

    if (window.SimulationUI) {
      window.SimulationUI.initialize();
    }

    let sceneApi = null;
    if (window.SimulationScene) {
      sceneApi = window.SimulationScene.create(workspace);
    }

    if (sceneApi && window.SimulationComponents) {
      window.SimulationComponents.initialize(sceneApi);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", startApplication, { once: true });
  } else {
    startApplication();
  }
})();