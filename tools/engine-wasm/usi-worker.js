// SPDX-License-Identifier: GPL-3.0-or-later
// Web Worker that runs the YaneuraOu WebAssembly engine (GPL-3.0). See docs/analysis.md.
//
// The page talks to the engine only through this worker:
//   page -> worker: { type: "init", script, wasm: ArrayBuffer, files: { [name]: ArrayBuffer } }, then USI command strings
//     { type: "drop-eval" }: delete the evaluation files from the virtual filesystem after the first
//     "readyok" (the engine has read them; it reads the weights again only when EvalDir or EvalFile
//     changes, and skips a missing eval_options.txt). Saves about one copy of the files per engine.
//     script: URL of the engine glue next to this file (yaneuraou.js, or yaneuraou-threads.js for the
//     threaded build, which needs a cross-origin isolated page)
//   worker -> page: USI output lines (strings), { type: "ready" }, { type: "error", message }
//
// This file is copied next to yaneuraou.js by tools/engine-wasm/finish.mjs and served as a static asset.

/* global YaneuraOu */
/* eslint-disable no-undef */

let engine = null;
const pending = [];

function fail(error) {
  self.postMessage({ type: "error", message: String((error && error.message) || error) });
}

// Only load an engine glue from this directory (yaneuraou.js, yaneuraou-threads.js).
function scriptUrl(script) {
  const url = new URL(script || "yaneuraou.js", self.location.href);
  const dir = new URL("./", self.location.href);
  const name = url.pathname.slice(dir.pathname.length);
  if (
    url.origin !== dir.origin ||
    !url.pathname.startsWith(dir.pathname) ||
    !/^yaneuraou[\w-]*\.js$/.test(name)
  ) {
    throw new Error(`unexpected engine script: ${script}`);
  }
  return url.href;
}

async function init({ script, wasm, files }) {
  const glue = scriptUrl(script);
  importScripts(glue);
  // The glue reads only the Module properties listed in INCOMING_MODULE_JS_API
  // (yaneuraou-wasm.patch). Add a property there before passing a new one here.
  const module = await YaneuraOu({
    wasmBinary: wasm,
    locateFile: (name) => new URL(name, self.location.href).href,
    // Threaded build: its pthread workers load the glue from here (this worker's own script
    // is usi-worker.js). The single-threaded build ignores it.
    mainScriptUrlOrBlob: glue,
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
  if (data && data.type === "drop-eval" && engine) {
    for (const name of engine.FS.readdir("/eval")) {
      if (name !== "." && name !== "..") engine.FS.unlink(`/eval/${name}`);
    }
  }
};
