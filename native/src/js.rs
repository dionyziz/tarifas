//! An engine of Chrome's for the web's code: one for the page and one for each of its workers, each on a thread of its own.
//! web/browser.js makes a browser of what is here.
use crate::paper::{self, More};
use std::cell::RefCell;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender, channel};
use std::sync::{Arc, OnceLock};
use std::time::{Duration, Instant};
use v8::{Local, PinScope, SharedRef, ValueDeserializerHelper, ValueSerializerHelper};

/// Where things lie and what the page is told of itself. wide, high: of the window, as the page counts, and dense: how many dots of the screen that is.
pub struct Where { pub repo: PathBuf, pub out: PathBuf, pub wide: u32, pub high: u32, pub dense: f64, pub query: String, pub city: String }
pub static FROM: OnceLock<Instant> = OnceLock::new();
pub fn uptime() -> f64 { FROM.get_or_init(Instant::now).elapsed().as_secs_f64() * 1e3 }

struct Msg { from: i32, bytes: Vec<u8>, stores: Vec<SharedRef<v8::BackingStore>>, come: Option<crate::net::Come> }
unsafe impl Send for Msg {} // the buffers have been taken from the engine that sends them
struct Me { id: i32, up: Option<Sender<Msg>>, own: Sender<Msg>, crew: HashMap<i32, Sender<Msg>>, hired: i32, place: Arc<Where> }
/// Instead of who sends it: the helper is to end.
const GO: i32 = i32::MIN;
thread_local! { static ME: RefCell<Option<Me>> = const { RefCell::new(None) }; }

type Args<'a> = v8::FunctionCallbackArguments<'a>;
type Back<'a> = v8::ReturnValue<'a, v8::Value>;

/// What the scripts find on `host`.
macro_rules! offered { ($to:ident) => { $to!(log uptime_ waited fetch open read text utf8 decode board dots dotsOf paint inside measure measures face forget weigh size worker fire say tell wish page png kept keep ask last ring shell film save follow); } }
macro_rules! words { ($($name:ident)*) => { /// The same, for src/follow.rs: a version of the web's code that asks for more is not played.
    pub const OFFERS: &[&str] = &[$(stringify!($name),)* "uptime", "query", "server", "city", "agent", "platform", "wide", "high", "dense", "gl"]; } }
offered!(words);

pub struct Engine { isolate: v8::OwnedIsolate, context: v8::Global<v8::Context>, inbox: Receiver<Msg>, over: bool }

pub fn begin() {
    // three asks for the same few hundred functions in every picture: compiled early, as in a page that has been open for a while
    v8::V8::set_flags_from_string("--max-old-space-size=4096");
    v8::V8::initialize_platform(v8::new_default_platform(0, false).make_shared());
    v8::V8::initialize();
}

