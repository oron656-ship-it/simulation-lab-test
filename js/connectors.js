/* Shared connector matching and alignment for all scene components. */
(function () {
  "use strict";

  function getWorldPort(object, port, THREE) {
    object.updateMatrixWorld(true);
    const position = new THREE.Vector3().fromArray(port.position);
    object.localToWorld(position);
    const axis = new THREE.Vector3().fromArray(port.axis)
      .transformDirection(object.matrixWorld).normalize();
    return { position: position, axis: axis };
  }

  function areCompatible(a, b) {
    if (!a || !b || a.system !== b.system) return false;
    if (a.interfaceType && b.interfaceType && a.interfaceType !== b.interfaceType) return false;
    if (a.gender !== "neutral" && b.gender !== "neutral" && a.gender === b.gender) return false;
    const da = Number(a.nominalDiameter);
    const db = Number(b.nominalDiameter);
    if (Number.isFinite(da) && da > 0 && Number.isFinite(db) && db > 0) {
      const ratio = Math.max(da, db) / Math.min(da, db);
      if (ratio > 1.35) return false;
    }
    return true;
  }

  function findBestMatch(selected, scene, THREE, maxDistance) {
    const sourcePorts = selected && selected.userData && selected.userData.connectorPorts;
    if (!sourcePorts || !sourcePorts.length) return null;
    scene.updateMatrixWorld(true);
    selected.updateMatrixWorld(true);
    let best = null;

    sourcePorts.forEach(function (sourcePort) {
      const sourceWorld = getWorldPort(selected, sourcePort, THREE);
      scene.traverse(function (candidate) {
        if (candidate === selected || !candidate.userData || !candidate.userData.connectorPorts) return;
        candidate.userData.connectorPorts.forEach(function (targetPort) {
          if (!areCompatible(sourcePort, targetPort)) return;
          const targetWorld = getWorldPort(candidate, targetPort, THREE);
          const distance = sourceWorld.position.distanceTo(targetWorld.position);
          if (distance <= maxDistance && (!best || distance < best.distance)) {
            best = {
              distance: distance,
              sourcePort: sourcePort,
              targetPort: targetPort,
              sourceAxis: sourceWorld.axis,
              targetAxis: targetWorld.axis,
              targetPosition: targetWorld.position,
              candidate: candidate
            };
          }
        });
      });
    });
    return best;
  }

  function alignToMatch(selected, match, THREE) {
    if (!selected || !match) return false;
    const desiredAxis = match.targetAxis.clone().negate().normalize();
    const currentAxis = getWorldPort(selected, match.sourcePort, THREE).axis;
    const rotation = new THREE.Quaternion().setFromUnitVectors(currentAxis, desiredAxis);
    selected.quaternion.premultiply(rotation);
    selected.updateMatrixWorld(true);

    const sourceWorld = getWorldPort(selected, match.sourcePort, THREE).position;
    selected.position.add(match.targetPosition.clone().sub(sourceWorld));
    selected.updateMatrixWorld(true);
    return true;
  }

  window.SimulationConnectors = {
    findBestMatch: findBestMatch,
    alignToMatch: alignToMatch,
    areCompatible: areCompatible
  };
})();