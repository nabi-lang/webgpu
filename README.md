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

Needs Nabi 0.2.2 or later. The wgpu-native shared library comes with the
package (a native archive per target) and is copied next to your
executable. Targets: aarch64-apple-darwin, x86_64-unknown-linux-gnu,
aarch64-unknown-linux-gnu, x86_64-pc-windows-msvc.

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

`examples/triangle` draws a triangle that keyboard, mouse and gamepad
move and tint, allocates garbage every frame, paces the collector with
`gc::Frame` and prints its pauses once a second.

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
