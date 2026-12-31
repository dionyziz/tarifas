//! Way A: the calls of three.js go to ANGLE, the library with which Chrome itself draws WebGL, without Chrome's two processes in between.
use crate::paper;
use std::cell::{Cell, RefCell};
use std::ffi::{CStr, CString, c_char, c_void};
use std::mem::{align_of, size_of, transmute};
use std::ptr::{null, null_mut};
use std::sync::atomic::{AtomicPtr, AtomicU64, Ordering::Relaxed};
use v8::fast_api::{CFunction, CFunctionInfo, CTypeInfo, Int64Representation, Type};
use v8::{Local, PinScope};

type P = *mut c_void;
type Args<'a> = v8::FunctionCallbackArguments<'a>;
type Back<'a> = v8::ReturnValue<'a, v8::Value>;

// ---- the library
#[cfg(target_os = "macos")]
mod lib {
    use super::*;
    unsafe extern "C" { fn dlopen(p: *const c_char, how: i32) -> P; fn dlsym(l: P, n: *const c_char) -> P; }
    /// ANGLE as macOS brings it for Safari. A game that is given to players would bring its own.
    const AT: &CStr = c"/System/Library/Frameworks/WebKit.framework/Versions/A/Frameworks/WebCore.framework/Versions/A/Frameworks/libANGLE-shared.dylib";
    pub fn open() -> Option<P> {
        let l = unsafe { match crate::switch("ANGLE") { Ok(p) => dlopen(CString::new(p).unwrap().as_ptr(), 2), Err(_) => dlopen(AT.as_ptr(), 2) } };
        (!l.is_null()).then_some(l)
    }
    pub fn screen() -> P { null_mut() }
    pub fn find(l: P, name: &str) -> P {
        let there = |n: String| unsafe { dlsym(l, CString::new(n).unwrap().as_ptr()) };
        let p = there(name.into());
        if !p.is_null() { return p; }
        there(if let Some(n) = name.strip_prefix("egl") { format!("EGL_{n}") } else { format!("GL_{}", name.strip_prefix("gl").unwrap_or(name)) })
    }
}
#[cfg(windows)]
mod lib {
    use super::*;
    #[link(name = "kernel32")]
    unsafe extern "system" { fn LoadLibraryW(p: *const u16) -> P; fn GetProcAddress(l: P, n: *const c_char) -> P; }
    /// Beside the program, or for a trial in the folder that ANGLE names: that of the Chrome on the machine, so that both are measured with the same one.
    pub fn open() -> Option<P> {
        use std::os::windows::ffi::OsStrExt;
        let at = std::env::var_os("ANGLE").map(std::path::PathBuf::from).unwrap_or_else(|| std::env::current_exe().unwrap().parent().unwrap().into());
        // whoever has a Greek name has it in the path too, which only the wide call understands
        let load = |f: &str| { let p = at.join(f); let w: Vec<u16> = p.as_os_str().encode_wide().chain([0]).collect(); let l = unsafe { LoadLibraryW(w.as_ptr()) }; if l.is_null() { println!("{} does not open: {}", p.display(), std::io::Error::last_os_error()); } (!l.is_null()).then_some(l) };
        // in this order: the second would look for the first in other places than we do
        load("libGLESv2.dll")?;
        load("libEGL.dll")
    }
    pub fn screen() -> P { null_mut() }
    pub fn find(l: P, name: &str) -> P { unsafe { GetProcAddress(l, CString::new(name).unwrap().as_ptr()) } }
}

#[cfg(target_os = "linux")]
mod lib {
    use super::*;
    /// Beside the program, where it lies for the page's engine as well, or in the folder that ANGLE names.
    pub fn open() -> Option<P> {
        let at = std::env::var_os("ANGLE").map(std::path::PathBuf::from).unwrap_or_else(|| std::env::current_exe().unwrap().parent().unwrap().into()).join("libEGL.so");
        let l = unsafe { libc::dlopen(CString::new(at.to_str()?).unwrap().as_ptr(), libc::RTLD_NOW | libc::RTLD_LOCAL) };
        if l.is_null() { println!("{} does not open: {}", at.display(), unsafe { CStr::from_ptr(libc::dlerror()) }.to_string_lossy()); }
        (!l.is_null()).then_some(l)
    }
    pub fn find(l: P, name: &str) -> P { unsafe { libc::dlsym(l, CString::new(name).unwrap().as_ptr()) } }
    /// A line of our own to X: two threads on the window's one would wait for each other.
    pub fn screen() -> P {
        static SCREEN: std::sync::OnceLock<usize> = std::sync::OnceLock::new();
        *SCREEN.get_or_init(|| unsafe {
            let x = libc::dlopen(c"libX11.so.6".as_ptr(), libc::RTLD_NOW);
            let open = if x.is_null() { x } else { libc::dlsym(x, c"XOpenDisplay".as_ptr()) };
            if open.is_null() { 0 } else { transmute::<P, extern "C" fn(*const c_char) -> P>(open)(null()) as usize }
        }) as P
    }
}

