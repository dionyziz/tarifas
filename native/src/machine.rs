//! What only the system knows: how much of the disk is free, whether the connection costs money, and on Windows where a run fell.

/// Bytes that are free where p lies.
#[cfg(unix)]
pub fn free(p: &std::path::Path) -> Option<u64> {
    use std::os::unix::ffi::OsStrExt;
    let p = std::ffi::CString::new(p.as_os_str().as_bytes()).ok()?;
    let mut s: libc::statvfs = unsafe { std::mem::zeroed() };
    (unsafe { libc::statvfs(p.as_ptr(), &mut s) } == 0).then(|| s.f_bavail as u64 * s.f_frsize as u64)
}

pub use own::*;

#[cfg(target_os = "macos")]
mod own {
    use std::ffi::c_void;

    /// Whether the connection is somebody's telephone, or one on which they have asked to save.
    pub fn dear() -> bool {
        use std::sync::{Mutex, mpsc::{Receiver, channel}};
        #[link(name = "Network", kind = "framework")]
        unsafe extern "C" { fn nw_path_monitor_create() -> *mut c_void; fn nw_path_monitor_set_queue(m: *mut c_void, q: *mut c_void); fn nw_path_monitor_set_update_handler(m: *mut c_void, f: &block2::Block<dyn Fn(*mut c_void)>); fn nw_path_monitor_start(m: *mut c_void); fn nw_path_is_expensive(p: *mut c_void) -> bool; fn nw_path_is_constrained(p: *mut c_void) -> bool; }
        unsafe extern "C" { fn dispatch_get_global_queue(kind: isize, none: usize) -> *mut c_void; }
        // it goes on telling for as long as the app runs
        static TOLD: Mutex<Option<(Receiver<bool>, bool)>> = Mutex::new(None);
        let mut told = TOLD.lock().unwrap();
        let (new, last) = told.get_or_insert_with(|| {
            let (tx, rx) = channel();
            let f = block2::RcBlock::new(move |p: *mut c_void| { let _ = tx.send(unsafe { nw_path_is_expensive(p) || nw_path_is_constrained(p) }); });
            unsafe { let m = nw_path_monitor_create(); nw_path_monitor_set_update_handler(m, &f); nw_path_monitor_set_queue(m, dispatch_get_global_queue(0, 0)); nw_path_monitor_start(m); }
            let first = rx.recv_timeout(std::time::Duration::from_millis(300)).unwrap_or(false);
            (rx, first)
        });
        while let Ok(n) = new.try_recv() { *last = n; }
        *last
    }
}

#[cfg(target_os = "linux")]
mod own {
    /// Whether the connection is somebody's telephone. Without NetworkManager nobody knows.
    pub fn dear() -> bool {
        let said = std::process::Command::new("nmcli").env("LC_ALL", "C").args(["-t", "-f", "GENERAL.METERED", "device", "show"]).output();
        said.is_ok_and(|o| String::from_utf8_lossy(&o.stdout).lines().any(|l| l.starts_with("GENERAL.METERED:yes")))
    }
}

#[cfg(windows)]
mod own {
    use std::sync::OnceLock;
    use windows::Win32::Foundation::HMODULE;
    use windows::Win32::System::Com::{CLSCTX_ALL, CoCreateInstance};
    use windows::Win32::System::Diagnostics::Debug::*;
    use windows::Win32::System::LibraryLoader::*;
    use windows::core::PCWSTR;

