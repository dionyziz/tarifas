//! What the web's code paints on canvases (signs, dials, clothes): web/phone.js writes the calls down, and Skia, which Chrome uses as well, paints them.
//! Left out for now: kerning.
use skia_safe::gradient::{Colors, Gradient, Interpolation, shaders};
use skia_safe::*;
use std::cell::RefCell;
use std::collections::HashMap;
use std::rc::Rc;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex, OnceLock};

/// Pictures go from a worker to the page, so all engines know all of them by one number.
pub enum Sheet { Dots(i32, i32, Vec<u8>), Board(Board) }
pub struct Board { s: Surface, now: Pen, old: Vec<Pen>, path: PathBuilder }
// a sheet is used by one thread at a time, under its lock
unsafe impl Send for Sheet {}

static ALL: OnceLock<Mutex<HashMap<u32, Arc<Mutex<Sheet>>>>> = OnceLock::new();
static NEXT: AtomicU32 = AtomicU32::new(1);
fn all() -> &'static Mutex<HashMap<u32, Arc<Mutex<Sheet>>>> { ALL.get_or_init(Default::default) }
fn add(s: Sheet) -> u32 { let id = NEXT.fetch_add(1, Ordering::Relaxed); all().lock().unwrap().insert(id, Arc::new(Mutex::new(s))); id }
fn get(id: u32) -> Option<Arc<Mutex<Sheet>>> { all().lock().unwrap().get(&id).cloned() }
pub fn forget(id: u32) { all().lock().unwrap().remove(&id); }
pub fn bytes(id: u32) -> i64 { let (w, h) = get(id).map(|_| size(id)).unwrap_or_default(); w as i64 * h as i64 * 4 }
/// Letters and pictures that Skia keeps to be quicker the next time.
pub fn spare() { graphics::purge_all_caches(); }
/// How many there are, and their MB: for the log.
pub fn weight() -> (usize, i64) { let ids: Vec<u32> = all().lock().unwrap().keys().copied().collect(); (ids.len(), ids.into_iter().map(bytes).sum::<i64>() >> 20) }

#[derive(Clone)]
enum Ink { Plain(Color4f), Run(Shader) }
#[derive(Clone)]
struct Pen { fill: Ink, line: Ink, wide: f32, alpha: f32, miter: f32, cap: PaintCap, join: PaintJoin, css: String, align: f32, base: String, blend: BlendMode, dash: Vec<f32>, shade: Color4f, blur: f32, off: (f32, f32), apart: f32 }
impl Pen {
    fn new() -> Pen {
        let black = Ink::Plain(Color4f::new(0., 0., 0., 1.));
        Pen { fill: black.clone(), line: black, wide: 1., alpha: 1., miter: 10., cap: PaintCap::Butt, join: PaintJoin::Miter, css: "10px Arial".into(), align: 0., base: String::new(), blend: BlendMode::SrcOver, dash: vec![], shade: Color4f::new(0., 0., 0., 0.), blur: 0., off: (0., 0.), apart: 0. }
    }
    fn shadow(&self, c: &Canvas, p: &mut Paint) {
        if self.shade.a <= 0. || (self.blur <= 0. && self.off == (0., 0.)) { return; }
        // a canvas measures its shadows in dots of the picture, however it is scaled just now, and Skia does not
        let m = c.local_to_device_as_3x3();
        let (w, h) = (m.scale_x().hypot(m.skew_y()).max(1e-4), m.scale_y().hypot(m.skew_x()).max(1e-4));
        p.set_image_filter(image_filters::drop_shadow((self.off.0 / w, self.off.1 / h), (self.blur / 2. / w, self.blur / 2. / h), self.shade, None, None, None));
    }
    fn paint(&self, stroke: bool, c: &Canvas) -> Paint {
        let mut p = Paint::default();
        self.shadow(c, &mut p);
        p.set_anti_alias(true).set_blend_mode(self.blend);
        match if stroke { &self.line } else { &self.fill } { Ink::Plain(c) => { p.set_color4f(*c, None); } Ink::Run(s) => { p.set_shader(s.clone()); } }
        p.set_alpha_f(p.alpha_f() * self.alpha);
        if stroke {
            p.set_style(PaintStyle::Stroke).set_stroke_width(self.wide).set_stroke_miter(self.miter).set_stroke_cap(self.cap).set_stroke_join(self.join);
            if !self.dash.is_empty() {
                let d = if self.dash.len() % 2 == 1 { [&self.dash[..], &self.dash[..]].concat() } else { self.dash.clone() };
                p.set_path_effect(PathEffect::dash(&d, 0.));
            }
        }
        p
    }
}

