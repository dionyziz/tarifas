//! The game as the player opens it: the street by Rust, the web's page clear on top, one window. The web's own code runs in src/js.rs and says what is in both.
//! WAY=wgpu draws by way C. DRIVE=<seconds> starts and drives by itself, takes pictures into SHOTS and ends, or does what the script in TRY says, which without DRIVE begins at the menu: for checks where nobody sits at the machine.
use crate::js::{self, Engine, PAGE, TOLD, WISHES, Where};
use crate::page::Page;
use crate::play::{Drawn, save};
use std::cell::RefCell;
use std::path::PathBuf;
use std::rc::Rc;
use std::sync::Arc;
use std::time::{Duration, Instant};
use winit::application::ApplicationHandler;
use winit::dpi::LogicalSize;
use winit::event::{DeviceEvent, DeviceId, ElementState, MouseButton, MouseScrollDelta, WindowEvent};
use winit::event_loop::{ActiveEventLoop, ControlFlow, EventLoop};
use winit::keyboard::{Key, PhysicalKey};
use winit::window::{CursorGrabMode, Fullscreen, Window, WindowId};

const TITLE: &str = "Ταρίφας";

struct App { place: (PathBuf, PathBuf), all: Option<All>, drive: Option<f32>, shots: usize, rate: Option<f64>, opened: Option<Instant> }
struct All { e: Engine, card: Drawn, page: Page, w: Arc<Window>, heard: Rc<RefCell<Vec<String>>>, news: Vec<String>, held: bool, at: (f64, f64), moved: bool, from: Instant, last: Instant, count: (u32, f32, f32), began: Option<Instant>, size: (u32, u32), line: Option<Line>, hand: Option<Instant>, shift: bool, round: crate::stall::Round, next: Instant, minute: Instant, hid: bool, probe: Option<crate::probe::Probe>, beat: f64, spared: (u32, Instant) }
/// The numbers in the corner (F8): since when, pictures, ms of the processor, ms of handing over, calls at that time.
struct Line { from: Instant, count: u32, own: f32, show: f32, calls: [u64; 7] }

pub fn run() {
    #[cfg(any(windows, target_os = "linux"))]
    if crate::page::runs_already(TITLE) { return; }
    log();
    js::uptime();
    #[cfg(windows)]
    if !crate::page::may_start(TITLE) { return; }
    let (repo, out) = place();
    println!("tarifas {} ({} {}, web {}) on {} {}", option_env!("COMMIT").unwrap_or("of today"), crate::about::IS.0, crate::about::IS.1, crate::about::WEBS, std::env::consts::OS, std::env::consts::ARCH);
    let _ = crate::files::PLACES.set((repo.clone(), out.clone()));
    if let Some(c) = crate::crash::last() { println!("[crash] the last run: {c}"); }
    crate::crash::begin();
    crate::follow::begin();
    println!("{:.0} ms until it is clear what is played", js::uptime());
    if std::env::var("AGAIN").is_err() { crate::files::forget("session"); }
    js::begin();
    #[cfg(target_os = "macos")]
    crate::page::alone();
    #[cfg(not(target_os = "linux"))]
    let go = EventLoop::new().unwrap();
    // also on Wayland, through its X: the card's library and the page's engine then need one way only, and the system still scales and moves the window
    #[cfg(target_os = "linux")]
    let go = { use winit::platform::x11::EventLoopBuilderExtX11; EventLoop::builder().with_x11().build().unwrap() };
    go.set_control_flow(ControlFlow::Poll);
    let drive = crate::switch("DRIVE").ok().and_then(|s| s.parse().ok());
    go.run_app(&mut App { place: (repo, out), all: None, drive, shots: 0, rate: crate::switch("RATE").ok().and_then(|s| s.parse().ok()), opened: None }).unwrap();
    #[cfg(target_os = "linux")]
    crate::page::end();
}
/// In the app everything lies in its Resources; beside a program that was only just built REPO and OUT say it.
fn place() -> (PathBuf, PathBuf) {
    if let (Ok(r), Ok(o)) = (crate::switch("REPO"), crate::switch("OUT")) { return (r.into(), o.into()); }
    let own = std::env::current_exe().unwrap();
    let all: PathBuf = if cfg!(target_os = "macos") { own.parent().unwrap().parent().unwrap().join("Resources") } else { own.parent().unwrap().into() };
    (all.join("game"), all.join("out"))
}
/// Nobody sees what an app prints: into the log with it, also what the system's libraries say. From a terminal as well, or a player who starts it there has nothing to send us. LOG=off for tools that read along.
fn log() {
    if std::env::var("LOG").as_deref() != Ok("off") {
        let at = crate::files::log();
        // a city change and a crash start one more each: with two, the run that somebody asks about is soon gone
        let before = |n: u32| if n == 0 { at.clone() } else { at.with_extension(format!("{n}.txt")) };
        for n in (1..5).rev() { let _ = std::fs::rename(before(n - 1), before(n)); }
        if let Ok(f) = std::fs::File::create(&at) {
            #[cfg(unix)] {
                use std::os::fd::AsRawFd;
                unsafe { libc::dup2(f.as_raw_fd(), 1); libc::dup2(f.as_raw_fd(), 2); }
            }
            #[cfg(windows)] {
                use std::os::windows::io::AsRawHandle;
                use windows::Win32::{Foundation::HANDLE, System::Console::*};
                for to in [STD_OUTPUT_HANDLE, STD_ERROR_HANDLE] { let _ = unsafe { SetStdHandle(to, HANDLE(f.as_raw_handle())) }; }
            }
            std::mem::forget(f);
        }
    }
    std::panic::set_hook(Box::new(|i| println!("[fault] {i}")));
}