    /// Whether the connection is somebody's telephone, or one that counts what goes through it.
    pub fn dear() -> bool {
        use windows::Win32::Networking::NetworkListManager::{INetworkCostManager, NetworkListManager};
        use windows::Win32::System::Com::{COINIT_MULTITHREADED, CoInitializeEx};
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let mut cost = 0;
            let Ok(all) = CoCreateInstance::<_, INetworkCostManager>(&NetworkListManager, None, CLSCTX_ALL) else { return false };
            // fixed, variable, over the limit, abroad
            all.GetCost(&mut cost, std::ptr::null()).is_ok() && cost & (0x2 | 0x4 | 0x10000 | 0x40000) != 0
        }
    }
    pub fn free(p: &std::path::Path) -> Option<u64> {
        let (p, mut n) = (windows::core::HSTRING::from(p), 0);
        unsafe { windows::Win32::Storage::FileSystem::GetDiskFreeSpaceExW(&p, Some(&mut n), None, None) }.ok().map(|_| n)
    }

    /// image+0xoffset, with the file's name and not its folder. Without a word from the heap, which may be what is broken.
    fn whose(ip: usize, d: &mut [u16; 300]) -> Option<(usize, usize)> {
        let mut m = HMODULE::default();
        unsafe { GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT, PCWSTR(ip as _), &mut m) }.ok()?;
        let n = unsafe { GetModuleFileNameW(Some(m), d) } as usize;
        let from = d[..n].iter().rposition(|c| *c == b'\\' as u16).map_or(0, |k| k + 1);
        d.copy_within(from..n, 0);
        Some((n - from, ip - m.0 as usize))
    }
    fn told(ip: usize) -> Option<String> { let mut d = [0; 300]; let (n, off) = whose(ip, &mut d)?; Some(format!("{}+{off:#x}", String::from_utf16_lossy(&d[..n]))) }
    fn ours(f: &str) -> bool { static OWN: OnceLock<String> = OnceLock::new(); f.starts_with(OWN.get_or_init(|| std::env::current_exe().ok().and_then(|p| Some(p.file_name()?.to_string_lossy().into_owned())).unwrap_or("tarifas".into())).as_str()) }
    /// Of the thread that asks, from the first one in the program itself.
    pub fn frames() -> Vec<String> {
        let mut all = [std::ptr::null_mut(); 48];
        let n = unsafe { RtlCaptureStackBackTrace(1, &mut all, None) } as usize;
        let all: Vec<_> = all[..n].iter().filter_map(|p| told(*p as usize)).collect();
        let from = all.iter().position(|f| ours(f)).unwrap_or(0);
        all.into_iter().skip(from).take(8).collect()
    }

    static NOTE: OnceLock<(std::path::PathBuf, String)> = OnceLock::new();
    /// note: where a fall is written. head: lines that stand in it as they are.
    pub fn watch(note: &std::path::Path, head: String) {
        let _ = (NOTE.set((note.into(), head)), ours(""));
        unsafe { SetUnhandledExceptionFilter(Some(fell)); }
    }
    unsafe extern "system" fn fell(e: *const EXCEPTION_POINTERS) -> i32 {
        use std::io::Write;
        let (Some((at, head)), Some(e)) = (NOTE.get(), unsafe { e.as_ref() }) else { return 0 };
        let (Some(r), Some(c)) = (unsafe { e.ExceptionRecord.as_ref() }, unsafe { e.ContextRecord.as_ref() }) else { return 0 };
        let name = match r.ExceptionCode.0 as u32 { 0xC0000005 => "ACCESS_VIOLATION", 0xC00000FD => "STACK_OVERFLOW", 0xC000001D => "ILLEGAL_INSTRUCTION", 0xC0000094 => "INT_DIVIDE_BY_ZERO", 0x80000003 => "BREAKPOINT", 0xC0000374 => "HEAP_CORRUPTION", 0xC0000006 => "IN_PAGE_ERROR", 0xE06D7363 => "CPP_EXCEPTION", _ => "" };
        let Ok(mut f) = std::fs::File::create(at) else { return 0 };
        let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs());
        let _ = if name.is_empty() { write!(f, "kind exception\nname {:#x}\n", r.ExceptionCode.0 as u32) } else { write!(f, "kind exception\nname {name}\n") };
        let _ = write!(f, "at {now}\n{}\n", head.trim_end());
        // where it fell, and not what the system has laid on top of that to tell us
        let mut c = *c;
        for _ in 0..8 {
            if c.Rip == 0 { break; }
            if let Some(t) = told(c.Rip as usize) { let _ = writeln!(f, "frame {t}"); }
            unsafe {
                let mut from = 0;
                let of = RtlLookupFunctionEntry(c.Rip, &mut from, None);
                // a function that calls no other has no entry: what lies on top is the way back
                if of.is_null() { if name == "STACK_OVERFLOW" || c.Rsp == 0 { break; } c.Rip = *(c.Rsp as *const u64); c.Rsp += 8; continue; }
                let (mut data, mut frame) = (std::ptr::null_mut(), 0);
                RtlVirtualUnwind(RTL_VIRTUAL_UNWIND_HANDLER_TYPE(0), from, c.Rip, of, &mut c, &mut data, &mut frame, None);
            }
        }
        // the system's own handling goes on
        0
    }
}
