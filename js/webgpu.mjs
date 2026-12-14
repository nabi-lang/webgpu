// The browser backend of the webgpu package: webgpu.h's functions, as
// the safe layer calls them, over the page's WebGPU (navigator.gpu).
// `nabi build --target wasm32-unknown-unknown` copies it beside the
// program as the glue of import module "webgpu" (nabi.mjs's `glue`).
//
// The program's handles are indices into one table (0 is none), its
// descriptors pointers to webgpu.h's structs as wasm32 lays them out,
// little-endian. What settles later (an adapter, a device, an animation
// frame) comes back through the package's exports, `nabi_webgpu_*`.
// Callback function pointers in the descriptors are never called: JS
// cannot reach the program's function table.
//
// load options it reads:
//   canvas                 the canvas of `SurfaceSource::Canvas { selector: "" }`
//   gpu                    a GPU to use instead of navigator.gpu
//   requestAnimationFrame  a frame scheduler instead of the page's

// C layouts on wasm32. A field type is a scalar name or a struct.
const SCALARS = {
  u32: [4, 4], i32: [4, 4], f32: [4, 4], ptr: [4, 4], usize: [4, 4],
  u64: [8, 8], f64: [8, 8], sv: [8, 4],
};

function struct(...fields) {
  const s = { fields: {}, size: 0, align: 1 };
  for (const [name, type] of fields) {
    const [size, align] = typeof type === "string" ? SCALARS[type] : [type.size, type.align];
    s.size = (s.size + align - 1) & -align;
    s.fields[name] = [s.size, type];
    s.size += size;
    s.align = Math.max(s.align, align);
  }
  s.size = (s.size + s.align - 1) & -s.align;
  return s;
}

const NEXT = ["nextInChain", "ptr"];
const LABEL = ["label", "sv"];