impl Engine {
    pub fn new(place: Arc<Where>) -> Engine { Self::made(place, 0, None).0 }
    fn made(place: Arc<Where>, id: i32, up: Option<Sender<Msg>>) -> (Engine, Sender<Msg>) {
        let (own, inbox) = channel();
        let to_me = own.clone();
        ME.with(|m| *m.borrow_mut() = Some(Me { id, up, own, crew: HashMap::new(), hired: 0, place: place.clone() }));
        let mut isolate = v8::Isolate::new(v8::CreateParams::default());
        isolate.set_promise_reject_callback(unheard);
        let context = {
            v8::scope!(let scope, &mut isolate);
            let context = v8::Context::new(scope, Default::default());
            let scope = &mut v8::ContextScope::new(scope, context);
            let g = context.global(scope);
            let host = v8::Object::new(scope);
            macro_rules! host { ($($name:ident)*) => { $( set(scope, host, stringify!($name), $name); )* } }
            offered!(host);
            let up = v8::String::new(scope, "uptime").unwrap();
            let was = v8::String::new(scope, "uptime_").unwrap();
            let f = host.get(scope, was.into()).unwrap();
            host.set(scope, up.into(), f);
            for (k, v) in [("query", place.query.as_str()), ("server", crate::net::SERVER.as_str()), ("city", place.city.as_str()), ("agent", if cfg!(windows) { "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/159.0.0.0" } else if cfg!(target_os = "linux") { "Mozilla/5.0 (X11; Linux x86_64) Chrome/159.0.0.0" } else { "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/159.0.0.0" }), ("platform", if cfg!(windows) { "Win32" } else if cfg!(target_os = "linux") { "Linux x86_64" } else { "MacIntel" })] {
                let (k, v) = (v8::String::new(scope, k).unwrap(), v8::String::new(scope, v).unwrap());
                host.set(scope, k.into(), v.into());
            }
            for (k, v) in [("wide", place.wide), ("high", place.high)] {
                let (k, v) = (v8::String::new(scope, k).unwrap(), v8::Integer::new_from_unsigned(scope, v));
                host.set(scope, k.into(), v.into());
            }
            let (k, v) = (v8::String::new(scope, "dense").unwrap(), v8::Number::new(scope, place.dense));
            host.set(scope, k.into(), v.into());
            let k = v8::String::new(scope, "host").unwrap();
            g.set(scope, k.into(), host.into());
            for (as_, f) in [("uptime", "uptime"), ("log", "log"), ("readBytes", "read")] { // what phone.js calls them
                let (as_, f) = (v8::String::new(scope, as_).unwrap(), v8::String::new(scope, f).unwrap());
                let f = host.get(scope, f.into()).unwrap();
                g.set(scope, as_.into(), f);
            }
            v8::Global::new(scope, context)
        };
        (Engine { isolate, context, inbox, over: false }, to_me)
    }
    pub fn with<R>(&mut self, f: impl for<'s, 'i> FnOnce(&mut PinScope<'s, 'i>, Local<'s, v8::Object>) -> R) -> R {
        v8::scope!(let scope, &mut self.isolate);
        let context = Local::new(scope, &self.context);
        let scope = &mut v8::ContextScope::new(scope, context);
        let g = context.global(scope);
        f(scope, g)
    }
    /// MB that the scripts' own things take, and that the engine knows of outside.
    pub fn heap(&mut self) -> (usize, usize) { let h = self.isolate.get_heap_statistics(); (h.total_physical_size() >> 20, h.external_memory() >> 20) }
    pub fn run(&mut self, name: &str, code: &str) {
        self.with(|scope, _| {
            v8::tc_scope!(let scope, scope);
            let (n, c) = (v8::String::new(scope, name).unwrap(), v8::String::new(scope, code).unwrap());
            let o = v8::ScriptOrigin::new(scope, n.into(), 0, 0, false, 0, None, false, false, false, None);
            if v8::Script::compile(scope, c, Some(&o)).and_then(|s| s.run(scope)).is_none() {
                let e = scope.stack_trace().or(scope.exception()).map(|e| e.to_rust_string_lossy(scope));
                eprintln!("[{name}] {}", e.unwrap_or_default());
            }
        })
    }
    /// One of those that web/bundle.mjs has made.
    pub fn code(&mut self, name: &str) {
        let d = crate::files::read(&format!("_o/{name}"), false).unwrap_or_else(|| panic!("no {name}"));
        self.run(name, &String::from_utf8_lossy(&d));
    }
    pub fn file(&mut self, name: &str, at: &std::path::Path) {
        let code = std::fs::read_to_string(at).unwrap_or_else(|e| panic!("{}: {e}", at.display()));
        self.run(name, &code);
    }
    fn call(&mut self, name: &str, n: Option<f64>) -> bool {
        self.with(|scope, g| {
            let k = v8::String::new(scope, name).unwrap();
            let Some(f) = g.get(scope, k.into()).and_then(|f| Local::<v8::Function>::try_from(f).ok()) else { return false };
            let a: Vec<Local<v8::Value>> = n.map(|n| v8::Number::new(scope, n).into()).into_iter().collect();
            f.call(scope, g.into(), &a).is_some_and(|r| r.boolean_value(scope))
        })
    }
    /// Hands a text to one of the functions of web/mirror.js.
    pub fn tell(&mut self, name: &str, text: &str) {
        self.with(|scope, g| {
            v8::tc_scope!(let scope, scope);
            let (k, t) = (v8::String::new(scope, name).unwrap(), v8::String::new(scope, text).unwrap());
            let Some(f) = g.get(scope, k.into()).and_then(|f| Local::<v8::Function>::try_from(f).ok()) else { return };
            if f.call(scope, g.into(), &[t.into()]).is_none() { let e = scope.stack_trace().or(scope.exception()).map(|e| e.to_rust_string_lossy(scope)); println!("[{name}] {}", e.unwrap_or_default()); }
        })
    }
    fn hear(&mut self, m: Msg) {
        if m.from == GO { self.over = true; return; }
        if let Some(c) = m.come { return self.come(c); }
        self.with(|scope, g| {
            let d = v8::ValueDeserializer::new(scope, Box::new(Wire), &m.bytes);
            for (i, s) in m.stores.iter().enumerate() { let b = v8::ArrayBuffer::with_backing_store(scope, s); d.transfer_array_buffer(i as u32, b); }
            let context = scope.get_current_context();
            d.read_header(context);
            let Some(v) = d.read_value(context) else { eprintln!("[wire] cannot be read"); return };
            let k = v8::String::new(scope, "heard").unwrap();
            let f = Local::<v8::Function>::try_from(g.get(scope, k.into()).unwrap()).unwrap();
            let id = v8::Integer::new(scope, m.from);
            f.call(scope, g.into(), &[id.into(), v]);
        })
    }
    /// fromNet(for whom, what, number, sort, bytes) in web/browser.js.
    fn come(&mut self, c: crate::net::Come) {
        self.with(|scope, g| {
            let k = v8::String::new(scope, "fromNet").unwrap();
            let Some(f) = g.get(scope, k.into()).and_then(|f| Local::<v8::Function>::try_from(f).ok()) else { return };
            let a: [Local<v8::Value>; 5] = [v8::Number::new(scope, c.id).into(), v8::String::new(scope, c.what).unwrap().into(), v8::Integer::new(scope, c.n).into(), v8::String::new(scope, &c.sort).unwrap().into(), buffer(scope, c.d).into()];
            f.call(scope, g.into(), &a);
        })
    }
    /// Whatever has come and is due. Returns whether there is more to do at once.
    pub fn beat(&mut self) -> bool {
        for _ in 0..8 { match self.inbox.try_recv() { Ok(m) => self.hear(m), Err(_) => break } }
        if matches!(ME.with(|m| m.borrow().as_ref().map(|m| m.id)), Some(0)) { while let Ok(c) = crate::net::COME.1.lock().unwrap().try_recv() { self.come(c) } }
        let p = v8::V8::get_current_platform();
        while v8::Platform::pump_message_loop(&p, &mut self.isolate, false) {}
        self.call("beat", None)
    }
    /// Everything that nobody needs any more, at once: it stands still for that.
    pub fn tidy(&mut self) { self.isolate.low_memory_notification(); }
    /// The same bit by bit, between the pictures.
    pub fn tidy_soon(&mut self) { self.isolate.memory_pressure_notification(v8::MemoryPressureLevel::Moderate); }
    /// For src/stall.rs: only this engine, not the helpers.
    pub fn watch(&mut self) { crate::stall::listen(&mut self.isolate); }
    pub fn probe(&mut self, p: &mut crate::probe::Probe) -> bool { p.turn(&mut self.isolate, &self.context) }
    pub fn picture(&mut self, now: f64) { self.call("picture", Some(now)); }
}

fn work(place: Arc<Where>, id: i32, name: String, up: Sender<Msg>, hand: Sender<Sender<Msg>>) {
    let (mut e, to_me) = Engine::made(place.clone(), id, Some(up));
    let _ = hand.send(to_me);
    e.run("worker", "globalThis.WORKER = true");
    for f in ["phone.js", "browser.js", &format!("{name}.js")] { e.code(f); }
    // what a helper has built with lies there until it builds again, and only its own engine can clear that away
    let (mut busy, mut idle) = (true, Instant::now());
    while !e.over {
        let more = e.beat();
        match e.inbox.recv_timeout(Duration::from_millis(if more { 0 } else { 4 })) { Ok(m) => { e.hear(m); (busy, idle) = (true, Instant::now()); } Err(RecvTimeoutError::Timeout) => {} Err(_) => return }
        if busy && idle.elapsed() > Duration::from_secs(if crate::stall::short() { 1 } else { 5 }) { e.tidy(); busy = false; }
    }
    // its pictures are not in its engine
    e.run("end", "globalThis.leave?.()");
}

/// The bytes of a message from one engine to another.
struct Wire;
impl v8::ValueSerializerImpl for Wire {
    fn throw_data_clone_error<'s>(&self, scope: &mut PinScope<'s, '_>, m: Local<'s, v8::String>) { let e = v8::Exception::error(scope, m); scope.throw_exception(e); }
}
impl v8::ValueDeserializerImpl for Wire {}

