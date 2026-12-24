/** An installed app may stay open for weeks, so it looks for a new version by itself. */
const CHECK_EVERY = 60 * 60_000;

let registering: Promise<ServiceWorkerRegistration> | undefined;
let registration: ServiceWorkerRegistration | undefined;
let checkedAt = 0;

/** Turns on the work without a network and keeps the app fresh. */
export async function keepUpdated() {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  let isControlled = navigator.serviceWorker.controller !== null;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    // The very first worker changes nothing for the page that has just loaded, the next one does.
    if (isControlled) location.reload();
    isControlled = true;
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) applyQuietly();
    else void check();
  });
  registering = navigator.serviceWorker.register("/sw.js");
  registration = await registering;
  checkedAt = Date.now();
}

async function check() {
  if (!registration || Date.now() - checkedAt < CHECK_EVERY) return;
  checkedAt = Date.now();
  // Without a network there is simply nothing new.
  await registration.update().catch(() => {});
}

/** Nobody looks at the app now. An open sheet may hold unsaved text, so it is not touched. */
function applyQuietly() {
  if (!document.querySelector("dialog[open]")) registration?.waiting?.postMessage("activate");
}

/** The server does not take data of this version any more, so the new one cannot wait. */
export async function updateNow() {
  // The server may answer before the browser has found the worker.
  const found = await registering;
  if (!found) return;
  await found.update().catch(() => {});
  const { installing, waiting } = found;
  waiting?.postMessage("activate");
  installing?.addEventListener("statechange", () => {
    if (installing.state === "installed") installing.postMessage("activate");
  });
}