fn plain(w: i32, h: i32) -> ImageInfo { ImageInfo::new((w, h), ColorType::RGBA8888, AlphaType::Unpremul, None) }
fn board(w: i32, h: i32) -> Board {
    let i = ImageInfo::new((w.max(1), h.max(1)), ColorType::RGBA8888, AlphaType::Premul, None);
    Board { s: skia_safe::surfaces::raster(&i, None, None).expect("a canvas"), now: Pen::new(), old: vec![], path: PathBuilder::new() }
}
pub fn new(w: i32, h: i32) -> u32 { add(Sheet::Board(board(w, h))) }
pub fn decode(b: &[u8]) -> Option<(i32, i32, u32)> {
    // not by Skia, which weakens the colours of what is see-through: relief lies in some of these
    let i = ::image::load_from_memory(b).map_err(|e| println!("[paper] {e}, of {} bytes", b.len())).ok()?.into_rgba8();
    let (w, h) = (i.width() as i32, i.height() as i32);
    Some((w, h, add(Sheet::Dots(w, h, i.into_raw()))))
}
/// Four bytes a dot, colours not weakened by how much one sees through them.
pub fn dots(id: u32, x: i32, y: i32, w: i32, h: i32) -> Vec<u8> {
    let mut d = vec![0; (w.max(0) * h.max(0) * 4) as usize];
    let Some(s) = get(id) else { return d };
    match &mut *s.lock().unwrap() {
        Sheet::Dots(sw, sh, from) if (x, y, w, h) == (0, 0, *sw, *sh) => d.copy_from_slice(from),
        Sheet::Dots(sw, _, from) => for r in 0..h { let (a, b) = ((((y + r) * *sw + x) * 4) as usize, (r * w * 4) as usize); let n = (w * 4) as usize; if a + n <= from.len() { d[b..b + n].copy_from_slice(&from[a..a + n]); } },
        Sheet::Board(b) => { let _ = b.s.canvas().read_pixels(&plain(w, h), &mut d, (w * 4) as usize, (x, y)); }
    }
    d
}
/// For src/film.rs: blue first, and with whatever its lines are longer.
pub fn blue(id: u32, to: &mut [u8], row: usize) {
    let Some(s) = get(id) else { return };
    match &mut *s.lock().unwrap() {
        Sheet::Board(b) => { let i = ImageInfo::new((b.s.width(), b.s.height()), ColorType::BGRA8888, AlphaType::Premul, None); let _ = b.s.canvas().read_pixels(&i, to, row, (0, 0)); }
        Sheet::Dots(w, _, d) => for (from, to) in d.chunks_exact(*w as usize * 4).zip(to.chunks_mut(row)) { for (a, b) in from.chunks_exact(4).zip(to.chunks_exact_mut(4)) { b.copy_from_slice(&[a[2], a[1], a[0], a[3]]); } },
    }
}
/// What the card has drawn, which begins with the lowest line and has no use for how much one sees through it.
pub fn drawn(w: i32, h: i32, d: &[u8]) -> u32 {
    let mut up = Vec::with_capacity(d.len());
    for l in d.chunks_exact(w as usize * 4).rev() { up.extend_from_slice(l); }
    for a in up.iter_mut().skip(3).step_by(4) { *a = 255; }
    add(Sheet::Dots(w, h, up))
}
pub fn size(id: u32) -> (i32, i32) {
    match get(id).as_ref().map(|s| s.lock().unwrap()).as_deref() { Some(Sheet::Dots(w, h, _)) => (*w, *h), Some(Sheet::Board(b)) => (b.s.width(), b.s.height()), None => (0, 0) }
}
pub fn put(id: u32, x: i32, y: i32, w: i32, h: i32, d: &[u8]) {
    let Some(s) = get(id) else { return };
    if let Sheet::Board(b) = &mut *s.lock().unwrap() { let _ = b.s.canvas().write_pixels(&plain(w, h), d, (w * 4) as usize, (x, y)); }
}
/// Whether a dot of the canvas lies in the path as it is now.
pub fn inside(id: u32, x: f32, y: f32) -> bool {
    let Some(s) = get(id) else { return false };
    let Sheet::Board(b) = &mut *s.lock().unwrap() else { return false };
    b.s.canvas().local_to_device_as_3x3().invert().is_some_and(|m| b.path.snapshot().contains(m.map_point((x, y))))
}
/// As text, the way a page takes it.
pub fn png(id: u32) -> String {
    let Some(d) = image(id).and_then(|i| i.encode(None, EncodedImageFormat::PNG, 1)) else { return String::new() };
    base64::Engine::encode(&base64::prelude::BASE64_STANDARD, d.as_bytes())
}
fn image(id: u32) -> Option<Image> {
    match &mut *get(id)?.lock().unwrap() {
        Sheet::Dots(w, h, d) => skia_safe::images::raster_from_data(&plain(*w, *h), Data::new_copy(d), (*w * 4) as usize),
        Sheet::Board(b) => Some(b.s.image_snapshot()),
    }
}