pub struct Card(Swap);
#[derive(Clone, Copy)]
struct Swap { display: P, surface: P, swap: extern "C" fn(P, P) -> u32, #[cfg(target_os = "linux")] context: P, #[cfg(target_os = "linux")] current: extern "C" fn(P, P, P, P) -> u32, #[cfg(target_os = "linux")] ask: extern "C" fn(P, P, i32, *mut i32) -> u32 }
#[cfg(target_os = "linux")]
impl Swap {
    fn with(&self, context: P, f: impl FnOnce()) { (self.current)(self.display, self.surface, self.surface, context); f(); (self.current)(self.display, self.surface, self.surface, self.context); }
    /// Of the window, in dots.
    fn size(&self) -> (i32, i32) { let (mut w, mut h) = (0, 0); (self.ask)(self.display, self.surface, 0x3057, &mut w); (self.ask)(self.display, self.surface, 0x3056, &mut h); (w, h) }
}
impl Card {
    /// native: a layer on macOS, a window on Windows.
    /// calm: one picture for each that the screen shows.
    pub fn new(native: P, calm: bool) -> Result<Card, String> {
        let l = lib::open().ok_or("no ANGLE")?;
        macro_rules! f { ($n:literal, ($($t:ty),*) -> $r:ty) => { unsafe { let p = lib::find(l, $n); if p.is_null() { return Err(format!("no {}", $n)); } transmute::<P, extern "C" fn($($t),*) -> $r>(p) } } }
        let error = f!("eglGetError", () -> i32);
        let fail = |what: &str| Err(format!("{what}: {:#x}", error()));
        // what to draw by, the first that there is. On Linux OpenGL as in Chrome, by way of EGL, and with the word that our window is one of X: under Wayland ANGLE would else take that for its system
        let ways: &[(&[i32], &str)] = if cfg!(windows) { &[(&[0x3203, 0x3208, 0x3038], "Direct3D 11")] } else if cfg!(target_os = "macos") { &[(&[0x3203, 0x3489, 0x3038], "Metal")] } else { &[(&[0x3203, 0x320D, 0x3209, 0x348E, 0x348F, 0x31D5, 0x3038], "OpenGL"), (&[0x3203, 0x320E, 0x3209, 0x348E, 0x348F, 0x31D5, 0x3038], "OpenGL ES"), (&[0x3203, 0x3450, 0x348F, 0x31D5, 0x3038], "Vulkan")] };
        let get = f!("eglGetProcAddress", (*const c_char) -> P);
        let mut open = lib::find(l, "eglGetPlatformDisplayEXT");
        if open.is_null() { open = get(c"eglGetPlatformDisplayEXT".as_ptr()); }
        let (open, start) = (unsafe { transmute::<P, extern "C" fn(u32, P, *const i32) -> P>(open) }, f!("eglInitialize", (P, *mut i32, *mut i32) -> u32));
        let Some(display) = ways.iter().find_map(|(by, words)| { let d = open(0x3202, lib::screen(), by.as_ptr()); if start(d, null_mut(), null_mut()) != 0 { return Some(d); } println!("no {words}: {:#x}", error()); None }) else { return fail(ways[0].1) };
        // X wants a window with the same dots as the picture, clear ones or not. The game has a picture of its own there (over.rs), so that both do for us
        let (mut configs, mut many) = ([null_mut(); 64], 0);
        let want = [0x3033, 4, 0x3040, 0x40, 0x3024, 8, 0x3023, 8, 0x3022, 8, 0x3021, if cfg!(target_os = "linux") { 0 } else { 8 }, 0x3025, 24, 0x3038];
        if f!("eglChooseConfig", (P, *const i32, *mut P, i32, *mut i32) -> u32)(display, want.as_ptr(), configs.as_mut_ptr(), 64, &mut many) == 0 || many == 0 { return fail("no such picture"); }
        let lay = f!("eglCreateWindowSurface", (P, P, P, *const i32) -> P);
        let Some((config, surface)) = configs[..many as usize].iter().find_map(|c| { let s = lay(display, *c, native, null()); (!s.is_null()).then_some((*c, s)) }) else { return fail("window") };
        // the rules of WebGL, and memory that is empty when it is new: what a browser asks for as well
        // CHECK=0: without checking each call, for a trial
        let free = crate::switch("CHECK").is_ok_and(|v| v == "0");
        let how = [0x3098, 3, 0x30FB, 0, 0x33AC, 1, 0x3453, 1, if free { 0x31B3 } else { 0x3038 }, 1, 0x3038];
        let context = f!("eglCreateContext", (P, P, P, *const i32) -> P)(display, config, null_mut(), how.as_ptr());
        if context.is_null() { return fail("context"); }
        if f!("eglMakeCurrent", (P, P, P, P) -> u32)(display, surface, surface, context) == 0 { return fail("make current"); }
        f!("eglSwapInterval", (P, i32) -> u32)(display, calm as i32);
        LIB.store(l, Relaxed);
        GET.store(get as P, Relaxed);
        if crate::switch("ALONE").is_err() {
            let current = f!("eglMakeCurrent", (P, P, P, P) -> u32);
            let interval = f!("eglSwapInterval", (P, i32) -> u32);
            current(display, null_mut(), null_mut(), null_mut());
            tape::begin();
            // what belongs to the thread that draws has to be said there
            let there = tape::ask(|| { let ok = current(display, surface, surface, context); interval(display, calm as i32); ok });
            if there == 0 { return Err("no drawing thread".into()); }
        }
        let card = Swap { display, surface, swap: f!("eglSwapBuffers", (P, P) -> u32), #[cfg(target_os = "linux")] context, #[cfg(target_os = "linux")] current: f!("eglMakeCurrent", (P, P, P, P) -> u32), #[cfg(target_os = "linux")] ask: f!("eglQuerySurface", (P, P, i32, *mut i32) -> u32) };
        #[cfg(target_os = "linux")]
        {
            let own = f!("eglCreateContext", (P, P, P, *const i32) -> P)(display, config, context, how.as_ptr());
            if own.is_null() { return fail("the page's context"); }
            tape::ask(|| over::begin(&card, own));
        }
        Ok(Card(card))
    }
    #[cfg(target_os = "linux")]
    pub fn size(&self, w: u32, h: u32) { tape::send((self.0, w as i32, h as i32), &[], |(c, w, h), _| over::size(c, *w, *h)); }
    /// since: when the first of what the player did for this picture arrived.
    pub fn show(&self, since: std::time::Instant) {
        tape::send((self.0, since), &[], |(c, since), _| {
            #[cfg(target_os = "linux")]
            over::show(c);
            #[cfg(not(target_os = "linux"))]
            (c.swap)(c.display, c.surface);
            // this thread has no loop that would pass on to the system what ANGLE changes about its layer
            #[cfg(target_os = "macos")]
            unsafe { let _: () = objc2::msg_send![objc2::class!(CATransaction), flush]; }
            count(6, since.elapsed().as_micros() as u64);
        });
        tape::picture();
    }
}
static LIB: AtomicPtr<c_void> = AtomicPtr::new(null_mut());
static GET: AtomicPtr<c_void> = AtomicPtr::new(null_mut());
fn find(name: &str) -> P {
    let c = CString::new(name).unwrap();
    let get: extern "C" fn(*const c_char) -> P = unsafe { transmute(GET.load(Relaxed)) };
    let p = get(c.as_ptr());
    if p.is_null() { lib::find(LIB.load(Relaxed), name) } else { p }
}
/// A function of the library, looked up once.
macro_rules! gl { ($n:literal, ($($t:ty),*) $(-> $r:ty)?) => { unsafe { static AT: AtomicPtr<c_void> = AtomicPtr::new(null_mut()); let mut p = AT.load(Relaxed); if p.is_null() { p = find($n); assert!(!p.is_null(), "no {}", $n); AT.store(p, Relaxed); } transmute::<P, extern "C" fn($($t),*) $(-> $r)?>(p) } } }

#[cfg(target_os = "linux")]
#[path = "over.rs"]
pub mod over;
/// The number of the window's own picture.
#[cfg(not(target_os = "linux"))]
mod over { pub fn home() -> u32 { 0 } pub fn part(name: u32) -> u32 { name } }

/// What Apple's code hands over is let go when a pool is emptied, and nobody but the first thread has one that is: Metal alone left some 30 MB a minute behind.
pub struct Pool(#[cfg(target_os = "macos")] *mut c_void);
#[cfg(target_os = "macos")]
mod pools { use super::*; #[link(name = "objc")] unsafe extern "C" { pub fn objc_autoreleasePoolPush() -> *mut c_void; pub fn objc_autoreleasePoolPop(p: *mut c_void); } }
#[cfg(target_os = "macos")]
impl Pool { pub fn new() -> Pool { Pool(unsafe { pools::objc_autoreleasePoolPush() }) } }
#[cfg(target_os = "macos")]
impl Drop for Pool { fn drop(&mut self) { unsafe { pools::objc_autoreleasePoolPop(self.0) } } }
#[cfg(not(target_os = "macos"))]
impl Pool { pub fn new() -> Pool { Pool() } }

/// The calls are written down and made by a thread of their own while the game goes on with the next picture, as Chrome does it with its second process. ALONE=1: at once, on the same thread.
pub mod tape {
    use super::*;
    use std::sync::mpsc::{Receiver, Sender, channel, sync_channel};
    use std::time::Instant;
    /// Who asks: the place in this file, or with a 1 at its end the name of the call, where one line makes many of them.
    type At = u64;
    #[track_caller]
    fn place() -> At { std::panic::Location::caller() as *const _ as u64 }
    pub fn word(by: At) -> String { unsafe { if by & 1 == 1 { (*((by - 1) as *const &'static str)).into() } else { format!("gl.rs:{}", (*(by as *const std::panic::Location)).line()) } } }
    enum Work { Calls(Vec<u64>), Ask(Box<dyn FnOnce()>, At), Picture }
    // an Ask borrows from the thread that waits for it, and nothing else goes over but numbers
    unsafe impl Send for Work {}
    struct Tape { now: Vec<u64>, to: Sender<Work>, answered: Receiver<()>, drawn: Receiver<()>, back: Receiver<Vec<u64>>, ahead: u32 }
    static mut TAPE: Option<Tape> = None;
    /// Only the thread with the game's code comes here.
    #[inline(always)]
    fn tape() -> Option<&'static mut Tape> { unsafe { (*&raw mut TAPE).as_mut() } }
    const FULL: usize = 1 << 17;

    /// What has been handed over to the drawing thread, and what it has done of that: for src/stall.rs.
    pub static GIVEN: AtomicU64 = AtomicU64::new(0);
    pub static DONE: AtomicU64 = AtomicU64::new(0);
    /// Only for a trial: it never comes back.
    pub fn hang() { send((), &[], |_, _| loop { std::thread::sleep(std::time::Duration::from_secs(60)) }) }

    pub fn begin() {
        crate::stall::gives_back();
        let ((to, work), (answer, answered), (done, drawn)) = (channel(), channel(), channel());
        // only a few come back to be filled again: new streets need dozens at once, and those would stay for good
        let (empty, back) = sync_channel(4);
        std::thread::Builder::new().name("drawing".into()).spawn(move || {
            let (mut busy, mut pool) = (0, Pool::new());
            for w in work {
                let from = Instant::now();
                match w {
                    Work::Calls(mut l) => { let mut at = 0; while at < l.len() { at += unsafe { transmute::<u64, fn(&[u64]) -> usize>(l[at])(&l[at..]) }; } l.clear(); if l.capacity() <= FULL * 2 { let _ = empty.try_send(l); } }
                    Work::Ask(f, by) => { f(); crate::stall::drew(by, from); let _ = answer.send(()); }
                    Work::Picture => { MANY[4].store(MANY[4].load(Relaxed) + busy, Relaxed); busy = 0; drop(pool); pool = Pool::new(); let _ = done.send(()); }
                }
                busy += from.elapsed().as_micros() as u64;
                DONE.fetch_add(1, Relaxed);
            }
        }).unwrap();
        unsafe { TAPE = Some(Tape { now: Vec::with_capacity(FULL), to, answered, drawn, back, ahead: 0 }) }
    }
    /// One call: its numbers, the bytes it takes along, and what to do with them.
    #[inline(always)]
    #[track_caller]
    pub fn send<A: Copy + 'static>(a: A, d: &[u8], play: fn(&A, &[u8])) { put(place(), a, d, play) }
    #[inline(always)]
    pub fn named<A: Copy + 'static>(by: &'static &'static str, a: A, d: &[u8], play: fn(&A, &[u8])) { put(by as *const _ as u64 | 1, a, d, play) }
    #[inline(always)]
    fn put<A: Copy + 'static>(by: At, a: A, d: &[u8], play: fn(&A, &[u8])) {
        let Some(t) = tape() else { return play(&a, d) };
        let (own, all) = (size_of::<A>().div_ceil(8), 4 + size_of::<A>().div_ceil(8) + d.len().div_ceil(8));
        const { assert!(align_of::<A>() <= 8) };
        t.now.reserve(all);
        unsafe {
            let to = t.now.as_mut_ptr().add(t.now.len());
            *to = run::<A> as *const () as u64;
            *to.add(1) = d.len() as u64;
            *to.add(2) = play as *const () as u64;
            *to.add(3) = by;
            std::ptr::write(to.add(4) as *mut A, a);
            std::ptr::copy_nonoverlapping(d.as_ptr(), to.add(4 + own) as *mut u8, d.len());
            t.now.set_len(t.now.len() + all);
        }
        if t.now.len() > FULL { t.pass() }
    }
    fn run<A: Copy>(l: &[u64]) -> usize {
        let (own, many) = (size_of::<A>().div_ceil(8), l[1] as usize);
        unsafe {
            let play: fn(&A, &[u8]) = transmute(l[2]);
            let from = Instant::now();
            play(&*(l.as_ptr().add(4) as *const A), std::slice::from_raw_parts(l.as_ptr().add(4 + own) as *const u8, many));
            crate::stall::drew(l[3], from);
        }
        4 + own + many.div_ceil(8)
    }
    impl Tape {
        fn pass(&mut self) {
            if self.now.is_empty() { return; }
            let next = self.back.try_recv().unwrap_or_else(|_| Vec::with_capacity(FULL));
            GIVEN.fetch_add(1, Relaxed);
            self.to.send(Work::Calls(std::mem::replace(&mut self.now, next))).expect("the drawing thread");
        }
    }
    /// What needs an answer waits until everything before it is done.
    #[track_caller]
    pub fn ask<R>(f: impl FnOnce() -> R) -> R {
        let Some(t) = tape() else { return f() };
        t.pass();
        count(5, 1);
        let (by, mut r) = (place(), None);
        let to: Box<dyn FnOnce() + '_> = Box::new(|| r = Some(f()));
        GIVEN.fetch_add(1, Relaxed);
        t.to.send(Work::Ask(unsafe { transmute::<Box<dyn FnOnce() + '_>, Box<dyn FnOnce() + 'static>>(to) }, by)).expect("the drawing thread");
        crate::stall::waiting(|| t.answered.recv()).expect("the drawing thread");
        r.unwrap()
    }
    /// Never more than one picture ahead, or the wheel would answer late.
    pub fn picture() {
        let Some(t) = tape() else { return };
        t.pass();
        GIVEN.fetch_add(1, Relaxed);
        t.to.send(Work::Picture).expect("the drawing thread");
        t.ahead += 1;
        while t.ahead > 1 { crate::stall::waiting(|| t.drawn.recv()).expect("the drawing thread"); t.ahead -= 1; }
    }
}
/// What is asked again and again until it is so: nobody waits for the card, the answer is there the next time.
mod later {
    use super::*;
    use std::collections::HashMap;
    use std::sync::Arc;
    thread_local! { static ALL: RefCell<HashMap<(u8, u64), Arc<AtomicU64>>> = RefCell::default(); }
    const ASKED: u64 = u64::MAX - 1;
    const NO: u64 = u64::MAX;
    /// ask: the answer, or None for not yet.
    pub fn get(kind: u8, id: u64, ask: fn(u64) -> Option<u64>) -> Option<u64> {
        ALL.with_borrow_mut(|all| {
            let a = all.entry((kind, id)).or_insert_with(|| Arc::new(AtomicU64::new(NO)));
            match a.load(Relaxed) {
                ASKED => return None,
                NO => { a.store(ASKED, Relaxed); let to = Arc::into_raw(a.clone()) as usize; tape::send((id, to, ask), &[], |&(id, to, ask), _| { let a = unsafe { Arc::from_raw(to as *const AtomicU64) }; a.store(ask(id).unwrap_or(NO), Relaxed); }); }
                v => return Some(v),
            }
            match a.load(Relaxed) { ASKED | NO => None, v => Some(v) }
        })
    }
    pub fn forget(kind: u8, id: u64) { ALL.with_borrow_mut(|a| a.remove(&(kind, id))); }
}

// ---- how many calls a picture takes: draws, uniforms, the rest, bytes sent. The same on every machine, unlike their time
/// Then the µs of the drawing thread, and how often the game had to wait for an answer, the µs from the player's hand to the finished picture.
pub static MANY: [AtomicU64; 7] = [const { AtomicU64::new(0) }; 7];
/// Only one thread calls, so that adding needs no lock of the processor's.
#[inline(always)]
fn count(k: usize, n: u64) { MANY[k].store(MANY[k].load(Relaxed) + n, Relaxed); }
const fn sort(name: &str) -> usize { let b = name.as_bytes(); if b.len() > 6 && b[2] == b'D' && b[3] == b'r' && b[4] == b'a' && b[6] != b'B' { 0 } else if b.len() > 9 && b[2] == b'U' && b[3] == b'n' && b[9] != b'B' { 1 } else { 2 } }

// ---- calls with nothing but numbers, which the engine makes without leaving its compiled code
trait Kind: Sized { const INFO: CTypeInfo; fn of<'s>(s: &mut PinScope<'s, '_>, v: Local<'s, v8::Value>) -> Self; }
impl Kind for u32 { const INFO: CTypeInfo = Type::Uint32.as_info(); fn of<'s>(s: &mut PinScope<'s, '_>, v: Local<'s, v8::Value>) -> u32 { v.number_value(s).unwrap_or(0.) as i64 as u32 } }
impl Kind for i32 { const INFO: CTypeInfo = Type::Int32.as_info(); fn of<'s>(s: &mut PinScope<'s, '_>, v: Local<'s, v8::Value>) -> i32 { v.int32_value(s).unwrap_or(0) } }
impl Kind for f32 { const INFO: CTypeInfo = Type::Float32.as_info(); fn of<'s>(s: &mut PinScope<'s, '_>, v: Local<'s, v8::Value>) -> f32 { v.number_value(s).unwrap_or(0.) as f32 } }
macro_rules! numbers { ($($js:ident = $gl:literal ($($a:ident: $t:ty),*);)*) => {
    $(#[allow(non_snake_case, clippy::too_many_arguments)] mod $js {
        use super::*;
        pub static AT: AtomicPtr<c_void> = AtomicPtr::new(null_mut());
        fn go($($a: $t),*) { count(const { sort($gl) }, 1); tape::named(&$gl, ($($a,)*), &[], |&($($a,)*), _| unsafe { transmute::<P, extern "C" fn($($t),*)>(AT.load(Relaxed))($($a),*) }) }
        extern "C" fn fast(_: Local<v8::Object>, $($a: $t),*) { go($($a),*) }
        pub const FAST: CFunction = CFunction::new(fast as _, &CFunctionInfo::new(Type::Void.as_info(), &[Type::V8Value.as_info(), $(<$t as Kind>::INFO),*], Int64Representation::Number));
        #[allow(unused_variables, unused_mut, unused_assignments)]
        pub fn slow<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) { let mut i = -1; $(let $a = { i += 1; <$t as Kind>::of(s, a.get(i)) };)* go($($a),*) }
    })*
    fn all_numbers<'s>(s: &mut PinScope<'s, '_>, o: Local<'s, v8::Object>) { $({
        let p = find($gl);
        if p.is_null() { eprintln!("[gl] no {}", $gl) } else {
            $js::AT.store(p, Relaxed);
            let f = v8::FunctionTemplate::builder($js::slow).build_fast(s, &[$js::FAST]).get_function(s).unwrap();
            let k = v8::String::new(s, stringify!($js)).unwrap(); f.set_name(k);
            o.set(s, k.into(), f.into());
        }
    })* }
} }
numbers! {
    activeTexture = "glActiveTexture"(a: u32); attachShader = "glAttachShader"(a: u32, b: u32); detachShader = "glDetachShader"(a: u32, b: u32);
    beginQuery = "glBeginQuery"(a: u32, b: u32); endQuery = "glEndQuery"(a: u32);
    bindBuffer = "glBindBuffer"(a: u32, b: u32); bindBufferBase = "glBindBufferBase"(a: u32, b: u32, c: u32); bindFramebuffer = "glBindFramebuffer"(a: u32, b: u32); bindRenderbuffer = "glBindRenderbuffer"(a: u32, b: u32); bindSampler = "glBindSampler"(a: u32, b: u32); bindTexture = "glBindTexture"(a: u32, b: u32); bindVertexArray = "glBindVertexArray"(a: u32);
    blendColor = "glBlendColor"(a: f32, b: f32, c: f32, d: f32); blendEquation = "glBlendEquation"(a: u32); blendEquationSeparate = "glBlendEquationSeparate"(a: u32, b: u32); blendFunc = "glBlendFunc"(a: u32, b: u32); blendFuncSeparate = "glBlendFuncSeparate"(a: u32, b: u32, c: u32, d: u32);
    blitFramebuffer = "glBlitFramebuffer"(a: i32, b: i32, c: i32, d: i32, e: i32, f: i32, g: i32, h: i32, m: u32, n: u32);
    clear = "glClear"(a: u32); clearColor = "glClearColor"(a: f32, b: f32, c: f32, d: f32); clearDepth = "glClearDepthf"(a: f32); clearStencil = "glClearStencil"(a: i32); colorMask = "glColorMask"(a: u32, b: u32, c: u32, d: u32); compileShader = "glCompileShader"(a: u32);
    copyTexSubImage2D = "glCopyTexSubImage2D"(a: u32, b: i32, c: i32, d: i32, e: i32, f: i32, g: i32, h: i32); copyTexSubImage3D = "glCopyTexSubImage3D"(a: u32, b: i32, c: i32, d: i32, z: i32, e: i32, f: i32, g: i32, h: i32); copyTexImage2D = "glCopyTexImage2D"(a: u32, b: i32, c: u32, d: i32, e: i32, f: i32, g: i32, h: i32); copyBufferSubData = "glCopyBufferSubData"(a: u32, b: u32, c: i32, d: i32, e: i32);
    cullFace = "glCullFace"(a: u32); deleteProgram = "glDeleteProgram"(a: u32); deleteShader = "glDeleteShader"(a: u32); depthFunc = "glDepthFunc"(a: u32); depthMask = "glDepthMask"(a: u32); depthRange = "glDepthRangef"(a: f32, b: f32); disable = "glDisable"(a: u32); enable = "glEnable"(a: u32);
    disableVertexAttribArray = "glDisableVertexAttribArray"(a: u32); enableVertexAttribArray = "glEnableVertexAttribArray"(a: u32); vertexAttribDivisor = "glVertexAttribDivisor"(a: u32, b: u32);
    drawArrays = "glDrawArrays"(a: u32, b: i32, c: i32); drawArraysInstanced = "glDrawArraysInstanced"(a: u32, b: i32, c: i32, d: i32); flush = "glFlush"(); finish = "glFinish"();
    framebufferRenderbuffer = "glFramebufferRenderbuffer"(a: u32, b: u32, c: u32, d: u32); framebufferTexture2D = "glFramebufferTexture2D"(a: u32, b: u32, c: u32, d: u32, e: i32); framebufferTextureLayer = "glFramebufferTextureLayer"(a: u32, b: u32, c: u32, d: i32, e: i32);
    frontFace = "glFrontFace"(a: u32); generateMipmap = "glGenerateMipmap"(a: u32); hint = "glHint"(a: u32, b: u32); lineWidth = "glLineWidth"(a: f32); linkProgram = "glLinkProgram"(a: u32); pixelStorei_ = "glPixelStorei"(a: u32, b: i32); polygonOffset = "glPolygonOffset"(a: f32, b: f32); readBuffer = "glReadBuffer"(a: u32);
    renderbufferStorage = "glRenderbufferStorage"(a: u32, b: u32, c: i32, d: i32); renderbufferStorageMultisample = "glRenderbufferStorageMultisample"(a: u32, b: i32, c: u32, d: i32, e: i32); scissor = "glScissor"(a: i32, b: i32, c: i32, d: i32); viewport = "glViewport"(a: i32, b: i32, c: i32, d: i32);
    stencilFunc = "glStencilFunc"(a: u32, b: i32, c: u32); stencilMask = "glStencilMask"(a: u32); stencilOp = "glStencilOp"(a: u32, b: u32, c: u32); stencilFuncSeparate = "glStencilFuncSeparate"(z: u32, a: u32, b: i32, c: u32); stencilMaskSeparate = "glStencilMaskSeparate"(z: u32, a: u32); stencilOpSeparate = "glStencilOpSeparate"(z: u32, a: u32, b: u32, c: u32);
    texParameteri = "glTexParameteri"(a: u32, b: u32, c: i32); texParameterf = "glTexParameterf"(a: u32, b: u32, c: f32); texStorage2D = "glTexStorage2D"(a: u32, b: i32, c: u32, d: i32, e: i32); texStorage3D = "glTexStorage3D"(a: u32, b: i32, c: u32, d: i32, e: i32, f: i32);
    uniform1f = "glUniform1f"(l: i32, a: f32); uniform2f = "glUniform2f"(l: i32, a: f32, b: f32); uniform3f = "glUniform3f"(l: i32, a: f32, b: f32, c: f32); uniform4f = "glUniform4f"(l: i32, a: f32, b: f32, c: f32, d: f32);
    uniform1i = "glUniform1i"(l: i32, a: i32); uniform2i = "glUniform2i"(l: i32, a: i32, b: i32); uniform3i = "glUniform3i"(l: i32, a: i32, b: i32, c: i32); uniform4i = "glUniform4i"(l: i32, a: i32, b: i32, c: i32, d: i32);
    uniform1ui = "glUniform1ui"(l: i32, a: u32); uniform2ui = "glUniform2ui"(l: i32, a: u32, b: u32); uniform3ui = "glUniform3ui"(l: i32, a: u32, b: u32, c: u32); uniform4ui = "glUniform4ui"(l: i32, a: u32, b: u32, c: u32, d: u32);
    uniformBlockBinding = "glUniformBlockBinding"(a: u32, b: u32, c: u32); useProgram = "glUseProgram"(a: u32); validateProgram = "glValidateProgram"(a: u32);
    vertexAttrib1f = "glVertexAttrib1f"(l: u32, a: f32); vertexAttrib2f = "glVertexAttrib2f"(l: u32, a: f32, b: f32); vertexAttrib3f = "glVertexAttrib3f"(l: u32, a: f32, b: f32, c: f32); vertexAttrib4f = "glVertexAttrib4f"(l: u32, a: f32, b: f32, c: f32, d: f32);
}

// ---- calls whose last number is an address inside a buffer
macro_rules! offsets { ($($js:ident = $gl:literal ($($a:ident: $t:ty),* ; $o:ident $(, $z:ident: $u:ty)?);)*) => {
    $(#[allow(non_snake_case)] mod $js {
        use super::*;
        pub static AT: AtomicPtr<c_void> = AtomicPtr::new(null_mut());
        fn go($($a: $t,)* $o: u32 $(, $z: $u)?) { count(const { sort($gl) }, 1); tape::named(&$gl, ($($a,)* $o, $($z)?), &[], |&($($a,)* $o, $($z)?), _| unsafe { transmute::<P, extern "C" fn($($t,)* usize $(, $u)?)>(AT.load(Relaxed))($($a,)* $o as usize $(, $z)?) }) }
        extern "C" fn fast(_: Local<v8::Object>, $($a: $t,)* $o: u32 $(, $z: $u)?) { go($($a,)* $o $(, $z)?) }
        pub const FAST: CFunction = CFunction::new(fast as _, &CFunctionInfo::new(Type::Void.as_info(), &[Type::V8Value.as_info(), $(<$t as Kind>::INFO,)* Type::Uint32.as_info() $(, <$u as Kind>::INFO)?], Int64Representation::Number));
        pub fn slow<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) { let mut i = -1; $(let $a = { i += 1; <$t as Kind>::of(s, a.get(i)) };)* i += 1; let $o = u32::of(s, a.get(i)); $(let $z = <$u as Kind>::of(s, a.get(i + 1));)? go($($a,)* $o $(, $z)?) }
    })*
    fn all_offsets<'s>(s: &mut PinScope<'s, '_>, o: Local<'s, v8::Object>) { $({
        $js::AT.store(find($gl), Relaxed);
        let f = v8::FunctionTemplate::builder($js::slow).build_fast(s, &[$js::FAST]).get_function(s).unwrap();
        let k = v8::String::new(s, stringify!($js)).unwrap(); f.set_name(k);
        o.set(s, k.into(), f.into());
    })* }
} }
offsets! {
    drawElements = "glDrawElements"(a: u32, b: i32, c: u32; at);
    drawElementsInstanced = "glDrawElementsInstanced"(a: u32, b: i32, c: u32; at, n: i32);
    vertexAttribPointer = "glVertexAttribPointer"(a: u32, b: i32, c: u32, d: u32, e: i32; at);
    vertexAttribIPointer = "glVertexAttribIPointer"(a: u32, b: i32, c: u32, e: i32; at);
}

