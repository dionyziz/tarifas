//! Chrome's own engine (CEF), which comes along with the app: every distribution has another version of WebKitGTK, with other sounds and no microphone in many, and it cannot lie clear over what a card draws, on X11 and Wayland alike.
//! It paints without a window; src/over.rs lays that over the street. So nothing comes to it from the system by itself: we hand over the mouse, and the keys while something is written.
use super::{Told, inside, taken};
use crate::gl::over::SHEETS;
use cef::*;
use std::cell::{Cell, RefCell};
use std::io::{Read, Seek, Write};
use std::os::fd::AsRawFd;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicI32, AtomicU64, AtomicUsize, Ordering::Relaxed};
use std::sync::mpsc::{Receiver, Sender, channel};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use winit::event::{ElementState, MouseButton, MouseScrollDelta, WindowEvent};
use winit::keyboard::{Key, KeyCode, PhysicalKey};
use winit::platform::scancode::PhysicalKeyExtScancode;
use winit::window::{CursorIcon, Window};

/// Another of our processes that the engine starts for itself: never comes back for one of those.
pub fn helper() {
    if !std::env::args().any(|a| a.starts_with("--type=")) { return; }
    let _ = api_hash(sys::CEF_API_VERSION_LAST, 0);
    std::process::exit(execute_process(Some(args::Args::new().as_main_args()), Some(&mut Ours::new(None)), std::ptr::null_mut()).max(0));
}

/// The page's engine asks this now and then, and ends the whole program when a number comes back below zero. In the system's own answer they have 32 bits,
/// so that happens as soon as the program holds 2 GB, which the game does. The engine adds two of them, so each stays under half.
#[used]
static ANSWER: extern "C" fn() -> libc::mallinfo = mallinfo;
#[unsafe(no_mangle)]
pub extern "C" fn mallinfo() -> libc::mallinfo {
    let (m, fits) = (unsafe { libc::mallinfo2() }, |n: usize| n.min(i32::MAX as usize / 2) as i32);
    libc::mallinfo {
        arena: fits(m.arena), ordblks: fits(m.ordblks), smblks: fits(m.smblks), hblks: fits(m.hblks), hblkhd: fits(m.hblkhd),
        usmblks: fits(m.usmblks), fsmblks: fits(m.fsmblks), uordblks: fits(m.uordblks), fordblks: fits(m.fordblks), keepcost: fits(m.keepcost),
    }
}

const HOST: &str = "https://app.invalid/";
/// What the engine's own threads and ours both look at.
struct State { size: AtomicU64, scale: AtomicU64, cursor: AtomicUsize, process: AtomicI32, folded: AtomicBool, closed: AtomicBool }
static STATE: State = State { size: AtomicU64::new(0), scale: AtomicU64::new(0), cursor: AtomicUsize::new(0), process: AtomicI32::new(0), folded: AtomicBool::new(false), closed: AtomicBool::new(false) };
fn scale() -> f64 { f64::from_bits(STATE.scale.load(Relaxed)) }
/// In the page's own measure.
fn wide_high() -> (i32, i32) { let (s, k) = (STATE.size.load(Relaxed), scale()); ((((s >> 32) as f64 / k).round() as i32).max(1), (((s & 0xffff_ffff) as f64 / k).round() as i32).max(1)) }
fn word(s: &CefStringUserfree) -> String { CefString::from(s).to_string() }

