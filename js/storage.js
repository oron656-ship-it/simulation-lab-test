/* Local persistence foundation for Simulation Lab.
   IndexedDB stores project payloads and explicit recovery snapshots. */
(function () {
  "use strict";

  const DB_NAME = "simulation-lab-test-local";
  const DB_VERSION = 1;
  const PROJECTS_STORE = "projects";
  const VERSIONS_STORE = "versions";
  let databasePromise = null;

  function makeId(prefix) {
    const randomPart = window.crypto && typeof window.crypto.randomUUID === "function"
      ? window.crypto.randomUUID()
      : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
    return prefix + "-" + randomPart;
  }

  function requestResult(request) {
    return new Promise(function (resolve, reject) {
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { reject(request.error || new Error("IndexedDB request failed")); };
    });
  }

  function openDatabase() {
    if (!("indexedDB" in window)) {
      return Promise.reject(new Error("המכשיר או הדפדפן אינם תומכים ב-IndexedDB."));
    }
    if (databasePromise) return databasePromise;

    databasePromise = new Promise(function (resolve, reject) {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = function (event) {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(PROJECTS_STORE)) {
          const projects = db.createObjectStore(PROJECTS_STORE, { keyPath: "id" });
          projects.createIndex("updatedAt", "updatedAt", { unique: false });
        }
        if (!db.objectStoreNames.contains(VERSIONS_STORE)) {
          const versions = db.createObjectStore(VERSIONS_STORE, { keyPath: "versionId" });
          versions.createIndex("projectId", "projectId", { unique: false });
          versions.createIndex("createdAt", "createdAt", { unique: false });
        }
      };

      request.onsuccess = function () {
        const db = request.result;
        db.onversionchange = function () {
          db.close();
          databasePromise = null;
        };
        resolve(db);
      };
      request.onerror = function () {
        databasePromise = null;
        reject(request.error || new Error("לא ניתן לפתוח את מאגר השמירה המקומי."));
      };
      request.onblocked = function () {
        console.warn("Simulation Lab storage upgrade is blocked by another open tab.");
      };
    });

    return databasePromise;
  }

  function transactionDone(transaction) {
    return new Promise(function (resolve, reject) {
      transaction.oncomplete = function () { resolve(); };
      transaction.onabort = transaction.onerror = function () {
        reject(transaction.error || new Error("שמירת הנתונים נכשלה."));
      };
    });
  }

  async function saveProject(options) {
    if (!options || !options.id || options.data === null || typeof options.data !== "object") {
      throw new TypeError("saveProject דורשת id ונתוני פרויקט.");
    }

    const db = await openDatabase();
    return new Promise(function (resolve, reject) {
      let transaction;
      try {
        transaction = db.transaction(
          options.createVersion ? [PROJECTS_STORE, VERSIONS_STORE] : [PROJECTS_STORE],
          "readwrite"
        );
      } catch (error) {
        reject(error);
        return;
      }

      const projects = transaction.objectStore(PROJECTS_STORE);
      const getRequest = projects.get(String(options.id));
      let savedRecord = null;
      let requestError = null;

      getRequest.onsuccess = function () {
        const existing = getRequest.result || null;
        const now = new Date().toISOString();
        savedRecord = {
          id: String(options.id),
          name: String(options.name || (existing && existing.name) || "פרויקט ללא שם"),
          data: options.data,
          createdAt: existing ? existing.createdAt : now,
          updatedAt: now,
          schemaVersion: 1
        };

        // Queue every write synchronously inside the IndexedDB request callback.
        // This avoids Safari/iOS auto-committing the transaction between awaits.
        projects.put(savedRecord);

        if (options.createVersion) {
          transaction.objectStore(VERSIONS_STORE).put({
            versionId: makeId("version"),
            projectId: savedRecord.id,
            projectName: savedRecord.name,
            createdAt: now,
            reason: String(options.reason || "manual"),
            data: options.data,
            schemaVersion: 1
          });
        }
      };

      getRequest.onerror = function () {
        requestError = getRequest.error || new Error("לא ניתן לקרוא את הפרויקט לפני השמירה.");
      };

      transaction.oncomplete = function () {
        if (requestError) {
          reject(requestError);
          return;
        }
        resolve({
          id: savedRecord.id,
          name: savedRecord.name,
          updatedAt: savedRecord.updatedAt
        });
      };
      transaction.onabort = transaction.onerror = function () {
        reject(transaction.error || requestError || new Error("שמירת הנתונים נכשלה."));
      };
    });
  }

  async function loadProject(projectId) {
    const db = await openDatabase();
    const transaction = db.transaction(PROJECTS_STORE, "readonly");
    const done = transactionDone(transaction);
    const record = await requestResult(transaction.objectStore(PROJECTS_STORE).get(String(projectId)));
    await done;
    return record || null;
  }

  async function listProjects() {
    const db = await openDatabase();
    const transaction = db.transaction(PROJECTS_STORE, "readonly");
    const done = transactionDone(transaction);
    const records = await requestResult(transaction.objectStore(PROJECTS_STORE).getAll());
    await done;
    return records.sort(function (a, b) {
      return String(b.updatedAt).localeCompare(String(a.updatedAt));
    }).map(function (record) {
      return {
        id: record.id,
        name: record.name,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
        schemaVersion: record.schemaVersion
      };
    });
  }

  async function listVersions(projectId) {
    const db = await openDatabase();
    const transaction = db.transaction(VERSIONS_STORE, "readonly");
    const done = transactionDone(transaction);
    const index = transaction.objectStore(VERSIONS_STORE).index("projectId");
    const records = await requestResult(index.getAll(String(projectId)));
    await done;
    return records.sort(function (a, b) {
      return String(b.createdAt).localeCompare(String(a.createdAt));
    }).map(function (record) {
      return {
        versionId: record.versionId,
        projectId: record.projectId,
        projectName: record.projectName,
        createdAt: record.createdAt,
        reason: record.reason
      };
    });
  }

  async function restoreVersion(projectId, versionId) {
    const db = await openDatabase();
    return new Promise(function (resolve, reject) {
      let transaction;
      let requestError = null;
      let restored = null;
      try {
        transaction = db.transaction([PROJECTS_STORE, VERSIONS_STORE], "readwrite");
      } catch (error) {
        reject(error);
        return;
      }

      const projects = transaction.objectStore(PROJECTS_STORE);
      const versions = transaction.objectStore(VERSIONS_STORE);
      const currentRequest = projects.get(String(projectId));

      currentRequest.onsuccess = function () {
        const current = currentRequest.result || null;
        const versionRequest = versions.get(String(versionId));
        versionRequest.onsuccess = function () {
          const selectedVersion = versionRequest.result;
          if (!selectedVersion || selectedVersion.projectId !== String(projectId)) {
            requestError = new Error("גרסת השחזור לא נמצאה בפרויקט המבוקש.");
            transaction.abort();
            return;
          }

          const now = new Date().toISOString();
          if (current) {
            versions.put({
              versionId: makeId("version"),
              projectId: current.id,
              projectName: current.name,
              createdAt: now,
              reason: "before-restore",
              data: current.data,
              schemaVersion: current.schemaVersion || 1
            });
          }

          projects.put({
            id: String(projectId),
            name: selectedVersion.projectName || (current && current.name) || "פרויקט ללא שם",
            data: selectedVersion.data,
            createdAt: current ? current.createdAt : selectedVersion.createdAt,
            updatedAt: now,
            schemaVersion: selectedVersion.schemaVersion || 1
          });
          restored = { id: String(projectId), updatedAt: now };
        };
        versionRequest.onerror = function () {
          requestError = versionRequest.error || new Error("לא ניתן לקרוא את גרסת השחזור.");
          try { transaction.abort(); } catch (error) {}
        };
      };
      currentRequest.onerror = function () {
        requestError = currentRequest.error || new Error("לא ניתן לקרוא את הפרויקט הנוכחי.");
        try { transaction.abort(); } catch (error) {}
      };

      transaction.oncomplete = function () {
        if (requestError) reject(requestError);
        else resolve(restored);
      };
      transaction.onabort = transaction.onerror = function () {
        reject(requestError || transaction.error || new Error("שחזור הגרסה נכשל."));
      };
    });
  }

  async function deleteProject(projectId) {
    const db = await openDatabase();
    const transaction = db.transaction([PROJECTS_STORE, VERSIONS_STORE], "readwrite");
    const done = transactionDone(transaction);
    transaction.objectStore(PROJECTS_STORE).delete(String(projectId));
    const index = transaction.objectStore(VERSIONS_STORE).index("projectId");
    const request = index.openCursor(IDBKeyRange.only(String(projectId)));
    request.onsuccess = function () {
      const cursor = request.result;
      if (cursor) {
        cursor.delete();
        cursor.continue();
      }
    };
    await done;
  }

  async function getStorageStatus() {
    const estimate = navigator.storage && navigator.storage.estimate
      ? await navigator.storage.estimate()
      : null;
    return {
      supported: "indexedDB" in window,
      persistent: navigator.storage && navigator.storage.persisted
        ? await navigator.storage.persisted()
        : null,
      usage: estimate ? estimate.usage : null,
      quota: estimate ? estimate.quota : null
    };
  }

  async function requestPersistentStorage() {
    if (!navigator.storage || !navigator.storage.persist) return false;
    return navigator.storage.persist();
  }

  window.SimulationStorage = Object.freeze({
    open: openDatabase,
    saveProject: saveProject,
    loadProject: loadProject,
    listProjects: listProjects,
    listVersions: listVersions,
    restoreVersion: restoreVersion,
    deleteProject: deleteProject,
    getStorageStatus: getStorageStatus,
    requestPersistentStorage: requestPersistentStorage
  });
})();