const Chained = struct(["next", "ptr"], ["sType", "u32"]);
const StringView = struct(["data", "ptr"], ["length", "usize"]);
const RequestAdapterOptions = struct(
  NEXT, ["featureLevel", "u32"], ["powerPreference", "u32"], ["forceFallbackAdapter", "u32"],
  ["backendType", "u32"], ["compatibleSurface", "ptr"],
);
const CallbackInfo = struct(NEXT, ["mode", "u32"], ["callback", "ptr"], ["userdata1", "ptr"], ["userdata2", "ptr"]);
const AdapterInfo = struct(
  NEXT, ["vendor", "sv"], ["architecture", "sv"], ["device", "sv"], ["description", "sv"],
  ["backendType", "u32"], ["adapterType", "u32"], ["vendorID", "u32"], ["deviceID", "u32"],
  ["subgroupMinSize", "u32"], ["subgroupMaxSize", "u32"],
);
const QueueDescriptor = struct(NEXT, LABEL);
const DeviceDescriptor = struct(
  NEXT, LABEL, ["requiredFeatureCount", "usize"], ["requiredFeatures", "ptr"], ["requiredLimits", "ptr"],
  ["defaultQueue", QueueDescriptor],
);
const BufferDescriptor = struct(NEXT, LABEL, ["usage", "u64"], ["size", "u64"], ["mappedAtCreation", "u32"]);
const Labelled = struct(NEXT, LABEL);
const ShaderSourceWGSL = struct(["chain", Chained], ["code", "sv"]);
const BindGroupDescriptor = struct(NEXT, LABEL, ["layout", "ptr"], ["entryCount", "usize"], ["entries", "ptr"]);
const BindGroupEntry = struct(
  NEXT, ["binding", "u32"], ["buffer", "ptr"], ["offset", "u64"], ["size", "u64"],
  ["sampler", "ptr"], ["textureView", "ptr"],
);
const CanvasSelector = struct(["chain", Chained], ["selector", "sv"]);
const SurfaceCapabilities = struct(
  NEXT, ["usages", "u64"], ["formatCount", "usize"], ["formats", "ptr"],
  ["presentModeCount", "usize"], ["presentModes", "ptr"], ["alphaModeCount", "usize"], ["alphaModes", "ptr"],
);
const SurfaceConfiguration = struct(
  NEXT, ["device", "ptr"], ["format", "u32"], ["usage", "u64"], ["width", "u32"], ["height", "u32"],
  ["viewFormatCount", "usize"], ["viewFormats", "ptr"], ["alphaMode", "u32"], ["presentMode", "u32"],
);
const SurfaceTexture = struct(NEXT, ["texture", "ptr"], ["status", "u32"]);
const TextureViewDescriptor = struct(
  NEXT, LABEL, ["format", "u32"], ["dimension", "u32"], ["baseMipLevel", "u32"], ["mipLevelCount", "u32"],
  ["baseArrayLayer", "u32"], ["arrayLayerCount", "u32"], ["aspect", "u32"], ["usage", "u64"],
);
const Color = struct(["r", "f64"], ["g", "f64"], ["b", "f64"], ["a", "f64"]);
const RenderPassDescriptor = struct(
  NEXT, LABEL, ["colorAttachmentCount", "usize"], ["colorAttachments", "ptr"],
  ["depthStencilAttachment", "ptr"], ["occlusionQuerySet", "ptr"], ["timestampWrites", "ptr"],
);
const ColorAttachment = struct(
  NEXT, ["view", "ptr"], ["depthSlice", "u32"], ["resolveTarget", "ptr"], ["loadOp", "u32"],
  ["storeOp", "u32"], ["clearValue", Color],
);
const DepthStencilAttachment = struct(
  NEXT, ["view", "ptr"], ["depthLoadOp", "u32"], ["depthStoreOp", "u32"], ["depthClearValue", "f32"],
  ["depthReadOnly", "u32"], ["stencilLoadOp", "u32"], ["stencilStoreOp", "u32"],
  ["stencilClearValue", "u32"], ["stencilReadOnly", "u32"],
);
const ConstantEntry = struct(NEXT, ["key", "sv"], ["value", "f64"]);
const VertexAttribute = struct(NEXT, ["format", "u32"], ["offset", "u64"], ["shaderLocation", "u32"]);
const VertexBufferLayout = struct(
  NEXT, ["stepMode", "u32"], ["arrayStride", "u64"], ["attributeCount", "usize"], ["attributes", "ptr"],
);
const VertexState = struct(
  NEXT, ["module", "ptr"], ["entryPoint", "sv"], ["constantCount", "usize"], ["constants", "ptr"],
  ["bufferCount", "usize"], ["buffers", "ptr"],
);
const PrimitiveState = struct(
  NEXT, ["topology", "u32"], ["stripIndexFormat", "u32"], ["frontFace", "u32"], ["cullMode", "u32"],
  ["unclippedDepth", "u32"],
);
const StencilFaceState = struct(["compare", "u32"], ["failOp", "u32"], ["depthFailOp", "u32"], ["passOp", "u32"]);
const DepthStencilState = struct(
  NEXT, ["format", "u32"], ["depthWriteEnabled", "u32"], ["depthCompare", "u32"],
  ["stencilFront", StencilFaceState], ["stencilBack", StencilFaceState], ["stencilReadMask", "u32"],
  ["stencilWriteMask", "u32"], ["depthBias", "i32"], ["depthBiasSlopeScale", "f32"], ["depthBiasClamp", "f32"],
);
const MultisampleState = struct(NEXT, ["count", "u32"], ["mask", "u32"], ["alphaToCoverageEnabled", "u32"]);
const BlendComponent = struct(["operation", "u32"], ["srcFactor", "u32"], ["dstFactor", "u32"]);
const BlendState = struct(["color", BlendComponent], ["alpha", BlendComponent]);
const ColorTargetState = struct(NEXT, ["format", "u32"], ["blend", "ptr"], ["writeMask", "u64"]);
const FragmentState = struct(
  NEXT, ["module", "ptr"], ["entryPoint", "sv"], ["constantCount", "usize"], ["constants", "ptr"],
  ["targetCount", "usize"], ["targets", "ptr"],
);
const RenderPipelineDescriptor = struct(
  NEXT, LABEL, ["layout", "ptr"], ["vertex", VertexState], ["primitive", PrimitiveState],
  ["depthStencil", "ptr"], ["multisample", MultisampleState], ["fragment", "ptr"],
);

// webgpu.h's enums by value, as WebGPU's strings; 0 (and unknown
// values) is `undefined`, WebGPU's default.
const enumOf = (...names) => (v) => (v > 0 ? names[v - 1] : undefined);