wrap_app! {
    struct Ours { ready: Option<Sender<()>> }
    impl App {
        fn on_before_command_line_processing(&self, _process: Option<&CefString>, line: Option<&mut CommandLine>) {
            let Some(line) = line else { return };
            // the press that begins the game may be one on the street
            line.append_switch_with_value(Some(&"autoplay-policy".into()), Some(&"no-user-gesture-required".into()));
            // nothing that has to be locked away lies there, and asking for it would open a window for a password
            line.append_switch_with_value(Some(&"password-store".into()), Some(&"basic".into()));
            line.append_switch_with_value(Some(&"ozone-platform".into()), Some(&if std::env::var_os("DISPLAY").is_some() { "x11" } else { "wayland" }.into()));
            for s in ["no-first-run", "disable-background-networking", "disable-component-update", "disable-domain-reliability", "disable-sync"] { line.append_switch(Some(&s.into())); }
        }
        fn browser_process_handler(&self) -> Option<BrowserProcessHandler> { Some(Begins::new(self.ready.clone()?)) }
        fn render_process_handler(&self) -> Option<RenderProcessHandler> { Some(Beside::new()) }
    }
}
wrap_browser_process_handler! {
    struct Begins { ready: Sender<()> }
    impl BrowserProcessHandler { fn on_context_initialized(&self) { let _ = self.ready.send(()); } }
}
// ---- in the process that has the page in it: `app.tell`
wrap_render_process_handler! {
    struct Beside;
    impl RenderProcessHandler {
        fn on_context_created(&self, _browser: Option<&mut Browser>, frame: Option<&mut Frame>, context: Option<&mut V8Context>) {
            let (Some(frame), Some(all)) = (frame, context.and_then(|c| c.global())) else { return };
            if frame.is_main() == 0 { return; }
            say(frame, &format!("process {}", std::process::id()));
            let Some(mut app) = v8_value_create_object(None, None) else { return };
            let (tell, name) = (CefString::from("tell"), CefString::from("app"));
            app.set_value_bykey(Some(&tell), v8_value_create_function(Some(&tell), Some(&mut Tell::new(frame.clone()))).as_mut(), V8Propertyattribute::default());
            all.set_value_bykey(Some(&name), Some(&mut app), V8Propertyattribute::default());
        }
    }
}
wrap_v8_handler! {
    struct Tell { frame: Frame }
    impl V8Handler {
        fn execute(&self, _name: Option<&CefString>, _of: Option<&mut V8Value>, a: Option<&[Option<V8Value>]>, _back: Option<&mut Option<V8Value>>, _fault: Option<&mut CefString>) -> i32 {
            if let Some(Some(s)) = a.and_then(|a| a.first()) { say(&self.frame, &word(&s.string_value())); }
            1
        }
    }
}
fn say(frame: &Frame, s: &str) {
    let Some(mut m) = process_message_create(Some(&"tell".into())) else { return };
    if let Some(l) = m.argument_list() { l.set_string(0, Some(&s.into())); }
    frame.send_process_message(ProcessId::BROWSER, Some(&mut m));
}

