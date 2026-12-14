// js/webgpu.mjs under node, against a recording stand-in for WebGPU:
// examples/web (built by tools/web.sh into examples/web/dist) runs to
// its first frames, and what reached the stand-in is checked, so the
// descriptors the program laid out are decoded as WebGPU wants them.
//
//   tools/web.sh && node --test tests/web.mjs

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const dist = new URL("../examples/web/dist/", import.meta.url);
const { load } = await import(new URL("nabi.mjs", dist));
const glue = (await import(new URL("web.glue.mjs", dist))).default;
const wasm = readFileSync(new URL("web.wasm", dist));

// A GPU that records every call into `log` and hands out plain objects.
function fakeGpu(log) {
  const rec = (name, value) => (...args) => {
    log.push([name, ...args]);
    return value?.(...args);
  };
  const texture = { createView: rec("createView", () => ({ kind: "view" })) };
  const queue = {
    writeBuffer: (buffer, offset, data) => log.push(["writeBuffer", buffer, offset, new Float32Array(data.slice().buffer)]),
    submit: rec("submit"),
  };
  const pass = { setPipeline: rec("setPipeline"), setBindGroup: rec("setBindGroup"), draw: rec("draw"), end: rec("end") };
  const device = {
    queue,
    lost: new Promise(() => {}),
    addEventListener: rec("addEventListener"),
    createBuffer: rec("createBuffer", (d) => ({ kind: "buffer", ...d })),
    createShaderModule: rec("createShaderModule", (d) => ({ kind: "shader", ...d })),
    createRenderPipeline: rec("createRenderPipeline", () => ({
      kind: "pipeline",
      getBindGroupLayout: rec("getBindGroupLayout", (i) => ({ kind: "layout", index: i })),
    })),
    createBindGroup: rec("createBindGroup", (d) => ({ kind: "group", ...d })),
    createCommandEncoder: rec("createCommandEncoder", () => ({
      beginRenderPass: rec("beginRenderPass", () => pass),
      finish: rec("finish", () => ({ kind: "commands" })),
    })),
  };
  const adapter = {
    info: { vendor: "fake", architecture: "test", device: "", description: "" },
    requestDevice: rec("requestDevice", async () => device),
  };
  const gpu = {
    requestAdapter: rec("requestAdapter", async () => adapter),
    getPreferredCanvasFormat: () => "bgra8unorm",
  };
  const context = {
    configure: rec("configure"),
    getCurrentTexture: rec("getCurrentTexture", () => texture),
  };
  const canvas = { width: 640, height: 480, getContext: rec("getContext", () => context) };
  return { gpu, canvas, device };
}

// Run the example until its frame loop starts; `frame()` runs a frame.
async function start(opts) {
  let out = "";
  const dec = new TextDecoder();
  const frames = [];
  const app = await load(wasm, {
    glue,
    write: (_fd, b) => (out += dec.decode(b)),
    requestAnimationFrame: (f) => frames.push(f),
    ...opts,
  });
  assert.equal(await app.run(), 0);
  // The adapter's and the device's promises.
  for (let i = 0; i < 10 && frames.length === 0; i++) await new Promise((r) => setTimeout(r, 0));
  return { output: () => out, frame: () => frames.shift()(performance.now()), pending: () => frames.length };
}

const calls = (log, name) => log.filter((c) => c[0] === name).map((c) => c.slice(1));

