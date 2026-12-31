//! What held a picture up, for the log: whoever plays has another machine than the one it was measured on, with other things running beside it.
use std::sync::atomic::{AtomicU64, Ordering::Relaxed};
use std::time::Instant;

/// Microseconds, all added up: V8 collecting, and the game's thread waiting for the drawing one.
pub static COLLECTED: AtomicU64 = AtomicU64::new(0);
pub static WAITED: AtomicU64 = AtomicU64::new(0);
static COLLECTIONS: AtomicU64 = AtomicU64::new(0);
static SINCE: AtomicU64 = AtomicU64::new(0);

/// The calls to the card that took longest since the last stall, by who makes them (tape in src/gl.rs).
static DREW: std::sync::Mutex<Vec<(u64, u32, u32)>> = std::sync::Mutex::new(Vec::new());
pub fn drew(by: u64, from: Instant) {
    let ms = from.elapsed().as_millis() as u32;
    if ms < 8 { return; }
    let mut l = DREW.lock().unwrap();
    match l.iter_mut().find(|d| d.0 == by) { Some(d) => { d.1 += 1; d.2 += ms; } None => l.push((by, 1, ms)) }
}
fn drawing() -> String { let mut l = std::mem::take(&mut *DREW.lock().unwrap()); l.sort_by_key(|d| std::cmp::Reverse(d.2)); l.iter().take(4).map(|(at, n, ms)| format!("{} {n}x {ms} ms", crate::gl::tape::word(*at))).collect::<Vec<_>>().join(", ") }

pub fn waiting<R>(f: impl FnOnce() -> R) -> R { let from = Instant::now(); let r = f(); WAITED.fetch_add(from.elapsed().as_micros() as u64, Relaxed); r }

fn now() -> u64 { (crate::js::uptime() * 1e3) as u64 }
unsafe extern "C" fn begins(_: v8::UnsafeRawIsolatePtr, _: v8::GCType, _: v8::GCCallbackFlags, _: *mut std::ffi::c_void) { SINCE.store(now(), Relaxed); }
unsafe extern "C" fn ends(_: v8::UnsafeRawIsolatePtr, _: v8::GCType, _: v8::GCCallbackFlags, _: *mut std::ffi::c_void) { COLLECTED.fetch_add(now() - SINCE.load(Relaxed), Relaxed); COLLECTIONS.fetch_add(1, Relaxed); }
pub fn listen(i: &mut v8::Isolate) {
    i.add_gc_prologue_callback(begins, std::ptr::null_mut(), v8::GCType::kGCTypeAll);
    i.add_gc_epilogue_callback(ends, std::ptr::null_mut(), v8::GCType::kGCTypeAll);
}

/// Pages that came back from the disk, the Mac's heat from 0 to 3, and how many programs want a processor.
#[cfg(target_os = "macos")]
pub fn machine() -> (i64, isize, f64) {
    let (mut u, mut l) = (unsafe { std::mem::zeroed::<libc::rusage>() }, [0f64; 3]);
    unsafe { libc::getrusage(libc::RUSAGE_SELF, &mut u); libc::getloadavg(l.as_mut_ptr(), 3); }
    (u.ru_majflt, objc2_foundation::NSProcessInfo::processInfo().thermalState().0, l[0])
}
#[cfg(target_os = "linux")]
pub fn machine() -> (i64, isize, f64) {
    let (mut u, mut l) = (unsafe { std::mem::zeroed::<libc::rusage>() }, [0f64; 3]);
    unsafe { libc::getrusage(libc::RUSAGE_SELF, &mut u); libc::getloadavg(l.as_mut_ptr(), 3); }
    (u.ru_majflt, 0, l[0])
}
#[cfg(not(any(target_os = "linux", target_os = "macos")))]
pub fn machine() -> (i64, isize, f64) { (0, 0, 0.) }

