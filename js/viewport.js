/* Keep Safari browser mode aligned with the actually visible viewport. */
(function () {
  "use strict";

  const standaloneMedia = window.matchMedia &&
    window.matchMedia("(display-mode: standalone)").matches;
  const isStandalone = standaloneMedia || window.navigator.standalone === true;

  if (isStandalone) return;

  const root = document.documentElement;
  const viewport = window.visualViewport;

  root.classList.add("safari-browser-mode");

  let previousHeight = 0;
  let previousTop = -1;

  function updateVisibleViewport() {
    const height = Math.max(1, viewport ? viewport.height : window.innerHeight);
    const top = Math.max(0, viewport ? viewport.offsetTop : 0);

    root.style.setProperty("--safari-visible-height", height + "px");
    root.style.setProperty("--safari-visible-top", top + "px");

    if (height !== previousHeight || top !== previousTop) {
      previousHeight = height;
      previousTop = top;
      window.dispatchEvent(new Event("resize"));
    }
  }

  updateVisibleViewport();

  if (viewport) {
    viewport.addEventListener("resize", updateVisibleViewport, { passive: true });
    viewport.addEventListener("scroll", updateVisibleViewport, { passive: true });
  }
  window.addEventListener("resize", updateVisibleViewport, { passive: true });
  window.addEventListener("orientationchange", updateVisibleViewport, { passive: true });
})();