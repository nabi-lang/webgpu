// js/webgpu.mjs on its own, without a toolchain: the glue's factory gets
// a stand-in for nabi.mjs's context (a memory, a bump allocator and the
// package's exports) and a recording stand-in for WebGPU. Descriptors
// are written here as wasm32 lays out webgpu.h's structs.
//
//   node --test tests/glue.mjs

import assert from "node:assert/strict";
import { test } from "node:test";
import webgpu from "../js/webgpu.mjs";

class Handles {
  #v = [undefined];
  add(x) {
    this.#v.push(x);
    return this.#v.length - 1;
  }
  get(h) {
    if (!(h > 0 && h < this.#v.length) || this.#v[h] === undefined) throw new TypeError(`${h} is not a live handle`);
    return this.#v[h];
  }
  drop(h) {
    const x = this.get(h);
    this.#v[h] = undefined;
    return x;
  }
}

// A context as nabi.mjs gives a factory, over a fresh memory.
function context(options) {
  const memory = new WebAssembly.Memory({ initial: 1 });
  let top = 1024;
  const freed = [];
  const calls = [];
  const ctx = {
    memory,
    options,
    view: () => new DataView(memory.buffer),
    bytes: (p, n) => new Uint8Array(memory.buffer, p, n),
    string: (p, n) => new TextDecoder().decode(new Uint8Array(memory.buffer, p, n)),
    handles: () => new Handles(),
    exports: {
      nabi_webgpu_alloc(n) {
        const p = top;
        top += (n + 7) & -8;
        return p;
      },
      nabi_webgpu_free: (p, n) => freed.push([p, n]),
      nabi_webgpu_adapter: (...a) => calls.push(["adapter", ...a, ctx.string(a[3], a[4])]),
      nabi_webgpu_device: (...a) => calls.push(["device", ...a]),
      nabi_webgpu_frame: (ud) => (calls.push(["frame", ud]), calls.filter((c) => c[0] === "frame").length < 3 ? 1 : 0),
    },
  };
  // Scratch for descriptors, below the allocator's memory.
  let at = 64;
  const w = {
    at: () => at,
    u32(x) {
      ctx.view().setUint32(at, x, true);
      at += 4;
    },
    u64(x) {
      at = (at + 7) & -8;
      ctx.view().setBigUint64(at, BigInt(x), true);
      at += 8;
    },
    f64(x) {
      at = (at + 7) & -8;
      ctx.view().setFloat64(at, x, true);
      at += 8;
    },
    align8: () => (at = (at + 7) & -8),
    text(s) {
      const b = new TextEncoder().encode(s);
      const p = 800 + (w.textAt ?? 0);
      ctx.bytes(p, b.length).set(b);
      w.textAt = (w.textAt ?? 0) + b.length + 1;
      return [p, b.length];
    },
  };
  return { ctx, w, freed, calls };
}

function fakeGpu(log) {
  const rec = (name, f) => (...a) => (log.push([name, ...a]), f?.(...a));
  const device = {
    queue: { submit: rec("submit"), writeBuffer: rec("writeBuffer") },
    lost: new Promise(() => {}),
    addEventListener: rec("addEventListener"),
    createBuffer: rec("createBuffer", (d) => d),
    createShaderModule: rec("createShaderModule", (d) => d),
    createCommandEncoder: rec("createCommandEncoder", () => ({
      beginRenderPass: rec("beginRenderPass", () => ({ end: rec("end"), draw: rec("draw") })),
      finish: rec("finish", () => "commands"),
    })),
  };
  const adapter = { info: { vendor: "v", architecture: "a" }, requestDevice: rec("requestDevice", async () => device) };
  return {
    requestAdapter: rec("requestAdapter", async () => adapter),
    getPreferredCanvasFormat: () => "rgba8unorm",
  };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

test("an adapter and a device come back through the exports", async () => {
  const log = [];
  const { ctx, w, calls } = context({ gpu: fakeGpu(log) });
  const g = webgpu(ctx);
  const instance = g.wgpuCreateInstance(0);
  // WGPURequestAdapterOptions: next, featureLevel, powerPreference (2), fallback, backend, surface.
  const opts = w.at();
  [0, 2, 2, 0, 0, 0].forEach(w.u32);
  // WGPURequestAdapterCallbackInfo: next, mode, callback, userdata1, userdata2.
  const info = w.at();
  [0, 2, 99, 1234, 0].forEach(w.u32);
  assert.equal(typeof g.wgpuInstanceRequestAdapter(instance, opts, info), "bigint");
  await tick();
  assert.deepEqual(log[0], ["requestAdapter", { powerPreference: "high-performance", forceFallbackAdapter: false }]);
  const [[, ud, status, adapter]] = calls;
  assert.deepEqual([ud, status], [1234, 1]);

  // WGPUDeviceDescriptor: next, label, features, limits, queue {next, label}, then callbacks.
  const label = w.text("dev");
  const desc = w.at();
  [0, ...label, 0, 0, 0, 0, 0, 0xffffffff].forEach(w.u32);
  const dinfo = w.at();
  [0, 2, 0, 77, 0].forEach(w.u32);
  g.wgpuAdapterRequestDevice(adapter, desc, dinfo);
  await tick();
  assert.deepEqual(log.at(-2), ["requestDevice", { label: "dev", defaultQueue: {} }]);
  const [, dud, dstatus, device] = calls[1];
  assert.deepEqual([dud, dstatus], [77, 1]);
  assert.ok(device > 0);
});

test("no WebGPU is an unavailable adapter, with a message", async () => {
  const { ctx, w, calls } = context({});
  const g = webgpu(ctx);
  const opts = w.at();
  [0, 2, 0, 0, 0, 0].forEach(w.u32);
  const info = w.at();
  [0, 2, 0, 5, 0].forEach(w.u32);
  g.wgpuInstanceRequestAdapter(g.wgpuCreateInstance(0), opts, info);
  await tick();
  assert.equal(calls[0][2], 3);
  assert.match(calls[0].at(-1), /no WebGPU/);
});

test("descriptors decode: buffers, WGSL chains, render passes", async () => {
  const log = [];
  const { ctx, w, calls } = context({ gpu: fakeGpu(log) });
  const g = webgpu(ctx);
  const opts = w.at();
  [0, 2, 0, 0, 0, 0].forEach(w.u32);
  const info = w.at();
  [0, 2, 0, 1, 0].forEach(w.u32);
  g.wgpuInstanceRequestAdapter(g.wgpuCreateInstance(0), opts, info);
  await tick();
  const desc = w.at();
  [0, 0, 0xffffffff, 0, 0, 0, 0, 0, 0xffffffff].forEach(w.u32);
  g.wgpuAdapterRequestDevice(calls[0][3], desc, info);
  await tick();
  const device = calls[1][3];

  // WGPUBufferDescriptor: next, label, (pad) usage u64, size u64, mappedAtCreation.
  const label = w.text("u");
  w.align8();
  const b = w.at();
  [0, ...label].forEach(w.u32);
  w.u64(0x48);
  w.u64(32);
  w.u32(0);
  g.wgpuDeviceCreateBuffer(device, b);
  assert.deepEqual(log.at(-1), ["createBuffer", { label: "u", usage: 0x48, size: 32, mappedAtCreation: false }]);

  // WGPUShaderSourceWGSL chained to a WGPUShaderModuleDescriptor; the
  // code's length is WGPU_STRLEN, so it ends at a NUL.
  const [code] = w.text("@vertex fn vs() {}");
  const wgsl = w.at();
  [0, 2, code, 0xffffffff].forEach(w.u32);
  const sm = w.at();
  [wgsl, 0, 0xffffffff].forEach(w.u32);
  g.wgpuDeviceCreateShaderModule(device, sm);
  assert.deepEqual(log.at(-1), ["createShaderModule", { code: "@vertex fn vs() {}" }]);

  // A render pass clearing one attachment; any live handle serves as
  // its view here (the buffer's).
  const buffer = g.wgpuDeviceCreateBuffer(device, b);
  const enc = g.wgpuDeviceCreateCommandEncoder(device, 0);
  w.align8();
  const color = w.at();
  [0, buffer, 0xffffffff, 0, 2, 1].forEach(w.u32);
  [0.1, 0.2, 0.3, 1].forEach(w.f64);
  const rp = w.at();
  [0, 0, 0xffffffff, 1, color, 0, 0, 0].forEach(w.u32);
  const pass = g.wgpuCommandEncoderBeginRenderPass(enc, rp);
  const [, d] = log.at(-1);
  assert.deepEqual(d.colorAttachments, [
    { view: { label: "u", usage: 0x48, size: 32, mappedAtCreation: false }, resolveTarget: undefined, loadOp: "clear", storeOp: "store", clearValue: { r: 0.1, g: 0.2, b: 0.3, a: 1 } },
  ]);
  g.wgpuRenderPassEncoderDraw(pass, 3, 1, 0, 0);
  g.wgpuRenderPassEncoderEnd(pass);
  g.wgpuRenderPassEncoderRelease(pass);
  assert.deepEqual(log.slice(-2), [["draw", 3, 1, 0, 0], ["end"]]);
  // A released handle is gone.
  assert.throws(() => g.wgpuRenderPassEncoderEnd(pass), TypeError);
  const commands = g.wgpuCommandEncoderFinish(enc, 0);
  const list = w.at();
  w.u32(commands);
  g.wgpuQueueSubmit(g.wgpuDeviceGetQueue(device), 1, list);
  assert.deepEqual(log.at(-1), ["submit", ["commands"]]);
});

test("surface capabilities are the program's memory until freed", () => {
  const { ctx, w, freed } = context({ gpu: fakeGpu([]) });
  const g = webgpu(ctx);
  w.align8();
  const caps = w.at();
  for (let i = 0; i < 10; i++) w.u32(0);
  assert.equal(g.wgpuSurfaceGetCapabilities(0, 0, caps), 1);
  const v = ctx.view();
  const [count, formats] = [v.getUint32(caps + 16, true), v.getUint32(caps + 20, true)];
  assert.equal(count, 3);
  // rgba8unorm (preferred here), bgra8unorm, rgba16float.
  assert.deepEqual([0, 1, 2].map((i) => v.getUint32(formats + i * 4, true)), [0x16, 0x1b, 0x28]);
  g.wgpuSurfaceCapabilitiesFreeMembers(caps);
  assert.deepEqual(freed[0], [formats, 12]);
  assert.equal(freed.length, 3);
});

test("animate runs frames until the program says stop", () => {
  const frames = [];
  const { ctx, calls } = context({ requestAnimationFrame: (f) => frames.push(f) });
  const g = webgpu(ctx);
  g.nabi_animate(42);
  while (frames.length > 0) frames.shift()(0);
  assert.deepEqual(calls.filter((c) => c[0] === "frame"), [["frame", 42], ["frame", 42], ["frame", 42]]);
});

test("a function the backend lacks fails when called, not when linked", () => {
  const g = webgpu(context({}).ctx);
  assert.equal(typeof g.wgpuDeviceCreateComputePipeline, "function");
  assert.equal(g.then, undefined, "not a thenable: load awaits the factory");
  assert.throws(() => g.wgpuDeviceCreateComputePipeline(), /not in the browser backend yet/);
});
