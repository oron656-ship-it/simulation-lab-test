/* Simulation Lab - Scene Engine
   Restored complete scene module. */
(function () {
  "use strict";

  function createScene(workspace) {
    const THREE = window.THREE;
    if (!THREE) throw new Error("Three.js לא נטען");
    if (!workspace) throw new Error("אזור העבודה לא נמצא");
    if (!window.SimulationAxes || typeof window.SimulationAxes.create !== "function") {
      throw new Error("js/axes.js לא נטען לפני js/scene.js");
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xc7d0d7);
    scene.fog = new THREE.Fog(0xc7d0d7, 18, 42);

    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
    const initialCamera = new THREE.Vector3(3, 3, 5);
    camera.position.copy(initialCamera);
    camera.lookAt(0, 0, 0);

    const canvas = document.createElement("canvas");
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    workspace.prepend(canvas);

    const hemisphere = new THREE.HemisphereLight(0xffffff, 0x9aa7b2, 1.65);
    scene.add(hemisphere);
    const ambient = new THREE.AmbientLight(0xffffff, 0.45);
    scene.add(ambient);
    const light = new THREE.DirectionalLight(0xffffff, 2.4);
    light.position.set(5, 9, 6);
    light.castShadow = true;
    light.shadow.mapSize.set(1024, 1024);
    light.shadow.camera.near = 0.5;
    light.shadow.camera.far = 30;
    light.shadow.bias = -0.0002;
    scene.add(light);
    const fillLight = new THREE.DirectionalLight(0xd7e9ff, 0.8);
    fillLight.position.set(-6, 4, -4);
    scene.add(fillLight);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(200, 200),
      new THREE.MeshStandardMaterial({ color: 0xd5dce1, roughness: 0.96, metalness: 0 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.015;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(20, 40, 0x7e8d98, 0xb2bdc5);
    grid.position.y = 0.006;
    scene.add(grid);

    const axes = window.SimulationAxes.create(THREE);
    scene.add(axes);

    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const cubeMaterial = new THREE.MeshStandardMaterial({
      color: 0x3a8eef,
      metalness: 0.2,
      roughness: 0.3
    });
    const cube = new THREE.Mesh(geometry, cubeMaterial);
    cube.castShadow = true;
    cube.receiveShadow = true;
    cube.position.y = 0.5;
    scene.add(cube);

    const target = new THREE.Vector3(0, 0, 0);
    let radius = initialCamera.length();
    let theta = Math.atan2(initialCamera.x, initialCamera.z);
    let phi = Math.acos(initialCamera.y / radius);
    let rotating = true;
    let running = true;
    let lastTime = 0;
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
        const p = Array.from(pointers.values());
        previousDistance = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
      }
      try { canvas.setPointerCapture(event.pointerId); } catch (error) {}
    }

    function onPointerMove(event) {
      if (window.__simulationComponentDragging) return;
      if (window.SimulationComponents && window.SimulationComponents.isDragging && window.SimulationComponents.isDragging()) return;
      if (!pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

      if (pointers.size === 1) {
        theta -= (event.clientX - previousX) * 0.008;
        phi -= (event.clientY - previousY) * 0.008;
        previousX = event.clientX;
        previousY = event.clientY;
        updateCamera();
      } else if (pointers.size === 2) {
        const p = Array.from(pointers.values());
        const distance = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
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

    const rotationButton = document.getElementById("rotation-toggle");
    function onRotationClick() {
      rotating = !rotating;
      if (rotationButton) {
        rotationButton.textContent = rotating ? "עצור סיבוב" : "המשך סיבוב";
        rotationButton.setAttribute("aria-pressed", String(!rotating));
      }
    }
    if (rotationButton) rotationButton.addEventListener("click", onRotationClick);

    const balanceButton = document.getElementById("balance-toggle");
    function onBalanceClick() {
      cube.rotation.set(0, 0, 0);
      theta = Math.atan2(initialCamera.x, initialCamera.z);
      phi = Math.acos(initialCamera.y / initialCamera.length());
      radius = initialCamera.length();
      updateCamera();
      if (balanceButton) {
        balanceButton.textContent = "הקובייה מאוזנת";
        window.setTimeout(function () {
          balanceButton.textContent = "איזון הקובייה";
        }, 1200);
      }
    }
    if (balanceButton) balanceButton.addEventListener("click", onBalanceClick);

    function animate(time) {
      if (!running) return;
      window.requestAnimationFrame(animate);
      const delta = lastTime ? Math.min((time - lastTime) / 1000, 0.05) : 0;
      lastTime = time;
      if (rotating) {
        // Keep the cube upright: rotate only around the vertical Y axis.
        cube.rotation.y += delta * 0.55;
      }
      renderer.render(scene, camera);
    }

    resize();
    updateCamera();
    window.addEventListener("resize", resize);
    window.requestAnimationFrame(animate);

    return {
      scene: scene,
      camera: camera,
      renderer: renderer,
      cube: cube,
      axes: axes,
      getViewState: function () {
        return {
          target: target.toArray(),
          theta: theta,
          phi: phi,
          radius: radius,
          cubeRotation: cube.rotation.toArray(),
          rotating: rotating
        };
      },
      setViewState: function (state) {
        if (!state || typeof state !== "object") return;
        if (Array.isArray(state.target) && state.target.length >= 3) target.fromArray(state.target);
        if (Number.isFinite(state.theta)) theta = state.theta;
        if (Number.isFinite(state.phi)) phi = state.phi;
        if (Number.isFinite(state.radius)) radius = state.radius;
        if (Array.isArray(state.cubeRotation) && state.cubeRotation.length >= 3) {
          cube.rotation.set(state.cubeRotation[0], state.cubeRotation[1], state.cubeRotation[2]);
        }
        if (typeof state.rotating === "boolean") rotating = state.rotating;
        updateCamera();
        if (rotationButton) {
          rotationButton.textContent = rotating ? "עצור סיבוב" : "המשך סיבוב";
          rotationButton.setAttribute("aria-pressed", String(!rotating));
        }
      },
      dispose: function () {
        running = false;
        window.removeEventListener("resize", resize);
        canvas.removeEventListener("pointerdown", onPointerDown);
        canvas.removeEventListener("pointermove", onPointerMove);
        canvas.removeEventListener("pointerup", onPointerUp);
        canvas.removeEventListener("pointercancel", onPointerUp);
        if (rotationButton) rotationButton.removeEventListener("click", onRotationClick);
        if (balanceButton) balanceButton.removeEventListener("click", onBalanceClick);
        geometry.dispose();
        cubeMaterial.dispose();
        axes.userData.dispose();
        renderer.dispose();
        if (canvas.parentNode === workspace) workspace.removeChild(canvas);
      }
    };
  }

  window.SimulationScene = { create: createScene };
})();
