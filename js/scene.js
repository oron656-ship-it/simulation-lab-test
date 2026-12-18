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

    const initialCamera = new THREE.Vector3(3, 3, 5);
    const canvas = document.createElement("canvas");
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    workspace.prepend(canvas);

    const cameraController = window.SimulationCamera.create({
      THREE: THREE,
      canvas: canvas,
      workspace: workspace,
      renderer: renderer,
      initialPosition: initialCamera
    });
    const camera = cameraController.camera;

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

    // Scene animation state remains owned by the scene module.
    let running = true;
    let rotating = true;
    let lastTime = 0;
    let animationFrameId = 0;
    let balanceResetTimer = 0;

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
      cameraController.reset();
      if (balanceButton) {
        balanceButton.textContent = "הקובייה מאוזנת";
        if (balanceResetTimer) window.clearTimeout(balanceResetTimer);
        balanceResetTimer = window.setTimeout(function () {
          balanceButton.textContent = "איזון הקובייה";
          balanceResetTimer = 0;
        }, 1200);
      }
    }
    if (balanceButton) balanceButton.addEventListener("click", onBalanceClick);

    function animate(time) {
      if (!running) return;
      animationFrameId = window.requestAnimationFrame(animate);
      const delta = lastTime ? Math.min((time - lastTime) / 1000, 0.05) : 0;
      lastTime = time;
      if (rotating) {
        // Keep the cube upright: rotate only around the vertical Y axis.
        cube.rotation.y += delta * 0.55;
      }
      renderer.render(scene, camera);
    }

    animationFrameId = window.requestAnimationFrame(animate);

    return {
      scene: scene,
      camera: camera,
      renderer: renderer,
      focusOn: function (object) { cameraController.focusOn(object); },
      getViewTarget: function () { return cameraController.getTarget(); },
      cube: cube,
      axes: axes,
      getViewState: function () {
        return Object.assign({}, cameraController.getViewState(), {
          cubeRotation: cube.rotation.toArray(),
          rotating: rotating
        });
      },
      setViewState: function (state) {
        if (!state || typeof state !== "object") return;
        cameraController.setViewState(state);
        if (Array.isArray(state.cubeRotation) && state.cubeRotation.length >= 3) {
          cube.rotation.set(state.cubeRotation[0], state.cubeRotation[1], state.cubeRotation[2]);
        }
        if (typeof state.rotating === "boolean") rotating = state.rotating;
        if (rotationButton) {
          rotationButton.textContent = rotating ? "עצור סיבוב" : "המשך סיבוב";
          rotationButton.setAttribute("aria-pressed", String(!rotating));
        }
      },
      dispose: function () {
        running = false;
        if (animationFrameId) window.cancelAnimationFrame(animationFrameId);
        animationFrameId = 0;
        if (balanceResetTimer) window.clearTimeout(balanceResetTimer);
        balanceResetTimer = 0;
        cameraController.dispose();
        if (rotationButton) rotationButton.removeEventListener("click", onRotationClick);
        if (balanceButton) balanceButton.removeEventListener("click", onBalanceClick);
        geometry.dispose();
        cubeMaterial.dispose();
        floor.geometry.dispose();
        floor.material.dispose();
        if (grid.geometry) grid.geometry.dispose();
        if (Array.isArray(grid.material)) grid.material.forEach(function (material) { material.dispose(); });
        else if (grid.material) grid.material.dispose();
        axes.userData.dispose();
        renderer.dispose();
        if (canvas.parentNode === workspace) workspace.removeChild(canvas);
      }
    };
  }

  window.SimulationScene = { create: createScene };
})();
