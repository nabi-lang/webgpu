# webgpu

[WebGPU](https://www.w3.org/TR/webgpu/) for Nabi through
[wgpu-native](https://github.com/gfx-rs/wgpu-native): Metal on macOS,
Vulkan (or GL) on Linux, DX12 or Vulkan on Windows. `webgpu::sys` is the
whole of `webgpu.h` and `webgpu::wgpu` what wgpu-native adds in `wgpu.h`;
the safe layer covers what a frame of drawing needs.

## Add it

```sh
nabi add webgpu sdl
```

Needs Nabi 0.2.3 or later. The wgpu-native shared library comes with the
package (a native archive per target) and is copied next to your
executable. Targets: aarch64-apple-darwin, x86_64-unknown-linux-gnu,
aarch64-unknown-linux-gnu, x86_64-pc-windows-msvc, and
wasm32-unknown-unknown in a browser (below).

## Usage

```nabi ignore
let gpu = webgpu::Instance::new();
let surface = try gpu.create_surface(ref window);          // an sdl::Window
let adapter = try gpu.request_adapter(ref surface);
let device = try adapter.request_device();
let queue = device.queue();
let format = surface.preferred_format(ref adapter);
surface.configure(ref device, format, 800, 600, webgpu::PRESENT_FIFO);

let shader = device.create_shader_module("tri", WGSL);
let pipeline = device.create_render_pipeline("tri", ref shader, "vs", "fs", format);

// Each frame:
if let tex: webgpu::SurfaceTexture = try surface.current_texture() {
    let view = tex.view();
    let enc = device.create_command_encoder();
    using pass = enc.begin_render_pass(ref view, webgpu::Color { r: 0.1, g: 0.1, b: 0.2 }) {
        pass.set_pipeline(ref pipeline);
        pass.draw(3, 1, 0, 0);
    }
    let commands = enc.finish();
    queue.submit(commands);
    surface.present();
}
```

- `Instance` makes surfaces (`create_surface` from an `sdl::Window`,
  `create_surface_from` from a raw `SurfaceSource`) and requests adapters.
- `Adapter::request_device` waits for the device. Validation errors no
  error scope catches are printed to stderr.
- `Device` makes buffers (`BUFFER_*` usages), WGSL shader modules, render
  pipelines, bind groups and command encoders; `Queue` writes buffers
  and submits command buffers.
- `Surface::current_texture` gives the frame's texture, or `none` when
  the frame cannot be drawn (configure the surface again).
- A render pass ends when it is released: bind it with `using`.

Every object is released (`wgpu*Release`) when its owner drops it, and
all are `!Send`. Callbacks from wgpu-native run on the thread that
processes events and reach Nabi values through `bare::ffi::Handle`.

`webgpu::animate(frame)` calls `frame` once a frame until it returns
false: in a loop on the desktop, on each animation frame in a browser.

`examples/triangle` draws a triangle that keyboard, mouse and gamepad
move and tint, allocates garbage every frame (`--garbage KiB`) and paces
the collector with `gc::Frame`. On screen it shows the last frame's
`FrameGc`, the last second's pauses and a 120-frame graph of pause time
per frame, in a built-in 5x7 bitmap font drawn as instanced quads from
storage buffers (`BUFFER_STORAGE`); `--seconds S` quits after S seconds
and prints pause and frame time percentiles. Frames are paced to `--fps`
by sleeping in steps that close in on the deadline, then spinning a
fraction of a millisecond. `--vsync` presents in step with the display,
which alone paces them when it runs at `--fps`.

## In a browser

Built for `wasm32-unknown-unknown`, the same safe layer and `sys` run on
the page's WebGPU (`navigator.gpu`): `js/webgpu.mjs` is the package's JS
glue, which `nabi build` copies beside the program, and serves
webgpu.h's functions over it. SDL is not used there; the surface is a
canvas.

```nabi ignore
let gpu = webgpu::Instance::new();
// "": the canvas the page gave nabi.mjs's `load`; else a CSS selector.
let surface = try gpu.create_surface_from(webgpu::SurfaceSource::Canvas { selector: "" });
gpu.request_adapter_then(surface, |a, surface| match a {
    adapter: webgpu::Adapter => adapter.request_device_then(|d| match d {
        device: webgpu::Device => {
            let (w, h) = surface.canvas_size();
            // configure, make the pipeline, ...
            webgpu::animate(|| {
                // draw one frame
                true
            });
        },
        e: webgpu::GpuError => eprintln(f"{e}"),
    }),
    e: webgpu::GpuError => eprintln(f"{e}"),
});
```

```js
import { load } from "./nabi.mjs";
import glue from "./app.glue.mjs";
const app = await load(fetch("app.wasm"), { glue, canvas: document.querySelector("canvas") });
await app.run();
```

- A page cannot wait: `request_adapter` and `request_device` throw
  there. `request_adapter_then`, `request_any_adapter_then` and
  `request_device_then` take what to do next instead; on the desktop
  they call it before they return, so one program serves both.
- `animate` returns at once in a browser and `main` with it; the page
  keeps the program, and what the frame captures, for the frames.
- Uncaptured errors and a lost device go to the console.
- Handles are indices into the glue's table, descriptors webgpu.h's
  structs in linear memory. The glue has what the safe layer uses,
  plus vertex and index buffers, viewports and scissors; another
  webgpu.h function throws when it is called.
- load options the glue reads: `canvas`, `gpu` (instead of
  `navigator.gpu`) and `requestAnimationFrame`.

`examples/web` is the triangle for a page. `tools/web.sh` builds it into
`examples/web/dist` with its `index.html`; serve that directory
(`python3 -m http.server -d examples/web/dist`) and open it in a browser
with WebGPU. `node --test tests/glue.mjs` tests the glue alone, and
`node --test tests/web.mjs` the built example against a stand-in for
WebGPU.

## Regenerating the bindings

`tools/bindgen.sh` writes `src/sys.nabi` and `src/wgpu.nabi` from
`include/webgpu` (`CHECK=1` checks the output is the same for the Linux
targets, and for Windows given `UCRT`). C enums are Nabi enums, except
the ones wgpu.h adds values to (`WGPUSType`, `WGPUTextureFormat`,
`WGPUFeatureName` and a few more), which stay integers. `tools/native.sh` builds wgpu-native from source for this host
and packs the native archive in `native/`, with its licenses and the
crate notices `tools/notices.py` writes. A
`native-wgpu-native-v<version>` tag makes the release workflow
(`.github/workflows/native.yml`) build every target's archive, attach
them to a GitHub release and publish the native package `wgpu-native`
to packages.nabi-lang.org.

## License

Licensed under either of [MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE), at
your option. webgpu.h is under the BSD 3-Clause license and wgpu-native
under MIT or Apache-2.0; see [THIRD-PARTY-NOTICES](THIRD-PARTY-NOTICES).
