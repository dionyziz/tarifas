//! A run that ends badly writes a few lines beside what the game keeps, and the next one puts them into its log. Which code it was, and nothing of what it was doing: a message can hold anything.
use std::fmt::Write;
use std::path::PathBuf;
use std::sync::OnceLock;
use std::sync::atomic::{AtomicI64, Ordering::Relaxed};

static BEGAN: AtomicI64 = AtomicI64::new(0);
/// When the last note was written. What follows within seconds is only its echo; later it is something new, as the program goes on when no more than a helper's thread has panicked.
static NOTED: AtomicI64 = AtomicI64::new(0);
fn echo(now: i64) -> bool { now - NOTED.swap(now, Relaxed) < 5 }
static NOTE: OnceLock<PathBuf> = OnceLock::new();
fn now() -> i64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs() as i64) }

/// Only in the program itself, and not in helpers that are started from the same file.
pub fn begin() {
    BEGAN.store(now(), Relaxed);
    let _ = NOTE.set(crate::files::beside("crash.txt"));
    #[cfg(unix)]
    signals::watch(NOTE.get().unwrap());
    #[cfg(windows)]
    crate::machine::watch(NOTE.get().unwrap(), head());
    let was = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |p| {
        let mut frames: Vec<String> = p.location().map(|l| format!("panic {}:{}", l.file().rsplit(['/', '\\']).next().unwrap_or(""), l.line())).into_iter().collect();
        #[cfg(unix)]
        frames.extend(signals::frames());
        #[cfg(windows)]
        frames.extend(crate::machine::frames());
        note("panic", "panic", &frames);
        was(p)
    }));
}
/// For what is no signal. The program may go on after it.
pub fn note(kind: &str, name: &str, frames: &[String]) {
    if echo(now()) { return; }
    let mut s = format!("kind {kind}\nname {name}\n{}at {}\n", head(), now());
    for f in frames { let _ = writeln!(s, "frame {f}"); }
    if let Some(p) = NOTE.get() { let _ = std::fs::write(p, s); }
}
fn head() -> String { format!("began {}\nversion {}\nbuild {}\nweb {}\n", BEGAN.load(Relaxed), crate::about::IS.0, crate::about::IS.1, crate::about::WEBS) }

/// The last run's, once only.
pub fn last() -> Option<String> {
    let at = crate::files::beside("crash.txt");
    let s = std::fs::read_to_string(&at).ok()?;
    let _ = std::fs::remove_file(&at);
    Some(line(&s))
}
fn line(s: &str) -> String { s.lines().collect::<Vec<_>>().join(", ").chars().filter(|c| (' '..='~').contains(c)).take(2000).collect() }
/// For JSON. What is no plain sign is left out: these are names of code and of systems.
pub fn text(s: &str) -> String { format!("\"{}\"", s.chars().filter(|c| (' '..='~').contains(c) && !matches!(c, '"' | '\\')).collect::<String>()) }

#[cfg(unix)]
mod signals {
    use std::ffi::{CStr, CString, c_int, c_void};
    use std::fmt::Write;
    use std::os::unix::ffi::OsStrExt;
    use std::sync::OnceLock;

    const ALL: [(c_int, &str); 6] = [(libc::SIGSEGV, "SIGSEGV"), (libc::SIGBUS, "SIGBUS"), (libc::SIGILL, "SIGILL"), (libc::SIGABRT, "SIGABRT"), (libc::SIGFPE, "SIGFPE"), (libc::SIGTRAP, "SIGTRAP")];
    /// All that a handler needs is made before: in there nothing may be asked for that somebody else could be holding, memory above all.
    struct Ready { to: CString, head: String, was: [libc::sigaction; 6] }
    unsafe impl Sync for Ready {}
    unsafe impl Send for Ready {}
    static READY: OnceLock<Ready> = OnceLock::new();

    pub fn watch(to: &std::path::Path) {
        let mut was: [libc::sigaction; 6] = unsafe { std::mem::zeroed() };
        for (i, (s, _)) in ALL.iter().enumerate() { unsafe { libc::sigaction(*s, std::ptr::null(), &mut was[i]) }; }
        let _ = READY.set(Ready { to: CString::new(to.as_os_str().as_bytes()).unwrap(), head: super::head(), was });
        // the first walk loads what later ones need
        frames();
        for (s, _) in ALL {
            unsafe {
                let mut a: libc::sigaction = std::mem::zeroed();
                a.sa_sigaction = struck as *const () as usize;
                // not on the spare stack that Rust gives each thread: the walk does not fit there. A stack that has run over is left to the system's own report
                a.sa_flags = libc::SA_SIGINFO;
                libc::sigaction(s, &a, std::ptr::null_mut());
            }
        }
    }