// ---- in ours
wrap_client! {
    struct Looks { told: Sender<String>, made: Sender<Browser> }
    impl Client {
        fn render_handler(&self) -> Option<RenderHandler> { Some(Paints::new()) }
        fn life_span_handler(&self) -> Option<LifeSpanHandler> { Some(Lives::new(self.made.clone())) }
        fn display_handler(&self) -> Option<DisplayHandler> { Some(Shows::new()) }
        fn permission_handler(&self) -> Option<PermissionHandler> { Some(Allows::new()) }
        fn request_handler(&self) -> Option<RequestHandler> { Some(Watches::new()) }
        fn context_menu_handler(&self) -> Option<ContextMenuHandler> { Some(NoMenu::new()) }
        fn on_process_message_received(&self, _browser: Option<&mut Browser>, _frame: Option<&mut Frame>, _from: ProcessId, m: Option<&mut ProcessMessage>) -> i32 {
            let Some(l) = m.and_then(|m| m.argument_list()) else { return 0 };
            let s = word(&l.string(0));
            match s.strip_prefix("process ") { Some(id) => STATE.process.store(id.parse().unwrap_or(0), Relaxed), None => { let _ = self.told.send(s); } }
            1
        }
    }
}
wrap_render_handler! {
    struct Paints;
    impl RenderHandler {
        fn view_rect(&self, _browser: Option<&mut Browser>, r: Option<&mut Rect>) { if let Some(r) = r { let (w, h) = wide_high(); *r = Rect { x: 0, y: 0, width: w, height: h }; } }
        fn screen_info(&self, _browser: Option<&mut Browser>, i: Option<&mut ScreenInfo>) -> i32 {
            let Some(i) = i else { return 0 };
            let (w, h) = wide_high();
            (i.device_scale_factor, i.depth, i.depth_per_component) = (scale() as f32, 24, 8);
            (i.rect, i.available_rect) = (Rect { x: 0, y: 0, width: w, height: h }, Rect { x: 0, y: 0, width: w, height: h });
            1
        }
        fn screen_point(&self, _browser: Option<&mut Browser>, x: i32, y: i32, to_x: Option<&mut i32>, to_y: Option<&mut i32>) -> i32 {
            if let (Some(a), Some(b)) = (to_x, to_y) { (*a, *b) = ((x as f64 * scale()) as i32, (y as f64 * scale()) as i32); }
            1
        }
        fn on_popup_show(&self, _browser: Option<&mut Browser>, show: i32) { STATE.folded.store(show != 0, Relaxed); if show == 0 { SHEETS[1].lock().unwrap().shown = false; } }
        fn on_popup_size(&self, _browser: Option<&mut Browser>, r: Option<&Rect>) { if let Some(r) = r { let k = scale(); SHEETS[1].lock().unwrap().at = ((r.x as f64 * k).round() as i32, (r.y as f64 * k).round() as i32); } }
        fn on_paint(&self, _browser: Option<&mut Browser>, kind: PaintElementType, new: Option<&[Rect]>, dots: *const u8, w: i32, h: i32) {
            let folds = kind == PaintElementType::POPUP;
            if dots.is_null() || w < 1 || h < 1 || (folds && !STATE.folded.load(Relaxed)) { return; }
            let from = unsafe { std::slice::from_raw_parts(dots, (w * h * 4) as usize) };
            let mut s = SHEETS[folds as usize].lock().unwrap();
            s.shown = true;
            if (s.wide, s.high) != (w, h) { (s.wide, s.high, s.dots, s.new) = (w, h, from.to_vec(), Some([0, 0, w, h])); return; }
            for r in new.unwrap_or(&[]) {
                let [l, t, r, b] = [r.x.max(0), r.y.max(0), (r.x + r.width).min(w), (r.y + r.height).min(h)];
                if l >= r || t >= b { continue; }
                for y in t..b { let (a, z) = (((y * w + l) * 4) as usize, ((y * w + r) * 4) as usize); s.dots[a..z].copy_from_slice(&from[a..z]); }
                s.new = Some(match s.new { Some([a, c, d, e]) => [a.min(l), c.min(t), d.max(r), e.max(b)], None => [l, t, r, b] });
            }
        }
    }
}
wrap_life_span_handler! {
    struct Lives { made: Sender<Browser> }
    impl LifeSpanHandler {
        fn on_after_created(&self, browser: Option<&mut Browser>) { if let Some(b) = browser { let _ = self.made.send(b.clone()); } }
        fn on_before_close(&self, _browser: Option<&mut Browser>) { STATE.closed.store(true, Relaxed); }
        #[allow(clippy::too_many_arguments)]
        fn on_before_popup(&self, _browser: Option<&mut Browser>, _frame: Option<&mut Frame>, _id: i32, _to: Option<&CefString>, _name: Option<&CefString>, _how: WindowOpenDisposition, _hand: i32, _more: Option<&PopupFeatures>, _window: Option<&mut WindowInfo>, _client: Option<&mut Option<Client>>, _settings: Option<&mut BrowserSettings>, _extra: Option<&mut Option<DictionaryValue>>, _alone: Option<&mut i32>) -> i32 { 1 }
    }
}
wrap_display_handler! {
    struct Shows;
    impl DisplayHandler {
        fn on_cursor_change(&self, _browser: Option<&mut Browser>, _c: std::os::raw::c_ulong, kind: CursorType, _own: Option<&CursorInfo>) -> i32 {
            STATE.cursor.store(CURSORS.iter().position(|c| c.0 == kind).unwrap_or(0), Relaxed);
            1
        }
        fn on_console_message(&self, _browser: Option<&mut Browser>, _how: LogSeverity, m: Option<&CefString>, from: Option<&CefString>, line: i32) -> i32 { println!("[page] {} ({}:{line})", m.map(|m| m.to_string()).unwrap_or_default(), from.map(|m| m.to_string()).unwrap_or_default()); 1 }
    }
}
const CURSORS: [(CursorType, CursorIcon); 9] = [(CursorType::POINTER, CursorIcon::Default), (CursorType::HAND, CursorIcon::Pointer), (CursorType::IBEAM, CursorIcon::Text), (CursorType::EASTWESTRESIZE, CursorIcon::EwResize), (CursorType::GRAB, CursorIcon::Grab), (CursorType::GRABBING, CursorIcon::Grabbing), (CursorType::NOTALLOWED, CursorIcon::NotAllowed), (CursorType::HELP, CursorIcon::Help), (CursorType::CROSS, CursorIcon::Crosshair)];
/// The microphone, and nothing else that a page can ask for.
const MICROPHONE: u32 = 1;
wrap_permission_handler! {
    struct Allows;
    impl PermissionHandler {
        fn on_request_media_access_permission(&self, _browser: Option<&mut Browser>, _frame: Option<&mut Frame>, _who: Option<&CefString>, what: u32, back: Option<&mut MediaAccessCallback>) -> i32 { if let Some(b) = back { b.cont(what & MICROPHONE); } 1 }
        fn on_show_permission_prompt(&self, _browser: Option<&mut Browser>, _id: u64, _who: Option<&CefString>, what: u32, back: Option<&mut PermissionPromptCallback>) -> i32 {
            const STREAM: u32 = 1 << 12;
            if let Some(b) = back { b.cont(if what == STREAM { PermissionRequestResult::ACCEPT } else { PermissionRequestResult::DENY }); }
            1
        }
    }
}
wrap_request_handler! {
    struct Watches;
    impl RequestHandler {
        /// Our own page and never another one, which would have the way to the game and the microphone.
        fn on_before_browse(&self, _browser: Option<&mut Browser>, _frame: Option<&mut Frame>, asked: Option<&mut Request>, _by_hand: i32, _again: i32) -> i32 {
            let to = asked.map(|r| word(&r.url())).unwrap_or_default();
            i32::from(![HOST, "about:", "data:text/html"].iter().any(|own| to.starts_with(own)))
        }
        fn on_render_process_terminated(&self, _browser: Option<&mut Browser>, _how: TerminationStatus, code: i32, why: Option<&CefString>) { println!("[page] its process has ended: {code} {}", why.map(|w| w.to_string()).unwrap_or_default()); }
    }
}
wrap_context_menu_handler! {
    struct NoMenu;
    impl ContextMenuHandler { fn on_before_context_menu(&self, _browser: Option<&mut Browser>, _frame: Option<&mut Frame>, _at: Option<&mut ContextMenuParams>, menu: Option<&mut MenuModel>) { if let Some(m) = menu { m.clear(); } } }
}