// ---- lists of numbers for a shader
macro_rules! lists { ($($js:ident = $gl:literal $n:literal $m:literal;)*) => {
    $(#[allow(non_snake_case)] mod $js {
        use super::*;
        pub static AT: AtomicPtr<c_void> = AtomicPtr::new(null_mut());
        fn go(l: i32, v: Local<v8::Value>) {
            let Ok(v) = Local::<v8::ArrayBufferView>::try_from(v) else { return };
            let mut own = [0; v8::TYPED_ARRAY_MAX_SIZE_IN_HEAP];
            let d = v.get_contents(&mut own);
            count(1, 1);
            tape::send(l, d, |&l, d| { let (many, p) = ((d.len() / 4 / $n) as i32, AT.load(Relaxed)); unsafe { if $m { transmute::<P, extern "C" fn(i32, i32, u32, *const u8)>(p)(l, many, 0, d.as_ptr()) } else { transmute::<P, extern "C" fn(i32, i32, *const u8)>(p)(l, many, d.as_ptr()) } } });
        }
        extern "C" fn fast(_: Local<v8::Object>, l: i32, v: Local<v8::Value>) { go(l, v) }
        pub const FAST: CFunction = CFunction::new(fast as _, &CFunctionInfo::new(Type::Void.as_info(), &[Type::V8Value.as_info(), Type::Int32.as_info(), Type::V8Value.as_info()], Int64Representation::Number));
        pub fn slow<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) { go(i32::of(s, a.get(0)), a.get(1)) }
    })*
    fn all_lists<'s>(s: &mut PinScope<'s, '_>, o: Local<'s, v8::Object>) { $({
        $js::AT.store(find($gl), Relaxed);
        let f = v8::FunctionTemplate::builder($js::slow).build_fast(s, &[$js::FAST]).get_function(s).unwrap();
        let k = v8::String::new(s, stringify!($js)).unwrap(); f.set_name(k);
        o.set(s, k.into(), f.into());
    })* }
} }
lists! {
    uniform1fv = "glUniform1fv" 1 false; uniform2fv = "glUniform2fv" 2 false; uniform3fv = "glUniform3fv" 3 false; uniform4fv = "glUniform4fv" 4 false;
    uniform1iv = "glUniform1iv" 1 false; uniform2iv = "glUniform2iv" 2 false; uniform3iv = "glUniform3iv" 3 false; uniform4iv = "glUniform4iv" 4 false;
    uniform1uiv = "glUniform1uiv" 1 false; uniform2uiv = "glUniform2uiv" 2 false; uniform3uiv = "glUniform3uiv" 3 false; uniform4uiv = "glUniform4uiv" 4 false;
    uniformMatrix2fv = "glUniformMatrix2fv" 4 true; uniformMatrix3fv = "glUniformMatrix3fv" 9 true; uniformMatrix4fv = "glUniformMatrix4fv" 16 true;
}

