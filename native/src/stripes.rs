//! A moving picture on wgpu, to see that it lives under the page.
use std::sync::Arc;
use wgpu::*;
use winit::window::Window;

pub struct Stripes { surface: Surface<'static>, device: Device, queue: Queue, pipe: RenderPipeline, group: BindGroup, time: Buffer, how: SurfaceConfiguration }

const SHADER: &str = "
@group(0) @binding(0) var<uniform> t: vec4f;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i & 1u) * 4. - 1., f32(i >> 1u) * 4. - 1., 0., 1.); }
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f { let k = step(.5, fract((p.x + p.y) / 160. + t.x)); return vec4f(mix(vec3f(.1, .3, .6), vec3f(.9, .7, .1), k), 1.); }";

impl Stripes {
    pub fn new(window: Arc<Window>) -> Stripes {
        let size = window.inner_size();
        let instance = Instance::default();
        let surface = instance.create_surface(window).unwrap();
        let adapter = pollster::block_on(instance.request_adapter(&RequestAdapterOptions { compatible_surface: Some(&surface), power_preference: PowerPreference::HighPerformance, ..Default::default() })).unwrap();
        println!("card: {:?}", adapter.get_info());
        let (device, queue) = pollster::block_on(adapter.request_device(&Default::default())).unwrap();
        let mut how = surface.get_default_config(&adapter, size.width, size.height).unwrap();
        how.present_mode = PresentMode::AutoNoVsync;
        surface.configure(&device, &how);
        let module = device.create_shader_module(ShaderModuleDescriptor { label: None, source: ShaderSource::Wgsl(SHADER.into()) });
        let pipe = device.create_render_pipeline(&RenderPipelineDescriptor {
            label: None, layout: None,
            vertex: VertexState { module: &module, entry_point: None, compilation_options: Default::default(), buffers: &[] },
            fragment: Some(FragmentState { module: &module, entry_point: None, compilation_options: Default::default(), targets: &[Some(how.format.into())] }),
            primitive: Default::default(), depth_stencil: None, multisample: Default::default(), multiview_mask: None, cache: None,
        });
        let time = device.create_buffer(&BufferDescriptor { label: None, size: 16, usage: BufferUsages::UNIFORM | BufferUsages::COPY_DST, mapped_at_creation: false });
        let group = device.create_bind_group(&BindGroupDescriptor { label: None, layout: &pipe.get_bind_group_layout(0), entries: &[BindGroupEntry { binding: 0, resource: time.as_entire_binding() }] });
        Stripes { surface, device, queue, pipe, group, time, how }
    }
    pub fn resize(&mut self, w: u32, h: u32) {
        (self.how.width, self.how.height) = (w.max(1), h.max(1));
        self.surface.configure(&self.device, &self.how);
    }
    pub fn draw(&self, t: f32) {
        let (CurrentSurfaceTexture::Success(to) | CurrentSurfaceTexture::Suboptimal(to)) = self.surface.get_current_texture() else { return };
        self.queue.write_buffer(&self.time, 0, bytemuck::cast_slice(&[t, 0., 0., 0.]));
        let mut e = self.device.create_command_encoder(&Default::default());
        {
            let view = to.texture.create_view(&Default::default());
            let mut p = e.begin_render_pass(&RenderPassDescriptor { color_attachments: &[Some(RenderPassColorAttachment { view: &view, depth_slice: None, resolve_target: None, ops: Default::default() })], ..Default::default() });
            p.set_pipeline(&self.pipe);
            p.set_bind_group(0, &self.group, &[]);
            p.draw(0..3, 0..1);
        }
        self.queue.submit([e.finish()]);
        self.queue.present(to);
    }
}
