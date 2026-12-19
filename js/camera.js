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
    // Prevent a pinch gesture from becoming an accidental one-finger orbit.
    let wasPinching = false;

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
      const rect = workspace.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width || workspace.clientWidth));
      const height = Math.max(1, Math.round(rect.height || workspace.clientHeight));
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    }

    let resizeFrame = 0;
    function scheduleResize() {
      if (resizeFrame) window.cancelAnimationFrame(resizeFrame);
      resizeFrame = window.requestAnimationFrame(function () {
        resizeFrame = 0;
        resize();
      });
    }

    const resizeObserver = typeof ResizeObserver === "function"
      ? new ResizeObserver(scheduleResize)
      : null;
    if (resizeObserver) resizeObserver.observe(workspace);

    function onPointerDown(event) {
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 1) {
        previousX = event.clientX;
        previousY = event.clientY;
      } else if (pointers.size === 2) {
        wasPinching = true;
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
        // After a pinch, ignore the remaining finger until all fingers are lifted.
        // This avoids a stale pointer delta suddenly changing the camera elevation.
        if (wasPinching) {
          previousX = event.clientX;
          previousY = event.clientY;
          return;
        }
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
      if (pointers.size === 1) {
        const remaining = pointers.values().next().value;
        previousX = remaining.x;
        previousY = remaining.y;
      } else if (pointers.size === 0) {
        wasPinching = false;
      }
      canvas.dispatchEvent(new CustomEvent("simulation:viewchange"));
    }

    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);
    window.addEventListener("resize", scheduleResize);
    window.addEventListener("orientationchange", scheduleResize);
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", scheduleResize, { passive: true });
    }

    function focusOn(object) {
      if (!object) return;
      object.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(object);
      if (bounds.isEmpty()) return;
      bounds.getCenter(target);
      const sphere = bounds.getBoundingSphere(new THREE.Sphere());
      radius = THREE.MathUtils.clamp(sphere.radius * 4.8, 3.5, 14);
      updateCamera();
    }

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
      focusOn: focusOn,
      getTarget: function () { return target.clone(); },
      reset: reset,
      getViewState: getViewState,
      setViewState: setViewState,
      dispose: function () {
        window.removeEventListener("resize", scheduleResize);
        window.removeEventListener("orientationchange", scheduleResize);
        if (window.visualViewport) {
          window.visualViewport.removeEventListener("resize", scheduleResize);
        }
        if (resizeObserver) resizeObserver.disconnect();
        if (resizeFrame) window.cancelAnimationFrame(resizeFrame);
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