/// What grows? Memory of the card, swap of the whole machine, how short the system finds it (1 well, 2, 4 very short), all in MB.
#[cfg(target_os = "macos")]
pub fn grown() -> (u64, u64, i32) {
    #[link(name = "Metal", kind = "framework")]
    unsafe extern "C" { fn MTLCreateSystemDefaultDevice() -> *mut objc2::runtime::AnyObject; }
    // one device for the whole program, so this counts what ANGLE has taken as well
    thread_local! { static CARD: *mut objc2::runtime::AnyObject = unsafe { MTLCreateSystemDefaultDevice() }; }
    let card: usize = CARD.with(|c| if c.is_null() { 0 } else { unsafe { objc2::msg_send![*c, currentAllocatedSize] } });
    let (_, swap, short) = grown_();
    (card as u64 >> 20, swap, short)
}
/// The same without the card.
#[cfg(target_os = "macos")]
fn grown_() -> (u64, u64, i32) {
    let (mut swap, mut short) = ([0u64; 4], 0i32);
    unsafe {
        libc::sysctlbyname(c"vm.swapusage".as_ptr(), swap.as_mut_ptr() as _, &mut size_of_val(&swap), std::ptr::null_mut(), 0);
        libc::sysctlbyname(c"kern.memorystatus_vm_pressure_level".as_ptr(), &mut short as *mut _ as _, &mut size_of_val(&short), std::ptr::null_mut(), 0);
    }
    (0, swap[2] >> 20, short)
}
#[cfg(not(target_os = "macos"))]
pub fn grown() -> (u64, u64, i32) { grown_() }
/// Windows says how much of its memory is in use, and we make the Mac's levels of that. What it has promised to all programs has an end of its own, and may reach it while there is still memory free.
#[cfg(windows)]
fn grown_() -> (u64, u64, i32) {
    #[repr(C)]
    struct Status { size: u32, load: u32, sizes: [u64; 7] }
    #[link(name = "kernel32")]
    unsafe extern "system" { fn GlobalMemoryStatusEx(s: *mut Status) -> i32; }
    let mut s = Status { size: size_of::<Status>() as u32, load: 0, sizes: [0; 7] };
    unsafe { GlobalMemoryStatusEx(&mut s); }
    let (most, left) = (s.sizes[2].max(1), s.sizes[3]);
    let load = (s.load as u64).max(100 - left.min(most) * 100 / most);
    (0, 0, if load >= 97 { 4 } else if load >= 93 { 2 } else { 1 })
}
/// The same from what Linux counts: what it could still give to somebody, of all there is.
#[cfg(target_os = "linux")]
fn grown_() -> (u64, u64, i32) {
    let all = std::fs::read_to_string("/proc/meminfo").unwrap_or_default();
    let get = |k: &str| all.lines().find_map(|l| l.strip_prefix(k)?.split_whitespace().next()?.parse::<u64>().ok()).unwrap_or(0);
    let (total, free) = (get("MemTotal:").max(1), get("MemAvailable:"));
    (0, get("SwapTotal:").saturating_sub(get("SwapFree:")) >> 10, if free * 100 < total * 3 { 4 } else if free * 100 < total * 7 { 2 } else { 1 })
}
#[cfg(not(any(windows, target_os = "linux", target_os = "macos")))]
fn grown_() -> (u64, u64, i32) { (0, 0, 1) }

