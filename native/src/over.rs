//! The web's page over the street, on a system that cannot lay one window clear over another everywhere: the game draws into a picture of its own, and that and the page go onto the screen together.
//! What is in the window itself could not serve for the street, as nobody promises what is left there after it has been shown.
use super::*;
use std::sync::Mutex;
use std::sync::atomic::AtomicU32;

/// What the web view has painted (src/page/linux.rs), as it hands it over: blue first, and already dimmed where it is half clear. new: the part that is not on the card yet, left, top, right, bottom.
pub struct Sheet { pub wide: i32, pub high: i32, pub dots: Vec<u8>, pub at: (i32, i32), pub shown: bool, pub new: Option<[i32; 4]> }
/// The page, and a list that folds out over it.
pub static SHEETS: [Mutex<Sheet>; 2] = [const { Mutex::new(Sheet { wide: 0, high: 0, dots: vec![], at: (0, 0), shown: false, new: None }) }; 2];

/// The game's picture, for whom the window is number 0.
static HOME: AtomicU32 = AtomicU32::new(0);
pub fn home() -> u32 { HOME.load(Relaxed) }
extern "C" fn bind(target: u32, id: u32) { gl!("glBindFramebuffer", (u32, u32))(target, if id == 0 { home() } else { id }) }
extern "C" fn read(from: u32) { gl!("glReadBuffer", (u32))(part(from)) }
/// The window's parts have names of their own.
pub fn part(name: u32) -> u32 { match name { 0x0405 | 0x1800 => 0x8CE0, 0x1801 => 0x8D00, 0x1802 => 0x8D20, n => n } }
pub fn join() {
    bindFramebuffer::AT.store(bind as *const () as P, Relaxed);
    readBuffer::AT.store(read as *const () as P, Relaxed);
}

/// Has a context of its own, so that nothing of what the game has set is touched.
struct Over { own: P, from: u32, program: u32, place: i32, sheets: [(u32, i32, i32); 2], street: (u32, u32, i32, i32) }
thread_local! { static OVER: RefCell<Option<Over>> = const { RefCell::new(None) }; }