impl ApplicationHandler for App {
    fn resumed(&mut self, l: &ActiveEventLoop) {
        if self.all.is_some() { return; }
        let mut how = Window::default_attributes().with_title(TITLE).with_inner_size(LogicalSize::new(1440., 860.)).with_min_inner_size(LogicalSize::new(640., 420.));
        if let Some(m) = l.primary_monitor().or(l.available_monitors().next()) { let s: LogicalSize<f64> = m.size().to_logical(m.scale_factor()); how = how.with_inner_size(LogicalSize::new((s.width * 0.88).max(640.), (s.height * 0.84).max(420.))); }
        #[cfg(windows)] {
            use winit::platform::windows::{IconExtWindows, WindowAttributesExtWindows};
            // the one that build.rs has put into the program
            let icon = |n| winit::window::Icon::from_resource(1, Some(winit::dpi::PhysicalSize::new(n, n))).ok();
            how = how.with_window_icon(icon(16)).with_taskbar_icon(icon(32));
        }
        #[cfg(target_os = "linux")] {
            use winit::platform::x11::WindowAttributesExtX11;
            // the name by which the desktop finds the entry in its menu, and with it the icon
            how = how.with_name("cab.tarifas.desktop", "cab.tarifas.desktop");
            if let Some(i) = std::fs::read(self.place.0.join("public/icons/icon-192.png")).ok().and_then(|d| image::load_from_memory(&d).ok()) { let i = i.into_rgba8(); let (w, h) = i.dimensions(); how = how.with_window_icon(winit::window::Icon::from_rgba(i.into_raw(), w, h).ok()); }
        }
        // for the tools: a window of this size
        if let Some((w, h)) = crate::switch("SIZE").ok().and_then(|s| { let (w, h) = s.split_once('x')?; Some((w.parse::<f64>().ok()?, h.parse::<f64>().ok()?)) }) { how = how.with_inner_size(LogicalSize::new(w, h)) }
        // Windows puts each new window a step lower than the last one, and this one is large enough to end below the taskbar
        #[cfg(windows)]
        if let (Some(m), Some(size)) = (l.primary_monitor(), how.inner_size) {
            let (all, own) = (m.size(), size.to_physical::<u32>(m.scale_factor()));
            how = how.with_position(winit::dpi::PhysicalPosition::new((all.width.saturating_sub(own.width) / 2) as i32, (all.height.saturating_sub(own.height) / 4) as i32));
        }
        let w = Arc::new(l.create_window(how).unwrap());
        let (size, dense) = (w.inner_size(), w.scale_factor());
        let points: LogicalSize<f64> = size.to_logical(dense);
        let card = Drawn::new(&crate::switch("WAY").unwrap_or("angle".into()), &w, (size.width, size.height), true);
        let city = std::env::var("CITY").ok().or_else(last).filter(|c| crate::follow::has(c)).unwrap_or("athens".into()); // the version of the last time may have had one more
        let place = Arc::new(Where { repo: self.place.0.clone(), out: self.place.1.clone(), wide: points.width as u32, high: points.height as u32, dense, city: city.clone(), query: std::env::var("QUERY").unwrap_or(if crate::net::SERVER.is_empty() { "?alone" } else { "" }.into()) });
        let mut e = Engine::new(place.clone());
        card.join(&mut e);
        for f in ["phone.js", "browser.js", "sound.js", "film.js", "ways.js", "mirror.js", "watch.js", "follow.js"] { e.code(f); }
        let heard = Rc::new(RefCell::new(vec![]));
        let to = heard.clone();
        let page = Page::new(&w, "_o/page.html", Box::new(move |s| to.borrow_mut().push(s.into())));
        w.focus_window();
        #[cfg(target_os = "linux")]
        crate::page::known(crate::play::number(&w));
        #[cfg(target_os = "macos")]
        crate::page::menu();
        e.code(&crate::follow::page_of(&city));
        println!("{:.0} ms until the game's code runs; {}x{} at {dense}", js::uptime(), size.width, size.height);
        let now = Instant::now();
        self.all = Some(All { e, card, page, w, heard, news: vec![], held: false, at: (0., 0.), moved: false, from: now, last: now, count: (0, 0., 0.), began: None, size: (size.width, size.height), line: None, hand: None, shift: false, round: crate::stall::Round::new(), next: now, minute: now, hid: false, probe: crate::probe::Probe::new(), beat: 0., spared: (0, now) });
        if let Some(a) = &mut self.all {
            a.e.watch();
            // a script that wants to see the menu first, and presses the button itself
            if crate::switch("TRY").is_ok() && self.drive.is_none() { a.e.run("menu", "{ const t = setInterval(() => globalThis.dbg && (clearInterval(t), host.tell('at the menu')), 200); }"); }
        }
    }
    fn window_event(&mut self, l: &ActiveEventLoop, _: WindowId, e: WindowEvent) {
        let Some(a) = &mut self.all else { return };
        #[cfg(any(windows, target_os = "linux"))]
        if a.page.takes(&e, a.held) { return; }
        if matches!(e, WindowEvent::KeyboardInput { .. } | WindowEvent::MouseInput { .. } | WindowEvent::CursorMoved { .. }) { a.hand.get_or_insert_with(Instant::now); }
        match e {
            WindowEvent::CloseRequested => { a.bye(); l.exit() }
            WindowEvent::Resized(_) | WindowEvent::ScaleFactorChanged { .. } => {
                let (s, d) = (a.w.inner_size(), a.w.scale_factor());
                let p: LogicalSize<f64> = s.to_logical(d);
                if p.width >= 1. { a.news.push(format!("[\"resize\",{},{},{d}]", p.width.round(), p.height.round())); a.news.push(format!("[\"full\",{}]", a.w.fullscreen().is_some())); }
            }
            // Page::turned knows better there
            WindowEvent::Focused(_) if cfg!(windows) => {}
            WindowEvent::Focused(on) => a.news.push(format!("[\"focus\",{on}]")),
            WindowEvent::Occluded(_) if cfg!(target_os = "linux") => {}
            WindowEvent::Occluded(hid) => { a.hid = hid; a.news.push(format!("[\"seen\",{}]", !hid)); }
            WindowEvent::ModifiersChanged(m) => { let m = m.state(); a.news.push(format!("[\"mods\",{},{},{},{}]", { a.shift = m.shift_key(); a.shift }, m.control_key(), m.alt_key(), m.super_key())); }
            WindowEvent::KeyboardInput { event, .. } => {
                let PhysicalKey::Code(code) = event.physical_key else { return };
                let name = match &event.logical_key { Key::Character(c) => c.to_string(), Key::Named(n) => { let n = format!("{n:?}"); if n == "Space" { " ".into() } else { n } } _ => String::new() };
                let code = match format!("{code:?}").as_str() { "SuperLeft" => "MetaLeft".into(), "SuperRight" => "MetaRight".into(), c => c.to_string() };
                // F8 is a key for music on most Macs
                if code == "F8" || code == "KeyN" && a.shift { if event.state == ElementState::Pressed && !event.repeat { a.numbers() } return; }
                let kind = if event.state == ElementState::Pressed { "keydown" } else { "keyup" };
                a.news.push(format!("[\"key\",\"{kind}\",\"{code}\",{},{}]", quoted(&name), event.repeat));
            }
            WindowEvent::CursorMoved { position, .. } => { let p = position.to_logical::<f64>(a.w.scale_factor()); a.at = (p.x, p.y); a.moved = true; }
            WindowEvent::MouseInput { state, button, .. } => {
                let b = match button { MouseButton::Left => 0, MouseButton::Middle => 1, MouseButton::Right => 2, _ => return };
                a.news.push(format!("[\"move\",{},{}],[\"press\",{b},{}]", a.at.0, a.at.1, state == ElementState::Pressed));
            }
            WindowEvent::MouseWheel { delta, .. } => { let (x, y) = match delta { MouseScrollDelta::LineDelta(x, y) => (x as f64 * 100., y as f64 * 100.), MouseScrollDelta::PixelDelta(p) => (p.x, p.y) }; a.news.push(format!("[\"wheel\",{},{}]", -x, -y)); }
            _ => {}
        }
    }
    fn device_event(&mut self, _: &ActiveEventLoop, _: DeviceId, e: DeviceEvent) {
        if let (Some(a), DeviceEvent::MouseMotion { delta: (x, y) }) = (&mut self.all, e) && a.held { a.hand.get_or_insert_with(Instant::now); a.news.push(format!("[\"turn\",{x},{y}]")); }
    }
    fn about_to_wait(&mut self, l: &ActiveEventLoop) {
        // AppKit empties its own only when something happens, and nothing does while somebody just drives
        let _pool = crate::gl::Pool::new();
        let Some(a) = &mut self.all else { return };
        #[cfg(target_os = "macos")]
        if crate::page::asked_to_quit() { a.bye(); println!("quit"); return crate::page::quit(); }
        #[cfg(any(windows, target_os = "linux"))]
        { a.hid = a.page.turned(&mut a.news); }
        if std::mem::take(&mut a.moved) && !a.held { a.news.push(format!("[\"move\",{},{}]", a.at.0, a.at.1)); a.page.run(&format!("globalThis.at&&at({},{})", a.at.0, a.at.1)); }
        for s in a.heard.take() {
            #[cfg(windows)]
            if crate::radio::hears(&s) { continue; }
            if let Some(s) = s.strip_prefix("page ") { a.e.tell("fromPage", s) } else if s == "numbers" { a.numbers() } else if s == "keys to the street" { a.page.keys_to_street() } else if s == "keys to the page" { a.page.keys_to_page() } else { println!("[page] {s}") }
        }
        #[cfg(windows)]
        for s in crate::radio::came() { a.page.run(&s); }
        if !a.news.is_empty() { let n = format!("[{}]", a.news.drain(..).collect::<Vec<_>>().join(",")); a.e.tell("fromWindow", &n); }
        a.round.part("the system");
        let from = Instant::now();
        let mut more = true;
        while more && from.elapsed() < Duration::from_millis(12) { more = a.e.beat(); }
        a.round.part("messages");
        // no more pictures than the screen shows: the swap does not wait on every Mac, and one without a fan gets hot and slow from it. A little more than that, or the two clocks would take turns in being late
        let beat = 1. / self.rate.unwrap_or_else(|| a.w.current_monitor().and_then(|m| m.refresh_rate_millihertz()).map_or(60., |r| r as f64 / 1e3).max(30.));
        let every = Duration::from_secs_f64(beat / 1.05);
        if from < a.next { std::thread::sleep((a.next - from).min(Duration::from_millis(2))); return a.round.part("rest"); }
        // after a late one the next would come early, and two beats close together are what it takes for a faster screen
        if js::uptime() < a.beat + beat * 980. { std::thread::sleep(Duration::from_millis(1)); return a.round.part("rest"); }
        a.next = (a.next + every).max(from);
        if let Some(p) = &mut a.probe && !a.e.probe(p) { a.probe = None; }
        // as in a browser: what nobody can see is not drawn, and everything else goes on
        // and the time it is told is the screen's beat, not the moment at which its turn came: from uneven steps it takes a screen of 60 pictures for one of 120, and gives up pixels to keep up with that
        let (now, beat) = (js::uptime(), beat * 1e3);
        a.beat += ((now - a.beat) / beat - 0.5).round().max(1.) * beat;
        a.beat = (a.beat + (now - beat / 2. - a.beat) * 0.02).min(now);
        if !a.hid { a.e.picture(a.beat); }
        a.round.part("picture");
        a.e.tell("mirror", "");
        for s in PAGE.take() { a.page.run(&format!("got({s})")); }
        a.round.part("page");
        #[cfg(target_os = "macos")]
        crate::page::served();
        for s in WISHES.take() {
            let (what, more) = s.split_once(' ').unwrap_or((&s, ""));
            match what {
                "size" => { let n: Vec<u32> = more.split(' ').filter_map(|n| n.parse().ok()).collect(); if let [w, h] = n[..] { a.size = (w, h); a.card.size(&a.w, w, h); } }
                "hold" => { a.held = a.w.set_cursor_grab(CursorGrabMode::Locked).or_else(|_| a.w.set_cursor_grab(CursorGrabMode::Confined)).is_ok(); a.w.set_cursor_visible(!a.held); }
                "free" => { let _ = a.w.set_cursor_grab(CursorGrabMode::None); a.w.set_cursor_visible(true); a.held = false; }
                "go" if crate::follow::has(more.split(' ').next().unwrap_or("")) => {
                    // then another of us takes over, as a browser would with the next page
                    a.bye();
                    crate::follow::hear("menu"); // it leaves by itself, which is no version that does not work
                    let (city, query) = more.split_once(' ').unwrap_or((more, ""));
                    let mut next = std::process::Command::new(std::env::current_exe().unwrap());
                    if query.is_empty() { next.env_remove("QUERY"); } else { next.env("QUERY", query); }
                    if let Err(e) = another(next.env("CITY", city)) { println!("[go] {e}") } else { return l.exit(); }
                }
                "full" => a.w.set_fullscreen(Some(Fullscreen::Borderless(None))),
                "small" => a.w.set_fullscreen(None),
                "copy" => copy(more),
                #[cfg(target_os = "macos")]
                "save" => if let Some((name, d)) = js::SAVE.take() { a.page.save(&name, &d) },
                "open" if address(more) && self.opened.is_none_or(|t| t.elapsed() > Duration::from_secs(1)) => {
                    self.opened = Some(Instant::now());
                    #[cfg(any(windows, target_os = "linux"))]
                    crate::page::open(more);
                    #[cfg(target_os = "macos")]
                    let _ = std::process::Command::new("open").arg(more).spawn();
                }
                // for the script in TRY: something to do in the web view, a picture of the whole screen (only the Mac has a program for that: SCREEN names another, native/tools/shot.cs)
                "page" if crate::switch("TRY").is_ok() => a.page.run(more),
                "shot" if crate::switch("TRY").is_ok() => { let _ = std::process::Command::new(if cfg!(target_os = "macos") { "screencapture".into() } else { crate::switch("SCREEN").unwrap_or("shot".into()) }).args(["-x", more]).spawn(); }
                "hang" if crate::switch("TRY").is_ok() => crate::gl::tape::hang(),
                "fault" if crate::switch("TRY").is_ok() => unsafe { std::hint::black_box(8 as *mut u32).write_volatile(1) },
                "panic" if crate::switch("TRY").is_ok() => { std::thread::spawn(|| panic!("on purpose")); }
                "end" if crate::switch("TRY").is_ok() => l.exit(),
                _ => println!("[wish] {s}"),
            }
        }
        for t in TOLD.take() { if let Some(n) = t.strip_prefix("numbers ") { a.page.run(&format!("numbers({})", quoted(n))); } println!("{:8.0} {t}", js::uptime()); if (t == "playing" || t == "at the menu") && let Ok(f) = crate::switch("TRY") { a.e.file("try", f.as_ref()) } if t == "playing" { a.began = Some(Instant::now()); crate::about::WEB.store(a.page.process(), std::sync::atomic::Ordering::Relaxed); } }
        let own = from.elapsed();
        if a.hid { a.hand = None; } else { a.card.show(a.hand.take().unwrap_or(from)); }
        a.count_picture(own, from.elapsed() - own);
        a.round.part("show");
        // behind the start page the game draws nothing, and then the screen does not hold us back either
        if !more && from.elapsed() < Duration::from_millis(3) { std::thread::sleep(Duration::from_millis(5)); }
        let ms = a.last.elapsed().as_secs_f32() * 1e3;
        a.last = Instant::now();
        a.round.end();
        a.count = (a.count.0 + 1, a.count.1.max(ms), a.count.2 + from.elapsed().as_secs_f32() * 1e3);
        let secs = a.from.elapsed().as_secs_f32();
        if secs > 10. { println!("{:8.0} {:.1} pictures a second, the slowest {:.0} ms, {:.1} ms each with the wait for the screen; {} MB, of it scripts {:?}, pictures {:?}; {} pages from the disk, heat {}, load {:.0}", js::uptime(), a.count.0 as f32 / secs, a.count.1, a.count.2 / a.count.0 as f32, crate::play::memory(), a.e.heap(), crate::paper::weight(), crate::stall::machine().0, crate::stall::machine().1, crate::stall::machine().2); a.from = Instant::now(); a.count = (0, 0., 0.); }
        if a.minute.elapsed().as_secs() >= 60 {
            a.minute = Instant::now();
            let ((card, swap, short), n) = (crate::stall::grown(), crate::gl::LIVE.each_ref().map(|n| n.load(std::sync::atomic::Ordering::Relaxed)));
            println!("{:8.0} [grown] {} MB, of it on the card {card}, scripts {:?}; web view {} MB; on the card {} buffers, {} textures, {} arrays, {} programs; the Mac has put {swap} MB aside, short of memory {short}", js::uptime(), crate::play::memory(), a.e.heap(), crate::play::weighs(a.page.process()), n[0], n[1], n[2], n[3]);
            a.page.run("globalThis.grown&&app.tell('[grown] '+grown())");
            // a browser lets the engine clear up while a page rests, and here it never does: 200 to 300 MB of what nobody needs any more
            if a.e.heap().0 > 300 { a.e.tidy_soon(); }
        }
        a.spare();
        if let Some(secs) = self.drive { self.by_itself(l, secs) }
    }
}
/// The city in which they drove the last time (`cookie` in web/browser.js), if there still is one of that name.
fn last() -> Option<String> {
    let kept = crate::files::kept("web")?;
    let city: String = kept.split_once("\"desktop-city\":\"")?.1.chars().take_while(|c| c.is_ascii_lowercase()).collect();
    crate::follow::has(&city).then_some(city)
}
/// What may be opened outside of the app, by the browser or the program for mail: a link that somebody has pressed, and never a file or another program.
fn address(s: &str) -> bool { (s.starts_with("https://") || s.starts_with("mailto:")) && !s.chars().any(|c| c.is_control() || c.is_whitespace() || "\"'<>|^`\\".contains(c)) }
/// One more of us, that goes on where this one ends.
pub fn another(next: &mut std::process::Command) -> std::io::Result<std::process::Child> {
    #[cfg(target_os = "linux")]
    let next = crate::page::apart(next);
    next.env("AGAIN", "1").spawn()
}
fn calls() -> [u64; 7] { std::array::from_fn(|i| crate::gl::MANY[i].load(std::sync::atomic::Ordering::Relaxed)) }
impl All {
    /// The end, as a browser tells a page of it. What the game keeps then is written a moment later (`kept` in web/browser.js), and what it tells the server has to leave. A second at most.
    fn bye(&mut self) {
        let from = Instant::now();
        self.e.tell("fromWindow", "[[\"bye\"]]");
        while from.elapsed() < Duration::from_millis(300) { self.e.beat(); std::thread::sleep(Duration::from_millis(5)); }
        if !crate::net::settle(Duration::from_secs(1).saturating_sub(from.elapsed())) { println!("[bye] the server has not taken everything") }
    }
    /// Less at once while the machine is short of memory, a step at a time, as each needs a while to show: first the largest size of the large pictures, which one hardly sees, then the game's own levels. It stays so until the end, or it would go up and down.
    fn spare(&mut self) {
        let (short, (steps, last)) = (crate::stall::shortage(), self.spared);
        // the system may say so all day long because of others: one step for that, and more only if we feel it
        if short == 0 || (short == 1 && steps > 0) || (steps > 0 && last.elapsed().as_secs() < 20) { return; }
        self.spared = (steps + 1, Instant::now());
        crate::paper::spare();
        self.e.tidy_soon();
        self.e.run("less", "{ const to = globalThis.dbg?.less?.(); if (to) host.log('[less] ' + to); }");
    }
    fn numbers(&mut self) {
        self.line = if self.line.is_some() { None } else { Some(Line { from: Instant::now(), count: 0, own: 0., show: 0., calls: calls() }) };
        self.page.run(&format!("numbers({})", if self.line.is_some() { "'…'" } else { "" }));
    }
    fn count_picture(&mut self, own: Duration, show: Duration) {
        let Some(l) = &mut self.line else { return };
        l.count += 1; l.own += own.as_secs_f32() * 1e3; l.show += show.as_secs_f32() * 1e3;
        let secs = l.from.elapsed().as_secs_f32();
        if secs < 1. { return; }
        let (n, now) = (l.count as f32, calls());
        let c: Vec<_> = (0..7).map(|i| (now[i] - l.calls[i]) as f32 / n).collect();
        let t = format!("{:.0} εικόνες/s · επεξεργαστής {:.1} ms · σχεδίαση {:.1} ms · αναμονή {:.1} ms · χέρι ως εικόνα {:.0} ms · κάρτα CARD ms · {:.0} σχέδια · {:.0} uniforms · {:.0} άλλες κλήσεις · {:.0} KB · {:.1} ερωτήσεις · {} MB · {}x{}", n / secs, l.own / n, c[4] / 1e3, l.show / n, c[6] / 1e3, c[0], c[1], c[2], c[3] / 1024., c[5], crate::play::memory(), self.size.0, self.size.1);
        *l = Line { from: Instant::now(), count: 0, own: 0., show: 0., calls: now };
        self.e.run("numbers", &format!("host.tell('numbers ' + {}.replace('CARD', ((globalThis.dbg?.view?.timer?.ms.all) || 0).toFixed(1).replace(/^0\\.0$/, '-')))", quoted(&t)));
    }
}
impl App {
    fn by_itself(&mut self, l: &ActiveEventLoop, secs: f32) {
        let Some(a) = &mut self.all else { return };
        let Some(began) = a.began else {
            if js::uptime() > 180e3 { println!("never came to the street"); l.exit(); }
            a.e.run("start", "if (globalThis.dbg && document.querySelector('.start.fit') && !globalThis.STARTED) { STARTED = 1; document.querySelector('.start').click(); setTimeout(() => host.tell('playing'), 3000); }");
            return;
        };
        let t = began.elapsed().as_secs_f32();
        if crate::switch("TRY").is_ok() { if t > secs { l.exit() } return; }
        let step = (t / 5.) as usize;
        if step > self.shots {
            self.shots = step;
            if a.line.is_none() { a.numbers() }
            // forward most of the time, a bend now and then
            let key = |down: bool, c: &str| format!("[\"key\",\"{}\",\"Key{c}\",\"{}\",false]", if down { "keydown" } else { "keyup" }, c.to_lowercase());
            match step % 6 { 0 => a.news.push(key(true, "D")), 1 => a.news.extend([key(false, "D"), key(true, "W")]), 4 => a.news.extend([key(false, "W"), key(true, "S")]), 5 => a.news.extend([key(false, "S"), key(true, "W")]), _ => {} }
            if let Ok(to) = crate::switch("SHOTS") { let (w, h) = a.size; save(&format!("{to}/{step}.png"), w as i32, h as i32, &a.card.picture(w, h)); }
        }
        if t > secs { a.e.run("end", "host.log(JSON.stringify({ at: [dbg.car.x, dbg.car.z], kmh: dbg.car.v * 3.6, cars: dbg.traffic.cars.length, squares: dbg.city.chunks.size }))"); l.exit(); }
    }
}
fn quoted(s: &str) -> String { format!("\"{}\"", s.chars().filter(|c| !c.is_control()).flat_map(|c| if matches!(c, '"' | '\\') { vec!['\\', c] } else { vec![c] }).collect::<String>()) }

