//! The web's own game in the window: `play angle` with three's own renderer on ANGLE, `play wgpu` with the lists of web/gl.js on wgpu. REPO and OUT say where its files are, HOUR and RAIN what it is like there, SECS how long it counts.
use crate::js::{self, Engine, TOLD, Where};
use std::sync::Arc;
use std::time::{Duration, Instant};
use winit::application::ApplicationHandler;
use winit::dpi::PhysicalSize;
use winit::event::WindowEvent;
use winit::event_loop::{ActiveEventLoop, ControlFlow, EventLoop};
use winit::window::{Window, WindowId};

/// Whatever draws: ANGLE, or src/card.rs.
pub enum Drawn { Angle(crate::gl::Card), #[cfg(feature = "wgpu")] Wgpu }
#[cfg_attr(not(feature = "wgpu"), allow(irrefutable_let_patterns))]
impl Drawn {
    pub fn new(way: &str, w: &Arc<Window>, size: (u32, u32), calm: bool) -> Drawn {
        if way == "angle" { return Drawn::Angle(crate::gl::Card::new(under(w), calm).expect("ANGLE")); }
        #[cfg(feature = "wgpu")] {
        crate::card::CARD.set(Some(crate::card::Card::new(w.clone(), size.0, size.1, calm)));
        Drawn::Wgpu
        }
        #[cfg(not(feature = "wgpu"))]
        panic!("{way} is not in this program ({size:?})");
    }
    pub fn join(&self, e: &mut Engine) {
        e.run("way", &format!("globalThis.WAY = '{}'", if let Drawn::Angle(_) = self { "angle" } else { "wgpu" }));
        match self { Drawn::Angle(_) => e.with(|s, g| crate::gl::join(s, g)), #[cfg(feature = "wgpu")] Drawn::Wgpu => e.with(|s, g| crate::card::join(s, g)) }
    }
    pub fn picture(&self, w: u32, h: u32) -> Vec<u8> { match self { Drawn::Angle(_) => crate::gl::picture(w as i32, h as i32), #[cfg(feature = "wgpu")] Drawn::Wgpu => crate::card::CARD.with_borrow_mut(|c| c.as_mut().unwrap().picture()) } }
    /// src/card.rs shows its picture as soon as it is whole.
    pub fn show(&self, since: Instant) { match self { Drawn::Angle(c) => c.show(since), #[cfg(feature = "wgpu")] Drawn::Wgpu => {} } }
    /// The game counts its own dots; the system stretches them over the window.
    pub fn size(&self, window: &Window, w: u32, _h: u32) { match self { #[cfg(target_os = "linux")] Drawn::Angle(c) => { let _ = window; c.size(w, _h) } #[cfg(not(target_os = "linux"))] Drawn::Angle(_) => dense(window, w), #[cfg(feature = "wgpu")] Drawn::Wgpu => crate::card::CARD.with_borrow_mut(|c| c.as_mut().unwrap().size(w, _h)) } }
}

struct Game { way: String, place: Arc<Where>, all: Option<(Engine, Drawn, Arc<Window>)>, last: Instant }
fn var(k: &str, or: &str) -> String { crate::switch(k).unwrap_or(or.into()) }

pub fn run(way: &str) {
    js::uptime();
    js::begin();
    let place = Arc::new(Where { repo: var("REPO", ".").into(), out: var("OUT", "native/out").into(), wide: 1920, high: 1080, dense: 1., city: "athens".into(), query: "?alone&q=high".into() });
    let _ = crate::files::PLACES.set((place.repo.clone(), place.out.clone()));
    let go = EventLoop::new().unwrap();
    go.set_control_flow(ControlFlow::Poll);
    go.run_app(&mut Game { way: way.into(), place, all: None, last: Instant::now() }).unwrap();
}

impl ApplicationHandler for Game {
    fn resumed(&mut self, l: &ActiveEventLoop) {
        if self.all.is_some() { return; }
        let w = Arc::new(l.create_window(Window::default_attributes().with_title("tarifas trial").with_resizable(false).with_inner_size(PhysicalSize::new(self.place.wide, self.place.high))).unwrap());
        let card = Drawn::new(&self.way, &w, (self.place.wide, self.place.high), false);
        let mut e = Engine::new(self.place.clone());
        card.join(&mut e);
        e.file("phone.js", &self.place.out.join("phone.js"));
        for f in ["browser.js", "sound.js", "ways.js", "measure.js", "game.js"] { e.file(f, &self.place.out.join(f)); }
        e.run("begin", &format!("setInterval(() => moves.splice(0), 50); measure({{ hour: {}, rain: {}, secs: {}, fill: {}, scale: {}, tell: host.tell }}).catch((e) => host.log('[measure] ' + e.stack))", var("HOUR", "13"), crate::switch("RAIN").is_ok(), var("SECS", "30"), var("FILL", "20"), var("SCALE", "0")));
        self.all = Some((e, card, w));
    }
    fn window_event(&mut self, l: &ActiveEventLoop, _: WindowId, e: WindowEvent) { if let WindowEvent::CloseRequested = e { l.exit() } }
    fn about_to_wait(&mut self, l: &ActiveEventLoop) {
        let Some((e, card, _)) = &mut self.all else { return };
        let from = Instant::now();
        while e.beat() && from.elapsed() < Duration::from_millis(25) {}
        e.picture(crate::js::uptime());
        let told = TOLD.take();
        let end = js::uptime() > var("LIVES", "240").parse::<f64>().unwrap() * 1e3;
        for t in &told { println!("{t}"); }
        if end || told.iter().any(|t| t.contains("\"measured\"")) {
            let (w, h) = (self.place.wide as i32, self.place.high as i32);
            if let Ok(to) = crate::switch("PIC") { let d = card.picture(w as u32, h as u32); save(&to, w, h, &d); }
            if end { println!("too long"); }
            println!("memory {} MB, scripts {:?}, pictures {:?}", memory(), e.heap(), crate::paper::weight());
            l.exit();
        }
        card.show(from);
        #[cfg(feature = "wgpu")] if let Drawn::Wgpu = card { crate::card::CARD.with_borrow_mut(|c| { let c = c.as_mut().unwrap(); if end || !told.is_empty() { println!("card {:.2} ms, {} draws, {} passes", c.ms, c.draws, c.passes); } (c.draws, c.passes) = (0, 0); }) }
        self.last = Instant::now();
    }
}
pub fn save(to: &str, w: i32, h: i32, d: &[u8]) {
    use skia_safe::*;
    let i = ImageInfo::new((w, h), ColorType::RGBA8888, AlphaType::Opaque, None);
    let i = images::raster_from_data(&i, Data::new_copy(d), w as usize * 4).unwrap();
    std::fs::write(to, i.encode(None, EncodedImageFormat::PNG, None).unwrap().as_bytes()).unwrap();
}
/// What the program has of the machine's memory, in MB, as the system counts it.
pub fn memory() -> u64 { weighs(std::process::id() as i32) }
pub fn weighs(_who: i32) -> u64 {
    // asked while playing: `footprint` would hold the game up for a tenth of a second
    #[cfg(target_os = "macos")]
    unsafe { let mut i: libc::rusage_info_v4 = std::mem::zeroed(); if libc::proc_pid_rusage(_who, libc::RUSAGE_INFO_V4, &mut i as *mut _ as *mut _) == 0 { return i.ri_phys_footprint >> 20; } }
    #[cfg(windows)]
    unsafe {
        use windows::Win32::{Foundation::CloseHandle, System::{ProcessStatus::*, Threading::*}};
        if let Ok(p) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, _who as u32) {
            let mut i = PROCESS_MEMORY_COUNTERS_EX::default();
            let ok = GetProcessMemoryInfo(p, &mut i as *mut _ as *mut _, size_of_val(&i) as u32).is_ok();
            let _ = CloseHandle(p);
            if ok { return i.PrivateUsage as u64 >> 20; }
        }
    }
    // with what lies in the swap, and without what is shared with others
    #[cfg(target_os = "linux")]
    if let Ok(s) = std::fs::read_to_string(format!("/proc/{_who}/status")) { return ["RssAnon:", "RssShmem:", "VmSwap:"].iter().filter_map(|k| s.lines().find_map(|l| l.strip_prefix(k))?.split_whitespace().next()?.parse::<u64>().ok()).sum::<u64>() >> 10; }
    0
}
/// What ANGLE draws on: the layer of the window's view on a Mac, the window itself on Windows.
#[cfg(target_os = "macos")]
fn under(w: &Window) -> *mut std::ffi::c_void {
    use objc2::{msg_send, rc::Retained, runtime::AnyObject};
    use raw_window_handle::{HasWindowHandle, RawWindowHandle};
    let RawWindowHandle::AppKit(h) = w.window_handle().unwrap().as_raw() else { unreachable!() };
    let view = h.ns_view.as_ptr() as *mut AnyObject;
    unsafe {
        let _: () = msg_send![view, setWantsLayer: true];
        let layer: Retained<AnyObject> = msg_send![view, layer];
        Retained::as_ptr(&layer) as *mut _
    }
}
/// So many dots across in the picture, whatever the screen has.
#[cfg(target_os = "macos")]
fn dense(window: &Window, wide: u32) {
    use objc2::{msg_send, runtime::AnyObject};
    let layer = under(window) as *mut AnyObject;
    let own: winit::dpi::LogicalSize<f64> = window.inner_size().to_logical(window.scale_factor());
    unsafe { let _: () = msg_send![layer, setContentsScale: wide as f64 / own.width.max(1.)]; }
}
#[cfg(windows)]
fn dense(_: &Window, _: u32) {}
#[cfg(windows)]
fn under(w: &Window) -> *mut std::ffi::c_void {
    use raw_window_handle::{HasWindowHandle, RawWindowHandle};
    let RawWindowHandle::Win32(h) = w.window_handle().unwrap().as_raw() else { unreachable!() };
    h.hwnd.get() as *mut _
}
#[cfg(target_os = "linux")]
fn under(w: &Window) -> *mut std::ffi::c_void { number(w) as *mut _ }
/// Of the window, as X counts them.
#[cfg(target_os = "linux")]
pub fn number(w: &Window) -> u32 {
    use raw_window_handle::{HasWindowHandle, RawWindowHandle};
    match w.window_handle().unwrap().as_raw() { RawWindowHandle::Xlib(h) => h.window as u32, RawWindowHandle::Xcb(h) => h.window.get(), _ => panic!("no X window") }
}