thread_local! {
    // several under one name: style.css has the Greek letters of a font in one file and the Latin ones in another
    static FACES: RefCell<HashMap<String, Vec<Typeface>>> = Default::default();
    static FONTS: RefCell<HashMap<String, Rc<Vec<Font>>>> = Default::default();
    static SYSTEM: FontMgr = FontMgr::new();
}
/// The web's letters come packed as woff2, which Skia reads on a Mac but not here, where Windows itself unpacks them, and elsewhere a library.
#[cfg(windows)]
fn unpacked(data: &[u8]) -> Option<Vec<u8>> {
    use windows::Win32::Graphics::DirectWrite::*;
    unsafe {
        let how: IDWriteFactory5 = DWriteCreateFactory(DWRITE_FACTORY_TYPE_SHARED).ok()?;
        let s = how.UnpackFontFile(DWRITE_CONTAINER_TYPE_WOFF2, data.as_ptr() as *const _, data.len() as u32).ok()?;
        let long = s.GetFileSize().ok()?;
        let (mut at, mut hold) = (std::ptr::null_mut(), std::ptr::null_mut());
        s.ReadFileFragment(&mut at, 0, long, &mut hold).ok()?;
        let d = std::slice::from_raw_parts(at as *const u8, long as usize).to_vec();
        s.ReleaseFileFragment(hold);
        Some(d)
    }
}
#[cfg(not(any(windows, target_os = "macos")))]
fn unpacked(data: &[u8]) -> Option<Vec<u8>> { woofwoof::decompress(data) }
pub fn face(name: &str, data: &[u8]) -> bool {
    #[cfg(not(target_os = "macos"))]
    let own = if data.starts_with(b"wOF2") { unpacked(data) } else { None };
    #[cfg(not(target_os = "macos"))]
    let data = own.as_deref().unwrap_or(data);
    let Some(t) = SYSTEM.with(|m| m.new_from_data(Data::new_copy(data), None)) else { return false };
    FACES.with(|f| f.borrow_mut().entry(name.into()).or_default().push(t));
    FONTS.with(|f| f.borrow_mut().clear());
    true
}
/// `italic 700 33px "Helvetica Neue", Arial`: the families that are there, in their order.
fn fonts(css: &str) -> Rc<Vec<Font>> {
    if let Some(f) = FONTS.with(|f| f.borrow().get(css).cloned()) { return f; }
    let (front, families) = css.split_once("px").unwrap_or(("10", "Arial"));
    let mut words: Vec<&str> = front.split_whitespace().collect();
    let size: f32 = words.pop().and_then(|w| w.parse().ok()).unwrap_or(10.);
    let slanted = words.contains(&"italic");
    let weight = words.iter().find_map(|w| if *w == "bold" { Some(700) } else { w.parse::<i32>().ok() }).unwrap_or(400);
    let families = families.trim_start_matches(|c: char| c == '/' || c == '.' || c.is_ascii_digit());
    let style = FontStyle::new(font_style::Weight::from(weight), font_style::Width::NORMAL, if slanted { font_style::Slant::Italic } else { font_style::Slant::Upright });
    let mut faces: Vec<Typeface> = families.split(',').map(|f| f.trim().trim_matches(['"', '\''])).chain(["Helvetica Neue", "Arial"]).flat_map(|name| {
        if let Some(own) = FACES.with(|f| f.borrow().get(name).cloned()) {
            let at = [font_arguments::variation_position::Coordinate { axis: FourByteTag::from_chars('w', 'g', 'h', 't'), value: weight as f32 }];
            let how = FontArguments::new().set_variation_design_position(font_arguments::VariationPosition { coordinates: &at });
            return own.into_iter().map(|t| t.clone_with_arguments(&how).unwrap_or(t)).collect();
        }
        let name = match name { "sans-serif" | "system-ui" => "Arial", "serif" => "Times New Roman", "monospace" => "Courier New", n => n };
        SYSTEM.with(|m| m.match_family_style(name, style)).into_iter().collect::<Vec<_>>()
    }).collect();
    if faces.is_empty() { faces.push(SYSTEM.with(|m| m.legacy_make_typeface(None, style)).expect("any font")); }
    let all = Rc::new(faces.into_iter().map(|t| {
        let mut f = Font::new(t, size);
        f.set_subpixel(true).set_edging(font::Edging::AntiAlias).set_hinting(FontHinting::None);
        f
    }).collect::<Vec<_>>());
    FONTS.with(|c| c.borrow_mut().insert(css.into(), all.clone()));
    all
}
/// The letters of s, each from the first font that has it, and from any font of the system if none does.
fn runs(css: &str, s: &str) -> Vec<(Font, Vec<GlyphId>)> {
    let all = fonts(css);
    let whole = all[0].str_to_glyphs_vec(s);
    if !whole.contains(&0) { return vec![(all[0].clone(), whole)]; }
    let mut out: Vec<(Font, Vec<GlyphId>)> = vec![];
    for c in s.chars() {
        let has = |f: &Font| { let g = f.unichar_to_glyph(c as i32); (g != 0).then(|| (f.clone(), g)) };
        let (f, g) = all.iter().find_map(has).or_else(|| {
            let style = all[0].typeface().font_style();
            SYSTEM.with(|m| m.match_family_style_character("", style, &["el"], c as i32)).map(|t| { let mut f = all[0].clone(); f.set_typeface(t); f }).as_ref().and_then(has)
        }).unwrap_or_else(|| (all[0].clone(), 0));
        match out.last_mut() { Some((was, letters)) if was.typeface().unique_id() == f.typeface().unique_id() => letters.push(g), _ => out.push((f, vec![g])) }
    }
    out
}
/// How wide it is, and how far up and down its letters go.
pub fn measure(css: &str, s: &str) -> (f32, f32, f32) {
    runs(css, s).iter().fold((0., 0., 0.), |(w, up, down): (f32, f32, f32), (f, letters)| {
        let (mut wides, mut bounds) = (vec![0.; letters.len()], vec![Rect::default(); letters.len()]);
        f.get_widths_bounds(letters, Some(&mut wides), Some(&mut bounds), None);
        bounds.iter().filter(|b| !b.is_empty()).fold((w + wides.iter().sum::<f32>(), up, down), |(w, up, down), b| (w, up.max(-b.top), down.max(b.bottom)))
    })
}