/// Into the clipboard. There is no such thing there: whoever has copied something hands it out for as long as they run.
#[cfg(target_os = "linux")]
fn copy(text: &str) {
    thread_local! { static OURS: RefCell<Option<arboard::Clipboard>> = const { RefCell::new(None) }; }
    OURS.with_borrow_mut(|c| { if c.is_none() { *c = arboard::Clipboard::new().ok(); } match c.as_mut().map(|c| c.set_text(text)) { Some(Ok(())) => {} e => println!("[copy] {e:?}") } });
}
/// Into the clipboard, by the system's own small program.
#[cfg(not(target_os = "linux"))]
fn copy(text: &str) {
    use std::io::Write;
    let mut p = std::process::Command::new(if cfg!(windows) { "clip" } else { "pbcopy" });
    // an app that is opened from the Finder has no language set, and then pbcopy takes Greek for something else
    p.env("LC_CTYPE", "UTF-8").stdin(std::process::Stdio::piped());
    let bytes = if cfg!(windows) { [0xfeff].into_iter().chain(text.encode_utf16()).flat_map(u16::to_le_bytes).collect() } else { text.as_bytes().to_vec() };
    match p.spawn() { Ok(mut p) => { let _ = p.stdin.take().unwrap().write_all(&bytes); std::thread::spawn(move || p.wait()); } Err(e) => println!("[copy] {e}") }
}

#[cfg(test)]
mod tests {
    #[test]
    fn only_addresses_are_opened() {
        for yes in ["https://www.tarifas.cab/filoi?a=1&b=2", "mailto:hello@tarifas.cab"] { assert!(super::address(yes), "{yes}"); }
        for no in ["http://x/", "file:///etc/passwd", "/Applications/Calculator.app", "https://x/ -a Terminal", "x-apple.systempreferences:", "https://x/\"&calc"] { assert!(!super::address(no), "{no}"); }
    }
}