// ---- the page's files: a scheme of our own would have to be said to every process; an address that nobody has does as well
wrap_scheme_handler_factory! {
    struct Files;
    impl SchemeHandlerFactory {
        fn create(&self, _browser: Option<&mut Browser>, _frame: Option<&mut Frame>, _scheme: Option<&CefString>, r: Option<&mut Request>) -> Option<ResourceHandler> {
            let url = word(&r?.url());
            let path = url.trim_start_matches(HOST).split(['?', '#']).next().unwrap_or("").to_string();
            // with everything after it, as an address has question marks of its own
            if let Some(far) = url.strip_prefix(HOST).and_then(|u| u.strip_prefix("_r/")) { return Some(super::station::tunes(far.into())); }
            Some(File::new(crate::files::read(&path, false).map(Arc::new), crate::files::sort(&path), Arc::new(AtomicUsize::new(0))))
        }
    }
}
wrap_resource_handler! {
    struct File { d: Option<Arc<Vec<u8>>>, sort: &'static str, at: Arc<AtomicUsize> }
    impl ResourceHandler {
        fn open(&self, _r: Option<&mut Request>, now: Option<&mut i32>, _back: Option<&mut Callback>) -> i32 { if let Some(n) = now { *n = 1; } 1 }
        fn response_headers(&self, r: Option<&mut Response>, many: Option<&mut i64>, _to: Option<&mut CefString>) {
            let (Some(r), Some(many)) = (r, many) else { return };
            r.set_status(if self.d.is_some() { 200 } else { 404 });
            r.set_mime_type(Some(&self.sort.into()));
            if self.sort.starts_with("text/") { r.set_charset(Some(&"utf-8".into())); }
            *many = self.d.as_ref().map_or(0, |d| d.len() as i64);
        }
        fn read(&self, to: *mut u8, room: i32, many: Option<&mut i32>, _back: Option<&mut ResourceReadCallback>) -> i32 {
            let (Some(d), Some(many)) = (&self.d, many) else { return 0 };
            let at = self.at.load(Relaxed);
            let n = (d.len() - at).min(room.max(0) as usize);
            unsafe { std::ptr::copy_nonoverlapping(d.as_ptr().add(at), to, n) };
            self.at.store(at + n, Relaxed);
            *many = n as i32;
            (n > 0) as i32
        }
    }
}

pub struct Page {
    host: BrowserHost,
    frame: Frame,
    window: *const Window,
    told: Told,
    came: Receiver<String>,
    writing: Cell<bool>,
    rects: RefCell<Vec<[f64; 4]>>,
    at: Cell<(f64, f64)>,
    over: Cell<bool>,
    held: Cell<u32>,
    mods: Cell<u32>,
    pressed: Cell<(Instant, f64, f64, i32)>,
    looked: Cell<Instant>,
    away: Cell<bool>,
    cursor: Cell<usize>,
}
impl Page {
    pub fn new(window: &Window, at: &str, told: Told) -> Page {
        let size = window.inner_size();
        STATE.scale.store(window.scale_factor().to_bits(), Relaxed);
        STATE.size.store((size.width as u64) << 32 | size.height as u64, Relaxed);
        let _ = api_hash(sys::CEF_API_VERSION_LAST, 0);
        let (own, keeps) = (std::env::current_exe().unwrap(), crate::files::browser());
        let beside = own.parent().unwrap();
        let path = |p: PathBuf| CefString::from(p.to_string_lossy().as_ref());
        let fenced = fence();
        println!("the page runs {}", if fenced { "behind a fence" } else { "without a fence: the system does not allow one" });
        let how = Settings {
            no_sandbox: !fenced as i32,
            browser_subprocess_path: path(own.clone()),
            resources_dir_path: path(beside.into()),
            locales_dir_path: path(beside.join("locales")),
            root_cache_path: path(keeps.clone()),
            cache_path: path(keeps),
            multi_threaded_message_loop: 1,
            windowless_rendering_enabled: 1,
            // the log is the program's own
            disable_signal_handlers: 1,
            log_severity: LogSeverity::ERROR,
            locale: "el".into(),
            accept_language_list: "el,en".into(),
            ..Default::default()
        };
        let (ready, is_ready) = channel();
        assert_eq!(initialize(Some(args::Args::new().as_main_args()), Some(&how), Some(&mut Ours::new(Some(ready))), std::ptr::null_mut()), 1, "the page's engine does not start: {}", get_exit_code());
        is_ready.recv_timeout(Duration::from_secs(60)).expect("the page's engine");
        register_scheme_handler_factory(Some(&"https".into()), Some(&"app.invalid".into()), Some(&mut Files::new()));
        let (say, came) = channel();
        let (made, is_made) = channel();
        let on = WindowInfo { windowless_rendering_enabled: 1, runtime_style: RuntimeStyle::ALLOY, ..Default::default() };
        browser_host_create_browser(Some(&on), Some(&mut Looks::new(say, made)), Some(&format!("{HOST}{at}").as_str().into()), Some(&BrowserSettings { windowless_frame_rate: 60, background_color: 0, ..Default::default() }), None, None);
        let browser = is_made.recv_timeout(Duration::from_secs(60)).expect("the page over the street");
        let now = Instant::now();
        Page { host: browser.host().unwrap(), frame: browser.main_frame().unwrap(), window, told, came, writing: Cell::new(false), rects: Default::default(), at: Cell::new((0., 0.)), over: Cell::new(false), held: Cell::new(0), mods: Cell::new(0), pressed: Cell::new((now, -9., -9., 0)), looked: Cell::new(now), away: Cell::new(false), cursor: Cell::new(0) }
    }
    fn window(&self) -> &Window { unsafe { &*self.window } } // the program keeps both, and lets go of the page first
    /// The one with the page in it.
    pub fn process(&self) -> i32 { STATE.process.load(Relaxed) }
    pub fn run(&self, script: &str) { self.frame.execute_java_script(Some(&script.into()), None, 0); }
    /// In every round: what the page has said, and whether the window is put away, which nobody tells there.
    pub fn turned(&self, news: &mut Vec<String>) -> bool {
        for s in self.came.try_iter() { match s.strip_prefix("taken ") { Some(list) => *self.rects.borrow_mut() = taken(list), None => (self.told)(&s) } }
        self.whose();
        if self.over.get() { self.shape(); }
        if self.looked.get().elapsed() > Duration::from_millis(300) {
            self.looked.set(Instant::now());
            let away = self.window().is_minimized().unwrap_or(false);
            if self.away.replace(away) != away { self.host.was_hidden(away as i32); news.push(format!("[\"seen\",{}]", !away)); }
        }
        self.away.get()
    }
    pub fn keys_to_page(&self) { self.writing.set(true); self.host.set_focus(1); }
    pub fn keys_to_street(&self) { self.writing.set(false); self.host.set_focus(0); }
    /// Whether this belongs to the page. What was pressed on one side is also let go there.
    /// held: the street has the mouse for itself, and where it was last means nothing.
    pub fn takes(&self, e: &WindowEvent, held: bool) -> bool {
        match e {
            WindowEvent::CursorMoved { .. } | WindowEvent::MouseInput { .. } | WindowEvent::MouseWheel { .. } if held => false,
            WindowEvent::Resized(s) => { if s.width > 0 { STATE.size.store((s.width as u64) << 32 | s.height as u64, Relaxed); self.host.was_resized(); } false }
            WindowEvent::ScaleFactorChanged { scale_factor, .. } => { STATE.scale.store(scale_factor.to_bits(), Relaxed); self.host.notify_screen_info_changed(); self.host.was_resized(); false }
            WindowEvent::Focused(on) => { if self.writing.get() { self.host.set_focus(*on as i32); } false }
            WindowEvent::ModifiersChanged(m) => { let m = m.state(); self.mods.set((m.shift_key() as u32) << 1 | (m.control_key() as u32) << 2 | (m.alt_key() as u32) << 3 | (m.super_key() as u32) << 7); false }
            WindowEvent::KeyboardInput { event, .. } if self.writing.get() => { self.key(event); true }
            WindowEvent::CursorMoved { position: p, .. } => { self.at.set((p.x, p.y)); if !self.whose() && self.over.get() { self.host.send_mouse_move_event(Some(&self.mouse()), 0); } self.over.get() }
            WindowEvent::MouseInput { state, button, .. } => {
                let down = *state == ElementState::Pressed;
                self.whose();
                if !self.over.get() { if down { self.keys_to_street(); } return false; }
                let (bit, which) = match button { MouseButton::Left => (1 << 4, MouseButtonType::LEFT), MouseButton::Right => (1 << 6, MouseButtonType::RIGHT), _ => return true };
                if down { self.keys_to_page(); }
                let ((x, y), (last, px, py, n)) = (self.at.get(), self.pressed.get());
                let near = last.elapsed() < Duration::from_millis(500) && (x - px).hypot(y - py) < 5. * scale();
                let n = if !down { n } else if near { n % 3 + 1 } else { 1 };
                if down { self.pressed.set((Instant::now(), x, y, n)); self.held.set(self.held.get() | bit); }
                self.host.send_mouse_click_event(Some(&self.mouse()), which, !down as i32, n);
                if !down { self.held.set(self.held.get() & !bit); }
                true
            }
            WindowEvent::MouseWheel { delta, .. } if self.over.get() => {
                // a notch is as far as in Chrome there
                let (x, y) = match delta { MouseScrollDelta::LineDelta(x, y) => (*x as f64 * 53., *y as f64 * 53.), MouseScrollDelta::PixelDelta(p) => (p.x / scale(), p.y / scale()) };
                self.host.send_mouse_wheel_event(Some(&self.mouse()), x as i32, y as i32);
                true
            }
            _ => false,
        }
    }
    fn mouse(&self) -> MouseEvent { let ((x, y), k) = (self.at.get(), scale()); MouseEvent { x: (x / k) as i32, y: (y / k) as i32, modifiers: self.mods.get() | self.held.get() } }
    /// The page says a moment after the mouse has stopped whether there is something to press under it, and no move comes any more. True if that has changed.
    fn whose(&self) -> bool {
        let ((x, y), k) = (self.at.get(), scale());
        // a list that folds out may reach over the street, and the page does not count it as its own
        let now = if self.held.get() != 0 { self.over.get() } else { STATE.folded.load(Relaxed) || inside(&self.rects.borrow(), x / k, y / k) };
        if self.over.replace(now) == now { return false; }
        self.host.send_mouse_move_event(Some(&self.mouse()), !now as i32);
        if !now { self.cursor.set(0); self.window().set_cursor(CursorIcon::Default); }
        true
    }
    fn shape(&self) { let c = STATE.cursor.load(Relaxed); if self.cursor.replace(c) != c { self.window().set_cursor(CURSORS[c].1); } }
    fn key(&self, e: &winit::event::KeyEvent) {
        // what is written with accents in two presses comes whole, as text of the second one
        let text: Vec<u16> = e.text.iter().flat_map(|t| t.encode_utf16()).filter(|c| *c >= 32 && *c != 127 || *c == 13).collect();
        let PhysicalKey::Code(code) = e.physical_key else { return };
        // X counts the keys from 8 on
        let mut k = KeyEvent { modifiers: self.mods.get(), windows_key_code: vk(code, &e.logical_key), native_key_code: e.physical_key.to_scancode().map_or(0, |c| c as i32 + 8), character: text.first().copied().unwrap_or(0), unmodified_character: text.first().copied().unwrap_or(0), focus_on_editable_field: 1, ..Default::default() };
        if e.state == ElementState::Released { k.type_ = KeyEventType::KEYUP; return self.host.send_key_event(Some(&k)); }
        k.type_ = KeyEventType::RAWKEYDOWN;
        self.host.send_key_event(Some(&k));
        if self.mods.get() & (1 << 2 | 1 << 7) != 0 { return; }
        k.type_ = KeyEventType::CHAR;
        for c in text { (k.windows_key_code, k.character, k.unmodified_character) = (c as i32, c, c); self.host.send_key_event(Some(&k)); }
    }
}
/// The engine goes by the numbers that Windows gives the keys.
fn vk(code: KeyCode, is: &Key) -> i32 {
    // letters by what they are and not by where they lie, or Ctrl+A would be another one on a French board. On a Greek one the place says it
    if let Key::Character(c) = is && let [c] = c.as_bytes() && c.is_ascii_alphanumeric() { return c.to_ascii_uppercase() as i32; }
    let name = format!("{code:?}");
    if let Some(c) = name.strip_prefix("Key").or(name.strip_prefix("Digit")) { return c.as_bytes()[0] as i32; }
    if let Some(n) = name.strip_prefix("Numpad").and_then(|n| n.parse::<i32>().ok()) { return 0x60 + n; }
    if let Some(n) = name.strip_prefix('F').and_then(|n| n.parse::<i32>().ok()) { return 0x6F + n; }
    use KeyCode::*;
    match code { Backspace => 8, Tab => 9, Enter | NumpadEnter => 13, ShiftLeft | ShiftRight => 16, ControlLeft | ControlRight => 17, AltLeft | AltRight => 18, Pause => 19, CapsLock => 20, Escape => 27, Space => 32, PageUp => 33, PageDown => 34, End => 35, Home => 36, ArrowLeft => 37, ArrowUp => 38, ArrowRight => 39, ArrowDown => 40, Insert => 45, Delete => 46, SuperLeft => 91, SuperRight => 92, NumpadMultiply => 0x6A, NumpadAdd => 0x6B, NumpadSubtract => 0x6D, NumpadDecimal => 0x6E, NumpadDivide => 0x6F, Semicolon => 0xBA, Equal => 0xBB, Comma => 0xBC, Minus => 0xBD, Period => 0xBE, Slash => 0xBF, Backquote => 0xC0, BracketLeft => 0xDB, Backslash => 0xDC, BracketRight => 0xDD, Quote => 0xDE, _ => 0 }
}
impl Drop for Page {
    /// Else its processes would be cut off, and with them what it has not written yet.
    fn drop(&mut self) {
        self.host.close_browser(1);
        let from = Instant::now();
        // without what a program does at its end: its processes are still at work, and it would fall over them
        while !STATE.closed.load(Relaxed) { if from.elapsed() > Duration::from_secs(3) { println!("the page does not close"); unsafe { libc::_exit(0) } } std::thread::sleep(Duration::from_millis(5)); }
    }
}
/// After everything that holds something of the engine's.
pub fn end() { shutdown(); }

/// Whether an ordinary user may build a room of their own there, which is what the engine keeps its processes in. Some distributions keep that for programs they know, and there the engine would give up.
fn fence() -> bool {
    unsafe {
        let (user, group) = (libc::getuid(), libc::getgid());
        let id = libc::fork();
        if id < 0 { return false; }
        if id == 0 {
            // only calls that are allowed between fork and the end
            let mut line = [0u8; 32];
            let mut write = |to: &std::ffi::CStr, id: u32| {
                let n = libc::snprintf(line.as_mut_ptr() as *mut _, 32, c"%u %u 1\n".as_ptr(), id, id);
                let f = libc::open(to.as_ptr(), libc::O_WRONLY);
                f >= 0 && libc::write(f, line.as_ptr() as *const _, n as usize) == n as isize
            };
            if libc::unshare(libc::CLONE_NEWUSER) != 0 { libc::_exit(1) }
            let f = libc::open(c"/proc/self/setgroups".as_ptr(), libc::O_WRONLY);
            if f >= 0 { libc::write(f, c"deny".as_ptr() as *const _, 4); }
            if !write(c"/proc/self/uid_map", user) || !write(c"/proc/self/gid_map", group) { libc::_exit(1) }
            // here Ubuntu says no, not before
            libc::_exit((libc::unshare(libc::CLONE_NEWPID | libc::CLONE_NEWNET) != 0) as i32)
        }
        let mut how = 1;
        libc::waitpid(id, &mut how, 0);
        libc::WIFEXITED(how) && libc::WEXITSTATUS(how) == 0
    }
}

/// For whatever we start: the engine leaves its lines to its processes open in it, and those would go on for as long as somebody could still speak to them.
pub fn apart(c: &mut std::process::Command) -> &mut std::process::Command {
    use std::os::unix::process::CommandExt;
    unsafe { c.pre_exec(|| {
        // to be closed when the program begins, as the one with which Rust tells of a failure is needed until then; older systems cannot do it at once
        if libc::syscall(libc::SYS_close_range, 3, u32::MAX, 4) != 0 { for f in 3..4096 { libc::fcntl(f, libc::F_SETFD, libc::FD_CLOEXEC); } }
        Ok(())
    }) }
}

/// In the browser that is theirs, and without the libraries that only we have brought (native/linux/start.sh).
pub fn open(url: &str) {
    let mut c = std::process::Command::new("xdg-open");
    if let Some(was) = std::env::var_os("OWN_LIBRARIES") { if was.is_empty() { c.env_remove("LD_LIBRARY_PATH"); } else { c.env("LD_LIBRARY_PATH", was); } }
    if let Err(e) = apart(c.arg(url).env_remove("OWN_LIBRARIES")).spawn() { println!("[open] {e}"); }
}

/// Held for as long as the program runs, with the number of its window in it.
static LOCK: Mutex<Option<std::fs::File>> = Mutex::new(None);
/// Whether the app is open already, and then that one comes to the front: two would write over each other's shift.
pub fn runs_already(_title: &str) -> bool {
    let at = crate::files::browser().with_file_name("open");
    let Ok(mut f) = std::fs::File::options().read(true).write(true).create(true).truncate(false).open(at) else { return false };
    let from = Instant::now();
    while unsafe { libc::flock(f.as_raw_fd(), libc::LOCK_EX | libc::LOCK_NB) } != 0 {
        // going to another city, the app starts itself again while it is still there, and the page's folder has room for one
        if std::env::var("AGAIN").is_ok() { if from.elapsed() > Duration::from_secs(10) { return false; } std::thread::sleep(Duration::from_millis(20)); continue; }
        let mut id = String::new();
        let _ = f.read_to_string(&mut id);
        if let Some(e) = id.trim().parse().ok().and_then(|id| front(id).err()) { println!("[front] {e}"); }
        return true;
    }
    // the engine leaves a lock of its own behind when it is cut off, and if the computer has another name by then, it asks the player in English what to do
    for f in ["Lock", "Socket", "Cookie"] { let _ = std::fs::remove_file(crate::files::browser().join(format!("Singleton{f}"))); }
    *LOCK.lock().unwrap() = Some(f);
    false
}
/// Tells the next one that starts which window is ours.
pub fn known(window: u32) { if let Some(f) = &mut *LOCK.lock().unwrap() { let _ = f.set_len(0).and_then(|_| f.rewind()).and_then(|_| write!(f, "{window}")); } }
fn front(window: u32) -> Result<(), Box<dyn std::error::Error>> {
    use x11rb::{connection::Connection, protocol::xproto::*};
    let (c, n) = x11rb::connect(None)?;
    let active = c.intern_atom(false, b"_NET_ACTIVE_WINDOW")?.reply()?.atom;
    // 2: as from a taskbar. A program that asks for itself only gets a blinking sign
    c.send_event(false, c.setup().roots[n].root, EventMask::SUBSTRUCTURE_REDIRECT | EventMask::SUBSTRUCTURE_NOTIFY, ClientMessageEvent::new(32, window, active, [2, 0, 0, 0, 0]))?;
    c.flush()?;
    // the server forgets what a connection asked for last when it closes too soon
    c.get_input_focus()?.reply()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    /// Not touched, so it takes no memory from the machine.
    #[test]
    fn more_than_2_gb_is_never_below_zero() {
        let all: Vec<_> = (0..3).map(|_| std::hint::black_box(unsafe { libc::malloc(1_500_000_000) })).collect();
        assert!(all.iter().all(|p| !p.is_null()));
        let m = super::mallinfo();
        assert!(m.hblkhd > 0 && m.arena + m.hblkhd > 0 && m.uordblks >= 0, "{} {} {}", m.arena, m.hblkhd, m.uordblks);
        for p in all { unsafe { libc::free(p) } }
    }
}
