/* Camera controller: orbit, touch gestures, view state, reset and joystick navigation. */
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
    let wasPinching = false;
    let touchPinching = false;
    let previousTouchDistance = 0;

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
      // iOS reports intermediate dimensions while the device is rotating.
      resizeFrame = window.requestAnimationFrame(function () {
        resizeFrame = window.requestAnimationFrame(function () {
          resizeFrame = 0;
          resize();
          clampJoystickPosition();
        });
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
        previousDistance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
      }
      try { canvas.setPointerCapture(event.pointerId); } catch (error) {}
    }

    function onPointerMove(event) {
      if (touchPinching) return;
      if (window.__simulationComponentDragging) return;
      if (window.SimulationComponents && window.SimulationComponents.isDragging &&
          window.SimulationComponents.isDragging()) return;
      if (!pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

      if (pointers.size === 1) {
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
        const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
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

    // Listen at the full workspace so a second finger can start outside the canvas
    // when an overlay or browser hit-testing changes the original event target.
    function isCameraGestureSurface(event) {
      const targetElement = event.target instanceof Element ? event.target : null;
      if (!targetElement || !workspace.contains(targetElement)) return false;
      // Do not hijack touches that begin on actual controls or draggable overlays.
      if (targetElement.closest(
        "button, input, select, textarea, a, [role='button'], " +
        "#camera-joystick-controls, #component-library, #manual-controls, " +
        "[data-no-camera-gesture]"
      )) return false;
      return true;
    }

    function onWorkspacePointerDown(event) {
      if (!isCameraGestureSurface(event)) return;
      onPointerDown(event);
      try { workspace.setPointerCapture(event.pointerId); } catch (error) {}
    }

    function onWorkspacePointerMove(event) {
      if (!pointers.has(event.pointerId)) return;
      onPointerMove(event);
    }

    function onWorkspacePointerUp(event) {
      if (!pointers.has(event.pointerId)) return;
      onPointerUp(event);
    }

    workspace.addEventListener("pointerdown", onWorkspacePointerDown, true);
    workspace.addEventListener("pointermove", onWorkspacePointerMove, true);
    workspace.addEventListener("pointerup", onWorkspacePointerUp, true);
    workspace.addEventListener("pointercancel", onWorkspacePointerUp, true);

    // Use native Touch Events for two-finger pinch on iOS Safari.
    // Pointer Events remain responsible for mouse/pen orbit and component interactions.
    function isAllowedCameraTouch(touch) {
      const touchTarget = touch && touch.target instanceof Element ? touch.target : null;
      if (!touchTarget || !workspace.contains(touchTarget)) return false;
      return !touchTarget.closest(
        "button, input, select, textarea, a, [role='button'], " +
        "#camera-joystick-controls, #component-library, #manual-controls, " +
        "#manual-control-dock, #object-properties, [data-no-camera-gesture]"
      );
    }

    function getTouchDistance(touches) {
      const first = touches[0];
      const second = touches[1];
      return Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY);
    }

    function onTouchStart(event) {
      if (event.touches.length !== 2) return;
      if (!isAllowedCameraTouch(event.touches[0]) || !isAllowedCameraTouch(event.touches[1])) return;
      touchPinching = true;
      previousTouchDistance = getTouchDistance(event.touches);
      pointers.clear();
      event.preventDefault();
    }

    function onTouchMove(event) {
      if (!touchPinching || event.touches.length < 2) return;
      if (!isAllowedCameraTouch(event.touches[0]) || !isAllowedCameraTouch(event.touches[1])) return;
      const distance = getTouchDistance(event.touches);
      if (previousTouchDistance > 0 && distance > 0) {
        radius *= previousTouchDistance / distance;
        updateCamera();
        canvas.dispatchEvent(new CustomEvent("simulation:viewchange"));
      }
      previousTouchDistance = distance;
      event.preventDefault();
    }

    function onTouchEnd(event) {
      if (!touchPinching) return;
      if (event.touches.length < 2) {
        touchPinching = false;
        previousTouchDistance = 0;
        pointers.clear();
      }
    }

    workspace.addEventListener("touchstart", onTouchStart, { capture: true, passive: false });
    workspace.addEventListener("touchmove", onTouchMove, { capture: true, passive: false });
    workspace.addEventListener("touchend", onTouchEnd, true);
    workspace.addEventListener("touchcancel", onTouchEnd, true);
    window.addEventListener("resize", scheduleResize);
    window.addEventListener("orientationchange", scheduleResize);
    window.addEventListener("pageshow", scheduleResize);
    if (window.visualViewport) window.visualViewport.addEventListener("resize", scheduleResize, { passive: true });

    // A separate joystick overlay keeps camera gestures and component controls independent.
    const joystickRoot = document.createElement("section");
    joystickRoot.id = "camera-joystick-controls";
    joystickRoot.setAttribute("aria-label", "שליטה במצלמה");
    joystickRoot.innerHTML =
      '<button type="button" id="camera-joystick-toggle" aria-expanded="false">הצג ג\'ויסטיק</button>' +
      '<div id="camera-joystick-panel" hidden>' +
        '<div id="camera-joystick-drag" aria-label="גרור כדי להזיז את הג\'ויסטיק">גרור להזזה</div>' +
        '<div id="camera-joystick-pad" role="application" aria-label="ג\'ויסטיק: ימינה ושמאלה לסיבוב, קדימה ואחורה לתנועה">' +
          '<div id="camera-joystick-thumb"></div>' +
        '</div>' +
        '<button type="button" id="camera-joystick-reset">איפוס מצלמה</button>' +
      '</div>';
    workspace.appendChild(joystickRoot);

    const joystickToggle = joystickRoot.querySelector("#camera-joystick-toggle");
    const joystickPanel = joystickRoot.querySelector("#camera-joystick-panel");
    const joystickPad = joystickRoot.querySelector("#camera-joystick-pad");
    const joystickThumb = joystickRoot.querySelector("#camera-joystick-thumb");
    const joystickDrag = joystickRoot.querySelector("#camera-joystick-drag");
    const joystickReset = joystickRoot.querySelector("#camera-joystick-reset");
    let joystickPointerId = null;
    let joystickX = 0;
    let joystickY = 0;
    let joystickFrame = 0;
    let joystickLastTime = 0;
    let dragPointerId = null;
    let dragOffsetX = 0;
    let dragOffsetY = 0;
    let joystickWasDragged = false;

    function clampJoystickPosition() {
      if (!joystickWasDragged) return;
      const bounds = workspace.getBoundingClientRect();
      const rootRect = joystickRoot.getBoundingClientRect();
      const maxLeft = Math.max(8, bounds.width - rootRect.width - 8);
      const maxTop = Math.max(8, bounds.height - rootRect.height - 8);
      const currentLeft = Number.parseFloat(joystickRoot.style.left) || 8;
      const currentTop = Number.parseFloat(joystickRoot.style.top) || 8;
      const left = Math.min(maxLeft, Math.max(8, currentLeft));
      const top = Math.min(maxTop, Math.max(8, currentTop));
      joystickRoot.style.left = left + "px";
      joystickRoot.style.top = top + "px";
      joystickRoot.style.right = "auto";
      joystickRoot.style.bottom = "auto";
    }

    function stopJoystick() {
      joystickPointerId = null;
      joystickX = 0;
      joystickY = 0;
      joystickLastTime = 0;
      if (joystickFrame) window.cancelAnimationFrame(joystickFrame);
      joystickFrame = 0;
      joystickThumb.style.transform = "translate(0px, 0px)";
    }

    function joystickTick(time) {
      joystickFrame = 0;
      if (joystickPointerId === null || document.visibilityState === "hidden") return;
      const delta = joystickLastTime ? Math.min((time - joystickLastTime) / 1000, 0.05) : 0;
      joystickLastTime = time;

      // Horizontal input strafes sideways without rotating the camera.
      // Vertical input moves forward and backward relative to the current view.
      const sideways = joystickX * 3.2 * delta;
      const forward = -joystickY * 3.2 * delta;
      target.x += Math.cos(theta) * sideways - Math.sin(theta) * forward;
      target.z += -Math.sin(theta) * sideways - Math.cos(theta) * forward;
      if (joystickX !== 0 || joystickY !== 0) updateCamera();
      joystickFrame = window.requestAnimationFrame(joystickTick);
    }

    function updateJoystickPosition(event) {
      const rect = joystickPad.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      const maxRadius = Math.max(1, rect.width * 0.34);
      let dx = event.clientX - centerX;
      let dy = event.clientY - centerY;
      const distance = Math.hypot(dx, dy);
      if (distance > maxRadius) {
        dx = dx / distance * maxRadius;
        dy = dy / distance * maxRadius;
      }
      // Ignore tiny finger drift independently on each axis.
      const normalizedX = dx / maxRadius;
      const normalizedY = dy / maxRadius;
      const deadZone = 0.14;
      joystickX = Math.abs(normalizedX) < deadZone
        ? 0
        : Math.sign(normalizedX) * (Math.abs(normalizedX) - deadZone) / (1 - deadZone);
      joystickY = Math.abs(normalizedY) < deadZone
        ? 0
        : Math.sign(normalizedY) * (Math.abs(normalizedY) - deadZone) / (1 - deadZone);
      joystickThumb.style.transform = "translate(" + dx + "px, " + dy + "px)";
    }

    function onJoystickDown(event) {
      if (event.button !== undefined && event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      joystickPointerId = event.pointerId;
      try { joystickPad.setPointerCapture(event.pointerId); } catch (error) {}
      updateJoystickPosition(event);
      if (!joystickFrame) joystickFrame = window.requestAnimationFrame(joystickTick);
    }

    function onJoystickMove(event) {
      if (event.pointerId !== joystickPointerId) return;
      event.preventDefault();
      event.stopPropagation();
      updateJoystickPosition(event);
    }

    function onJoystickUp(event) {
      if (event.pointerId !== joystickPointerId) return;
      event.preventDefault();
      event.stopPropagation();
      stopJoystick();
    }

    function onToggleJoystick() {
      const show = joystickPanel.hidden;
      joystickPanel.hidden = !show;
      joystickToggle.textContent = show ? "הסתר ג\'ויסטיק" : "הצג ג\'ויסטיק";
      joystickToggle.setAttribute("aria-expanded", String(show));
      if (!show) stopJoystick();
    }

    function onDragStart(event) {
      if (event.button !== undefined && event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      dragPointerId = event.pointerId;
      const rect = joystickRoot.getBoundingClientRect();
      dragOffsetX = event.clientX - rect.left;
      dragOffsetY = event.clientY - rect.top;
      try { joystickDrag.setPointerCapture(event.pointerId); } catch (error) {}
    }

    function onDragMove(event) {
      if (event.pointerId !== dragPointerId) return;
      event.preventDefault();
      const bounds = workspace.getBoundingClientRect();
      const rootRect = joystickRoot.getBoundingClientRect();
      const maxLeft = Math.max(8, bounds.width - rootRect.width - 8);
      const maxTop = Math.max(8, bounds.height - rootRect.height - 8);
      const requestedLeft = event.clientX - bounds.left - dragOffsetX;
      const requestedTop = event.clientY - bounds.top - dragOffsetY;
      const left = Math.min(maxLeft, Math.max(8, requestedLeft));
      const top = Math.min(maxTop, Math.max(8, requestedTop));
      joystickWasDragged = true;
      joystickRoot.style.left = left + "px";
      joystickRoot.style.top = top + "px";
      joystickRoot.style.right = "auto";
      joystickRoot.style.bottom = "auto";
    }

    function onDragEnd(event) {
      if (event.pointerId === dragPointerId) dragPointerId = null;
    }

    function onJoystickReset(event) {
      event.preventDefault();
      event.stopPropagation();
      reset();
    }

    joystickToggle.addEventListener("click", onToggleJoystick);
    joystickPad.addEventListener("pointerdown", onJoystickDown);
    joystickPad.addEventListener("pointermove", onJoystickMove);
    joystickPad.addEventListener("pointerup", onJoystickUp);
    joystickPad.addEventListener("pointercancel", onJoystickUp);
    joystickDrag.addEventListener("pointerdown", onDragStart);
    joystickDrag.addEventListener("pointermove", onDragMove);
    joystickDrag.addEventListener("pointerup", onDragEnd);
    joystickDrag.addEventListener("pointercancel", onDragEnd);
    joystickReset.addEventListener("click", onJoystickReset);

    function onVisibilityChange() {
      if (document.visibilityState === "hidden") stopJoystick();
    }
    document.addEventListener("visibilitychange", onVisibilityChange);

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
      return { target: target.toArray(), theta: theta, phi: phi, radius: radius };
    }

    function setViewState(state) {
      if (!state || typeof state !== "object") return;
      if (Array.isArray(state.target) && state.target.length >= 3) target.fromArray(state.target);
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
      canvas.dispatchEvent(new CustomEvent("simulation:viewchange"));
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
        stopJoystick();
        document.removeEventListener("visibilitychange", onVisibilityChange);
        joystickToggle.removeEventListener("click", onToggleJoystick);
        joystickPad.removeEventListener("pointerdown", onJoystickDown);
        joystickPad.removeEventListener("pointermove", onJoystickMove);
        joystickPad.removeEventListener("pointerup", onJoystickUp);
        joystickPad.removeEventListener("pointercancel", onJoystickUp);
        joystickDrag.removeEventListener("pointerdown", onDragStart);
        joystickDrag.removeEventListener("pointermove", onDragMove);
        joystickDrag.removeEventListener("pointerup", onDragEnd);
        joystickDrag.removeEventListener("pointercancel", onDragEnd);
        joystickReset.removeEventListener("click", onJoystickReset);
        if (joystickRoot.parentNode) joystickRoot.parentNode.removeChild(joystickRoot);
        window.removeEventListener("resize", scheduleResize);
        window.removeEventListener("orientationchange", scheduleResize);
        window.removeEventListener("pageshow", scheduleResize);
        if (window.visualViewport) window.visualViewport.removeEventListener("resize", scheduleResize);
        if (resizeObserver) resizeObserver.disconnect();
        if (resizeFrame) window.cancelAnimationFrame(resizeFrame);
        workspace.removeEventListener("pointerdown", onWorkspacePointerDown, true);
        workspace.removeEventListener("pointermove", onWorkspacePointerMove, true);
        workspace.removeEventListener("pointerup", onWorkspacePointerUp, true);
        workspace.removeEventListener("pointercancel", onWorkspacePointerUp, true);
        workspace.removeEventListener("touchstart", onTouchStart, true);
        workspace.removeEventListener("touchmove", onTouchMove, true);
        workspace.removeEventListener("touchend", onTouchEnd, true);
        workspace.removeEventListener("touchcancel", onTouchEnd, true);
        touchPinching = false;
        previousTouchDistance = 0;
        pointers.clear();
      }
    };
  }

  window.SimulationCamera = { create: createCamera };
})();