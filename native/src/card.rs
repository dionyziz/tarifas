//! Way C: what web/gl.js has written down (`run(ints, floats, over)`), drawn by wgpu. web/shaders.js hands the shaders over, web/wgpu.js everything else.
//! Rows are counted from the bottom as in WebGL, so all pictures lie as three.js expects them, and triangles turn the other way.
use crate::paper;
use std::borrow::Cow;
use std::cell::RefCell;
use std::collections::HashMap;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use v8::{Local, PinScope};
use wgpu::naga;
use wgpu::*;
use winit::window::Window;

struct Sheet { t: Texture, all: TextureView, format: TextureFormat, kind: u32, levels: u32, serial: u32, many: u32 }
struct Buf { b: Buffer, d: Vec<u8>, serial: u32 }
struct Half { module: ShaderModule }
struct Program { v: u32, f: u32, places: Vec<(u32, Kind)>, sizes: (u32, u32) }
#[derive(Clone, Copy, PartialEq)]
struct Kind { dim: TextureViewDimension, shadow: bool, whole: Option<bool> }
struct Slot { at: u32, wide: u32, size: u32, of: u32, unit: bool, stride: u32, each: u32 }
struct Pipe { program: u32, slots: Vec<Slot>, blend: Option<BlendState>, mask: ColorWrites, test: Option<CompareFunction>, writes: bool, cull: u32, front: u32, bias: (f32, f32) }
struct Made { pipe: RenderPipeline, layout: BindGroupLayout, serial: u32 }
#[derive(Clone, PartialEq, Eq, Hash)]
struct Key { pipe: u32, mode: u32, strip: u32, colours: Vec<TextureFormat>, depth: Option<TextureFormat>, many: u32, plain: u64 }
struct Asked { b: Buffer, w: u32, h: u32, row: u32, wide: u32, there: Arc<AtomicBool>, sent: bool }

pub struct Card {
    surface: Surface<'static>, how: SurfaceConfiguration, device: Device, queue: Queue, can: Features, encoder: Option<CommandEncoder>,
    sheets: HashMap<u32, Sheet>, buffers: HashMap<u32, Buf>, samplers: HashMap<u32, (Sampler, Sampler, bool)>, halves: Vec<Half>, programs: Vec<Program>, pipes: HashMap<u32, Pipe>, made: HashMap<Key, Option<Made>>,
    beside: HashMap<u32, Vec<u32>>, padded: HashMap<(u32, u32, u32, u32, u32, bool), Buffer>, groups: HashMap<Vec<u32>, BindGroup>, layouts: HashMap<Vec<(u32, u8, u8)>, (BindGroupLayout, u32)>,
    arena: Buffer, arena_size: u64, cursor: u64, serial: u32, samples: u32, black: [TextureView; 6], none: Sampler, compares: Sampler,
    screen: (Texture, TextureView, TextureView), steps: HashMap<(TextureFormat, u32, u32), RenderPipeline>, module: ShaderModule, smooth: Sampler, asked: HashMap<u32, Asked>, frame: u32,
    pub draws: u32, pub passes: u32, timer: Option<(QuerySet, Buffer, Buffer, Arc<AtomicBool>, bool)>, pub ms: f64,
}
thread_local! { pub static CARD: RefCell<Option<Card>> = const { RefCell::new(None) }; }

const STEPS: &str = "
@group(0) @binding(0) var t: texture_2d<f32>;
@group(0) @binding(1) var s: sampler;
@group(0) @binding(0) var m: texture_depth_multisampled_2d;
struct V { @builtin(position) p: vec4f, @location(0) uv: vec2f }
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { let q = vec2f(f32(i & 1u) * 2., f32(i >> 1u) * 2.); return V(vec4f(q * 2. - 1., 0., 1.), vec2f(q.x, 1. - q.y)); }
@fragment fn half(v: V) -> @location(0) vec4f { return textureSample(t, s, v.uv); }
@fragment fn show(v: V) -> @location(0) vec4f { return vec4f(textureSampleLevel(t, s, vec2f(v.uv.x, 1. - v.uv.y), 0.).rgb, 1.); }
@fragment fn deep(v: V) -> @builtin(frag_depth) f32 { return textureLoad(m, vec2i(v.p.xy), 0); }";

fn format(k: i32) -> Option<(TextureFormat, u32)> {
    use TextureFormat::*;
    Some(match k {
        6408 | 32856 => (Rgba8Unorm, 4), 35907 => (Rgba8UnormSrgb, 4), 34842 => (Rgba16Float, 8), 34836 => (Rgba32Float, 16), 33321 | 6403 => (R8Unorm, 1), 33323 => (Rg8Unorm, 2), 33325 => (R16Float, 2), 33327 => (Rg16Float, 4), 33326 => (R32Float, 4), 33328 => (Rg32Float, 8),
        33334 => (R32Uint, 4), 33330 => (R8Uint, 1), 35898 => (Rg11b10Ufloat, 4), 35901 => (Rgb9e5Ufloat, 4), 6402 | 33189 | 33190 | 36012 | 35056 | 34041 => (Depth32Float, 4),
        _ => return None,
    })
}
fn compare(v: i32) -> CompareFunction { use CompareFunction::*; [Never, Less, Equal, LessEqual, Greater, NotEqual, GreaterEqual, Always][(v - 512).clamp(0, 7) as usize] }
fn factor(v: i32) -> BlendFactor {
    use BlendFactor::*;
    match v { 0 => Zero, 768 => Src, 769 => OneMinusSrc, 770 => SrcAlpha, 771 => OneMinusSrcAlpha, 772 => DstAlpha, 773 => OneMinusDstAlpha, 774 => Dst, 775 => OneMinusDst, 776 => SrcAlphaSaturated, _ => One }
}
fn sum(v: i32) -> BlendOperation { match v { 32778 => BlendOperation::Subtract, 32779 => BlendOperation::ReverseSubtract, 32775 => BlendOperation::Min, 32776 => BlendOperation::Max, _ => BlendOperation::Add } }
fn wide_of(t: u32) -> u32 { match t { 5120 | 5121 => 1, 5122 | 5123 | 5131 => 2, _ => 4 } }
/// None: not for the card as it lies there, so it is put down again as floats.
fn corner(s: &Slot, offset: u32) -> Option<VertexFormat> {
    use VertexFormat::*;
    if s.stride % 4 != 0 || offset % 4 != 0 { return None; }
    Some(match (s.of, s.unit, s.size) {
        (5126, _, 1) => Float32, (5126, _, 2) => Float32x2, (5126, _, 3) => Float32x3, (5126, _, _) => Float32x4,
        (5131, _, 2) => Float16x2, (5131, _, 4) => Float16x4, (5123, true, 2) => Unorm16x2, (5123, true, 4) => Unorm16x4, (5122, true, 2) => Snorm16x2, (5122, true, 4) => Snorm16x4,
        (5121, true, 2) => Unorm8x2, (5121, true, 4) => Unorm8x4, (5120, true, 2) => Snorm8x2, (5120, true, 4) => Snorm8x4,
        _ => return None,
    })
}
fn one(d: &[u8], of: u32, unit: bool) -> f32 {
    let i = |v: f32, m: f32| if unit { (v / m).max(-1.) } else { v };
    match of {
        5120 => i(d[0] as i8 as f32, 127.), 5121 => i(d[0] as f32, 255.), 5122 => i(i16::from_le_bytes([d[0], d[1]]) as f32, 32767.), 5123 => i(u16::from_le_bytes([d[0], d[1]]) as f32, 65535.),
        5131 => { let h = u16::from_le_bytes([d[0], d[1]]); let (e, m, s) = ((h >> 10 & 31) as i32, (h & 1023) as f32, if h >> 15 > 0 { -1. } else { 1. }); s * if e == 0 { m * 2f32.powi(-24) } else { (1. + m / 1024.) * 2f32.powi(e - 15) } }
        5125 => u32::from_le_bytes(d[..4].try_into().unwrap()) as f32, 5124 => i32::from_le_bytes(d[..4].try_into().unwrap()) as f32, _ => f32::from_le_bytes(d[..4].try_into().unwrap()),
    }
}