/// host.say(whom, what, buffers that go along): -1 is whoever has made this engine.
#[allow(non_snake_case)]
fn say<'s>(scope: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) {
    let to = a.get(0).int32_value(scope).unwrap_or(-1);
    let ser = v8::ValueSerializer::new(scope, Box::new(Wire));
    let mut along = vec![];
    if let Ok(l) = Local::<v8::Array>::try_from(a.get(2)) {
        for i in 0..l.length() { if let Some(b) = l.get_index(scope, i).and_then(|v| Local::<v8::ArrayBuffer>::try_from(v).ok()) { ser.transfer_array_buffer(along.len() as u32, b); along.push(b); } }
    }
    ser.write_header();
    if ser.write_value(scope.get_current_context(), a.get(1)) != Some(true) { return; }
    let stores = along.iter().map(|b| { let s = b.get_backing_store(); b.detach(None); s }).collect();
    let bytes = ser.release();
    ME.with(|m| {
        let m = m.borrow();
        let m = m.as_ref().unwrap();
        let whom = if to < 0 { m.up.as_ref() } else { m.crew.get(&to) };
        if let Some(w) = whom { let _ = w.send(Msg { from: if to < 0 { m.id } else { -1 }, bytes, stores, come: None }); }
    });
}
fn worker<'s>(scope: &mut PinScope<'s, '_>, a: Args<'s>, mut r: Back) {
    let name = a.get(0).to_rust_string_lossy(scope);
    if !name.ends_with("worker") || !crate::follow::knows(&format!("_o/{name}.js")) { return println!("[worker] {name}?"); }
    ME.with(|m| {
        let mut m = m.borrow_mut();
        let m = m.as_mut().unwrap();
        m.hired += 1;
        let id = m.hired;
        let (tx, rx) = channel();
        let (place, up) = (m.place.clone(), m.own.clone());
        std::thread::Builder::new().name(format!("{name} {id}")).stack_size(16 << 20).spawn(move || work(place, id, name, up, tx)).unwrap();
        m.crew.insert(id, rx.recv().unwrap());
        r.set_int32(id);
    });
}

