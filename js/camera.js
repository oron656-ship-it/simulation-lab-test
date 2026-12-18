/* Camera controller: orbit, touch gestures, view state and reset. */
(function () {
  "use strict";

  function createCamera(options) {
    const THREE = options.THREE;
    const canvas = options.canvas;
    const workspace = options.workspace;
    const renderer = options.renderer;
    const initialPosition = options.initialPosition.clone();
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
    camera.position.copy(initialPosition);
    camera.lookAt(0, 0, 0);

    const target = new THREE.Vector3(0, 0, 0);
    let radius = initialPosition.length();
    let theta = Math.atan2(initialPosition.x, initialPosition.z);
    let phi = Math.acos(initialPosition.y / radius);
    const pointers = new Map();
    let previousX = 0;
    let previousY = 0;
    let previousDistance = 0;

    function updateCamera() {
      phi = Math.max(0.15, Math.min(Math.PI - 0.15, phi));
      radius = Math.max(2, Math.min(14, radius));
      camera.position.set(
        target.x + radius * Math.sin(phi) * Math.sin(theta),
        target.y + radius * Math.cos(phi),
        target.z + radius * Math.sin(phi) * Math.cos(theta)
      );
      camera.lookAt(target);
    }

    function resize() {
      const width = Math.max(1, workspace.clientWidth);
      const height = Math.max(1, workspace.clientHeight);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    }

    function onPointerDown(event) {
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 1) {
        previousX = event.clientX;
        previousY = event.clientY;
      } else if (pointers.size === 2) {
        const points = Array.from(pointers.values());
        previousDistance = Math.hypot(
          points[0].x - points[1].x,
          points[0].y - points[1].y
        );
      }
      try { canvas.setPointerCapture(event.pointerId); } catch (error) {}
    }

    function onPointerMove(event) {
      if (window.__simulationComponentDragging) return;
      if (
        window.SimulationComponents &&
        window.SimulationComponents.isDragging &&
        window.SimulationComponents.isDragging()
      ) return;
      if (!pointers.has(event.pointerId)) return;

      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

      if (pointers.size === 1) {
        theta -= (event.clientX - previousX) * 0.008;
        phi -= (event.clientY - previousY) * 0.008;
        previousX = event.clientX;
        previousY = event.clientY;
        updateCamera();
      } else if (pointers.size === 2) {
        const points = Array.from(pointers.values());
        const distance = Math.hypot(
          points[0].x - points[1].x,
          points[0].y - points[1].y
        );
        if (previousDistance > 0 && distance > 0) {
          radius *= previousDistance / distance;
          updateCamera();
        }
        previousDistance = distance;
      }
    }

    function onPointerUp(event) {
      pointers.delete(event.pointerId);
      previousDistance = 0;
      canvas.dispatchEvent(new CustomEvent("simulation:viewchange"));
    }

    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);
    window.addEventListener("resize", resize);

    function getViewState() {
      return {
        target: target.toArray(),
        theta: theta,
        phi: phi,
        radius: radius
      };
    }

    function setViewState(state) {
      if (!state || typeof state !== "object") return;
      if (Array.isArray(state.target) && state.target.length >= 3) {
        target.fromArray(state.target);
      }
      if (Number.isFinite(state.theta)) theta = state.theta;
      if (Number.isFinite(state.phi)) phi = state.phi;
      if (Number.isFinite(state.radius)) radius = state.radius;
      updateCamera();
    }

    function reset() {
      target.set(0, 0, 0);
      radius = initialPosition.length();
      theta = Math.atan2(initialPosition.x, initialPosition.z);
      phi = Math.acos(initialPosition.y / initialPosition.length());
      updateCamera();
    }

    resize();
    updateCamera();

    return {
      camera: camera,
      resize: resize,
      reset: reset,
      getViewState: getViewState,
      setViewState: setViewState,
      dispose: function () {
        window.removeEventListener("resize", resize);
        canvas.removeEventListener("pointerdown", onPointerDown);
        canvas.removeEventListener("pointermove", onPointerMove);
        canvas.removeEventListener("pointerup", onPointerUp);
        canvas.removeEventListener("pointercancel", onPointerUp);
        pointers.clear();
      }
    };
  }

  window.SimulationCamera = { create: createCamera };
})();