impl Card {
    pub fn new(window: Arc<Window>, w: u32, h: u32, calm: bool) -> Card {
        let instance = Instance::default();
        let surface = instance.create_surface(window).unwrap();
        let adapter = pollster::block_on(instance.request_adapter(&RequestAdapterOptions { compatible_surface: Some(&surface), power_preference: PowerPreference::HighPerformance, ..Default::default() })).unwrap();
        println!("card: {:?}", adapter.get_info());
        let can = adapter.features() & (Features::FLOAT32_FILTERABLE | Features::FLOAT32_BLENDABLE | Features::TEXTURE_ADAPTER_SPECIFIC_FORMAT_FEATURES | Features::RG11B10UFLOAT_RENDERABLE | Features::TIMESTAMP_QUERY | Features::TIMESTAMP_QUERY_INSIDE_ENCODERS | Features::VERTEX_ATTRIBUTE_64BIT);
        let can = can - Features::VERTEX_ATTRIBUTE_64BIT;
        let (device, queue) = pollster::block_on(adapter.request_device(&DeviceDescriptor { required_features: can, required_limits: adapter.limits(), ..Default::default() })).unwrap();
        device.on_uncaptured_error(Arc::new(|e| { thread_local! { static N: std::cell::Cell<u32> = const { std::cell::Cell::new(0) }; } N.set(N.get() + 1); if N.get() < 25 { println!("[card] {}", e.to_string().chars().take(900).collect::<String>()); } }));
        let mut how = surface.get_default_config(&adapter, w, h).unwrap();
        how.format = how.format.remove_srgb_suffix();
        how.present_mode = if calm { PresentMode::AutoVsync } else { PresentMode::AutoNoVsync };
        surface.configure(&device, &how);
        let module = device.create_shader_module(ShaderModuleDescriptor { label: None, source: ShaderSource::Wgsl(STEPS.into()) });
        let texture = |f, layers, dim, usage: TextureUsages, w, h| device.create_texture(&TextureDescriptor { label: None, size: Extent3d { width: w, height: h, depth_or_array_layers: layers }, mip_level_count: 1, sample_count: 1, dimension: dim, format: f, usage, view_formats: &[], texture_binding_view_dimension: None });
        let view = |t: &Texture, d| t.create_view(&TextureViewDescriptor { dimension: Some(d), ..Default::default() });
        let (use_, d2) = (TextureUsages::TEXTURE_BINDING | TextureUsages::COPY_DST | TextureUsages::RENDER_ATTACHMENT, TextureDimension::D2);
        let (c, z) = (texture(TextureFormat::Rgba8Unorm, 6, d2, use_, 1, 1), texture(TextureFormat::Depth32Float, 6, d2, use_, 1, 1));
        let deep = texture(TextureFormat::Rgba8Unorm, 1, TextureDimension::D3, TextureUsages::TEXTURE_BINDING, 1, 1);
        let flat = |t: &Texture| t.create_view(&TextureViewDescriptor { dimension: Some(TextureViewDimension::D2), array_layer_count: Some(1), ..Default::default() });
        let black = [flat(&c), view(&c, TextureViewDimension::D2Array), view(&c, TextureViewDimension::Cube), view(&deep, TextureViewDimension::D3), flat(&z), view(&z, TextureViewDimension::D2Array)];
        let screen = Self::screen(&device, w, h);
        let smooth = device.create_sampler(&SamplerDescriptor { min_filter: FilterMode::Linear, mag_filter: FilterMode::Linear, ..Default::default() });
        let none = device.create_sampler(&Default::default());
        let compares = device.create_sampler(&SamplerDescriptor { compare: Some(CompareFunction::LessEqual), ..Default::default() });
        let arena_size = 16 << 20;
        let arena = Self::pool(&device, arena_size);
        let timer = can.contains(Features::TIMESTAMP_QUERY | Features::TIMESTAMP_QUERY_INSIDE_ENCODERS).then(|| {
            let b = |usage| device.create_buffer(&BufferDescriptor { label: None, size: 16, usage, mapped_at_creation: false });
            (device.create_query_set(&QuerySetDescriptor { label: None, ty: QueryType::Timestamp, count: 2 }), b(BufferUsages::QUERY_RESOLVE | BufferUsages::COPY_SRC), b(BufferUsages::COPY_DST | BufferUsages::MAP_READ), Arc::new(AtomicBool::new(false)), false)
        });
        Card { surface, how, device, queue, can, encoder: None, sheets: Default::default(), buffers: Default::default(), samplers: Default::default(), halves: vec![], programs: vec![], pipes: Default::default(), made: Default::default(), beside: Default::default(), padded: Default::default(), groups: Default::default(), layouts: Default::default(), arena, arena_size, cursor: 0, serial: 0, samples: 1, black, none, compares, screen, steps: Default::default(), module, smooth, asked: Default::default(), frame: 0, draws: 0, passes: 0, timer, ms: 0. }
    }
    /// What the last picture is put together in, before it is turned round onto the window.
    fn screen(d: &Device, w: u32, h: u32) -> (Texture, TextureView, TextureView) {
        let one = |format, usage| d.create_texture(&TextureDescriptor { label: None, size: Extent3d { width: w, height: h, depth_or_array_layers: 1 }, mip_level_count: 1, sample_count: 1, dimension: TextureDimension::D2, format, usage, view_formats: &[], texture_binding_view_dimension: None });
        let (s, z) = (one(TextureFormat::Rgba8Unorm, TextureUsages::RENDER_ATTACHMENT | TextureUsages::TEXTURE_BINDING | TextureUsages::COPY_SRC), one(TextureFormat::Depth32Float, TextureUsages::RENDER_ATTACHMENT));
        let (a, b) = (s.create_view(&Default::default()), z.create_view(&Default::default()));
        (s, a, b)
    }
    pub fn size(&mut self, w: u32, h: u32) {
        let (w, h) = (w.max(1), h.max(1));
        if (w, h) == (self.how.width, self.how.height) { return; }
        (self.how.width, self.how.height) = (w, h);
        self.surface.configure(&self.device, &self.how);
        self.screen = Self::screen(&self.device, w, h);
    }
    fn pool(d: &Device, size: u64) -> Buffer { d.create_buffer(&BufferDescriptor { label: Some("arena"), size, usage: BufferUsages::UNIFORM | BufferUsages::VERTEX | BufferUsages::COPY_DST, mapped_at_creation: false }) }
    fn next(&mut self) -> u32 { self.serial += 1; self.serial }

    fn compile(&mut self, vert: bool, text: &str) -> Result<(u32, Vec<u32>, Vec<u32>), String> {
        let words = spirv(vert, text)?;
        let options = naga::front::spv::Options { adjust_coordinate_space: false, strict_capabilities: false, ..Default::default() };
        let m = naga::front::spv::parse_u8_slice(bytemuck::cast_slice(&words), &options).map_err(|e| format!("naga: {e:?}"))?;
        let info = naga::valid::Validator::new(naga::valid::ValidationFlags::all(), naga::valid::Capabilities::all()).validate(&m).map_err(|e| format!("naga: {}", e.emit_to_string("").chars().take(1200).collect::<String>()))?;
        let e = info.get_entry_point(0);
        let used = m.global_variables.iter().filter(|(h, _)| !e[*h].is_empty()).filter_map(|(_, g)| g.binding.map(|b| b.binding)).collect();
        let takes = m.entry_points[0].function.arguments.iter().filter_map(|a| if let Some(naga::Binding::Location { location, .. }) = a.binding { Some(location) } else { None }).collect();
        // what three.js has already looked after is not looked after again in each loop
        let module = unsafe { self.device.create_shader_module_trusted(ShaderModuleDescriptor { label: None, source: ShaderSource::Naga(Cow::Owned(m)) }, ShaderRuntimeChecks::unchecked()) };
        self.halves.push(Half { module });
        Ok((self.halves.len() as u32 - 1, used, takes))
    }