/// host.fire(which): without this its thread and its engine would stay for good.
fn fire<'s>(scope: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) {
    let id = a.get(0).int32_value(scope).unwrap_or(0);
    if let Some(w) = ME.with(|m| m.borrow_mut().as_mut().unwrap().crew.remove(&id)) { let _ = w.send(Msg { from: GO, bytes: vec![], stores: vec![], come: None }); }
}

fn set<'s>(scope: &mut PinScope<'s, '_>, o: Local<'s, v8::Object>, name: &str, f: impl v8::MapFnTo<v8::FunctionCallback>) {
    let (k, f) = (v8::String::new(scope, name).unwrap(), v8::Function::new(scope, f).unwrap());
    o.set(scope, k.into(), f.into());
}
pub fn bytes_of(v: Local<v8::Value>) -> Option<Vec<u8>> {
    if let Ok(v) = Local::<v8::ArrayBufferView>::try_from(v) { let mut d = vec![0; v.byte_length()]; v.copy_contents(&mut d); return Some(d); }
    let b = Local::<v8::ArrayBuffer>::try_from(v).ok()?;
    Some(b.data().map(|p| unsafe { std::slice::from_raw_parts(p.as_ptr() as *const u8, b.byte_length()) }.to_vec()).unwrap_or_default())
}
pub fn buffer<'s>(scope: &mut PinScope<'s, '_>, d: Vec<u8>) -> Local<'s, v8::ArrayBuffer> {
    let s = v8::ArrayBuffer::new_backing_store_from_vec(d).make_shared();
    v8::ArrayBuffer::with_backing_store(scope, &s)
}
fn ints<'s, const N: usize>(scope: &mut PinScope<'s, '_>, a: &Args<'s>, from: i32) -> [i32; N] { std::array::from_fn(|i| a.get(from + i as i32).int32_value(scope).unwrap_or(0)) }

