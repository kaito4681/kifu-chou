// SPDX-License-Identifier: GPL-3.0-or-later
// Web Worker that runs the YaneuraOu WebAssembly engine (GPL-3.0). See docs/analysis.md.
//
// The page talks to the engine only through this worker:
//   page -> worker: { type: "init", wasm: ArrayBuffer, files: { [name]: ArrayBuffer } }, then USI command strings
//   worker -> page: USI output lines (strings), { type: "ready" }, { type: "error", message }
//
// This file is copied next to yaneuraou.js by tools/engine-wasm/compile.sh and served as a static asset.

/* global YaneuraOu */
/* eslint-disable no-undef */

let engine = null;
const pending = [];

function fail(error) {
  self.postMessage({ type: "error", message: String((error && error.message) || error) });
}

async function init({ wasm, files }) {
  importScripts(new URL("yaneuraou.js", self.location.href).href);
  // The glue reads only the Module properties listed in INCOMING_MODULE_JS_API
  // (single-thread.patch). Add a property there before passing a new one here.
  const module = await YaneuraOu({
    wasmBinary: wasm,
    locateFile: (name) => new URL(name, self.location.href).href,
    // Called synchronously for every line, even while a search blocks this worker.
    onUsiLine: (line) => self.postMessage(line),
    printErr: () => {},
    onAbort: (reason) => fail(`engine aborted: ${reason}`),
  });
  module.FS.mkdir("/eval");
  for (const [name, data] of Object.entries(files)) {
    module.FS.writeFile(`/eval/${name}`, new Uint8Array(data));
  }
  engine = module;
  self.postMessage({ type: "ready" });
  for (const command of pending.splice(0)) engine.postMessage(command);
}

self.onmessage = (event) => {
  const data = event.data;
  if (typeof data === "string") {
    if (engine) engine.postMessage(data);
    else pending.push(data);
    return;
  }
  if (data && data.type === "init" && !engine) init(data).catch(fail);
};