    fn texture(&mut self, id: u32, kind: u32, f: i32, w: u32, h: u32, deep: u32, levels: u32) {
        let Some((format, _)) = format(f) else { return println!("[card] no format {f}") };
        let (w, h, solid) = (w.max(1), h.max(1), kind == 32879);
        let most = w.max(h).ilog2() + 1;
        let layers = match kind { 34067 => 6, 35866 | 32879 => deep.max(1), _ => 1 };
        let levels = if format == TextureFormat::Depth32Float || self.samples > 1 || solid { 1 } else if levels == 0 { most } else { levels.min(most) };
        let mut usage = TextureUsages::TEXTURE_BINDING | TextureUsages::COPY_DST | TextureUsages::COPY_SRC;
        if !solid && !matches!(format, TextureFormat::Rgb9e5Ufloat) { usage |= TextureUsages::RENDER_ATTACHMENT; }
        if self.samples > 1 { usage = TextureUsages::TEXTURE_BINDING | TextureUsages::RENDER_ATTACHMENT; }
        let many = if self.samples > 2 { 4 } else if self.samples == 2 && self.can.contains(Features::TEXTURE_ADAPTER_SPECIFIC_FORMAT_FEATURES) { 2 } else if self.samples == 2 { 4 } else { 1 };
        let t = self.device.create_texture(&TextureDescriptor { label: None, size: Extent3d { width: w, height: h, depth_or_array_layers: layers }, mip_level_count: levels, sample_count: many, dimension: if solid { TextureDimension::D3 } else { TextureDimension::D2 }, format, usage, view_formats: &[], texture_binding_view_dimension: None });
        let dim = match kind { 34067 => TextureViewDimension::Cube, 35866 => TextureViewDimension::D2Array, 32879 => TextureViewDimension::D3, _ => TextureViewDimension::D2 };
        let all = t.create_view(&TextureViewDescriptor { dimension: Some(dim), ..Default::default() });
        let serial = self.next();
        self.sheets.insert(id, Sheet { t, all, format, kind, levels, serial, many });
    }
    /// at: level, x, y, layer, across, down, deep.
    fn pixels(&mut self, id: u32, at: &[i32], d: &[u8], flip: bool) {
        let Some(s) = self.sheets.get(&id) else { return };
        let [level, x, y, z, w, h, deep] = std::array::from_fn(|i| at.get(i).copied().unwrap_or(1) as u32);
        if s.many > 1 || level >= s.levels || s.format == TextureFormat::Depth32Float { return; }
        let size = s.format.block_copy_size(None).unwrap();
        let (row, need) = (w * size, (w * size * h * deep) as usize);
        if d.len() < need || need == 0 { if need > 0 { println!("[card] too few dots: {id} {w}x{h}x{deep} {:?} {}", s.format, d.len()); } return; }
        let turned: Vec<u8>;
        let d = if flip && h > 1 { turned = d[..need].chunks_exact((row * h) as usize).flat_map(|l| l.chunks_exact(row as usize).rev().flatten().copied()).collect(); &turned } else { &d[..need] };
        self.queue.write_texture(TexelCopyTextureInfo { texture: &s.t, mip_level: level, origin: Origin3d { x, y, z }, aspect: TextureAspect::All }, d, TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(row), rows_per_image: Some(h) }, Extent3d { width: w, height: h, depth_or_array_layers: deep });
    }
    fn buffer(&mut self, id: u32, d: &[u8], at: i32) {
        let up = |d: &[u8]| { let mut v = d.to_vec(); v.resize(d.len().max(4).next_multiple_of(4), 0); v };
        if at < 0 {
            let d = up(d);
            let b = self.device.create_buffer(&BufferDescriptor { label: None, size: d.len() as u64, usage: BufferUsages::VERTEX | BufferUsages::INDEX | BufferUsages::COPY_DST, mapped_at_creation: true });
            b.get_mapped_range_mut(..).unwrap().copy_from_slice(&d);
            b.unmap();
            let serial = self.next();
            self.buffers.insert(id, Buf { b, d, serial });
        } else if let Some(b) = self.buffers.get_mut(&id) {
            let (at, end) = (at as usize, at as usize + d.len());
            if end > b.d.len() { return; }
            b.d[at..end].copy_from_slice(d);
            let (from, to) = (at & !3, end.next_multiple_of(4).min(b.d.len()));
            self.queue.write_buffer(&b.b, from as u64, &b.d[from..to]);
            self.serial += 1;
            b.serial = self.serial;
        }
    }
    fn sampler(&mut self, id: u32, key: &str) {
        let k: Vec<i32> = key.split(' ').map(|n| n.parse::<f64>().unwrap_or(0.) as i32).collect();
        let edge = |v| match v { 10497 => AddressMode::Repeat, 33648 => AddressMode::MirrorRepeat, _ => AddressMode::ClampToEdge };
        let (min, mag) = (if [9728, 9984, 9986].contains(&k[0]) { FilterMode::Nearest } else { FilterMode::Linear }, if k[1] == 9728 { FilterMode::Nearest } else { FilterMode::Linear });
        let mip = if k[0] >= 9986 { MipmapFilterMode::Linear } else { MipmapFilterMode::Nearest };
        let all = min == FilterMode::Linear && mag == FilterMode::Linear && mip == MipmapFilterMode::Linear;
        let d = SamplerDescriptor { address_mode_u: edge(k[2]), address_mode_v: edge(k[3]), address_mode_w: edge(k[3]), min_filter: min, mag_filter: mag, mipmap_filter: mip, lod_max_clamp: if k[0] < 9984 { 0. } else { 32. }, anisotropy_clamp: if all { k[4].clamp(1, 16) as u16 } else { 1 }, compare: (k[5] > 0).then(|| compare(k[5])), ..Default::default() };
        let plain = SamplerDescriptor { min_filter: FilterMode::Nearest, mag_filter: FilterMode::Nearest, mipmap_filter: MipmapFilterMode::Nearest, anisotropy_clamp: 1, compare: None, ..d.clone() };
        self.samplers.insert(id, (self.device.create_sampler(&d), self.device.create_sampler(&plain), k[5] > 0));
    }
    /// key: see `pipe` in gl.js.
    fn pipe(&mut self, id: u32, key: &str) {
        let k: Vec<&str> = key.split('|').collect();
        let slots = k[1].split(',').filter(|s| !s.is_empty()).map(|s| { let q: Vec<u32> = s.split(':').map(|n| n.parse().unwrap_or(0)).collect(); let g = |i: usize| q.get(i).copied().unwrap_or(0); Slot { at: g(0), wide: g(1), size: g(2), of: g(3), unit: g(4) == 1, stride: g(5), each: g(6) } }).collect();
        let mix: Vec<i32> = k[2].split(',').filter_map(|n| n.parse().ok()).collect();
        let blend = (mix.len() == 6).then(|| BlendState { color: part(mix[0], mix[1], mix[4]), alpha: part(mix[2], mix[3], mix[5]) });
        fn part(a: i32, b: i32, s: i32) -> BlendComponent { let o = sum(s); if matches!(o, BlendOperation::Min | BlendOperation::Max) { BlendComponent { src_factor: BlendFactor::One, dst_factor: BlendFactor::One, operation: o } } else { BlendComponent { src_factor: factor(a), dst_factor: factor(b), operation: o } } }
        let mask = k[3].chars().zip([ColorWrites::RED, ColorWrites::GREEN, ColorWrites::BLUE, ColorWrites::ALPHA]).filter(|(c, _)| *c == '1').fold(ColorWrites::empty(), |a, (_, m)| a | m);
        let test = k[4].parse().unwrap_or(0);
        let bias: Vec<f32> = k[8].split(',').filter_map(|n| n.parse().ok()).collect();
        self.pipes.insert(id, Pipe { program: k[0].parse().unwrap(), slots, blend, mask, test: (test > 0).then(|| compare(test)), writes: k[5] == "1", cull: k[6].parse().unwrap(), front: k[7].parse().unwrap(), bias: if bias.len() == 2 { (bias[0], bias[1]) } else { (0., 0.) } });
    }
    fn encoder(&mut self) -> CommandEncoder {
        self.encoder.take().unwrap_or_else(|| {
            let mut e = self.device.create_command_encoder(&Default::default());
            if let Some((q, _, _, busy, _)) = &self.timer && !busy.load(Relaxed) { e.write_timestamp(q, 0); }
            e
        })
    }
    /// One picture onto another, by one of the small shaders above.
    fn step(&mut self, e: &mut CommandEncoder, how: u32, f: TextureFormat, from: &TextureView, to: &TextureView, many: u32) {
        let pipe = self.steps.entry((f, how, many)).or_insert_with(|| {
            let deep = how == 2;
            let targets = [Some(f.into())];
            self.device.create_render_pipeline(&RenderPipelineDescriptor {
                label: None, layout: None, vertex: VertexState { module: &self.module, entry_point: Some("vs"), compilation_options: Default::default(), buffers: &[] },
                fragment: Some(FragmentState { module: &self.module, entry_point: Some(["half", "show", "deep"][how as usize]), compilation_options: Default::default(), targets: if deep { &[] } else { &targets } }),
                primitive: Default::default(), depth_stencil: deep.then(|| DepthStencilState { format: f, depth_write_enabled: Some(true), depth_compare: Some(CompareFunction::Always), stencil: Default::default(), bias: Default::default() }), multisample: Default::default(), multiview_mask: None, cache: None,
            })
        });
        let mut entries = vec![BindGroupEntry { binding: 0, resource: BindingResource::TextureView(from) }];
        if how < 2 { entries.push(BindGroupEntry { binding: 1, resource: BindingResource::Sampler(&self.smooth) }); }
        let group = self.device.create_bind_group(&BindGroupDescriptor { label: None, layout: &pipe.get_bind_group_layout(0), entries: &entries });
        let ops = Operations { load: LoadOp::Clear(Color::BLACK), store: StoreOp::Store };
        let colour = [Some(RenderPassColorAttachment { view: to, depth_slice: None, resolve_target: None, ops })];
        let mut p = e.begin_render_pass(&RenderPassDescriptor { color_attachments: if how == 2 { &[] } else { &colour }, depth_stencil_attachment: (how == 2).then(|| RenderPassDepthStencilAttachment { view: to, depth_ops: Some(Operations { load: LoadOp::Clear(1.), store: StoreOp::Store }), stencil_ops: None }), ..Default::default() });
        p.set_pipeline(pipe);
        p.set_bind_group(0, &group, &[]);
        p.draw(0..3, 0..1);
    }
    fn mips(&mut self, id: u32) {
        let Some(s) = self.sheets.get(&id) else { return };
        if s.levels < 2 || s.kind == 32879 { return; }
        let (t, f, levels, layers) = (s.t.clone(), s.format, s.levels, s.t.depth_or_array_layers());
        let mut e = self.encoder();
        for layer in 0..layers {
            let view = |l| t.create_view(&TextureViewDescriptor { dimension: Some(TextureViewDimension::D2), base_mip_level: l, mip_level_count: Some(1), base_array_layer: layer, array_layer_count: Some(1), ..Default::default() });
            for l in 1..levels { self.step(&mut e, 0, f, &view(l - 1), &view(l), 1); }
        }
        self.encoder = Some(e);
    }
    fn blit(&mut self, from: u32, to: u32, deep: u32, down: u32) {
        let mut e = self.encoder();
        let flat = TextureViewDescriptor { dimension: Some(TextureViewDimension::D2), mip_level_count: Some(1), array_layer_count: Some(1), ..Default::default() };
        let (a, b) = (self.sheets.get(&from), if to == 0 { None } else { self.sheets.get(&to) });
        if let (Some(a), Some(b)) = (a, b) {
            if a.many > 1 {
                let (va, vb) = (a.t.create_view(&flat), b.t.create_view(&flat));
                e.begin_render_pass(&RenderPassDescriptor { color_attachments: &[Some(RenderPassColorAttachment { view: &va, depth_slice: None, resolve_target: Some(&vb), ops: Operations { load: LoadOp::Load, store: StoreOp::Discard } })], ..Default::default() });
            } else if a.t.size() == b.t.size() { e.copy_texture_to_texture(a.t.as_image_copy(), b.t.as_image_copy(), Extent3d { depth_or_array_layers: 1, ..a.t.size() }); }
        }
        if let (Some(a), Some(b)) = (self.sheets.get(&deep), self.sheets.get(&down)) && a.many > 1 && down > 0 {
            let (va, vb, f) = (a.t.create_view(&flat), b.t.create_view(&flat), b.format);
            self.step(&mut e, 2, f, &va, &vb, 1);
        }
        self.encoder = Some(e);
    }

    fn make(&mut self, key: &Key, kinds: &[(u32, Kind)]) -> Option<Made> {
        let p = &self.pipes[&key.pipe];
        let g = &self.programs[p.program as usize];
        let mark: Vec<(u32, u8, u8)> = kinds.iter().enumerate().map(|(i, (at, k))| (*at, k.dim as u8, (k.shadow as u8) << 1 | (key.plain >> i & 1) as u8)).chain([(u32::MAX, (g.sizes.0 > 0) as u8, (g.sizes.1 > 0) as u8)]).collect();
        let sizes = g.sizes;
        let (layout, serial) = if let Some(l) = self.layouts.get(&mark) { l.clone() } else {
            let uniform = |binding, visibility| BindGroupLayoutEntry { binding, visibility, ty: BindingType::Buffer { ty: BufferBindingType::Uniform, has_dynamic_offset: true, min_binding_size: None }, count: None };
            let mut entries = vec![];
            if sizes.0 > 0 { entries.push(uniform(0, ShaderStages::VERTEX)); }
            if sizes.1 > 0 { entries.push(uniform(1, ShaderStages::FRAGMENT)); }
            for (i, (at, k)) in kinds.iter().enumerate() {
                let plain = key.plain >> i & 1 == 1;
                let sort = match k.whole { Some(true) => TextureSampleType::Sint, Some(false) => TextureSampleType::Uint, None if k.shadow => TextureSampleType::Depth, None => TextureSampleType::Float { filterable: !plain } };
                entries.push(BindGroupLayoutEntry { binding: 2 + at * 2, visibility: ShaderStages::VERTEX_FRAGMENT, ty: BindingType::Texture { sample_type: sort, view_dimension: k.dim, multisampled: false }, count: None });
                entries.push(BindGroupLayoutEntry { binding: 3 + at * 2, visibility: ShaderStages::VERTEX_FRAGMENT, ty: BindingType::Sampler(if k.shadow { SamplerBindingType::Comparison } else if plain || k.whole.is_some() { SamplerBindingType::NonFiltering } else { SamplerBindingType::Filtering }), count: None });
            }
            let l = self.device.create_bind_group_layout(&BindGroupLayoutDescriptor { label: None, entries: &entries });
            let n = self.layouts.len() as u32;
            self.layouts.insert(mark, (l.clone(), n));
            (l, n)
        };
        let all = self.device.create_pipeline_layout(&PipelineLayoutDescriptor { label: None, bind_group_layouts: &[Some(&layout)], immediate_size: 0 });
        let attributes: Vec<[VertexAttribute; 1]> = p.slots.iter().map(|s| [VertexAttribute { offset: 0, shader_location: s.at, format: if s.size == 0 { VertexFormat::Float32x4 } else { corner(s, 0).unwrap_or([VertexFormat::Float32, VertexFormat::Float32x2, VertexFormat::Float32x3, VertexFormat::Float32x4][s.size as usize - 1]) } }]).collect();
        let buffers: Vec<Option<VertexBufferLayout>> = p.slots.iter().zip(&attributes).map(|(s, a)| Some(VertexBufferLayout { array_stride: if s.size == 0 { 0 } else if corner(s, 0).is_some() { s.stride as u64 } else { s.size as u64 * 4 }, step_mode: if s.each > 0 { VertexStepMode::Instance } else { VertexStepMode::Vertex }, attributes: a })).collect();
        let targets: Vec<Option<ColorTargetState>> = key.colours.iter().map(|f| Some(ColorTargetState { format: *f, blend: p.blend, write_mask: p.mask })).collect();
        let topology = match key.mode { 0 => PrimitiveTopology::PointList, 1 => PrimitiveTopology::LineList, 2 | 3 => PrimitiveTopology::LineStrip, 5 => PrimitiveTopology::TriangleStrip, _ => PrimitiveTopology::TriangleList };
        let flat = matches!(topology, PrimitiveTopology::TriangleList | PrimitiveTopology::TriangleStrip);
        let how = PipelineCompilationOptions { zero_initialize_workgroup_memory: false, ..Default::default() };
        let pipe = self.device.create_render_pipeline(&RenderPipelineDescriptor {
            label: None, layout: Some(&all),
            vertex: VertexState { module: &self.halves[g.v as usize].module, entry_point: None, compilation_options: how.clone(), buffers: &buffers },
            fragment: (!targets.is_empty() || true).then(|| FragmentState { module: &self.halves[g.f as usize].module, entry_point: None, compilation_options: how.clone(), targets: &targets }),
            primitive: PrimitiveState { topology, strip_index_format: if key.strip == 2 { Some(IndexFormat::Uint16) } else if key.strip == 4 { Some(IndexFormat::Uint32) } else { None }, front_face: if p.front == 2305 { FrontFace::Cw } else { FrontFace::Ccw }, cull_mode: match p.cull { 1029 => Some(Face::Back), 1028 => Some(Face::Front), _ => None }, ..Default::default() },
            depth_stencil: key.depth.map(|format| DepthStencilState { format, depth_write_enabled: Some(p.writes), depth_compare: Some(p.test.unwrap_or(CompareFunction::Always)), stencil: Default::default(), bias: if flat { DepthBiasState { constant: p.bias.1 as i32, slope_scale: p.bias.0, clamp: 0. } } else { Default::default() } }),
            multisample: MultisampleState { count: key.many, ..Default::default() }, multiview_mask: None, cache: None,
        });
        Some(Made { pipe, layout, serial })
    }
    fn run(&mut self, n: &[i32], floats: &[u8], over: bool) {
        // where this lies in the pool of the picture
        if self.cursor + floats.len() as u64 > self.arena_size { self.arena_size = (self.cursor + floats.len() as u64) * 2; self.arena = Self::pool(&self.device, self.arena_size); self.cursor = 0; self.groups.clear(); }
        let base = self.cursor;
        if !floats.is_empty() { self.queue.write_buffer(&self.arena, base, floats); self.cursor = (base + floats.len() as u64).next_multiple_of(256); }
        let number = |at: i32| f32::from_ne_bytes(floats[at as usize * 4..at as usize * 4 + 4].try_into().unwrap());
        let mut e = self.encoder();
        let mut k = 0;
        let mut view = [0i32; 8];
        while k < n.len() {
            if n[k] == 3 { view.copy_from_slice(&n[k + 1..k + 9]); k += 9; continue; }
            if n[k] != 1 { k += match n[k] { 4 => 3, _ => 0 }; if k < n.len() && n[k] == 2 { k = n[k + 1] as usize; } continue; }
            // a pass: all up to the next one
            let head: [i32; 8] = n[k..k + 8].try_into().unwrap();
            k += 8;
            let from = k;
            while k < n.len() && n[k] != 1 { k = match n[k] { 2 => n[k + 1] as usize, 3 => k + 9, _ => k + 3 }; }
            self.pass(&mut e, &head, &n[from..k], from, &mut view, base, &number);
        }
        self.encoder = Some(e);
        if over { self.end(); }
    }
    #[allow(clippy::too_many_arguments)]
    fn pass(&mut self, e: &mut CommandEncoder, head: &[i32; 8], n: &[i32], from: usize, view: &mut [i32; 8], base: u64, number: &dyn Fn(i32) -> f32) {
        let (colour, level, layer, deep) = (head[2] as u32, head[3] as u32, head[4] as u32, head[5] as u32);
        let own = colour == 0 && deep == 0;
        let one = |s: &Sheet, level, layer| s.t.create_view(&TextureViewDescriptor { dimension: Some(TextureViewDimension::D2), base_mip_level: level, mip_level_count: Some(1), base_array_layer: layer, array_layer_count: Some(1), ..Default::default() });
        let mut ids = vec![colour];
        ids.extend(self.beside.get(&colour).into_iter().flatten().copied());
        let (mut views, mut colours, mut depth, mut many, mut size) = (vec![], vec![], None, 1, (1, 1));
        if own { views.push(self.screen.1.clone()); colours.push(TextureFormat::Rgba8Unorm); depth = Some((self.screen.2.clone(), TextureFormat::Depth32Float)); size = (self.how.width, self.how.height); }
        for s in ids.iter().filter_map(|i| self.sheets.get(i)) { views.push(one(s, level, layer)); colours.push(s.format); many = s.many; size = ((s.t.width() >> level).max(1), (s.t.height() >> level).max(1)); }
        if !own && let Some(s) = self.sheets.get(&deep) { let l = if s.t.depth_or_array_layers() > layer { layer } else { 0 }; depth = Some((one(s, 0, l), s.format)); many = s.many; if views.is_empty() { size = (s.t.width(), s.t.height()); } }
        if views.is_empty() && depth.is_none() { return; }
        // the pipelines and groups first: the pass borrows them
        struct Draw { pipe: *const RenderPipeline, group: BindGroup, corners: Vec<(Buffer, u64)>, index: Option<(Buffer, IndexFormat)>, k: usize, offsets: ([u32; 2], usize) }
        let mut draws: HashMap<usize, Draw> = HashMap::new();
        let mut k = 0;
        while k < n.len() {
            if n[k] != 2 { k += if n[k] == 3 { 9 } else { 3 }; continue; }
            let next = n[k + 1] as usize - from;
            if let Some(d) = self.ready(n, k, &colours, depth.as_ref().map(|d| d.1), many, base, &ids, deep) { draws.insert(k, Draw { pipe: d.0, group: d.1, corners: d.2, index: d.3, k, offsets: d.4 }); }
            k = next;
        }
        let mut k = 0;
        loop {
            // what is wiped before anything is drawn is wiped as the pass begins
            let (mut wipe, mut empty) = ((None, None), None);
            while k < n.len() && n[k] != 2 {
                if n[k] == 3 { view.copy_from_slice(&n[k + 1..k + 9]); k += 9; continue; }
                let whole = view[6] < 0 || (view[4] <= 0 && view[5] <= 0 && view[6] >= size.0 as i32 && view[7] >= size.1 as i32);
                if whole { if n[k + 1] & 1 > 0 { wipe.0 = Some(n[k + 2]); } if n[k + 1] & 2 > 0 { wipe.1 = Some(number(n[k + 2] + 4)); } } else { empty = Some(()); }
                k += 3;
            }
            let _ = empty;
            if k >= n.len() && wipe.0.is_none() && wipe.1.is_none() { break; }
            let clear = wipe.0.map(|a| Color { r: number(a) as f64, g: number(a + 1) as f64, b: number(a + 2) as f64, a: number(a + 3) as f64 });
            let targets: Vec<_> = views.iter().map(|v| Some(RenderPassColorAttachment { view: v, depth_slice: None, resolve_target: None, ops: Operations { load: clear.map_or(LoadOp::Load, LoadOp::Clear), store: StoreOp::Store } })).collect();
            let mut p = e.begin_render_pass(&RenderPassDescriptor { color_attachments: &targets, depth_stencil_attachment: depth.as_ref().map(|(v, _)| RenderPassDepthStencilAttachment { view: v, depth_ops: Some(Operations { load: wipe.1.map_or(LoadOp::Load, LoadOp::Clear), store: StoreOp::Store }), stencil_ops: None }), ..Default::default() });
            self.passes += 1;
            let aim = |p: &mut RenderPass, v: &[i32; 8]| {
                let (w, h) = (size.0 as i32, size.1 as i32);
                p.set_viewport(v[0] as f32, v[1] as f32, v[2].max(1) as f32, v[3].max(1) as f32, 0., 1.);
                let (x, y, a, b) = if v[6] < 0 { (0, 0, w, h) } else { (v[4].clamp(0, w), v[5].clamp(0, h), v[6], v[7]) };
                p.set_scissor_rect(x as u32, y as u32, a.clamp(0, w - x) as u32, b.clamp(0, h - y) as u32);
            };
            aim(&mut p, view);
            let (mut last, mut held) = (std::ptr::null(), [const { None }; 16]);
            while k < n.len() {
                match n[k] {
                    3 => { view.copy_from_slice(&n[k + 1..k + 9]); aim(&mut p, view); k += 9; }
                    4 => break,
                    _ => {
                        let next = n[k + 1] as usize - from;
                        if let Some(d) = draws.get(&k) {
                            if d.pipe != last { p.set_pipeline(unsafe { &*d.pipe }); last = d.pipe; }
                            p.set_bind_group(0, &d.group, &d.offsets.0[..d.offsets.1]);
                            for (i, (b, o)) in d.corners.iter().enumerate() { let now = Some((b.clone(), *o)); if held[i] != now { p.set_vertex_buffer(i as u32, b.slice(*o..)); held[i] = now; } }
                            let (count, start, times) = (n[d.k + 4] as u32, n[d.k + 6] as u32, 0..n[d.k + 7] as u32);
                            match &d.index { Some((b, f)) => { p.set_index_buffer(b.slice(..), *f); let first = start / f.byte_size() as u32; p.draw_indexed(first..first + count, 0, times) } None => p.draw(start..start + count, times) }
                            self.draws += 1;
                        }
                        k = next;
                    }
                }
            }
            if k >= n.len() { break; }
        }
    }
    /// All that one of the draws needs, made or found again.
    #[allow(clippy::type_complexity, clippy::too_many_arguments)]
    fn ready(&mut self, n: &[i32], k: usize, colours: &[TextureFormat], depth: Option<TextureFormat>, many: u32, base: u64, into: &[u32], deep: u32) -> Option<(*const RenderPipeline, BindGroup, Vec<(Buffer, u64)>, Option<(Buffer, IndexFormat)>, ([u32; 2], usize))> {
        let id = n[k + 2] as u32;
        let p = self.pipes.get(&id)?;
        let g = &self.programs[p.program as usize];
        let (places, sizes) = (g.places.clone(), g.sizes);
        let mut q = k + 13;
        let (mut corners, mut again) = (vec![], vec![]);
        for s in &p.slots {
            let (b, o) = (n[q] as u32, n[q + 1] as u32);
            q += 2;
            if s.size == 0 || b == 0 { corners.push((self.arena.clone(), base + o as u64 * 4)); continue; }
            let from = self.buffers.get(&b)?;
            let fits = corner(s, 0).is_some();
            if fits && o % 4 == 0 { corners.push((from.b.clone(), o as u64)); continue; }
            let key = (from.serial, o, s.stride, s.size, s.of, s.unit);
            if let Some(b) = self.padded.get(&key) { corners.push((b.clone(), 0)); continue; }
            again.push((corners.len(), key));
            corners.push((from.b.clone(), 0));
            let wide = wide_of(s.of) as usize;
            let d: Vec<f32> = (o as usize..).step_by(s.stride as usize).take_while(|a| a + wide * s.size as usize <= from.d.len()).flat_map(|a| (0..s.size as usize).map(move |c| a + c * wide)).map(|a| one(&from.d[a..], s.of, s.unit)).collect();
            let b = self.device.create_buffer(&BufferDescriptor { label: None, size: (d.len() * 4).max(4) as u64, usage: BufferUsages::VERTEX | BufferUsages::COPY_DST, mapped_at_creation: false });
            self.queue.write_buffer(&b, 0, bytemuck::cast_slice(&d));
            self.padded.insert(key, b);
        }
        for (i, key) in again { corners[i] = (self.padded[&key].clone(), 0); }
        let index = match n[k + 5] { 0 => None, s => Some((self.buffers.get(&(n[k + 8] as u32))?.b.clone(), if s == 4 { IndexFormat::Uint32 } else { IndexFormat::Uint16 })) };
        // a picture of depths is read as plain numbers, and then not smoothed
        let mut plain = 0;
        let mut mark = vec![0, 0];
        for (i, (_, kind)) in places.iter().enumerate() {
            let (t, how) = (n[q + i * 2] as u32, n[q + i * 2 + 1] as u32);
            let s = self.sheets.get(&t).filter(|_| !into.contains(&t) && t != deep || t == 0);
            if !kind.shadow && s.is_some_and(|s| s.format == TextureFormat::Depth32Float || (!self.can.contains(Features::FLOAT32_FILTERABLE) && matches!(s.format, TextureFormat::Rgba32Float | TextureFormat::R32Float | TextureFormat::Rg32Float))) { plain |= 1 << i; }
            mark.extend([s.map_or(0, |s| s.serial), how]);
        }
        let mode = n[k + 3] as u32;
        let key = Key { pipe: id, mode, strip: if matches!(mode, 2 | 3 | 5) { n[k + 5] as u32 } else { 0 }, colours: colours.to_vec(), depth, many, plain };
        if !self.made.contains_key(&key) { let m = self.make(&key, &places); self.made.insert(key.clone(), m); }
        let m = self.made[&key].as_ref()?;
        (mark[0], mark[1]) = (m.serial, sizes.0 << 16 | sizes.1);
        let group = if let Some(g) = self.groups.get(&mark) { g.clone() } else {
            let mut entries = vec![];
            for (binding, size) in [(0, sizes.0), (1, sizes.1)] { if size > 0 { entries.push(BindGroupEntry { binding, resource: BindingResource::Buffer(BufferBinding { buffer: &self.arena, offset: 0, size: BufferSize::new(size as u64) }) }); } }
            for (i, (at, kind)) in places.iter().enumerate() {
                let (t, how) = (n[q + i * 2] as u32, n[q + i * 2 + 1] as u32);
                use TextureViewDimension::*;
                let none = &self.black[match (kind.dim, kind.shadow) { (D2, false) => 0, (D2Array, false) => 1, (Cube, _) => 2, (D3, _) => 3, (_, true) if kind.dim == D2Array => 5, (_, true) => 4, _ => 0 }];
                let s = self.sheets.get(&t).filter(|s| s.serial == mark[2 + i * 2] && s.many == 1);
                let view = s.map_or(none, |s| &s.all);
                let h = self.samplers.get(&how);
                let sampler = if kind.shadow { h.filter(|h| h.2).map_or(&self.compares, |h| &h.0) } else if plain >> i & 1 == 1 || kind.whole.is_some() { h.map_or(&self.none, |h| &h.1) } else { h.map_or(&self.none, |h| if h.2 { &h.1 } else { &h.0 }) };
                entries.push(BindGroupEntry { binding: 2 + at * 2, resource: BindingResource::TextureView(view) });
                entries.push(BindGroupEntry { binding: 3 + at * 2, resource: BindingResource::Sampler(sampler) });
            }
            let g = self.device.create_bind_group(&BindGroupDescriptor { label: None, layout: &m.layout, entries: &entries });
            self.groups.insert(mark, g.clone());
            g
        };
        let mut offsets = ([0; 2], 0);
        for (size, at) in [(sizes.0, n[k + 9]), (sizes.1, n[k + 11])] { if size > 0 { offsets.0[offsets.1] = base as u32 + at.max(0) as u32 * 4; offsets.1 += 1; } }
        Some((&m.pipe, group, corners, index, offsets))
    }
    /// The picture is whole: onto the screen with it, and off to the card.
    fn end(&mut self) {
        let mut e = self.encoder();
        let to = match self.surface.get_current_texture() { CurrentSurfaceTexture::Success(t) | CurrentSurfaceTexture::Suboptimal(t) => Some(t), _ => None };
        if let Some(t) = &to { let (from, f) = (self.screen.1.clone(), self.how.format); self.step(&mut e, 1, f, &from, &t.texture.create_view(&Default::default()), 1); }
        let mut timed = false;
        if let Some((q, a, b, busy, _)) = &self.timer && !busy.load(Relaxed) { e.write_timestamp(q, 1); e.resolve_query_set(q, 0..2, a, 0); e.copy_buffer_to_buffer(a, 0, b, 0, 16); timed = true; }
        self.queue.submit([e.finish()]);
        if let Some(t) = to { self.queue.present(t); }
        if timed && let Some((_, _, b, busy, waits)) = &mut self.timer { busy.store(true, Relaxed); *waits = true; let done = busy.clone(); b.slice(..).map_async(MapMode::Read, move |_| { done.store(true, Relaxed); }); }
        for a in self.asked.values_mut().filter(|a| !a.sent) { a.sent = true; let t = a.there.clone(); a.b.slice(..).map_async(MapMode::Read, move |r| t.store(r.is_ok(), Relaxed)); }
        let _ = self.device.poll(PollType::Poll);
        self.time();
        (self.cursor, self.frame) = (0, self.frame + 1);
        if self.frame % 600 == 0 { self.groups.clear(); let now = self.serial; self.padded.retain(|k, _| self.buffers.values().any(|b| b.serial == k.0) || k.0 > now); }
    }
    fn time(&mut self) {
        let Some((_, _, b, busy, waits)) = &mut self.timer else { return };
        if !*waits { return; }
        let Ok(r) = b.get_mapped_range(..) else { return };
        let t: Vec<u64> = r.chunks_exact(8).map(|c| u64::from_ne_bytes(c.try_into().unwrap())).collect();
        drop(r);
        b.unmap();
        (*waits, self.ms) = (false, self.ms * 0.95 + t[1].saturating_sub(t[0]) as f64 * self.queue.get_timestamp_period() as f64 / 1e6 * 0.05);
        busy.store(false, Relaxed);
    }
    fn read(&mut self, to: u32, id: u32, x: u32, y: u32, w: u32, h: u32) {
        let Some(s) = self.sheets.get(&id) else { return };
        let (t, wide) = (s.t.clone(), w * s.format.block_copy_size(None).unwrap());
        let row = wide.next_multiple_of(256);
        let b = self.device.create_buffer(&BufferDescriptor { label: None, size: (row * h) as u64, usage: BufferUsages::COPY_DST | BufferUsages::MAP_READ, mapped_at_creation: false });
        let mut e = self.encoder();
        e.copy_texture_to_buffer(TexelCopyTextureInfo { texture: &t, mip_level: 0, origin: Origin3d { x, y, z: 0 }, aspect: TextureAspect::All }, TexelCopyBufferInfo { buffer: &b, layout: TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(row), rows_per_image: None } }, Extent3d { width: w, height: h, depth_or_array_layers: 1 });
        self.encoder = Some(e);
        self.asked.insert(to, Asked { b, w, h, row, wide, there: Default::default(), sent: false });
    }
    /// What is on the picture now, the first row first.
    pub fn picture(&mut self) -> Vec<u8> {
        let (w, h) = (self.how.width, self.how.height);
        let row = (w * 4).next_multiple_of(256);
        let b = self.device.create_buffer(&BufferDescriptor { label: None, size: (row * h) as u64, usage: BufferUsages::COPY_DST | BufferUsages::MAP_READ, mapped_at_creation: false });
        let mut e = self.device.create_command_encoder(&Default::default());
        e.copy_texture_to_buffer(self.screen.0.as_image_copy(), TexelCopyBufferInfo { buffer: &b, layout: TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(row), rows_per_image: None } }, self.screen.0.size());
        self.queue.submit([e.finish()]);
        b.slice(..).map_async(MapMode::Read, |_| {});
        let _ = self.device.poll(PollType::wait_indefinitely());
        let d = b.get_mapped_range(..).unwrap();
        d.chunks_exact(row as usize).rev().flat_map(|r| r[..w as usize * 4].to_vec()).collect()
    }
}

