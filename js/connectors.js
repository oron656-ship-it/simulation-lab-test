/* Shared connector matching, connection registry, and alignment for scene components. */
(function () {
  "use strict";

  let connections = [];
  let sequence = 0;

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

  function isPortOccupied(componentId, portId) {
    return connections.some(function (connection) {
      return (connection.a.componentId === componentId && connection.a.portId === portId) ||
        (connection.b.componentId === componentId && connection.b.portId === portId);
    });
  }

  function findBestMatch(selected, scene, THREE, maxDistance) {
    const sourcePorts = selected && selected.userData && selected.userData.connectorPorts;
    if (!sourcePorts || !sourcePorts.length) return null;
    const selectedId = selected.userData.componentId;
    scene.updateMatrixWorld(true);
    selected.updateMatrixWorld(true);
    let best = null;

    sourcePorts.forEach(function (sourcePort) {
      if (isPortOccupied(selectedId, sourcePort.id)) return;
      const sourceWorld = getWorldPort(selected, sourcePort, THREE);
      scene.traverse(function (candidate) {
        if (candidate === selected || !candidate.userData || !candidate.userData.connectorPorts) return;
        const candidateId = candidate.userData.componentId;
        candidate.userData.connectorPorts.forEach(function (targetPort) {
          if (isPortOccupied(candidateId, targetPort.id) || !areCompatible(sourcePort, targetPort)) return;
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

  function registerConnection(sourceObject, match) {
    if (!sourceObject || !match || !match.candidate) return false;
    const sourceId = sourceObject.userData && sourceObject.userData.componentId;
    const targetId = match.candidate.userData && match.candidate.userData.componentId;
    const sourcePortId = match.sourcePort && match.sourcePort.id;
    const targetPortId = match.targetPort && match.targetPort.id;
    if (!sourceId || !targetId || sourceId === targetId || !sourcePortId || !targetPortId) return false;
    if (isPortOccupied(sourceId, sourcePortId) || isPortOccupied(targetId, targetPortId)) return false;
    sequence += 1;
    connections.push({
      id: "connection-" + Date.now() + "-" + sequence,
      a: { componentId: String(sourceId), portId: String(sourcePortId) },
      b: { componentId: String(targetId), portId: String(targetPortId) }
    });
    return true;
  }

  function setConnections(savedConnections, sceneComponents) {
    const components = new Map();
    (sceneComponents || []).forEach(function (object) {
      if (object && object.userData && object.userData.componentId) {
        components.set(String(object.userData.componentId), object);
      }
    });
    const next = [];
    const occupied = new Set();
    (Array.isArray(savedConnections) ? savedConnections : []).forEach(function (item) {
      if (!item || !item.a || !item.b) return;
      const aObject = components.get(String(item.a.componentId));
      const bObject = components.get(String(item.b.componentId));
      if (!aObject || !bObject || aObject === bObject) return;
      const aPort = (aObject.userData.connectorPorts || []).find(function (port) { return port.id === item.a.portId; });
      const bPort = (bObject.userData.connectorPorts || []).find(function (port) { return port.id === item.b.portId; });
      if (!aPort || !bPort || !areCompatible(aPort, bPort)) return;
      const aKey = String(item.a.componentId) + "|" + String(item.a.portId);
      const bKey = String(item.b.componentId) + "|" + String(item.b.portId);
      if (occupied.has(aKey) || occupied.has(bKey)) return;
      occupied.add(aKey);
      occupied.add(bKey);
      next.push({
        id: String(item.id || ("connection-restored-" + next.length)),
        a: { componentId: String(item.a.componentId), portId: String(item.a.portId) },
        b: { componentId: String(item.b.componentId), portId: String(item.b.portId) }
      });
    });
    connections = next;
  }

  function getConnections() {
    return connections.map(function (item) {
      return {
        id: item.id,
        a: { componentId: item.a.componentId, portId: item.a.portId },
        b: { componentId: item.b.componentId, portId: item.b.portId }
      };
    });
  }

  function isComponentConnected(componentId) {
    const id = String(componentId || "");
    return connections.some(function (item) {
      return item.a.componentId === id || item.b.componentId === id;
    });
  }

  function removeComponentConnections(componentId) {
    const id = String(componentId || "");
    connections = connections.filter(function (item) {
      return item.a.componentId !== id && item.b.componentId !== id;
    });
  }

  function clearConnections() {
    connections = [];
  }

  window.SimulationConnectors = {
    findBestMatch: findBestMatch,
    alignToMatch: alignToMatch,
    areCompatible: areCompatible,
    registerConnection: registerConnection,
    setConnections: setConnections,
    getConnections: getConnections,
    isComponentConnected: isComponentConnected,
    removeComponentConnections: removeComponentConnections,
    clearConnections: clearConnections
  };
})();