    /// Text without asking for memory. What does not fit is left out.
    struct Fixed([u8; 2048], usize);
    impl Write for Fixed {
        fn write_str(&mut self, s: &str) -> std::fmt::Result { let n = s.len().min(self.0.len() - self.1); self.0[self.1..][..n].copy_from_slice(&s.as_bytes()[..n]); self.1 += n; Ok(()) }
    }
    impl Fixed { unsafe fn out(&mut self, f: c_int) { unsafe { libc::write(f, self.0.as_ptr() as _, self.1) }; self.1 = 0; } }
    extern "C" fn struck(sig: c_int, info: *mut libc::siginfo_t, at: *mut c_void) {
        unsafe {
            let r = READY.get().unwrap();
            if !super::echo(libc::time(std::ptr::null_mut()) as i64) {
                // should the walk stand still, because the fault was in what it asks: an end is better than none, and the first lines are written by then
                libc::alarm(3);
                let f = libc::open(r.to.as_ptr(), libc::O_WRONLY | libc::O_CREAT | libc::O_TRUNC, 0o600 as c_int);
                let mut s = Fixed([0; 2048], 0);
                let _ = write!(s, "kind signal\nname {}\n{}at {}\n", ALL.iter().find(|a| a.0 == sig).map_or("", |a| a.1), r.head, libc::time(std::ptr::null_mut()));
                s.out(f);
                let (l, n) = walk();
                let pc = counter(at);
                // from the place of the fault on, without ourselves and the system's step into here
                let from = l[..n].iter().position(|a| *a == pc).unwrap_or(n.min(2));
                if pc != 0 && l.get(from) != Some(&pc) { line(&mut s, pc); }
                for a in &l[from..n] { line(&mut s, *a); }
                s.out(f);
                libc::close(f);
                libc::alarm(0);
            }
            // whoever had it before us, mostly the system with its own report: the fault comes again as soon as we are out of here. One that was sent does not
            if let Some(i) = ALL.iter().position(|a| a.0 == sig) { libc::sigaction(sig, &r.was[i], std::ptr::null_mut()); }
            if (*info).si_code <= 0 || (cfg!(target_os = "macos") && (*info).si_code == 0x10001) { libc::raise(sig); }
        }
    }
    fn line(s: &mut Fixed, a: usize) { if let Some((image, off)) = whose(a) { let _ = writeln!(s, "frame {image}+{off:#x}"); } }
    fn whose(a: usize) -> Option<(&'static str, usize)> {
        unsafe {
            let mut i: libc::Dl_info = std::mem::zeroed();
            if libc::dladdr(a as _, &mut i) == 0 || i.dli_fname.is_null() { return None; }
            Some((CStr::from_ptr(i.dli_fname).to_str().ok()?.rsplit('/').next()?, a - i.dli_fbase as usize))
        }
    }
    unsafe extern "C-unwind" { fn _Unwind_Backtrace(each: extern "C" fn(*mut c_void, *mut c_void) -> c_int, to: *mut c_void) -> c_int; fn _Unwind_GetIP(at: *mut c_void) -> usize; }
    extern "C" fn step(at: *mut c_void, to: *mut c_void) -> c_int {
        let (l, n) = unsafe { &mut *(to as *mut ([usize; 32], usize)) };
        if *n == l.len() { return 5; }
        l[*n] = unsafe { _Unwind_GetIP(at) };
        *n += 1;
        0
    }
    fn walk() -> ([usize; 32], usize) { let mut l = ([0; 32], 0); unsafe { _Unwind_Backtrace(step, &mut l as *mut _ as _) }; l }
    pub fn frames() -> Vec<String> { let (l, n) = walk(); l[..n].iter().skip(2).filter_map(|a| whose(*a)).map(|(i, off)| format!("{i}+{off:#x}")).collect() }

    /// Where it happened.
    unsafe fn counter(at: *mut c_void) -> usize {
        let c = at as *const libc::ucontext_t;
        unsafe {
            #[cfg(all(target_os = "macos", target_arch = "aarch64"))]
            return (*(*c).uc_mcontext).__ss.__pc as usize;
            #[cfg(all(target_os = "macos", target_arch = "x86_64"))]
            return (*(*c).uc_mcontext).__ss.__rip as usize;
            #[cfg(all(any(target_os = "linux", target_os = "android"), target_arch = "aarch64"))]
            return (*c).uc_mcontext.pc as usize;
            #[cfg(all(any(target_os = "linux", target_os = "android"), target_arch = "x86_64"))]
            return (*c).uc_mcontext.gregs[libc::REG_RIP as usize] as usize;
            #[allow(unreachable_code)]
            { let _ = c; 0 }
        }
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_crash_is_one_line_of_the_log() {
        assert_eq!(super::line("kind signal\nname SIG\u{3b1}SEGV\nframe tarifas+0x1a2b\n"), "kind signal, name SIGSEGV, frame tarifas+0x1a2b");
        assert_eq!(super::line(&"x\n".repeat(9000)).len(), 2000);
    }
}
