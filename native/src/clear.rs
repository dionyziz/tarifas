//! First question of the trial: does the page lie clear over the picture, and do mouse and keys go to the right one of the two?
//! SECS ends it by itself. On a Mac it presses and types by itself, through the window's own way of handing events on.
use crate::page::Page;
use crate::stripes::Stripes;
use std::cell::{Cell, RefCell};
use std::rc::Rc;
use std::sync::Arc;
use std::time::Instant;
use winit::application::ApplicationHandler;
use winit::dpi::LogicalSize;
use winit::event::{ElementState, WindowEvent};
use winit::event_loop::{ActiveEventLoop, ControlFlow, EventLoop};
use winit::window::{Window, WindowId};

struct Game { all: Option<(Arc<Window>, Stripes, Page)>, from: Instant, n: u32, #[cfg_attr(windows, allow(dead_code))] step: usize, secs: f32, asked: Rc<Cell<Option<Instant>>>, ways: Rc<RefCell<Vec<f32>>>, street: Rc<Cell<bool>>, there: Rc<Cell<bool>> }

pub fn run() {
    let secs = crate::switch("SECS").ok().and_then(|s| s.parse().ok()).unwrap_or(20.);
    let go = EventLoop::new().unwrap();
    go.set_control_flow(ControlFlow::Poll);
    go.run_app(&mut Game { all: None, from: Instant::now(), n: 0, step: 0, secs, asked: Default::default(), ways: Default::default(), street: Default::default(), there: Default::default() }).unwrap();
}

impl ApplicationHandler for Game {
    fn resumed(&mut self, l: &ActiveEventLoop) {
        if self.all.is_some() { return; }
        let w = Arc::new(l.create_window(Window::default_attributes().with_title("tarifas trial").with_inner_size(LogicalSize::new(1000., 600.))).unwrap());
        let stripes = Stripes::new(w.clone());
        let (asked, ways, street, there) = (self.asked.clone(), self.ways.clone(), self.street.clone(), self.there.clone());
        let page = Page::new(&w, concat!("html:", include_str!("../web/clear.html")), Box::new(move |s| {
            if s.starts_with("page: answers") { if let Some(t) = asked.take() { ways.borrow_mut().push(t.elapsed().as_secs_f32() * 1e3); } return; }
            if s == "keys to the street" { street.set(true); }
            if s == "page: there" { there.set(true); }
            println!("{s}");
        }));
        w.focus_window();
        self.all = Some((w, stripes, page));
    }
    fn window_event(&mut self, l: &ActiveEventLoop, _: WindowId, e: WindowEvent) {
        let Some((_, stripes, _page)) = &mut self.all else { return };
        #[cfg(windows)]
        if _page.takes(&e) { return; }
        match e {
            WindowEvent::CloseRequested => l.exit(),
            WindowEvent::Resized(s) => stripes.resize(s.width, s.height),
            WindowEvent::MouseInput { state: ElementState::Pressed, .. } => println!("street: mouse down"),
            WindowEvent::KeyboardInput { event, .. } if event.state == ElementState::Pressed => println!("street: key {:?}", event.logical_key),
            _ => {}
        }
    }
    fn about_to_wait(&mut self, l: &ActiveEventLoop) {
        let Some((_w, stripes, page)) = &self.all else { return };
        if self.street.take() { page.keys_to_street(); }
        let t = self.from.elapsed().as_secs_f32();
        stripes.draw(t);
        self.n += 1;
        if !self.there.get() { return; }
        if self.asked.get().is_none() { self.asked.set(Some(Instant::now())); page.run("ask(0)"); }
        #[cfg(target_os = "macos")]
        if t > 4. + self.step as f32 * 0.4 { by_itself(_w, self.step); self.step += 1; }
        if t > self.secs {
            let mut w = self.ways.borrow_mut();
            w.sort_by(f32::total_cmp);
            println!("{:.0} pictures a second; to the page and back {:.1} ms in the middle, {:.1} at worst, of {}", self.n as f32 / t, w.get(w.len() / 2).unwrap_or(&0.), w.last().unwrap_or(&0.), w.len());
            l.exit();
        }
    }
}

#[cfg(target_os = "macos")]
fn by_itself(w: &Window, step: usize) {
    use objc2::MainThreadMarker;
    use objc2_app_kit::*;
    use objc2_foundation::{NSPoint, NSString};
    let app = NSApplication::sharedApplication(MainThreadMarker::new().unwrap());
    let size = w.inner_size().to_logical::<f64>(w.scale_factor());
    let Some(win) = app.windows().iter().find(|w| w.isVisible()) else { return };
    let press = |what: &str, x: f64, y: f64| {
        println!("-- press on {what}");
        for kind in [NSEventType::LeftMouseDown, NSEventType::LeftMouseUp] {
            let e = NSEvent::mouseEventWithType_location_modifierFlags_timestamp_windowNumber_context_eventNumber_clickCount_pressure(kind, NSPoint::new(x, size.height - y), NSEventModifierFlags::empty(), 0., win.windowNumber(), None, 0, 1, 1.).unwrap();
            app.postEvent_atStart(&e, false);
        }
    };
    let key = |c: &str, code: u16| {
        println!("-- key {c:?}");
        for kind in [NSEventType::KeyDown, NSEventType::KeyUp] {
            let s = NSString::from_str(c);
            let e = NSEvent::keyEventWithType_location_modifierFlags_timestamp_windowNumber_context_characters_charactersIgnoringModifiers_isARepeat_keyCode(kind, NSPoint::new(0., 0.), NSEventModifierFlags::empty(), 0., win.windowNumber(), None, &s, &s, false, code).unwrap();
            app.postEvent_atStart(&e, false);
        }
    };
    match step {
        0 => key("w", 13),
        1 => press("the street", 500., 300.),
        2 => press("the button", 110., 78.),
        3 => press("the clear note, which is only to be read", 900., 70.),
        4 => press("the box to write in", 120., size.height - 75.),
        5 => key("a", 0),
        6 => key("\u{1b}", 53),
        7 => key("w", 13),
        8 => press("the box again", 120., size.height - 75.),
        9 => key("b", 11),
        10 => press("the street", 500., 300.),
        11 => key("w", 13),
        _ => {}
    }
}