const TEXTURE_FORMATS = [
  ..."r8unorm r8snorm r8uint r8sint r16unorm r16snorm r16uint r16sint r16float rg8unorm rg8snorm rg8uint rg8sint".split(" "),
  ..."r32float r32uint r32sint rg16unorm rg16snorm rg16uint rg16sint rg16float rgba8unorm rgba8unorm-srgb".split(" "),
  ..."rgba8snorm rgba8uint rgba8sint bgra8unorm bgra8unorm-srgb rgb10a2uint rgb10a2unorm rg11b10ufloat".split(" "),
  ..."rgb9e5ufloat rg32float rg32uint rg32sint rgba16unorm rgba16snorm rgba16uint rgba16sint rgba16float".split(" "),
  ..."rgba32float rgba32uint rgba32sint stencil8 depth16unorm depth24plus depth24plus-stencil8 depth32float".split(" "),
  "depth32float-stencil8",
  ..."bc1-rgba bc2-rgba bc3-rgba".split(" ").flatMap((f) => [`${f}-unorm`, `${f}-unorm-srgb`]),
  ..."bc4-r-unorm bc4-r-snorm bc5-rg-unorm bc5-rg-snorm bc6h-rgb-ufloat bc6h-rgb-float".split(" "),
  "bc7-rgba-unorm", "bc7-rgba-unorm-srgb",
  ..."etc2-rgb8unorm etc2-rgb8unorm-srgb etc2-rgb8a1unorm etc2-rgb8a1unorm-srgb etc2-rgba8unorm".split(" "),
  ..."etc2-rgba8unorm-srgb eac-r11unorm eac-r11snorm eac-rg11unorm eac-rg11snorm".split(" "),
  ..."4x4 5x4 5x5 6x5 6x6 8x5 8x6 8x8 10x5 10x6 10x8 10x10 12x10 12x12"
    .split(" ")
    .flatMap((b) => [`astc-${b}-unorm`, `astc-${b}-unorm-srgb`]),
];
const textureFormat = enumOf(...TEXTURE_FORMATS);
const textureFormatValue = (s) => TEXTURE_FORMATS.indexOf(s) + 1;

const VERTEX_FORMATS = [
  ..."uint8 sint8 unorm8 snorm8 uint16 sint16 unorm16 snorm16 float16"
    .split(" ")
    .flatMap((f) => [f, `${f}x2`, `${f}x4`]),
  "float32", "float32x2", "float32x3", "float32x4", "uint32", "uint32x2", "uint32x3", "uint32x4",
  "sint32", "sint32x2", "sint32x3", "sint32x4", "unorm10-10-10-2", "unorm8x4-bgra",
];
const vertexFormat = enumOf(...VERTEX_FORMATS);
const topology = enumOf("point-list", "line-list", "line-strip", "triangle-list", "triangle-strip");
const indexFormat = enumOf("uint16", "uint32");
const frontFace = enumOf("ccw", "cw");
const cullMode = enumOf("none", "front", "back");
const stepMode = enumOf("vertex", "instance");
const blendOperation = enumOf("add", "subtract", "reverse-subtract", "min", "max");
const blendFactor = enumOf(
  "zero", "one", "src", "one-minus-src", "src-alpha", "one-minus-src-alpha", "dst", "one-minus-dst",
  "dst-alpha", "one-minus-dst-alpha", "src-alpha-saturated", "constant", "one-minus-constant",
  "src1", "one-minus-src1", "src1-alpha", "one-minus-src1-alpha",
);
const compare = enumOf("never", "less", "equal", "less-equal", "greater", "not-equal", "greater-equal", "always");
const stencilOperation = enumOf(
  "keep", "zero", "replace", "invert", "increment-clamp", "decrement-clamp", "increment-wrap", "decrement-wrap",
);
const loadOp = enumOf("load", "clear");
const storeOp = enumOf("store", "discard");
const viewDimension = enumOf("1d", "2d", "2d-array", "cube", "cube-array", "3d");
const aspect = enumOf("all", "stencil-only", "depth-only");
const powerPreference = enumOf("low-power", "high-performance");

// Status and other values the program reads.
const ADAPTER_SUCCESS = 1, ADAPTER_UNAVAILABLE = 3, ADAPTER_ERROR = 4;
const DEVICE_SUCCESS = 1, DEVICE_ERROR = 3;
const STATUS_SUCCESS = 1, STATUS_ERROR = 2;
const TEXTURE_SUCCESS_OPTIMAL = 1, TEXTURE_ERROR = 6;
const BACKEND_WEBGPU = 2, ADAPTER_TYPE_UNKNOWN = 4;
const PRESENT_FIFO = 1;
const ALPHA_OPAQUE = 1, ALPHA_PREMULTIPLIED = 2;
const STYPE_SHADER_SOURCE_WGSL = 2;
const STYPE_CANVAS_SELECTOR = 0x00040000;
const STRLEN = 0xffffffff; // WGPU_STRLEN on wasm32
const WHOLE_SIZE = 0xffffffffffffffffn;
const TEXTURE_USAGE_RENDER_ATTACHMENT = 0x10n;
const TEXTURE_USAGES = 0x1fn; // copy src/dst, texture binding, storage, render attachment