// ---- all the others
thread_local! { static NAMES: RefCell<std::collections::HashMap<String, Vec<u32>>> = RefCell::default(); static FLIP: Cell<bool> = const { Cell::new(false) }; static WEAK: Cell<bool> = const { Cell::new(false) }; static ALIGN: Cell<i32> = const { Cell::new(4) }; }
fn nums<'s, const N: usize>(s: &mut PinScope<'s, '_>, a: &Args<'s>, from: i32) -> [i32; N] { std::array::from_fn(|i| a.get(from + i as i32).number_value(s).unwrap_or(0.) as i64 as i32) }
/// The bytes of a view or a buffer, without a copy, for as long as the call lasts.
fn view<R>(v: Local<v8::Value>, f: impl FnOnce(&[u8]) -> R) -> Option<R> {
    if let Ok(v) = Local::<v8::ArrayBufferView>::try_from(v) { let mut own = [0; v8::TYPED_ARRAY_MAX_SIZE_IN_HEAP]; return Some(f(v.get_contents(&mut own))); }
    let b = Local::<v8::ArrayBuffer>::try_from(v).ok()?;
    Some(match b.data() { Some(p) => f(unsafe { std::slice::from_raw_parts(p.as_ptr() as *const u8, b.byte_length()) }), None => f(&[]) })
}
/// Where the dots of a picture come from: a painted sheet, numbers, or a place in a buffer that is bound.
fn sheet<'s>(s: &mut PinScope<'s, '_>, v: Local<'s, v8::Value>, w: i32, h: i32, format: u32, go: &mut dyn FnMut(usize, &[u8])) {
    if v.is_null_or_undefined() { return go(0, &[]); }
    if v.is_number() { return go(v.number_value(s).unwrap() as usize, &[]); }
    let turn = |d: &[u8], h: usize| -> Vec<u8> { let row = d.len() / h.max(1); d.chunks_exact(row.max(1)).rev().flatten().copied().collect() };
    if v.is_array_buffer_view() || v.is_array_buffer() { view(v, |d| if FLIP.get() && h > 1 { go(0, &turn(d, h as usize)) } else { go(0, d) }); return; }
    let o = v.to_object(s).unwrap();
    let key = |s: &mut PinScope<'s, '_>, k: &str| { let k = v8::String::new(s, k).unwrap(); o.get(s, k.into()).unwrap() };
    let id = key(s, "id").uint32_value(s).unwrap_or(0);
    let keeps = key(s, "still").boolean_value(s); // an ImageBitmap is never turned round
    let mut d = paper::dots(id, 0, 0, w, h);
    if WEAK.get() && !keeps { for p in d.chunks_exact_mut(4) { let a = p[3] as u32; for c in &mut p[..3] { *c = ((*c as u32 * a + 127) / 255) as u8; } } }
    if FLIP.get() && !keeps { d = turn(&d, h as usize); }
    let many = match format { 0x1903 | 0x1906 => 1, 0x8227 => 2, 0x1907 => 3, _ => 4 };
    if many < 4 { d = d.chunks_exact(4).flat_map(|p| p[..many].iter().copied()).collect(); }
    align(1);
    go(0, &d);
    align(ALIGN.get());
}
fn align(n: i32) { tape::send(n, &[], |&n, _| gl!("glPixelStorei", (u32, i32))(0x0CF5, n)); }
/// The bytes that came along, or a place in a buffer. The card's calls are told how many bytes there are: the library believes a plain one, and would read on in our memory.
fn from(at: usize, d: &[u8]) -> *const u8 { if d.is_empty() { at as *const u8 } else { d.as_ptr() } }
fn pixels<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) { let [k, v] = nums(s, &a, 0); match k { 0x9240 => FLIP.set(v != 0), 0x9241 => WEAK.set(v != 0), 0x9243 => {} _ => { if k == 0x0CF5 { ALIGN.set(v) } tape::send((k, v), &[], |&(k, v), _| gl!("glPixelStorei", (u32, i32))(k as u32, v)) } } }
fn tex2<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) { let [t, l, i, w, h, b, f, y] = nums(s, &a, 0); sheet(s, a.get(8), w, h, f as u32, &mut |at, d_| { count(3, d_.len() as u64); tape::send((t, l, i, w, h, b, f, y, at), d_, |&(t, l, i, w, h, b, f, y, at), d_| gl!("glTexImage2DRobustANGLE", (u32, i32, i32, i32, i32, i32, u32, u32, i32, *const u8))(t as u32, l, i, w, h, b, f as u32, y as u32, d_.len() as i32, from(at, d_))) }); }
fn sub2<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) { let [t, l, x, y, w, h, f, k] = nums(s, &a, 0); sheet(s, a.get(8), w, h, f as u32, &mut |at, d_| { count(3, d_.len() as u64); tape::send((t, l, x, y, w, h, f, k, at), d_, |&(t, l, x, y, w, h, f, k, at), d_| gl!("glTexSubImage2DRobustANGLE", (u32, i32, i32, i32, i32, i32, u32, u32, i32, *const u8))(t as u32, l, x, y, w, h, f as u32, k as u32, d_.len() as i32, from(at, d_))) }); }
fn tex3<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) { let [t, l, i, w, h, d, b, f, y] = nums(s, &a, 0); let flip = FLIP.replace(false); sheet(s, a.get(9), w, h, f as u32, &mut |at, d_| { count(3, d_.len() as u64); tape::send((t, l, i, w, h, d, b, f, y, at), d_, |&(t, l, i, w, h, d, b, f, y, at), d_| gl!("glTexImage3DRobustANGLE", (u32, i32, i32, i32, i32, i32, i32, u32, u32, i32, *const u8))(t as u32, l, i, w, h, d, b, f as u32, y as u32, d_.len() as i32, from(at, d_))) }); FLIP.set(flip); }
fn sub3<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) { let [t, l, x, y, z, w, h, d, f, k] = nums(s, &a, 0); sheet(s, a.get(10), w, h, f as u32, &mut |at, d_| { count(3, d_.len() as u64); tape::send((t, l, x, y, z, w, h, d, f, k, at), d_, |&(t, l, x, y, z, w, h, d, f, k, at), d_| gl!("glTexSubImage3DRobustANGLE", (u32, i32, i32, i32, i32, i32, i32, i32, u32, u32, i32, *const u8))(t as u32, l, x, y, z, w, h, d, f as u32, k as u32, d_.len() as i32, from(at, d_))) }); }
fn data<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) {
    let [t, n, how] = nums(s, &a, 0);
    let go = |n: isize, d: &[u8]| { count(3, d.len() as u64); tape::send((t, n, how), d, |&(t, n, how), d| gl!("glBufferData", (u32, isize, *const u8, u32))(t as u32, n, from(0, d), how as u32)) };
    if a.get(1).is_number() { go(n as isize, &[]) } else { view(a.get(1), |d| go(d.len() as isize, d)); }
}
fn sub<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) { let [t, at] = nums(s, &a, 0); view(a.get(2), |d| { count(2, 1); count(3, d.len() as u64); tape::send((t, at), d, |&(t, at), d| gl!("glBufferSubData", (u32, isize, isize, *const u8))(t as u32, at as isize, d.len() as isize, d.as_ptr())) }); }
fn source<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) { let [id] = nums(s, &a, 0); let t = a.get(1).to_rust_string_lossy(s); tape::send(id, t.as_bytes(), |&id, t| gl!("glShaderSource", (u32, i32, *const *const u8, *const i32))(id as u32, 1, &t.as_ptr(), &(t.len() as i32))); }
/// multi(shape, type of the indices or 0, how many each, from where each): the lamps and signs of a street in one call.
fn multi<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) {
    let [shape, kind] = nums(s, &a, 0);
    let mut d = vec![];
    for k in [2, 3] { view(a.get(k), |v| d.extend_from_slice(v)); }
    count(0, 1);
    tape::send((shape as u32, kind as u32), &d, |&(shape, kind), d| {
        let n = d.len() / 8;
        let (many, from) = (d.as_ptr() as *const i32, unsafe { std::slice::from_raw_parts(d.as_ptr().add(n * 4) as *const i32, n) });
        if kind == 0 { return gl!("glMultiDrawArraysANGLE", (u32, *const i32, *const i32, i32))(shape, from.as_ptr(), many, n as i32); }
        let from: Vec<usize> = from.iter().map(|f| *f as usize).collect();
        gl!("glMultiDrawElementsANGLE", (u32, *const i32, u32, *const usize, i32))(shape, many, kind, from.as_ptr(), n as i32);
    });
}
/// How many of each there are on the card, made and not taken away again.
pub static LIVE: [AtomicU64; 4] = [const { AtomicU64::new(0) }; 4];
pub const LIVES: [&str; 4] = ["Buffer", "Texture", "VertexArray", "Program"];
fn live(k: &str, by: u64) { if let Some(i) = LIVES.iter().position(|l| *l == k) { LIVE[i].fetch_add(by, Relaxed); } }
/// new(kind): one more of those that are made in the same way.
fn create<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, mut r: Back) {
    let (k, [_, kind]) = (a.get(0).to_rust_string_lossy(s), nums(s, &a, 0));
    type G = extern "C" fn(i32, *mut u32);
    let id = match &*k {
        "Program" => tape::ask(|| gl!("glCreateProgram", () -> u32)()),
        "Shader" => tape::ask(|| gl!("glCreateShader", (u32) -> u32)(kind as u32)),
        // names are fetched in heaps, so that a new thing in the street does not wait for the drawing thread
        _ => NAMES.with_borrow_mut(|all| {
            let l = all.entry(k.clone()).or_default();
            if l.is_empty() { l.resize(256, 0u32); tape::ask(|| { let g: G = match &*k { "Buffer" => gl!("glGenBuffers", (i32, *mut u32)), "Texture" => gl!("glGenTextures", (i32, *mut u32)), "Framebuffer" => gl!("glGenFramebuffers", (i32, *mut u32)), "Renderbuffer" => gl!("glGenRenderbuffers", (i32, *mut u32)), "Sampler" => gl!("glGenSamplers", (i32, *mut u32)), "Query" => gl!("glGenQueries", (i32, *mut u32)), _ => gl!("glGenVertexArrays", (i32, *mut u32)) }; g(256, l.as_mut_ptr()) }); l.reverse(); }
            l.pop().unwrap()
        }),
    };
    live(&k, 1);
    r.set_uint32(id);
}
fn delete<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) {
    let (k, [_, id]) = (a.get(0).to_rust_string_lossy(s), nums(s, &a, 0));
    type G = extern "C" fn(i32, *const u32);
    let g: G = match &*k { "Buffer" => gl!("glDeleteBuffers", (i32, *const u32)), "Texture" => gl!("glDeleteTextures", (i32, *const u32)), "Framebuffer" => gl!("glDeleteFramebuffers", (i32, *const u32)), "Renderbuffer" => gl!("glDeleteRenderbuffers", (i32, *const u32)), "Sampler" => gl!("glDeleteSamplers", (i32, *const u32)), "Query" => gl!("glDeleteQueries", (i32, *const u32)), _ => gl!("glDeleteVertexArrays", (i32, *const u32)) };
    live(&k, u64::MAX);
    if k == "Query" { later::forget(1, id as u64) }
    tape::send((g, id), &[], |&(g, id), _| g(1, &(id as u32)));
}
/// parameter(kind, id, what): one number about a program, a shader and so on.
fn parameter<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, mut r: Back) {
    let (k, [_, id, what]) = (a.get(0).to_rust_string_lossy(s), nums(s, &a, 0));
    let word = |i: i32| CString::new(a.get(i).to_rust_string_lossy(s)).unwrap();
    let n = match (&*k, what) {
        ("Program" | "Shader", 37297) => {
            let program = k == "Program";
            let done = if program { later::get(2, id as u64, |id| { let mut n = 0; gl!("glGetProgramiv", (u32, u32, *mut i32))(id as u32, 37297, &mut n); (n != 0).then_some(1) }) } else { later::get(3, id as u64, |id| { let mut n = 0; gl!("glGetShaderiv", (u32, u32, *mut i32))(id as u32, 37297, &mut n); (n != 0).then_some(1) }) };
            if done.is_some() { later::forget(if program { 2 } else { 3 }, id as u64) }
            done.is_some() as i32
        }
        ("Program", _) => tape::ask(|| { let mut n = 0; gl!("glGetProgramiv", (u32, u32, *mut i32))(id as u32, what as u32, &mut n); n }),
        ("Shader", _) => tape::ask(|| { let mut n = 0; gl!("glGetShaderiv", (u32, u32, *mut i32))(id as u32, what as u32, &mut n); n }),
        ("Framebuffer", _) => tape::ask(|| gl!("glCheckFramebufferStatus", (u32) -> u32)(id as u32) as i32),
        ("Error", _) => tape::ask(|| gl!("glGetError", () -> u32)() as i32),
        ("Attribute", _) => { let c = word(2); tape::ask(|| gl!("glGetAttribLocation", (u32, *const c_char) -> i32)(id as u32, c.as_ptr())) }
        ("Uniform", _) => { let c = word(2); tape::ask(|| gl!("glGetUniformLocation", (u32, *const c_char) -> i32)(id as u32, c.as_ptr())) }
        ("Block", _) => { let c = word(2); tape::ask(|| gl!("glGetUniformBlockIndex", (u32, *const c_char) -> u32)(id as u32, c.as_ptr()) as i32) }
        ("Bind", _) => { let c = word(3); tape::send((id, what), c.as_bytes_with_nul(), |&(id, at), c| gl!("glBindAttribLocation", (u32, u32, *const u8))(id as u32, at as u32, c.as_ptr())); 0 }
        ("Ask", _) => { let c = word(1); tape::ask(|| gl!("glRequestExtensionANGLE", (*const c_char))(c.as_ptr())); 0 }
        ("Query", _) => {
            let v = later::get(1, id as u64, |id| { let mut n = 0i32; gl!("glGetQueryObjectuiv", (u32, u32, *mut i32))(id as u32, 0x8867, &mut n); let mut t = 0u64; if n != 0 { gl!("glGetQueryObjectui64vEXT", (u32, u32, *mut u64))(id as u32, 0x8866, &mut t) } (n != 0).then_some(t) });
            if what == 0x8867 { v.is_some() as i32 } else { later::forget(1, id as u64); return r.set_double(v.unwrap_or(0) as f64); }
        }
        // whether the card's clock was disturbed: asked with every picture, and an answer at once would have the game wait for the whole drawing each time. What was true a picture ago will do
        ("", _) if id == 0x8FBB => {
            static WAS: AtomicU64 = AtomicU64::new(0);
            tape::send((), &[], |_, _| { let mut n = 0i32; gl!("glGetIntegerv", (u32, *mut i32))(0x8FBB, &mut n); WAS.store(n as u64, Relaxed) });
            WAS.load(Relaxed) as i32
        }
        _ => {
            let l = tape::ask(|| { let mut l = [0i32; 16]; gl!("glGetIntegerv", (u32, *mut i32))(id as u32, l.as_mut_ptr()); l });
            if what > 1 { let l: Vec<_> = l[..what as usize].iter().map(|n| v8::Integer::new(s, *n).into()).collect(); return r.set(v8::Array::new_with_elements(s, &l).into()); }
            l[0]
        }
    };
    r.set_int32(n);
}
fn words<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, mut r: Back) {
    let (k, [_, id]) = (a.get(0).to_rust_string_lossy(s), nums(s, &a, 0));
    let t = tape::ask(|| { let (mut d, mut n) = (vec![0u8; 16384], 0); match &*k {
        "Program" => { gl!("glGetProgramInfoLog", (u32, i32, *mut i32, *mut u8))(id as u32, 16384, &mut n, d.as_mut_ptr()); String::from_utf8_lossy(&d[..n as usize]).into_owned() }
        "Shader" => { gl!("glGetShaderInfoLog", (u32, i32, *mut i32, *mut u8))(id as u32, 16384, &mut n, d.as_mut_ptr()); String::from_utf8_lossy(&d[..n as usize]).into_owned() }
        _ => { let p = gl!("glGetString", (u32) -> *const c_char)(id as u32); if p.is_null() { String::new() } else { unsafe { CStr::from_ptr(p) }.to_string_lossy().into_owned() } }
    } });
    let t = v8::String::new(s, &t).unwrap();
    r.set(t.into());
}
/// halve(old, new, shape, format, levels, wide, high, deep): the new one gets all levels of the old but the largest, and stands in its place from then on. Whether that went well: otherwise nothing has changed.
fn halve<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, mut r: Back) {
    let [old, new, shape, format, levels, w, h, d] = nums(s, &a, 0);
    let ok = tape::ask(|| {
        let [old, new, shape] = [old as u32, new as u32, shape as u32];
        let (deep, w, h) = (shape == 0x8C1A, (w / 2).max(1), (h / 2).max(1));
        let get = |k: u32| { let mut n = 0i32; gl!("glGetIntegerv", (u32, *mut i32))(k, &mut n); n as u32 };
        let bind = gl!("glBindTexture", (u32, u32));
        let bound = if deep { 0x8C1D } else { 0x8069 };
        let (unit, was, from) = (get(0x84E0), get(bound), get(0x8CAA));
        let held: Vec<u32> = (0x84C0..0x84E0).filter(|k| { gl!("glActiveTexture", (u32))(*k); get(bound) == old }).collect();
        gl!("glActiveTexture", (u32))(unit);
        let mut own = [0u32; 1];
        gl!("glGenFramebuffers", (i32, *mut u32))(1, own.as_mut_ptr());
        gl!("glBindFramebuffer", (u32, u32))(0x8CA8, own[0]);
        // how it is looked at goes with it
        const HOW: [u32; 5] = [0x2800, 0x2801, 0x2802, 0x2803, 0x8072];
        bind(shape, old);
        let how = HOW.map(|k| { let mut n = 0i32; gl!("glGetTexParameteriv", (u32, u32, *mut i32))(shape, k, &mut n); n });
        let mut slant = 1f32;
        gl!("glGetTexParameterfv", (u32, u32, *mut f32))(shape, 0x84FE, &mut slant);
        bind(shape, new);
        if deep { gl!("glTexStorage3D", (u32, i32, u32, i32, i32, i32))(shape, levels - 1, format as u32, w, h, d) } else { gl!("glTexStorage2D", (u32, i32, u32, i32, i32))(shape, levels - 1, format as u32, w, h) }
        for (k, n) in HOW.iter().zip(how) { gl!("glTexParameteri", (u32, u32, i32))(shape, *k, n); }
        gl!("glTexParameterf", (u32, u32, f32))(shape, 0x84FE, slant);
        let mut whole = true;
        for z in 0..if deep { d } else { 1 } {
            if deep { gl!("glFramebufferTextureLayer", (u32, u32, u32, i32, i32))(0x8CA8, 0x8CE0, old, 1, z) } else { gl!("glFramebufferTexture2D", (u32, u32, u32, u32, i32))(0x8CA8, 0x8CE0, 0x0DE1, old, 1) }
            whole = whole && gl!("glCheckFramebufferStatus", (u32) -> u32)(0x8CA8) == 0x8CD5;
            if !whole { break; }
            if deep { gl!("glCopyTexSubImage3D", (u32, i32, i32, i32, i32, i32, i32, i32, i32))(shape, 0, 0, 0, z, 0, 0, w, h) } else { gl!("glCopyTexSubImage2D", (u32, i32, i32, i32, i32, i32, i32, i32))(shape, 0, 0, 0, 0, 0, w, h) }
        }
        if whole && levels > 2 { gl!("glGenerateMipmap", (u32))(shape); }
        gl!("glBindFramebuffer", (u32, u32))(0x8CA8, from);
        gl!("glDeleteFramebuffers", (i32, *const u32))(1, own.as_ptr());
        gl!("glDeleteTextures", (i32, *const u32))(1, &if whole { old } else { new });
        // the game goes on calling it by the old number, which must not go to another one: binding it takes the number again, with nothing behind it
        if whole { bind(shape, old); }
        bind(shape, if was == old && whole { new } else { was });
        // three remembers what it has bound where, and does not say so again; what is deleted is bound nowhere any more
        if whole { for k in held { gl!("glActiveTexture", (u32))(k); bind(shape, new); } gl!("glActiveTexture", (u32))(unit); }
        whole
    });
    if !ok { live("Texture", u64::MAX); }
    r.set_bool(ok);
}
/// active(program, k, whether it is an attribute): name, how many, type.
fn active<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, mut r: Back) {
    let ([p, k], attribute) = (nums(s, &a, 0), a.get(2).boolean_value(s));
    let (mut d, mut n, mut many, mut kind) = ([0u8; 512], 0, 0, 0u32);
    type G = extern "C" fn(u32, u32, i32, *mut i32, *mut i32, *mut u32, *mut u8);
    let g: G = if attribute { gl!("glGetActiveAttrib", (u32, u32, i32, *mut i32, *mut i32, *mut u32, *mut u8)) } else { gl!("glGetActiveUniform", (u32, u32, i32, *mut i32, *mut i32, *mut u32, *mut u8)) };
    tape::ask(|| g(p as u32, k as u32, 512, &mut n, &mut many, &mut kind, d.as_mut_ptr()));
    let l = [v8::String::new(s, std::str::from_utf8(&d[..n as usize]).unwrap()).unwrap().into(), v8::Integer::new(s, many).into(), v8::Integer::new_from_unsigned(s, kind).into()];
    r.set(v8::Array::new_with_elements(s, &l).into());
}
fn list<'s>(s: &mut PinScope<'s, '_>, v: Local<'s, v8::Value>) -> Vec<u32> { Local::<v8::Array>::try_from(v).map(|l| (0..l.length()).map(|i| l.get_index(s, i).unwrap().uint32_value(s).unwrap_or(0)).collect()).unwrap_or_default() }
fn bytes(l: &[u32]) -> &[u8] { unsafe { std::slice::from_raw_parts(l.as_ptr() as *const u8, l.len() * 4) } }
#[allow(non_snake_case)]
fn drawBuffers<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) { let l: Vec<u32> = list(s, a.get(0)).into_iter().map(over::part).collect(); tape::send((), bytes(&l), |_, l| gl!("glDrawBuffers", (i32, *const u8))((l.len() / 4) as i32, l.as_ptr())); }
#[allow(non_snake_case)]
fn invalidateFramebuffer<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) { let [t] = nums(s, &a, 0); let l: Vec<u32> = list(s, a.get(1)).into_iter().map(over::part).collect(); tape::send(t, bytes(&l), |&t, l| gl!("glInvalidateFramebuffer", (u32, i32, *const u8))(t as u32, (l.len() / 4) as i32, l.as_ptr())); }
#[allow(non_snake_case)]
fn readPixels<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) {
    let [x, y, w, h, f, t] = nums(s, &a, 0);
    type G = extern "C" fn(i32, i32, i32, i32, u32, u32, i32, P, P, P, *mut u8);
    let go: G = gl!("glReadPixelsRobustANGLE", (i32, i32, i32, i32, u32, u32, i32, P, P, P, *mut u8));
    let n = Local::<v8::ArrayBufferView>::try_from(a.get(6)).map_or(0, |v| v.byte_length() as i32);
    if a.get(6).is_number() { let [at] = nums(s, &a, 6); tape::send((go, [x, y, w, h, f, t, at]), &[], |&(go, [x, y, w, h, f, t, at]), _| go(x, y, w, h, f as u32, t as u32, 0, null_mut(), null_mut(), null_mut(), at as usize as *mut u8)) } else { fill(a.get(6), |p| tape::ask(|| go(x, y, w, h, f as u32, t as u32, n, null_mut(), null_mut(), null_mut(), p))) }
}
/// seen(w, h): what has just been drawn, as a sheet of src/paper.rs.
fn seen<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, mut r: Back) {
    let [w, h] = nums(s, &a, 0);
    if !(1..=16384).contains(&w) || !(1..=16384).contains(&h) { return r.set_uint32(0); }
    let mut d = vec![0u8; (w * h * 4) as usize];
    tape::ask(|| gl!("glReadPixels", (i32, i32, i32, i32, u32, u32, *mut u8))(0, 0, w, h, 0x1908, 0x1401, d.as_mut_ptr()));
    let id = crate::paper::drawn(w, h, &d);
    s.adjust_amount_of_external_allocated_memory(crate::paper::bytes(id));
    r.set_uint32(id);
}
/// For what writes into the numbers of a script.
fn fill(v: Local<v8::Value>, go: impl FnOnce(*mut u8)) { if let Ok(v) = Local::<v8::ArrayBufferView>::try_from(v) { if let Some(b) = v.get_backing_store() { if let Some(p) = b.data() { go(unsafe { (p.as_ptr() as *mut u8).add(v.byte_offset()) }) } } } }
#[allow(non_snake_case)]
fn getBufferSubData<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, _: Back) {
    let [t, at] = nums(s, &a, 0);
    let n = Local::<v8::ArrayBufferView>::try_from(a.get(2)).map(|v| v.byte_length()).unwrap_or(0);
    fill(a.get(2), |to| tape::ask(|| {
        let p = gl!("glMapBufferRange", (u32, isize, isize, u32) -> *const u8)(t as u32, at as isize, n as isize, 1);
        if !p.is_null() { unsafe { std::ptr::copy_nonoverlapping(p, to, n) }; gl!("glUnmapBuffer", (u32) -> u32)(t as u32); }
    }));
}
thread_local! { static FENCES: RefCell<std::collections::HashMap<u64, usize>> = RefCell::default(); static LAST: Cell<u64> = const { Cell::new(0) }; }
fn fence<'s>(_: &mut PinScope<'s, '_>, _: Args<'s>, mut r: Back) {
    let id = LAST.get() + 1;
    LAST.set(id);
    tape::send(id, &[], |&id, _| { let p = gl!("glFenceSync", (u32, u32) -> P)(0x9117, 0); FENCES.with_borrow_mut(|f| f.insert(id, p as usize)); });
    r.set_double(id as f64);
}
/// sync(fence, 0): away with it, otherwise whether the card has come that far.
fn sync<'s>(s: &mut PinScope<'s, '_>, a: Args<'s>, mut r: Back) {
    let [id, how] = nums(s, &a, 0);
    let id = id as u64;
    if how == 0 { later::forget(4, id); return tape::send(id, &[], |id, _| if let Some(p) = FENCES.with_borrow_mut(|f| f.remove(id)) { gl!("glDeleteSync", (P))(p as P) }); }
    let there = later::get(4, id, |id| { let p = FENCES.with_borrow(|f| f.get(&id).copied())?; let n = gl!("glClientWaitSync", (P, u32, u64) -> u32)(p as P, 1, 0); (n != 0x911B).then_some(n as u64) });
    r.set_uint32(there.unwrap_or(0x911B) as u32);
}