fn log<'s>(scope: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) { println!("{:8.0} {}", uptime(), a.get(0).to_rust_string_lossy(scope)); }
/// Else a press that fails does so without a word. Some of these are caught a moment later.
extern "C" fn unheard(m: v8::PromiseRejectMessage) {
    if m.get_event() != v8::PromiseRejectEvent::PromiseRejectWithNoHandler { return; }
    v8::callback_scope!(unsafe scope, &m);
    let Some(v) = m.get_value() else { return };
    let v = v8::Local::<v8::Object>::try_from(v).ok().and_then(|o| { let k = v8::String::new(scope, "stack").unwrap(); o.get(scope, k.into()) }).filter(|s| s.is_string()).unwrap_or(v);
    println!("{:8.0} [unheard] {}", uptime(), v.to_rust_string_lossy(scope).chars().take(300).collect::<String>().replace('\n', " "));
}
fn uptime_<'s>(_: &mut PinScope<'s, '_>, _: Args<'s>, mut r: Back) { r.set_double(uptime()); }
/// Milliseconds, all in all, that this thread has stood still for the drawing one.
fn waited<'s>(_: &mut PinScope<'s, '_>, _: Args<'s>, mut r: Back) { r.set_double(crate::stall::WAITED.load(std::sync::atomic::Ordering::Relaxed) as f64 / 1e3); }
/// What the script that measures has to say to the program.
fn tell<'s>(scope: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) { TOLD.with(|t| t.borrow_mut().push(a.get(0).to_rust_string_lossy(scope))); }
fn wish<'s>(scope: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) { WISHES.with(|t| t.borrow_mut().push(a.get(0).to_rust_string_lossy(scope))); }
fn page<'s>(scope: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) { PAGE.with(|t| t.borrow_mut().push(a.get(0).to_rust_string_lossy(scope))); }
fn png<'s>(scope: &mut PinScope<'s, '_>, a: Args<'s>, mut r: Back) { let [id] = ints(scope, &a, 0); r.set(v8::String::new(scope, &paper::png(id as u32)).unwrap().into()); }
/// localStorage and sessionStorage, and no other of the app's own files: the cookie is in one of them, and which web is played.
fn drawer(name: &str) -> bool { ["web", "local", "session"].contains(&name) }
fn kept<'s>(scope: &mut PinScope<'s, '_>, a: Args<'s>, mut r: Back) { match Some(a.get(0).to_rust_string_lossy(scope)).filter(|n| drawer(n)).and_then(|n| crate::files::kept(&n)) { Some(s) => r.set(v8::String::new(scope, &s).unwrap().into()), None => r.set_null() } }
fn keep<'s>(scope: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) { let name = a.get(0).to_rust_string_lossy(scope); if drawer(&name) { crate::files::keep(&name, &a.get(1).to_rust_string_lossy(scope)) } }
/// host.follow(what): see follow.rs.
fn follow<'s>(scope: &mut PinScope<'s, '_>, a: Args<'s>, mut r: Back) { r.set_bool(crate::follow::hear(&a.get(0).to_rust_string_lossy(scope))); }
// what the game wants of the window (`size 1920 1080`, `hold`, `free`, `full`, `small`, `open https://...`), and what the page is to be told
thread_local! { pub static WISHES: RefCell<Vec<String>> = const { RefCell::new(vec![]) }; pub static PAGE: RefCell<Vec<String>> = const { RefCell::new(vec![]) }; }
thread_local! { pub static TOLD: RefCell<Vec<String>> = const { RefCell::new(vec![]) }; }
/// host.ask(for whom, method, path, [name, value, ...], bytes)
fn ask<'s>(scope: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) {
    let id = a.get(0).number_value(scope).unwrap_or(0.);
    let mut heads = vec![];
    if let Ok(l) = Local::<v8::Array>::try_from(a.get(3)) { for i in 0..l.length() / 2 { let at = |k| l.get_index(scope, k).map(|v| v.to_rust_string_lossy(scope)).unwrap_or_default(); heads.push((at(i * 2), at(i * 2 + 1))); } }
    crate::net::ask(id, a.get(1).to_rust_string_lossy(scope), a.get(2).to_rust_string_lossy(scope), heads, bytes_of(a.get(4)).unwrap_or_default());
}
thread_local! { static FILM: RefCell<Option<Box<dyn crate::film::Writer>>> = const { RefCell::new(None) }; pub static SAVE: RefCell<Option<(String, Vec<u8>)>> = const { RefCell::new(None) }; }
/// host.film(what, ...): see web/film.js.
fn film<'s>(scope: &mut PinScope<'s, '_>, a: Args<'s>, mut r: Back) {
    let what = a.get(0).to_rust_string_lossy(scope);
    if what == "able" { return r.set_bool(crate::film::ABLE); }
    if what == "begin" { let [w, h, rate, bits] = ints(scope, &a, 1); let f = crate::film::begin(w, h, rate, bits); r.set_bool(f.is_some()); return FILM.set(f); }
    if what == "close" { return FILM.set(None); }
    FILM.with_borrow_mut(|f| {
        let Some(f) = f else { return };
        match what.as_str() {
            "picture" => { let [id] = ints(scope, &a, 1); let at = a.get(2).number_value(scope).unwrap_or(0.) as i64; let [whole] = ints(scope, &a, 3); r.set_bool(f.picture(&mut |d, row| paper::blue(id as u32, d, row), at, whole != 0)); }
            "waits" => r.set_uint32(f.waits() as u32),
            "broken" => r.set_bool(f.broken()),
            "end" => f.end(),
            "head" => { let b = buffer(scope, f.head()); r.set(b.into()); }
            "take" => {
                let l: Vec<Local<v8::Value>> = f.take().into_iter().map(|p| { let (whole, at, b) = (v8::Boolean::new(scope, p.whole).into(), v8::Number::new(scope, p.at as f64).into(), buffer(scope, p.data).into()); v8::Array::new_with_elements(scope, &[whole, at, b]).into() }).collect();
                r.set(v8::Array::new_with_elements(scope, &l).into());
            }
            _ => {}
        }
    });
}
/// host.save(name, bytes): the player says where to.
fn save<'s>(scope: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) { let name = a.get(0).to_rust_string_lossy(scope); if [".mp4", ".webm", ".jpg", ".png"].iter().any(|e| name.ends_with(e)) && let Some(d) = bytes_of(a.get(1)) { SAVE.set(Some((name, d))); WISHES.with(|t| t.borrow_mut().push("save".into())); } }
// see about.rs
fn shell<'s>(scope: &mut PinScope<'s, '_>, _: Args<'s>, mut r: Back) { r.set(v8::String::new(scope, &crate::about::shell()).unwrap().into()); }
/// host.last(path, sort, bytes): see net.rs
fn last<'s>(scope: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) { crate::net::last(a.get(0).to_rust_string_lossy(scope), a.get(1).to_rust_string_lossy(scope), bytes_of(a.get(2)).unwrap_or_default()); }
/// host.ring(for whom, address) opens a line, host.ring(for whom, null, what) says something on it, and nothing hangs up.
fn ring<'s>(scope: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) {
    use crate::net::Say;
    let id = a.get(0).number_value(scope).unwrap_or(0.);
    if a.get(1).is_string() { return crate::net::ring(id, a.get(1).to_rust_string_lossy(scope)); }
    let what = a.get(2);
    crate::net::say(id, if what.is_string() { Say::Text(what.to_rust_string_lossy(scope)) } else if let Some(d) = bytes_of(what) { Say::Bytes(d) } else { Say::Close });
}
/// host.fetch(for whom, file) and host.open(for whom, picture): the answer comes by fromNet.
fn fetch<'s>(scope: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) {
    let id = a.get(0).number_value(scope).unwrap_or(0.);
    let own = ME.with(|m| m.borrow().as_ref().filter(|m| m.id != 0).map(|m| m.own.clone()));
    let to: crate::net::To = match own { Some(own) => Box::new(move |c| { let _ = own.send(Msg { from: 0, bytes: vec![], stores: vec![], come: Some(c) }); }), None => Box::new(crate::net::to_page) };
    crate::net::fetch(id, a.get(1).to_rust_string_lossy(scope), to);
}
fn open<'s>(scope: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) { let id = a.get(0).number_value(scope).unwrap_or(0.); crate::net::open(id, bytes_of(a.get(1)).unwrap_or_default()); }
fn read<'s>(scope: &mut PinScope<'s, '_>, a: Args<'s>, mut r: Back) {
    let p = a.get(0).to_rust_string_lossy(scope);
    if !crate::files::here(&p, true) { println!("{:8.0} [follow] the game waits for {p}", uptime()); }
    let d = crate::files::read(&p, true).ok_or(());
    match d { Ok(d) => { let b = buffer(scope, d); r.set(b.into()) } Err(_) => r.set_null() }
}
fn text<'s>(scope: &mut PinScope<'s, '_>, a: Args<'s>, mut r: Back) {
    let d = bytes_of(a.get(0)).unwrap_or_default();
    let d = d.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&d);
    if let Some(s) = v8::String::new_from_utf8(scope, d, v8::NewStringType::Normal) { r.set(s.into()); }
}
fn utf8<'s>(scope: &mut PinScope<'s, '_>, a: Args<'s>, mut r: Back) { let d = a.get(0).to_rust_string_lossy(scope).into_bytes(); let b = buffer(scope, d); r.set(b.into()); }