fn spirv(vert: bool, text: &str) -> Result<Vec<u32>, String> {
    use glslang::*;
    let (source, options) = (ShaderSource::from(text), CompilerOptions::default());
    let input = ShaderInput::new(&source, if vert { ShaderStage::Vertex } else { ShaderStage::Fragment }, &options, None::<&[(&str, Option<&str>)]>, None).map_err(|e| e.to_string())?;
    let short = |e: error::GlslangError| e.to_string().lines().filter(|l| l.contains("ERROR")).take(6).collect::<Vec<_>>().join("\n");
    Compiler::acquire().unwrap().create_shader(input).map_err(short)?.compile().map_err(short)
}
fn plain(vert: bool, text: &str) -> Result<String, String> {
    use glslang::*;
    let (source, options) = (ShaderSource::from(text), CompilerOptions { target: Target::None(None), messages: ShaderMessage::ONLY_PREPROCESSOR, ..Default::default() });
    let input = ShaderInput::new(&source, if vert { ShaderStage::Vertex } else { ShaderStage::Fragment }, &options, None::<&[(&str, Option<&str>)]>, None).map_err(|e| e.to_string())?;
    Ok(Compiler::acquire().unwrap().create_shader(input).map_err(|e| e.to_string())?.get_preprocessed_code())
}