/// One round of the program, from the end of the last one.
pub struct Round { last: Instant, from: Instant, parts: Vec<(&'static str, f64)>, was: [u64; 3], pages: i64, limit: f64, count: u64 }
impl Round {
    pub fn new() -> Round { let n = Instant::now(); Round { last: n, from: n, parts: vec![], was: Self::all(), pages: machine().0, limit: crate::switch("STALL").ok().and_then(|s| s.parse().ok()).unwrap_or(250.), count: 0 } }
    fn all() -> [u64; 3] { [COLLECTED.load(Relaxed), WAITED.load(Relaxed), COLLECTIONS.load(Relaxed)] }
    pub fn part(&mut self, name: &'static str) { let n = Instant::now(); self.parts.push((name, (n - self.from).as_secs_f64() * 1e3)); self.from = n; }
    pub fn end(&mut self) {
        let (ms, all) = (self.last.elapsed().as_secs_f64() * 1e3, Self::all());
        if ms > self.limit {
            let (pages, heat, load) = machine();
            let parts: Vec<_> = self.parts.iter().filter(|p| p.1 >= 3.).map(|p| format!("{} {:.0}", p.0, p.1)).collect();
            println!("{:8.0} [stall] {ms:.0} ms: {}; in there {:.0} collecting ({}), {:.0} waiting for the drawing ({}); {} pages from the disk, heat {heat}, load {load:.0}", crate::js::uptime(), parts.join(", "), (all[0] - self.was[0]) as f64 / 1e3, all[2] - self.was[2], (all[1] - self.was[1]) as f64 / 1e3, drawing(), pages - self.pages);
            self.pages = pages;
        }
        else if self.count % 600 == 0 { drawing(); }
        self.count += 1;
        self.parts.clear();
        (self.was, self.last, self.from) = (all, Instant::now(), Instant::now());
    }
}

/// How short of memory the machine is: 0 not at all, 1 the system says so, 2 and we feel it: more is put aside, or what is ours has to come back from there.
static SHORT: AtomicU64 = AtomicU64::new(0);
pub fn shortage() -> u64 { SHORT.load(Relaxed) }
pub fn short() -> bool { shortage() > 0 }
/// Tells of a shortage from the first sign on. The system's own word comes late on a Mac that has been full all day: it goes on putting things aside without one, and what counts then is that this gets more.
struct Watch { swap: std::collections::VecDeque<u64>, pages: std::collections::VecDeque<i64> }
impl Watch {
    const MUCH: u64 = 250;
    /// Pages of ours that came back within ten seconds.
    const MANY: i64 = 400;
    fn look(&mut self) {
        let (_, swap, level) = grown_();
        self.swap.push_back(swap);
        if self.swap.len() > 60 { self.swap.pop_front(); }
        let more = swap.saturating_sub(self.swap.iter().copied().min().unwrap_or(swap));
        self.pages.push_back(machine().0);
        if self.pages.len() > 10 { self.pages.pop_front(); }
        let back = self.pages.back().unwrap() - self.pages.front().unwrap();
        let now = if level >= 4 || more > Self::MUCH || (level >= 2 && back > Self::MANY) { 2 } else { (level >= 2) as u64 };
        let was = SHORT.swap(now, Relaxed);
        if now != was { println!("{:8.0} [short] {was} to {now}: the system says {level}, {swap} MB aside, {more} more within a minute, {back} pages back; we have {}", crate::js::uptime(), crate::play::memory()); }
        // those a minute ago have been answered for
        if now > was { self.swap.clear(); self.swap.push_back(swap); }
    }
}

/// The drawing thread is inside the card's driver and does not come back: seen once, for an hour, when the driver was to give memory back and there was hardly any. Nothing gets a thread out of there. So another of us takes over, as after a picture that a browser has lost, and the shift goes on where it was.
struct Hung { done: u64, secs: u32 }
impl Hung {
    /// Far longer than the worst that memory from the disk took and still came: 8.5 s.
    const LONG: u32 = 40;
    fn look(&mut self) {
        let (done, given) = (crate::gl::tape::DONE.load(Relaxed), crate::gl::tape::GIVEN.load(Relaxed));
        self.secs = if done == self.done && given > done { self.secs + 1 } else { 0 };
        self.done = done;
        if self.secs < Self::LONG { return; }
        // one that has just taken over and hangs as well would not be helped by a third
        if std::env::var("HUNG").is_ok() && crate::js::uptime() < 300e3 { return; }
        println!("{:8.0} [hung] nothing drawn for {} s, another one takes over", crate::js::uptime(), self.secs);
        crate::crash::note("hang", "drawing", &[]);
        // the two marks with which the page starts over by itself: src/level.js, src/going.js
        let was = crate::files::kept("session").unwrap_or_default();
        let rest = was.trim().strip_prefix('{').and_then(|s| s.strip_suffix('}')).filter(|s| !s.trim().is_empty());
        crate::files::keep("session", &format!("{{{}\"tarifas-again\":\"card\",\"tarifas-going\":\"1\"}}", rest.map(|s| format!("{s},")).unwrap_or_default()));
        match crate::app::another(std::process::Command::new(std::env::current_exe().unwrap()).env("HUNG", "1")) {
            Ok(_) => {}
            Err(e) => { println!("[hung] {e}"); self.secs = 0; return; }
        }
        // the usual way out waits for the card
        #[cfg(unix)]
        unsafe { libc::_exit(1) }
        #[cfg(not(unix))]
        std::process::exit(1)
    }
}

/// What the game has let go stays with the program until the Mac asks for it, and on one that is nearly full that is too late: two thirds of a gigabyte after ten minutes in new streets. Beside the game, as it takes a while.
pub fn gives_back() {
    std::thread::Builder::new().name("gives back".into()).spawn(|| {
        let mut w = Watch { swap: Default::default(), pages: Default::default() };
        let mut h = Hung { done: 0, secs: 0 };
        for n in 1u64.. {
            std::thread::sleep(std::time::Duration::from_secs(1));
            let _pool = crate::gl::Pool::new();
            w.look();
            h.look();
            if n % if short() { 5 } else { 20 } == 0 { relief(); }
        }
    }).unwrap();
}
#[cfg(target_os = "macos")]
fn relief() {
    unsafe extern "C" { fn malloc_zone_pressure_relief(zone: *mut std::ffi::c_void, goal: usize) -> usize; }
    let (from, was) = (std::time::Instant::now(), crate::play::memory());
    unsafe { malloc_zone_pressure_relief(std::ptr::null_mut(), 0) };
    let (ms, less) = (from.elapsed().as_millis(), was.saturating_sub(crate::play::memory()));
    if less > 50 || ms > 50 { println!("{:8.0} [back] {less} MB given back in {ms} ms", crate::js::uptime()); }
}
#[cfg(target_os = "linux")]
fn relief() { unsafe { libc::malloc_trim(0) }; }
#[cfg(not(any(target_os = "linux", target_os = "macos")))]
fn relief() {}