fn shader(kind: u32, code: &str) -> u32 {
    let id = gl!("glCreateShader", (u32) -> u32)(kind);
    gl!("glShaderSource", (u32, i32, *const *const u8, *const i32))(id, 1, &code.as_ptr(), &(code.len() as i32));
    gl!("glCompileShader", (u32))(id);
    id
}
/// On the thread that draws, with the game's context at work, which stays so.
pub(super) fn begin(c: &Swap, own: P) {
    let mut id = 0;
    gl!("glGenFramebuffers", (i32, *mut u32))(1, &mut id);
    HOME.store(id, Relaxed);
    c.with(own, || {
        let mut from = 0;
        gl!("glGenFramebuffers", (i32, *mut u32))(1, &mut from);
        let program = gl!("glCreateProgram", () -> u32)();
        let attach = gl!("glAttachShader", (u32, u32));
        attach(program, shader(0x8B31, "#version 300 es\nuniform vec4 place; out vec2 at;\nvoid main() { at = vec2(gl_VertexID & 1, gl_VertexID >> 1); gl_Position = vec4(mix(place.xy, place.zw, at), 0., 1.); }"));
        attach(program, shader(0x8B30, "#version 300 es\nprecision highp float; uniform sampler2D sheet; in vec2 at; out vec4 dot_;\nvoid main() { dot_ = texture(sheet, at).bgra; }"));
        gl!("glLinkProgram", (u32))(program);
        gl!("glUseProgram", (u32))(program);
        gl!("glEnable", (u32))(0x0BE2);
        gl!("glBlendFunc", (u32, u32))(1, 0x0303);
        let place = gl!("glGetUniformLocation", (u32, *const c_char) -> i32)(program, c"place".as_ptr());
        let sheets = [(); 2].map(|_| (texture(0x2600), 0, 0));
        OVER.set(Some(Over { own, from, program, place, sheets, street: (0, 0, 0, 0) }));
    });
    let (w, h) = c.size();
    size(c, w, h);
    gl!("glBindFramebuffer", (u32, u32))(0x8D40, id);
}
fn texture(how: i32) -> u32 {
    let mut id = 0;
    gl!("glGenTextures", (i32, *mut u32))(1, &mut id);
    gl!("glBindTexture", (u32, u32))(0x0DE1, id);
    for (k, v) in [(0x2801, how), (0x2800, how), (0x2802, 0x812F), (0x2803, 0x812F)] { gl!("glTexParameteri", (u32, u32, i32))(0x0DE1, k, v); }
    id
}
/// The game counts its own dots, and tells of new ones when it has drawn the first picture with them already: that one is kept.
pub(super) fn size(c: &Swap, w: i32, h: i32) {
    let Some((own, (old, deep, was_w, was_h))) = OVER.with_borrow(|o| o.as_ref().map(|o| (o.own, o.street))) else { return };
    if (w, h) == (was_w, was_h) || w < 1 || h < 1 { return; }
    let mut new = (0, 0, w, h);
    c.with(own, || OVER.with_borrow_mut(|o| {
        let o = o.as_mut().unwrap();
        new.0 = texture(0x2601);
        gl!("glTexStorage2D", (u32, i32, u32, i32, i32))(0x0DE1, 1, 0x8058, w, h);
        if old != 0 {
            gl!("glBindFramebuffer", (u32, u32))(0x8CA8, o.from);
            gl!("glCopyTexSubImage2D", (u32, i32, i32, i32, i32, i32, i32, i32))(0x0DE1, 0, 0, 0, 0, 0, w.min(was_w), h.min(was_h));
        }
        gl!("glGenRenderbuffers", (i32, *mut u32))(1, &mut new.1);
        gl!("glBindRenderbuffer", (u32, u32))(0x8D41, new.1);
        gl!("glRenderbufferStorage", (u32, u32, i32, i32))(0x8D41, 0x81A6, w, h);
        gl!("glBindFramebuffer", (u32, u32))(0x8CA8, o.from);
        gl!("glFramebufferTexture2D", (u32, u32, u32, u32, i32))(0x8CA8, 0x8CE0, 0x0DE1, new.0, 0);
        o.street = new;
    }));
    let get = |k: u32| { let mut n = 0i32; gl!("glGetIntegerv", (u32, *mut i32))(k, &mut n); n as u32 };
    let (draws, reads) = (get(0x8CA6), get(0x8CAA));
    gl!("glBindFramebuffer", (u32, u32))(0x8D40, home());
    gl!("glFramebufferTexture2D", (u32, u32, u32, u32, i32))(0x8D40, 0x8CE0, 0x0DE1, new.0, 0);
    gl!("glFramebufferRenderbuffer", (u32, u32, u32, u32))(0x8D40, 0x8D00, 0x8D41, new.1);
    gl!("glBindFramebuffer", (u32, u32))(0x8CA9, draws);
    gl!("glBindFramebuffer", (u32, u32))(0x8CA8, reads);
    if old != 0 { gl!("glDeleteTextures", (i32, *const u32))(1, &old); gl!("glDeleteRenderbuffers", (i32, *const u32))(1, &deep); }
}
/// Street and page into the window. The swap is left to the caller.
pub(super) fn show(c: &Swap) {
    let Some(own) = OVER.with_borrow(|o| o.as_ref().map(|o| o.own)) else { return };
    c.with(own, || OVER.with_borrow_mut(|o| {
        let (o, (w, h)) = (o.as_mut().unwrap(), c.size());
        gl!("glBindFramebuffer", (u32, u32))(0x8CA8, o.from);
        gl!("glBindFramebuffer", (u32, u32))(0x8CA9, 0);
        let (_, _, sw, sh) = o.street;
        gl!("glBlitFramebuffer", (i32, i32, i32, i32, i32, i32, i32, i32, u32, u32))(0, 0, sw, sh, 0, 0, w, h, 0x4000, if (sw, sh) == (w, h) { 0x2600 } else { 0x2601 });
        gl!("glViewport", (i32, i32, i32, i32))(0, 0, w, h);
        gl!("glUseProgram", (u32))(o.program);
        for (sheet, (id, tw, th)) in SHEETS.iter().zip(&mut o.sheets) {
            let mut s = sheet.lock().unwrap();
            if !s.shown || s.wide < 1 { continue; }
            gl!("glBindTexture", (u32, u32))(0x0DE1, *id);
            if (*tw, *th) != (s.wide, s.high) {
                (*tw, *th, s.new) = (s.wide, s.high, Some([0, 0, s.wide, s.high]));
                gl!("glTexImage2D", (u32, i32, i32, i32, i32, i32, u32, u32, *const u8))(0x0DE1, 0, 0x8058, s.wide, s.high, 0, 0x1908, 0x1401, null());
            }
            if let Some([l, t, r, b]) = s.new.take() {
                gl!("glPixelStorei", (u32, i32))(0x0CF2, s.wide);
                let from = &s.dots[(t * s.wide + l) as usize * 4..];
                gl!("glTexSubImage2D", (u32, i32, i32, i32, i32, i32, u32, u32, *const u8))(0x0DE1, 0, l, t, r - l, b - t, 0x1908, 0x1401, from.as_ptr());
            }
            // dot for dot from the upper left corner, also while it still has the size that the window had
            let (x, y) = (s.at.0 as f32 / w as f32 * 2. - 1., 1. - s.at.1 as f32 / h as f32 * 2.);
            gl!("glUniform4f", (i32, f32, f32, f32, f32))(o.place, x, y, x + s.wide as f32 / w as f32 * 2., y - s.high as f32 / h as f32 * 2.);
            drop(s);
            gl!("glDrawArrays", (u32, i32, i32))(5, 0, 4);
        }
        (c.swap)(c.display, c.surface);
    }));
}