// ---- what is painted: src/paper.rs
fn decode<'s>(scope: &mut PinScope<'s, '_>, a: Args<'s>, mut r: Back) {
    match bytes_of(a.get(0)).and_then(|d| paper::decode(&d)) {
        Some((w, h, id)) => { scope.adjust_amount_of_external_allocated_memory(paper::bytes(id)); let l = [w, h, id as i32].map(|n| v8::Integer::new(scope, n).into()); r.set(v8::Array::new_with_elements(scope, &l).into()) }
        None => r.set_null(),
    }
}
fn board<'s>(scope: &mut PinScope<'s, '_>, a: Args<'s>, mut r: Back) { let [w, h] = ints(scope, &a, 0); let id = paper::new(w, h); scope.adjust_amount_of_external_allocated_memory(paper::bytes(id)); r.set_uint32(id); }
fn forget<'s>(scope: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) { let [id] = ints(scope, &a, 0); scope.adjust_amount_of_external_allocated_memory(-paper::bytes(id as u32)); paper::forget(id as u32); }
/// The engine cleans up the sooner the more it knows to hang on its things; a picture that goes to another engine counts there.
fn weigh<'s>(scope: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) { let [id, sign] = ints(scope, &a, 0); scope.adjust_amount_of_external_allocated_memory(sign as i64 * paper::bytes(id as u32)); }
fn size<'s>(scope: &mut PinScope<'s, '_>, a: Args<'s>, mut r: Back) { let [id] = ints(scope, &a, 0); let (w, h) = paper::size(id as u32); let l = [w, h].map(|n| v8::Integer::new(scope, n).into()); r.set(v8::Array::new_with_elements(scope, &l).into()); }
fn dots<'s>(scope: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) { let [id, x, y, w, h] = ints(scope, &a, 0); if let Some(d) = bytes_of(a.get(5)) { paper::put(id as u32, x, y, w, h, &d); } }
#[allow(non_snake_case)]
fn dotsOf<'s>(scope: &mut PinScope<'s, '_>, a: Args<'s>, mut r: Back) { let [id, x, y, w, h] = ints(scope, &a, 0); let b = buffer(scope, paper::dots(id as u32, x, y, w, h)); r.set(b.into()); }
fn paint<'s>(scope: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) {
    let [id] = ints(scope, &a, 0);
    let ops: Vec<f64> = bytes_of(a.get(1)).unwrap_or_default().chunks_exact(8).map(|b| f64::from_ne_bytes(b.try_into().unwrap())).collect();
    let l = Local::<v8::Array>::try_from(a.get(2)).unwrap();
    let more: Vec<More> = (0..l.length()).map(|i| { let v = l.get_index(scope, i).unwrap(); if v.is_string() { More::Text(v.to_rust_string_lossy(scope)) } else if v.is_number() { More::Sheet(v.uint32_value(scope).unwrap()) } else { More::None } }).collect();
    paper::paint(id as u32, &ops, &more);
}
fn inside<'s>(scope: &mut PinScope<'s, '_>, a: Args<'s>, mut r: Back) {
    let [id, x, y] = [0, 1, 2].map(|i| a.get(i).number_value(scope).unwrap_or(0.));
    r.set_bool(paper::inside(id as u32, x as f32, y as f32));
}
fn measure<'s>(scope: &mut PinScope<'s, '_>, a: Args<'s>, mut r: Back) { r.set_double(paper::measure(&a.get(0).to_rust_string_lossy(scope), &a.get(1).to_rust_string_lossy(scope)).0 as f64); }
fn measures<'s>(scope: &mut PinScope<'s, '_>, a: Args<'s>, mut r: Back) {
    let (w, u, d) = paper::measure(&a.get(0).to_rust_string_lossy(scope), &a.get(1).to_rust_string_lossy(scope));
    let l = [w, u, d].map(|n| v8::Number::new(scope, n as f64).into());
    r.set(v8::Array::new_with_elements(scope, &l).into());
}
fn face<'s>(scope: &mut PinScope<'s, '_>, a: Args<'s>, mut r: Back) { let ok = bytes_of(a.get(1)).is_some_and(|d| paper::face(&a.get(0).to_rust_string_lossy(scope), &d)); r.set_bool(ok); }