/// Puts all of it on `host.gl`; web/angle.js makes WebGL of it.
pub fn join<'s>(s: &mut PinScope<'s, '_>, g: Local<'s, v8::Object>) {
    let o = v8::Object::new(s);
    all_numbers(s, o);
    all_offsets(s, o);
    all_lists(s, o);
    #[cfg(target_os = "linux")]
    over::join();
    macro_rules! more { ($($n:ident)*) => { $( { let (k, f) = (v8::String::new(s, stringify!($n)).unwrap(), v8::Function::new(s, $n).unwrap()); f.set_name(k); o.set(s, k.into(), f.into()); } )* } }
    more!(pixels tex2 sub2 tex3 sub3 data sub multi source create delete halve parameter words active drawBuffers invalidateFramebuffer readPixels seen getBufferSubData fence sync);
    let k = v8::String::new(s, "host").unwrap();
    let host = g.get(s, k.into()).unwrap().to_object(s).unwrap();
    let k = v8::String::new(s, "gl").unwrap();
    host.set(s, k.into(), o.into());
}
/// What is on the picture now, the first row first.
pub fn picture(w: i32, h: i32) -> Vec<u8> {
    let mut d = vec![0; (w * h * 4) as usize];
    tape::ask(|| {
        gl!("glBindFramebuffer", (u32, u32))(0x8D40, over::home());
        gl!("glReadPixels", (i32, i32, i32, i32, u32, u32, *mut u8))(0, 0, w, h, 0x1908, 0x1401, d.as_mut_ptr());
    });
    d.chunks_exact(w as usize * 4).rev().flatten().copied().collect()
}