const WORDS: [&str; 45] = ["fillStyle", "strokeStyle", "lineWidth", "globalAlpha", "miterLimit", "lineCap", "lineJoin", "font", "textAlign", "textBaseline", "fillRect", "clearRect", "strokeRect", "beginPath", "closePath", "moveTo", "lineTo", "quadraticCurveTo", "bezierCurveTo", "rect", "roundRect", "ellipse", "fill", "stroke", "clip", "save", "restore", "translate", "rotate", "scale", "transform", "setTransform", "setLineDash", "strokeText", "fillText", "fillRun", "strokeRun", "globalCompositeOperation", "drawImage", "shadowColor", "shadowBlur", "shadowOffsetX", "shadowOffsetY", "letterSpacing", "arcTo"];
pub enum More { Text(String), Sheet(u32), None }

struct Ops<'a> { all: &'a [f64], more: &'a [More], k: usize }
impl Ops<'_> {
    fn n(&mut self) -> f32 { self.k += 1; self.all.get(self.k - 1).copied().unwrap_or(0.) as f32 }
    fn s(&mut self) -> String { let i = self.n() as usize; match self.more.get(i) { Some(More::Text(s)) => s.clone(), _ => String::new() } }
    fn colour(&mut self) -> Color4f { Color4f::new(self.n(), self.n(), self.n(), self.n()) }
    fn run(&mut self) -> Ink {
        let many = self.n() as usize;
        let at: Vec<f32> = (0..many).map(|_| self.n()).collect();
        let mut stops: Vec<(f32, Color4f)> = (0..self.n() as usize).map(|_| (self.n(), self.colour())).collect();
        stops.sort_by(|a, b| a.0.total_cmp(&b.0));
        let (pos, colours): (Vec<f32>, Vec<Color4f>) = stops.into_iter().unzip();
        let g = Gradient::new(Colors::new(&colours, Some(&pos), TileMode::Clamp, None), Interpolation::default());
        let s = if at.len() == 4 { shaders::linear_gradient(((at[0], at[1]), (at[2], at[3])), &g, None) } else { shaders::two_point_conical_gradient(((at[0], at[1]), at[2]), ((at[3], at[4]), at[5]), &g, None) };
        s.map(Ink::Run).unwrap_or(Ink::Plain(colours.last().copied().unwrap_or(Color4f::new(0., 0., 0., 0.))))
    }
    fn rect(&mut self) -> Rect { let (x, y, w, h) = (self.n(), self.n(), self.n(), self.n()); Rect::new(x, y, x + w, y + h) }
}