// ---- what web/wgpu.js calls
type Args<'a> = v8::FunctionCallbackArguments<'a>;
type Back<'a> = v8::ReturnValue<'a, v8::Value>;
fn nums<'s, const N: usize>(s: &mut PinScope<'s, '_>, a: &Args<'s>, from: i32) -> [u32; N] { std::array::from_fn(|i| a.get(from + i as i32).number_value(s).unwrap_or(0.) as i64 as u32) }
fn on<R>(f: impl FnOnce(&mut Card) -> R) -> R { CARD.with(|c| f(c.borrow_mut().as_mut().unwrap())) }
/// The bytes of a view, where they lie.
fn view<R>(v: Local<v8::Value>, f: impl FnOnce(&[u8]) -> R) -> Option<R> {
    if let Ok(v) = Local::<v8::ArrayBufferView>::try_from(v) { let mut own = [0; v8::TYPED_ARRAY_MAX_SIZE_IN_HEAP]; return Some(f(v.get_contents(&mut own))); }
    Local::<v8::ArrayBuffer>::try_from(v).ok()?;
    crate::js::bytes_of(v).map(|d| f(&d))
}
fn texture<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) { let [id, kind, f, w, h, d, l] = nums(s, &a, 0); on(|c| c.texture(id, kind, f as i32, w, h, d, l)); }
fn pixels<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) {
    let ([id], flip) = (nums(s, &a, 0), a.get(3).boolean_value(s));
    let l = Local::<v8::Array>::try_from(a.get(1)).unwrap();
    let at: Vec<i32> = (0..l.length()).map(|i| l.get_index(s, i).unwrap().int32_value(s).unwrap_or(0)).collect();
    if !a.get(2).is_number() { view(a.get(2), |d| on(|c| c.pixels(id, &at, d, flip))); return; }
    let [sheet] = nums(s, &a, 2);
    let mut d = paper::dots(sheet, 0, 0, at[4], at[5]);
    let many = on(|c| c.sheets.get(&id).and_then(|s| s.format.block_copy_size(None))).unwrap_or(4) as usize;
    if many < 4 { d = d.chunks_exact(4).flat_map(|p| p[..many].iter().copied()).collect(); }
    on(|c| c.pixels(id, &at, &d, flip));
}
fn mips<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) { let [id] = nums(s, &a, 0); on(|c| c.mips(id)); }
fn sampler<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) { let [id] = nums(s, &a, 0); let k = a.get(1).to_rust_string_lossy(s); on(|c| c.sampler(id, &k)); }
fn pipe<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) { let [id] = nums(s, &a, 0); let k = a.get(1).to_rust_string_lossy(s); on(|c| c.pipe(id, &k)); }
fn buffer<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) { let [id, _, at] = nums(s, &a, 0); view(a.get(1), |d| on(|c| c.buffer(id, d, at as i32))); }
fn drop_<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) { let [_, id] = nums(s, &a, 0); let k = a.get(0).to_rust_string_lossy(s); on(|c| if k == "buffer" { c.buffers.remove(&id); } else { c.sheets.remove(&id); c.beside.remove(&id); }); }
fn beside<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) { let [id, at, t] = nums(s, &a, 0); on(|c| { let l = c.beside.entry(id).or_default(); l.truncate(at as usize - 1); if t > 0 { l.push(t); } }); }
fn samples<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) { let [n] = nums(s, &a, 0); on(|c| c.samples = n); }
fn blit<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) { let [f, t, d, e] = nums(s, &a, 0); on(|c| c.blit(f, t, d, e)); }
fn read<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) { let [to, id, x, y, w, h] = nums(s, &a, 0); on(|c| c.read(to, id, x, y, w, h)); }
fn ready<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, mut r: Back) { let [id] = nums(s, &a, 0); r.set_bool(on(|c| c.asked.get(&id).is_none_or(|a| a.there.load(Relaxed)))); }
fn taken<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) {
    let [id] = nums(s, &a, 0);
    let Some(q) = on(|c| c.asked.remove(&id)) else { return };
    let Ok(d) = q.b.get_mapped_range(..) else { return };
    let d: Vec<u8> = (0..q.h).flat_map(|y| d[(y * q.row) as usize..(y * q.row + q.wide) as usize].to_vec()).collect();
    let _ = q.w;
    if let Ok(v) = Local::<v8::ArrayBufferView>::try_from(a.get(1)) && let Some(b) = v.buffer(s) && let Some(p) = b.data() { let n = d.len().min(v.byte_length()); unsafe { std::ptr::copy_nonoverlapping(d.as_ptr(), (p.as_ptr() as *mut u8).add(v.byte_offset()), n) } }
}
fn run<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) {
    let over = a.get(2).boolean_value(s);
    view(a.get(0), |n| view(a.get(1), |f| on(|c| c.run(bytemuck::cast_slice(n), f, over))));
}
fn program<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, mut r: Back) {
    let ([v, f], [vs, fs], places) = (nums(s, &a, 0), nums(s, &a, 3), a.get(2).to_rust_string_lossy(s));
    let places = places.split(',').filter_map(|p| p.split_once(':')).map(|(at, t)| {
        let dim = if t.contains("Array") { TextureViewDimension::D2Array } else if t.contains("Cube") { TextureViewDimension::Cube } else if t.contains("3D") { TextureViewDimension::D3 } else { TextureViewDimension::D2 };
        (at.parse().unwrap(), Kind { dim, shadow: t.contains("Shadow"), whole: match &t[..1] { "i" => Some(true), "u" => Some(false), _ => None } })
    }).collect();
    r.set_uint32(on(|c| { c.programs.push(Program { v, f, places, sizes: (vs, fs) }); c.programs.len() as u32 - 1 }));
}
fn plain_<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, mut r: Back) {
    let (k, t) = (a.get(0).to_rust_string_lossy(s), a.get(1).to_rust_string_lossy(s));
    let t = plain(k == "vert", &t).unwrap_or_else(|e| { println!("[shader] {}", e.chars().take(600).collect::<String>()); t });
    r.set(v8::String::new(s, &t).unwrap().into());
}
fn compile<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, mut r: Back) {
    let (k, t) = (a.get(0).to_rust_string_lossy(s), a.get(1).to_rust_string_lossy(s));
    let o = v8::Object::new(s);
    let set = |s: &mut PinScope<'s, '_>, k: &str, v: Local<'s, v8::Value>| { let k = v8::String::new(s, k).unwrap(); o.set(s, k.into(), v); };
    match on(|c| c.compile(k == "vert", &t)) {
        Ok((id, used, takes)) => {
            let v = v8::Integer::new_from_unsigned(s, id).into();
            set(s, "id", v);
            for (k, l) in [("used", used), ("takes", takes)] { let l: Vec<_> = l.iter().map(|n| v8::Integer::new_from_unsigned(s, *n).into()).collect(); let l = v8::Array::new_with_elements(s, &l).into(); set(s, k, l); }
        }
        Err(e) => { let v = v8::String::new(s, &e).unwrap().into(); set(s, "wrong", v) }
    }
    r.set(o.into());
}
pub fn join<'s>(s: &mut PinScope<'s, '_>, g: Local<'s, v8::Object>) {
    let k = v8::String::new(s, "host").unwrap();
    let host = g.get(s, k.into()).unwrap().to_object(s).unwrap();
    let o = v8::Object::new(s);
    macro_rules! all { ($($to:ident $k:literal $f:ident;)*) => { $( { let (k, f) = (v8::String::new(s, $k).unwrap(), v8::Function::new(s, $f).unwrap()); $to.set(s, k.into(), f.into()); } )* } }
    all!(o "texture" texture; o "pixels" pixels; o "mips" mips; o "sampler" sampler; o "pipe" pipe; o "buffer" buffer; o "drop" drop_; o "beside" beside; o "samples" samples; o "blit" blit; o "read" read; o "ready" ready; o "taken" taken; o "run" run; o "program" program; host "plain" plain_; host "compile" compile;);
    let k = v8::String::new(s, "card").unwrap();
    host.set(s, k.into(), o.into());
}