test("the triangle reaches WebGPU as it laid it out", async () => {
  const log = [];
  const { gpu, canvas, device } = fakeGpu(log);
  const app = await start({ gpu, canvas });
  assert.match(app.output(), /adapter fake test \(WebGPU\)/);
  assert.equal(app.pending(), 1, "animate asked for a frame");

  assert.deepEqual(calls(log, "requestAdapter"), [[{ powerPreference: "high-performance", forceFallbackAdapter: false }]]);
  const [[shader]] = calls(log, "createShaderModule");
  assert.equal(shader.label, "triangle");
  assert.match(shader.code, /@vertex fn vs/);

  const [[buffer]] = calls(log, "createBuffer");
  assert.deepEqual(buffer, { label: "uniforms", usage: 0x40 | 0x08, size: 16, mappedAtCreation: false });

  const [[pipeline]] = calls(log, "createRenderPipeline");
  assert.equal(pipeline.label, "triangle");
  assert.equal(pipeline.layout, "auto");
  assert.equal(pipeline.vertex.entryPoint, "vs");
  assert.equal(pipeline.vertex.module.code, shader.code);
  assert.deepEqual(pipeline.vertex.buffers, []);
  assert.equal(pipeline.primitive.topology, "triangle-list");
  assert.equal(pipeline.primitive.cullMode, undefined);
  assert.deepEqual(pipeline.multisample, { count: 1, mask: 0xffffffff, alphaToCoverageEnabled: false });
  assert.equal(pipeline.fragment.entryPoint, "fs");
  assert.deepEqual(pipeline.fragment.targets, [{ format: "bgra8unorm", writeMask: 0xf }]);
  assert.equal(pipeline.depthStencil, undefined);

  const [[group]] = calls(log, "createBindGroup");
  assert.equal(group.layout.index, 0);
  assert.equal(group.entries.length, 1);
  assert.equal(group.entries[0].binding, 0);
  assert.equal(group.entries[0].resource.buffer.label, "uniforms");
  assert.equal(group.entries[0].resource.offset, 0);
  assert.equal(group.entries[0].resource.size, undefined);

  const [[config]] = calls(log, "configure");
  assert.equal(config.device, device);
  assert.equal(config.format, "bgra8unorm");
  assert.equal(config.usage, 0x10);
  assert.equal(config.alphaMode, "opaque");
  assert.deepEqual(config.viewFormats, []);

  log.length = 0;
  app.frame();
  app.frame();
  assert.equal(app.pending(), 1, "each frame asks for the next");
  assert.match(app.output(), /first frame drawn/);
  const [[, offset, uniforms]] = calls(log, "writeBuffer");
  assert.equal(offset, 0);
  assert.equal(uniforms.length, 4);
  assert.equal(uniforms[1], 480 / 640);
  const passes = calls(log, "beginRenderPass");
  assert.equal(passes.length, 2);
  const [color] = passes[0][0].colorAttachments;
  assert.equal(color.view.kind, "view");
  assert.equal(color.loadOp, "clear");
  assert.equal(color.storeOp, "store");
  assert.equal(color.resolveTarget, undefined);
  assert.equal(color.depthSlice, undefined);
  assert.deepEqual(color.clearValue, { r: 0.05, g: 0.06, b: 0.09, a: 1 });
  assert.deepEqual(calls(log, "draw"), [[3, 1, 0, 0], [3, 1, 0, 0]]);
  assert.equal(calls(log, "end").length, 2);
  assert.equal(calls(log, "submit").length, 2);
  assert.equal(calls(log, "submit")[0][0][0].kind, "commands");

  // A resized canvas: the next frame configures the surface again.
  log.length = 0;
  canvas.width = 800;
  canvas.height = 400;
  app.frame();
  assert.deepEqual(
    calls(log, "configure").map(([c]) => c.format),
    ["bgra8unorm"],
  );
  assert.equal(calls(log, "writeBuffer")[0][2][1], 400 / 800);
});

test("without WebGPU the program says so", async () => {
  const { canvas } = fakeGpu([]);
  const app = await start({ gpu: undefined, canvas });
  assert.match(app.output(), /triangle: wgpuInstanceRequestAdapter: .*this browser has no WebGPU/);
  assert.equal(app.pending(), 0);
});

test("a canvas comes from the load options", async () => {
  const app = await load(wasm, { glue, write: () => {}, gpu: fakeGpu([]).gpu });
  // No canvas: create_surface_from throws, so main fails.
  assert.notEqual(await app.run(), 0);
});