pub fn paint(id: u32, ops: &[f64], more: &[More]) {
    // taken before the canvas is locked: one can be painted onto itself
    let from: HashMap<usize, Image> = more.iter().enumerate().filter_map(|(i, m)| if let More::Sheet(s) = m { Some((i, image(*s)?)) } else { None }).collect();
    let Some(s) = get(id) else { return };
    let mut s = s.lock().unwrap();
    let Sheet::Board(b) = &mut *s else { return };
    let mut o = Ops { all: ops, more, k: 0 };
    let c: &Canvas = b.s.canvas();
    /// A canvas keeps its path where it was when what comes after is turned or moved.
    fn moved(c: &Canvas, path: &mut PathBuilder, how: impl FnOnce(&Canvas)) {
        let was = c.local_to_device_as_3x3();
        how(c);
        if let Some(back) = c.local_to_device_as_3x3().invert() { path.transform(&Matrix::concat(&back, &was)); }
    }
    while o.k < ops.len() {
        let w = o.n() as usize;
        match WORDS.get(w).copied().unwrap_or("") {
            "fillStyle" => b.now.fill = Ink::Plain(o.colour()),
            "strokeStyle" => b.now.line = Ink::Plain(o.colour()),
            "fillRun" => b.now.fill = o.run(),
            "strokeRun" => b.now.line = o.run(),
            "lineWidth" => b.now.wide = o.n(),
            "globalAlpha" => b.now.alpha = o.n(),
            "miterLimit" => b.now.miter = o.n(),
            "lineCap" => b.now.cap = match &*o.s() { "round" => PaintCap::Round, "square" => PaintCap::Square, _ => PaintCap::Butt },
            "lineJoin" => b.now.join = match &*o.s() { "round" => PaintJoin::Round, "bevel" => PaintJoin::Bevel, _ => PaintJoin::Miter },
            "font" => b.now.css = o.s(),
            "textAlign" => b.now.align = match &*o.s() { "center" => 0.5, "right" | "end" => 1., _ => 0. },
            "textBaseline" => b.now.base = o.s(),
            "globalCompositeOperation" => b.now.blend = match &*o.s() { "source-in" => BlendMode::SrcIn, "source-out" => BlendMode::SrcOut, "source-atop" => BlendMode::SrcATop, "destination-over" => BlendMode::DstOver, "destination-in" => BlendMode::DstIn, "destination-out" => BlendMode::DstOut, "destination-atop" => BlendMode::DstATop, "xor" => BlendMode::Xor, "lighter" => BlendMode::Plus, "copy" => BlendMode::Src, "multiply" => BlendMode::Multiply, "screen" => BlendMode::Screen, "overlay" => BlendMode::Overlay, "darken" => BlendMode::Darken, "lighten" => BlendMode::Lighten, "soft-light" => BlendMode::SoftLight, "hard-light" => BlendMode::HardLight, "color-dodge" => BlendMode::ColorDodge, "color-burn" => BlendMode::ColorBurn, _ => BlendMode::SrcOver },
            "setLineDash" => { let n = o.n() as usize; b.now.dash = (0..n).map(|_| o.n()).collect(); }
            "shadowColor" => b.now.shade = o.colour(),
            "shadowBlur" => b.now.blur = o.n(),
            "shadowOffsetX" => b.now.off.0 = o.n(),
            "shadowOffsetY" => b.now.off.1 = o.n(),
            "letterSpacing" => b.now.apart = o.n(),
            "arcTo" => { let (p, q, r) = ((o.n(), o.n()), (o.n(), o.n()), o.n()); if b.path.is_empty() { b.path.move_to(p); } b.path.arc_to_tangent(p, q, r); }
            "fillRect" => { c.draw_rect(o.rect(), &b.now.paint(false, c)); }
            "strokeRect" => { c.draw_rect(o.rect(), &b.now.paint(true, c)); }
            "clearRect" => { let mut p = Paint::default(); p.set_blend_mode(BlendMode::Clear); c.draw_rect(o.rect(), &p); }
            "beginPath" => { b.path.reset(); }
            "closePath" => { if !b.path.is_empty() { b.path.close(); } }
            "moveTo" => { b.path.move_to((o.n(), o.n())); }
            "lineTo" => { let p = (o.n(), o.n()); if b.path.is_empty() { b.path.move_to(p); } else { b.path.line_to(p); } }
            "quadraticCurveTo" => { let (p, q) = ((o.n(), o.n()), (o.n(), o.n())); if b.path.is_empty() { b.path.move_to(p); } b.path.quad_to(p, q); }
            "bezierCurveTo" => { let (p, q, r) = ((o.n(), o.n()), (o.n(), o.n()), (o.n(), o.n())); if b.path.is_empty() { b.path.move_to(p); } b.path.cubic_to(p, q, r); }
            "rect" => { b.path.add_rect(o.rect(), None, None); }
            "roundRect" => { let r = o.rect(); let k = o.n(); b.path.add_rrect(RRect::new_rect_xy(r, k, k), None, None); }
            "ellipse" => arc(&mut b.path, &mut o),
            "fill" => { b.path.set_fill_type(if o.s() == "evenodd" { PathFillType::EvenOdd } else { PathFillType::Winding }); c.draw_path(&b.path.snapshot(), &b.now.paint(false, c)); }
            "stroke" => { c.draw_path(&b.path.snapshot(), &b.now.paint(true, c)); }
            "clip" => { b.path.set_fill_type(PathFillType::Winding); c.clip_path(&b.path.snapshot(), None, true); }
            "save" => { c.save(); b.old.push(b.now.clone()); }
            "restore" => if let Some(p) = b.old.pop() { b.now = p; moved(c, &mut b.path, |c| { c.restore(); }); },
            "translate" => { let t = (o.n(), o.n()); moved(c, &mut b.path, |c| { c.translate(t); }); }
            "rotate" => { let a = o.n().to_degrees(); moved(c, &mut b.path, |c| { c.rotate(a, None); }); }
            "scale" => { let t = (o.n(), o.n()); moved(c, &mut b.path, |c| { c.scale(t); }); }
            what @ ("transform" | "setTransform") => {
                let (a, d, e, f, x, y) = (o.n(), o.n(), o.n(), o.n(), o.n(), o.n());
                let m = Matrix::new_all(a, e, x, d, f, y, 0., 0., 1.);
                moved(c, &mut b.path, |c| { if what == "setTransform" { c.reset_matrix(); } c.concat(&m); });
            }
            what @ ("fillText" | "strokeText") => {
                let (t, x, y) = (o.s(), o.n(), o.n());
                let most = if what == "fillText" { o.n() } else { 0. };
                let runs = runs(&b.now.css, &t);
                let mut wide = 0.;
                let laid: Vec<(Font, Vec<GlyphId>, Vec<Point>)> = runs.into_iter().map(|(f, letters)| {
                    let mut wides = vec![0.; letters.len()];
                    f.get_widths(&letters, &mut wides);
                    let at = wides.iter().map(|w| { let p = Point::new(wide, 0.); wide += w + b.now.apart; p }).collect();
                    (f, letters, at)
                }).collect();
                // as a browser: the height of the first font that is meant for more than one sign
                let all = fonts(&b.now.css);
                let (_, m) = all.iter().find(|f| f.unichar_to_glyph(32) != 0).unwrap_or(&all[0]).metrics();
                let down = match &*b.now.base { "middle" => -(m.ascent + m.descent) / 2., "top" | "hanging" => -m.ascent, "bottom" | "ideographic" => -m.descent, _ => 0. };
                let fit = if most > 0. && wide > most { most / wide } else { 1. };
                c.save();
                c.translate((x - wide * fit * b.now.align, y + down));
                c.scale((fit, 1.));
                let p = b.now.paint(what == "strokeText", c);
                for (f, letters, at) in &laid { c.draw_glyphs_at(letters, &at[..], (0., 0.), f, &p); }
                c.restore();
            }
            "drawImage" => {
                let many = o.n() as usize;
                let i = o.n() as usize;
                let a: Vec<f32> = (0..many).map(|_| o.n()).collect();
                let Some(i) = from.get(&i) else { continue };
                let (src, to) = match many {
                    8 => (Rect::from_xywh(a[0], a[1], a[2], a[3]), Rect::from_xywh(a[4], a[5], a[6], a[7])),
                    4 => (Rect::from_iwh(i.width(), i.height()), Rect::from_xywh(a[0], a[1], a[2], a[3])),
                    _ => (Rect::from_iwh(i.width(), i.height()), Rect::from_xywh(a[0], a[1], i.width() as f32, i.height() as f32)),
                };
                let mut p = Paint::default();
                b.now.shadow(c, &mut p);
                p.set_blend_mode(b.now.blend).set_alpha_f(b.now.alpha).set_anti_alias(true);
                c.draw_image_rect_with_sampling_options(i, Some((&src, canvas::SrcRectConstraint::Strict)), to, SamplingOptions::new(FilterMode::Linear, MipmapMode::Linear), &p);
            }
            _ => { println!("[paper] what is {w}?"); return; }
        }
    }
}
/// A piece of an ellipse in cubic curves, each of a quarter at most, joined to what was there.
fn arc(path: &mut PathBuilder, o: &mut Ops) {
    let (x, y, a, b, turn, from, mut to, back) = (o.n(), o.n(), o.n(), o.n(), o.n(), o.n(), o.n(), o.n() > 0.);
    let round = std::f32::consts::TAU;
    if (to - from).abs() >= round && (to > from) != back { to = from + if back { -round } else { round }; }
    else if back { while to > from { to -= round; } while to < from - round { to += round; } }
    else { while to < from { to += round; } while to > from + round { to -= round; } }
    let n = ((to - from).abs() / (round / 4.)).ceil().max(1.) as i32;
    let step = (to - from) / n as f32;
    let k = 4. / 3. * (step / 4.).tan();
    let (s, c) = turn.sin_cos();
    let at = |u: f32, v: f32| Point::new(x + a * u * c - b * v * s, y + a * u * s + b * v * c);
    let p = at(from.cos(), from.sin());
    if path.is_empty() { path.move_to(p); } else { path.line_to(p); }
    for i in 0..n {
        let (q, r) = (from + step * i as f32, from + step * (i + 1) as f32);
        path.cubic_to(at(q.cos() - k * q.sin(), q.sin() + k * q.cos()), at(r.cos() + k * r.sin(), r.sin() - k * r.cos()), at(r.cos(), r.sin()));
    }
}