const ERROR_TYPES = new Map([
  ["GPUValidationError", "Validation"],
  ["GPUOutOfMemoryError", "OutOfMemory"],
  ["GPUInternalError", "Internal"],
]);

export default function webgpu(nabi) {
  const options = nabi.options ?? {};
  const objects = nabi.handles();
  const add = (v) => objects.add(v);
  const get = (h) => objects.get(h);
  const opt = (h) => (h === 0 ? undefined : objects.get(h));
  const release = (h) => {
    if (h !== 0) objects.drop(h);
  };
  let futures = 0n;

  // Readers of linear memory: anew per call, since memory may grow.
  const u32 = (p) => nabi.view().getUint32(p, true);
  const scalar = (v, p, type) => {
    switch (type) {
      case "u32": case "ptr": case "usize": return v.getUint32(p, true);
      case "i32": return v.getInt32(p, true);
      case "f32": return v.getFloat32(p, true);
      case "f64": return v.getFloat64(p, true);
      case "u64": return v.getBigUint64(p, true);
      case "sv": return text(v.getUint32(p, true), v.getUint32(p + 4, true));
    }
    throw new TypeError(`webgpu.mjs: no scalar type ${type}`);
  };
  // The struct `s` at `p` as an object; 0 is `undefined`.
  const read = (s, p) => {
    if (p === 0) return undefined;
    const v = nabi.view();
    const out = {};
    for (const [name, [off, type]] of Object.entries(s.fields)) {
      out[name] = typeof type === "string" ? scalar(v, p + off, type) : read(type, p + off);
    }
    return out;
  };
  // `n` structs `s` from `p`.
  const array = (s, p, n) => Array.from({ length: n }, (_, i) => read(s, p + i * s.size));
  // A WGPUStringView's text; `undefined` for the null view.
  const text = (data, length) => {
    if (data === 0) return undefined;
    if (length === STRLEN) {
      const b = nabi.bytes(data, nabi.memory.buffer.byteLength - data);
      length = b.indexOf(0);
    }
    return nabi.string(data, length);
  };
  const label = (d) => (d?.label ? { label: d.label } : {});
  // A chained struct of `sType` in the chain from `p`, or 0.
  const chained = (p, sType) => {
    for (; p !== 0; p = u32(p)) {
      if (u32(p + 4) === sType) return p;
    }
    return 0;
  };
  const size = (n) => (n === WHOLE_SIZE ? undefined : Number(n));

  // Memory the program owns: bytes the glue hands it, freed by it (or
  // by the glue once the program has copied them).
  const alloc = (n) => nabi.exports.nabi_webgpu_alloc(n);
  const free = (p, n) => {
    if (p !== 0) nabi.exports.nabi_webgpu_free(p, n);
  };
  const enc = new TextEncoder();
  const writeText = (s) => {
    const b = enc.encode(s ?? "");
    const p = b.length > 0 ? alloc(b.length) : 0;
    if (p !== 0) nabi.bytes(p, b.length).set(b);
    return [p, b.length];
  };
  const writeU32s = (xs) => {
    const p = xs.length > 0 ? alloc(xs.length * 4) : 0;
    const v = nabi.view();
    xs.forEach((x, i) => v.setUint32(p + i * 4, x, true));
    return p;
  };
  const putView = (v, p, [data, length]) => {
    v.setUint32(p, data, true);
    v.setUint32(p + 4, length, true);
  };
  const freeView = (p) => free(u32(p), u32(p + 4));

  // Hand an async result to the program: `exp` gets the request's
  // userdata, the status, the handle and the message.
  const settle = (exp, ud, status, handle, message) => {
    const [p, n] = message ? writeText(message) : [0, 0];
    try {
      nabi.exports[exp](ud, status, handle, p, n);
    } finally {
      free(p, n);
    }
  };
  const failure = (e) => (e instanceof Error ? `${e.name}: ${e.message}` : String(e));

  const gpu = () => options.gpu ?? globalThis.navigator?.gpu;
  const frame = () =>
    options.requestAnimationFrame ??
    globalThis.requestAnimationFrame?.bind(globalThis) ??
    ((f) => setTimeout(() => f(performance.now()), 16));
  const canvas = (selector) =>
    selector ? globalThis.document?.querySelector(selector) : options.canvas;

  const shaderStage = (s) => ({
    module: get(s.module),
    ...(s.entryPoint ? { entryPoint: s.entryPoint } : {}),
    ...(s.constantCount > 0
      ? { constants: Object.fromEntries(array(ConstantEntry, s.constants, s.constantCount).map((c) => [c.key, c.value])) }
      : {}),
  });
  const blendComponent = (c) => ({
    operation: blendOperation(c.operation),
    srcFactor: blendFactor(c.srcFactor),
    dstFactor: blendFactor(c.dstFactor),
  });
  const stencilFace = (f) => ({
    compare: compare(f.compare),
    failOp: stencilOperation(f.failOp),
    depthFailOp: stencilOperation(f.depthFailOp),
    passOp: stencilOperation(f.passOp),
  });

  const fns = {
    // Instance

    wgpuCreateInstance: () => add({ kind: "instance" }),
    wgpuInstanceRelease: release,
    // Results come from promises, not from here.
    wgpuInstanceProcessEvents() {},

    wgpuInstanceRequestAdapter(_instance, options, info) {
      const o = read(RequestAdapterOptions, options) ?? {};
      const { userdata1 } = read(CallbackInfo, info);
      const done = (status, adapter, message) => settle("nabi_webgpu_adapter", userdata1, status, adapter, message);
      const g = gpu();
      if (!g) {
        queueMicrotask(() => done(ADAPTER_UNAVAILABLE, 0, "this browser has no WebGPU (navigator.gpu)"));
      } else {
        g.requestAdapter({
          powerPreference: powerPreference(o.powerPreference),
          forceFallbackAdapter: o.forceFallbackAdapter !== 0,
          ...(o.featureLevel === 1 ? { featureLevel: "compatibility" } : {}),
        }).then(
          (a) => (a ? done(ADAPTER_SUCCESS, add(a), undefined) : done(ADAPTER_UNAVAILABLE, 0, "no adapter")),
          (e) => done(ADAPTER_ERROR, 0, failure(e)),
        );
      }
      return ++futures;
    },

    // Adapter

    wgpuAdapterGetInfo(adapter, info) {
      const i = get(adapter).info ?? {};
      const strings = [i.vendor, i.architecture, i.device, i.description].map(writeText);
      const v = nabi.view();
      const f = AdapterInfo.fields;
      ["vendor", "architecture", "device", "description"].forEach((k, j) => putView(v, info + f[k][0], strings[j]));
      v.setUint32(info + f.backendType[0], BACKEND_WEBGPU, true);
      v.setUint32(info + f.adapterType[0], ADAPTER_TYPE_UNKNOWN, true);
      v.setUint32(info + f.vendorID[0], 0, true);
      v.setUint32(info + f.deviceID[0], 0, true);
      v.setUint32(info + f.subgroupMinSize[0], i.subgroupMinSize ?? 0, true);
      v.setUint32(info + f.subgroupMaxSize[0], i.subgroupMaxSize ?? 0, true);
      return STATUS_SUCCESS;
    },
    // By value in C: a pointer to the copy on wasm32.
    wgpuAdapterInfoFreeMembers(info) {
      for (const k of ["vendor", "architecture", "device", "description"]) freeView(info + AdapterInfo.fields[k][0]);
    },

    wgpuAdapterRequestDevice(adapter, descriptor, info) {
      const d = read(DeviceDescriptor, descriptor);
      const { userdata1 } = read(CallbackInfo, info);
      const done = (status, device, message) => settle("nabi_webgpu_device", userdata1, status, device, message);
      get(adapter)
        .requestDevice({ ...label(d), defaultQueue: label(d?.defaultQueue) })
        .then(
          (device) => {
            device.lost?.then((l) => {
              if (l.reason !== "destroyed") console.error(`webgpu: device lost: ${l.message}`);
            });
            device.addEventListener?.("uncapturederror", (e) => {
              const kind = ERROR_TYPES.get(e.error?.constructor?.name) ?? "Unknown";
              console.error(`webgpu: uncaptured error ${kind}: ${e.error?.message}`);
            });
            done(DEVICE_SUCCESS, add(device), undefined);
          },
          (e) => done(DEVICE_ERROR, 0, failure(e)),
        );
      return ++futures;
    },
    wgpuAdapterRelease: release,

    // Device and queue

    wgpuDeviceGetQueue: (device) => add(get(device).queue),
    wgpuDeviceRelease: release,
    wgpuDevicePoll: () => 1,

    wgpuDeviceCreateBuffer(device, descriptor) {
      const d = read(BufferDescriptor, descriptor);
      return add(get(device).createBuffer({ ...label(d), usage: Number(d.usage), size: Number(d.size), mappedAtCreation: d.mappedAtCreation !== 0 }));
    },
    wgpuDeviceCreateShaderModule(device, descriptor) {
      const d = read(Labelled, descriptor);
      const wgsl = chained(d.nextInChain, STYPE_SHADER_SOURCE_WGSL);
      if (wgsl === 0) throw new TypeError("webgpu.mjs: a shader module takes WGSL in the browser");
      return add(get(device).createShaderModule({ ...label(d), code: read(ShaderSourceWGSL, wgsl).code ?? "" }));
    },
    wgpuDeviceCreateBindGroup(device, descriptor) {
      const d = read(BindGroupDescriptor, descriptor);
      const entries = array(BindGroupEntry, d.entries, d.entryCount).map((e) => ({
        binding: e.binding,
        resource:
          e.buffer !== 0
            ? { buffer: get(e.buffer), offset: Number(e.offset), size: size(e.size) }
            : e.sampler !== 0
              ? get(e.sampler)
              : get(e.textureView),
      }));
      return add(get(device).createBindGroup({ ...label(d), layout: get(d.layout), entries }));
    },
    wgpuDeviceCreateCommandEncoder: (device, descriptor) =>
      add(get(device).createCommandEncoder(label(read(Labelled, descriptor)))),
    wgpuDeviceCreateRenderPipeline(device, descriptor) {
      const d = read(RenderPipelineDescriptor, descriptor);
      const p = d.primitive;
      const ds = read(DepthStencilState, d.depthStencil);
      const fr = read(FragmentState, d.fragment);
      const m = d.multisample;
      return add(
        get(device).createRenderPipeline({
          ...label(d),
          layout: d.layout === 0 ? "auto" : get(d.layout),
          vertex: {
            ...shaderStage(d.vertex),
            buffers: array(VertexBufferLayout, d.vertex.buffers, d.vertex.bufferCount).map((b) => ({
              arrayStride: Number(b.arrayStride),
              stepMode: stepMode(b.stepMode),
              attributes: array(VertexAttribute, b.attributes, b.attributeCount).map((a) => ({
                format: vertexFormat(a.format),
                offset: Number(a.offset),
                shaderLocation: a.shaderLocation,
              })),
            })),
          },
          primitive: {
            topology: topology(p.topology),
            stripIndexFormat: indexFormat(p.stripIndexFormat),
            frontFace: frontFace(p.frontFace),
            cullMode: cullMode(p.cullMode),
            unclippedDepth: p.unclippedDepth !== 0,
          },
          ...(ds
            ? {
                depthStencil: {
                  format: textureFormat(ds.format),
                  ...(ds.depthWriteEnabled < 2 ? { depthWriteEnabled: ds.depthWriteEnabled === 1 } : {}),
                  depthCompare: compare(ds.depthCompare),
                  stencilFront: stencilFace(ds.stencilFront),
                  stencilBack: stencilFace(ds.stencilBack),
                  stencilReadMask: ds.stencilReadMask,
                  stencilWriteMask: ds.stencilWriteMask,
                  depthBias: ds.depthBias,
                  depthBiasSlopeScale: ds.depthBiasSlopeScale,
                  depthBiasClamp: ds.depthBiasClamp,
                },
              }
            : {}),
          multisample: { count: m.count, mask: m.mask, alphaToCoverageEnabled: m.alphaToCoverageEnabled !== 0 },
          ...(fr
            ? {
                fragment: {
                  ...shaderStage(fr),
                  targets: array(ColorTargetState, fr.targets, fr.targetCount).map((t) => {
                    const b = read(BlendState, t.blend);
                    return {
                      format: textureFormat(t.format),
                      ...(b ? { blend: { color: blendComponent(b.color), alpha: blendComponent(b.alpha) } } : {}),
                      writeMask: Number(t.writeMask),
                    };
                  }),
                },
              }
            : {}),
        }),
      );
    },

    wgpuQueueWriteBuffer(queue, buffer, offset, data, n) {
      get(queue).writeBuffer(get(buffer), Number(offset), nabi.bytes(data, n));
    },
    wgpuQueueSubmit(queue, count, commands) {
      get(queue).submit(Array.from({ length: count }, (_, i) => get(u32(commands + i * 4))));
    },
    wgpuQueueRelease: release,

    // Resources and pipelines

    wgpuBufferRelease: release,
    wgpuShaderModuleRelease: release,
    wgpuBindGroupRelease: release,
    wgpuBindGroupLayoutRelease: release,
    wgpuRenderPipelineRelease: release,
    wgpuRenderPipelineGetBindGroupLayout: (pipeline, index) => add(get(pipeline).getBindGroupLayout(index)),

    // Surfaces

    wgpuInstanceCreateSurface(_instance, descriptor) {
      const d = read(Labelled, descriptor);
      const src = chained(d.nextInChain, STYPE_CANVAS_SELECTOR);
      const c = src === 0 ? undefined : canvas(read(CanvasSelector, src).selector);
      const context = c?.getContext?.("webgpu");
      return context ? add({ canvas: c, context }) : 0;
    },
    wgpuSurfaceGetCapabilities(_surface, _adapter, caps) {
      const preferred = gpu()?.getPreferredCanvasFormat?.() ?? "bgra8unorm";
      const formats = [preferred, ...["bgra8unorm", "rgba8unorm", "rgba16float"].filter((f) => f !== preferred)];
      const f = SurfaceCapabilities.fields;
      const v = nabi.view();
      v.setBigUint64(caps + f.usages[0], TEXTURE_USAGES, true);
      const lists = [
        ["formatCount", "formats", formats.map(textureFormatValue)],
        ["presentModeCount", "presentModes", [PRESENT_FIFO]],
        ["alphaModeCount", "alphaModes", [ALPHA_OPAQUE, ALPHA_PREMULTIPLIED]],
      ];
      for (const [count, at, xs] of lists) {
        const p = writeU32s(xs);
        const w = nabi.view();
        w.setUint32(caps + f[count][0], xs.length, true);
        w.setUint32(caps + f[at][0], p, true);
      }
      return STATUS_SUCCESS;
    },
    wgpuSurfaceCapabilitiesFreeMembers(caps) {
      const c = read(SurfaceCapabilities, caps);
      free(c.formats, c.formatCount * 4);
      free(c.presentModes, c.presentModeCount * 4);
      free(c.alphaModes, c.alphaModeCount * 4);
    },
    wgpuSurfaceConfigure(surface, config) {
      const s = get(surface);
      const c = read(SurfaceConfiguration, config);
      if (c.width > 0 && s.canvas.width !== c.width) s.canvas.width = c.width;
      if (c.height > 0 && s.canvas.height !== c.height) s.canvas.height = c.height;
      s.context.configure({
        device: get(c.device),
        format: textureFormat(c.format),
        usage: Number(c.usage),
        viewFormats: Array.from({ length: c.viewFormatCount }, (_, i) => textureFormat(u32(c.viewFormats + i * 4))),
        alphaMode: c.alphaMode === ALPHA_PREMULTIPLIED ? "premultiplied" : "opaque",
      });
      s.configured = true;
    },
    wgpuSurfaceUnconfigure(surface) {
      const s = get(surface);
      s.context.unconfigure();
      s.configured = false;
    },
    wgpuSurfaceGetCurrentTexture(surface, out) {
      const s = get(surface);
      const f = SurfaceTexture.fields;
      let texture = 0;
      let status = TEXTURE_ERROR;
      if (s.configured) {
        texture = add(s.context.getCurrentTexture());
        status = TEXTURE_SUCCESS_OPTIMAL;
      }
      const v = nabi.view();
      v.setUint32(out + f.texture[0], texture, true);
      v.setUint32(out + f.status[0], status, true);
    },
    // The page shows the texture when the animation frame ends.
    wgpuSurfacePresent: () => STATUS_SUCCESS,
    wgpuSurfaceRelease: release,

    // Textures

    wgpuTextureCreateView(texture, descriptor) {
      const d = read(TextureViewDescriptor, descriptor);
      if (!d) return add(get(texture).createView());
      return add(
        get(texture).createView({
          ...label(d),
          format: textureFormat(d.format),
          dimension: viewDimension(d.dimension),
          aspect: aspect(d.aspect),
          baseMipLevel: d.baseMipLevel,
          ...(d.mipLevelCount !== 0xffffffff ? { mipLevelCount: d.mipLevelCount } : {}),
          baseArrayLayer: d.baseArrayLayer,
          ...(d.arrayLayerCount !== 0xffffffff ? { arrayLayerCount: d.arrayLayerCount } : {}),
          ...(d.usage !== 0n ? { usage: Number(d.usage) } : {}),
        }),
      );
    },
    wgpuTextureRelease: release,
    wgpuTextureViewRelease: release,

    // Commands

    wgpuCommandEncoderBeginRenderPass(encoder, descriptor) {
      const d = read(RenderPassDescriptor, descriptor);
      const ds = read(DepthStencilAttachment, d.depthStencilAttachment);
      return add(
        get(encoder).beginRenderPass({
          ...label(d),
          colorAttachments: array(ColorAttachment, d.colorAttachments, d.colorAttachmentCount).map((a) =>
            a.view === 0
              ? null
              : {
                  view: get(a.view),
                  ...(a.depthSlice !== 0xffffffff ? { depthSlice: a.depthSlice } : {}),
                  resolveTarget: opt(a.resolveTarget),
                  loadOp: loadOp(a.loadOp),
                  storeOp: storeOp(a.storeOp),
                  clearValue: a.clearValue,
                },
          ),
          ...(ds
            ? {
                depthStencilAttachment: {
                  view: get(ds.view),
                  depthLoadOp: loadOp(ds.depthLoadOp),
                  depthStoreOp: storeOp(ds.depthStoreOp),
                  depthClearValue: Number.isNaN(ds.depthClearValue) ? undefined : ds.depthClearValue,
                  depthReadOnly: ds.depthReadOnly !== 0,
                  stencilLoadOp: loadOp(ds.stencilLoadOp),
                  stencilStoreOp: storeOp(ds.stencilStoreOp),
                  stencilClearValue: ds.stencilClearValue,
                  stencilReadOnly: ds.stencilReadOnly !== 0,
                },
              }
            : {}),
          occlusionQuerySet: opt(d.occlusionQuerySet),
        }),
      );
    },
    wgpuCommandEncoderFinish: (encoder, descriptor) => add(get(encoder).finish(label(read(Labelled, descriptor)))),
    wgpuCommandEncoderRelease: release,
    wgpuCommandBufferRelease: release,

    wgpuRenderPassEncoderSetPipeline: (pass, pipeline) => get(pass).setPipeline(get(pipeline)),
    wgpuRenderPassEncoderSetBindGroup(pass, index, group, count, offsets) {
      const dynamic = Array.from({ length: count }, (_, i) => u32(offsets + i * 4));
      get(pass).setBindGroup(index, opt(group) ?? null, dynamic);
    },
    wgpuRenderPassEncoderSetVertexBuffer: (pass, slot, buffer, offset, n) =>
      get(pass).setVertexBuffer(slot, opt(buffer) ?? null, Number(offset), size(n)),
    wgpuRenderPassEncoderSetIndexBuffer: (pass, buffer, format, offset, n) =>
      get(pass).setIndexBuffer(get(buffer), indexFormat(format), Number(offset), size(n)),
    wgpuRenderPassEncoderSetViewport: (pass, x, y, w, h, min, max) => get(pass).setViewport(x, y, w, h, min, max),
    wgpuRenderPassEncoderSetScissorRect: (pass, x, y, w, h) => get(pass).setScissorRect(x, y, w, h),
    wgpuRenderPassEncoderDraw: (pass, vertices, instances, first, firstInstance) =>
      get(pass).draw(vertices, instances, first, firstInstance),
    wgpuRenderPassEncoderDrawIndexed: (pass, indices, instances, first, base, firstInstance) =>
      get(pass).drawIndexed(indices, instances, first, base, firstInstance),
    wgpuRenderPassEncoderEnd: (pass) => get(pass).end(),
    wgpuRenderPassEncoderRelease: release,

    // The package's own (src/web.nabi)

    nabi_animate(ud) {
      const raf = frame();
      const step = () => {
        if (nabi.exports.nabi_webgpu_frame(ud) !== 0) raf(step);
      };
      raf(step);
    },
    nabi_canvas_width: (surface) => get(surface).canvas.width,
    nabi_canvas_height: (surface) => get(surface).canvas.height,
  };

  // webgpu.h functions this backend does not have yet fail when called,
  // not when the module is instantiated.
  return new Proxy(fns, {
    get: (target, name) =>
      typeof name !== "string" || name === "then" || name in target
        ? target[name]
        : () => {
            throw new Error(`webgpu.mjs: ${name} is not in the browser backend yet`);
          },
  });
}
