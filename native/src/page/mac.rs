use super::{TELL, Told, inside, taken};
use objc2::rc::Retained;
use objc2::runtime::{AnyObject, Imp, ProtocolObject, Sel};
use objc2::{AnyThread, DefinedClass, Message, MainThreadMarker, MainThreadOnly, define_class, msg_send, sel};
use objc2_app_kit::{NSApplication, NSAutoresizingMaskOptions, NSEvent, NSEventModifierFlags, NSMenu, NSMenuItem, NSView};
use objc2_foundation::{NSData, NSNumber, NSObject, NSObjectNSKeyValueCoding, NSObjectProtocol, NSPoint, NSString, NSURL, NSURLRequest, NSURLResponse, ns_string};
use objc2_web_kit::{WKFrameInfo, WKMediaCaptureType, WKNavigationAction, WKNavigationActionPolicy, WKNavigationDelegate, WKPermissionDecision, WKSecurityOrigin, WKUIDelegate, WKScriptMessage, WKScriptMessageHandler, WKUserContentController, WKUserScript, WKURLSchemeHandler, WKURLSchemeTask, WKUserScriptInjectionTime, WKWebView, WKWebViewConfiguration};
use raw_window_handle::{HasWindowHandle, RawWindowHandle};
use std::cell::RefCell;
use std::rc::Rc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{Receiver, Sender, channel};
use std::sync::{LazyLock, Mutex};
use winit::window::Window;

type Rects = Rc<RefCell<Vec<[f64; 4]>>>;

define_class!(
    /// Holds the web view and lets the mouse through where the page has nothing to press: a web view itself takes everything, clear or not.
    #[unsafe(super(NSView))]
    #[thread_kind = MainThreadOnly]
    #[ivars = Rects]
    struct Glass;
    impl Glass {
        #[unsafe(method_id(hitTest:))]
        fn hit(&self, p: NSPoint) -> Option<Retained<NSView>> {
            let own = self.convertPoint_fromView(p, unsafe { self.superview() }.as_deref());
            if inside(&self.ivars().borrow(), own.x, own.y) { unsafe { msg_send![super(self), hitTest: p] } } else { None }
        }
        #[unsafe(method(isFlipped))]
        fn flipped(&self) -> bool { true }
        /// A web view that has the keys keeps ⌘Q and the others for the page, and the menu never hears of them. The web view gets them as soon as anything in the page is focused, also a button.
        #[unsafe(method(performKeyEquivalent:))]
        fn with_cmd(&self, e: &NSEvent) -> bool {
            let menu = NSApplication::sharedApplication(self.mtm()).mainMenu();
            menu.is_some_and(|m| m.performKeyEquivalent(e)) || unsafe { msg_send![super(self), performKeyEquivalent: e] }
        }
        /// What the page did not use comes on from the web view. page.js has told the game of it already: the street would tell it a second time.
        #[unsafe(method(keyDown:))]
        fn key(&self, _: &NSEvent) {}
    }
);

struct Ear { rects: Rects, told: Told }
define_class!(
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[ivars = Ear]
    struct Relay;
    unsafe impl NSObjectProtocol for Relay {}
    unsafe impl WKScriptMessageHandler for Relay {
        #[unsafe(method(userContentController:didReceiveScriptMessage:))]
        fn heard(&self, _: &WKUserContentController, m: &WKScriptMessage) {
            let Ok(s) = unsafe { m.body() }.downcast::<NSString>() else { return };
            let s = s.to_string();
            match s.strip_prefix("taken ") {
                Some(list) => *self.ivars().rects.borrow_mut() = taken(list),
                None => (self.ivars().told)(&s),
            }
        }
    }
);

define_class!(
    /// Hands the page what lies in the app, as a server would: from a file, a page may not load half of what it asks for.
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    struct Files;
    unsafe impl NSObjectProtocol for Files {}
    unsafe impl WKURLSchemeHandler for Files {
        #[unsafe(method(webView:startURLSchemeTask:))]
        fn start(&self, _: &WKWebView, task: &ProtocolObject<dyn WKURLSchemeTask>) {
            let Some(url) = (unsafe { task.request() }).URL() else { return };
            let path = url.path().map(|p| p.to_string()).unwrap_or_default();
            let path = path.trim_start_matches('/').to_string();
            if crate::files::here(&path, false) { return serve(task, &path, &crate::files::read(&path, false).unwrap_or_default()); }
            // not on this machine yet: this is the thread that draws
            let id = WAIT.with_borrow_mut(|w| { let id = w.last().map_or(1, |l| l.0 + 1); w.push((id, task.retain(), path.clone())); id });
            std::thread::spawn(move || { let d = crate::files::read(&path, false).unwrap_or_default(); let _ = SERVED.0.lock().unwrap().send((id, d)); });
        }
        /// After this the web view takes any word about it for a fault, and ends the program.
        #[unsafe(method(webView:stopURLSchemeTask:))]
        fn stop(&self, _: &WKWebView, task: &ProtocolObject<dyn WKURLSchemeTask>) { WAIT.with_borrow_mut(|w| w.retain(|l| !std::ptr::eq(&*l.1, task))); }
    }
);
type Task = Retained<ProtocolObject<dyn WKURLSchemeTask>>;
thread_local! { static WAIT: RefCell<Vec<(u64, Task, String)>> = const { RefCell::new(vec![]) }; }
static SERVED: LazyLock<(Mutex<Sender<(u64, Vec<u8>)>>, Mutex<Receiver<(u64, Vec<u8>)>>)> = LazyLock::new(|| { let (a, b) = channel(); (Mutex::new(a), Mutex::new(b)) });
/// Hands on what has come from the net for the page.
pub fn served() {
    while let Ok((id, d)) = SERVED.1.lock().unwrap().try_recv() {
        let its = WAIT.with_borrow_mut(|w| w.iter().position(|l| l.0 == id).map(|i| w.remove(i)));
        if let Some((_, task, path)) = its { serve(&task, &path, &d); }
    }
}
fn serve(task: &ProtocolObject<dyn WKURLSchemeTask>, path: &str, d: &[u8]) {
    unsafe {
        let Some(url) = task.request().URL() else { return };
        task.didReceiveResponse(&NSURLResponse::initWithURL_MIMEType_expectedContentLength_textEncodingName(NSURLResponse::alloc(), &url, Some(&NSString::from_str(crate::files::sort(path))), d.len() as isize, Some(ns_string!("utf-8"))));
        task.didReceiveData(&NSData::with_bytes(d));
        task.didFinish();
    }
}

define_class!(
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    struct Leave;
    unsafe impl NSObjectProtocol for Leave {}
    unsafe impl WKUIDelegate for Leave {
        /// The Mac itself asks for the microphone, once. Without this the web view would ask as well, every time, on behalf of a page called "x".
        #[unsafe(method(webView:requestMediaCapturePermissionForOrigin:initiatedByFrame:type:decisionHandler:))]
        fn may(&self, _: &WKWebView, _: &WKSecurityOrigin, _: &WKFrameInfo, what: WKMediaCaptureType, answer: &block2::DynBlock<dyn Fn(WKPermissionDecision)>) {
            answer.call((if what == WKMediaCaptureType::Microphone { WKPermissionDecision::Grant } else { WKPermissionDecision::Deny },));
        }
    }
);

define_class!(
    /// The web view shows our own page and never another one, which would have the way to the game and the microphone.
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    struct Stay;
    unsafe impl NSObjectProtocol for Stay {}
    unsafe impl WKNavigationDelegate for Stay {
        #[unsafe(method(webView:decidePolicyForNavigationAction:decisionHandler:))]
        fn may(&self, _: &WKWebView, to: &WKNavigationAction, answer: &block2::DynBlock<dyn Fn(WKNavigationActionPolicy)>) {
            let own = unsafe { to.request() }.URL().and_then(|u| u.scheme()).is_some_and(|s| ["app", "about"].contains(&s.to_string().as_str()));
            answer.call((if own { WKNavigationActionPolicy::Allow } else { WKNavigationActionPolicy::Cancel },));
        }
    }
);

pub struct Page { web: Retained<WKWebView>, street: Retained<NSView>, _leave: (Retained<Leave>, Retained<Stay>) }

impl Page {
    /// at: `html:` and the page itself, or a place that src/files.rs knows.
    pub fn new(window: &Window, at: &str, told: Told) -> Page {
        let mtm = MainThreadMarker::new().expect("windows belong to the main thread");
        let RawWindowHandle::AppKit(h) = window.window_handle().unwrap().as_raw() else { unreachable!() };
        let street: Retained<NSView> = unsafe { Retained::retain(h.ns_view.as_ptr().cast()) }.unwrap();
        let rects = Rects::default();
        let relay: Retained<Relay> = unsafe { msg_send![super(Relay::alloc(mtm).set_ivars(Ear { rects: rects.clone(), told })), init] };
        let glass: Retained<Glass> = unsafe { msg_send![super(Glass::alloc(mtm).set_ivars(rects)), initWithFrame: street.bounds()] };
        let web = unsafe {
            let c = WKWebViewConfiguration::new(mtm);
            let ear = c.userContentController();
            ear.addScriptMessageHandler_name(ProtocolObject::from_ref(&*relay), ns_string!("app"));
            ear.addUserScript(&WKUserScript::initWithSource_injectionTime_forMainFrameOnly(WKUserScript::alloc(mtm), &NSString::from_str(TELL), WKUserScriptInjectionTime::AtDocumentStart, true));
            c.setMediaTypesRequiringUserActionForPlayback(objc2_web_kit::WKAudiovisualMediaTypes::None); // the press that begins the game may be one on the street
            let files: Retained<Files> = msg_send![Files::alloc(mtm), init];
            c.setURLSchemeHandler_forURLScheme(Some(ProtocolObject::from_ref(&*files)), ns_string!("app"));
            let web = WKWebView::initWithFrame_configuration(WKWebView::alloc(mtm), street.bounds(), &c);
            // there is no public switch for this on a Mac; Tauri and others go the same way
            web.setValue_forKey(Some(&NSNumber::new_bool(false)), ns_string!("drawsBackground"));
            match at.strip_prefix("html:") {
                Some(html) => { web.loadHTMLString_baseURL(&NSString::from_str(html), None); }
                None => { web.loadRequest(&NSURLRequest::requestWithURL(&NSURL::URLWithString(&NSString::from_str(&format!("app://x/{at}"))).unwrap())); }
            }
            web
        };
        let all = NSAutoresizingMaskOptions::ViewWidthSizable | NSAutoresizingMaskOptions::ViewHeightSizable;
        web.setAutoresizingMask(all);
        glass.setAutoresizingMask(all);
        glass.addSubview(&web);
        let leave: Retained<Leave> = unsafe { msg_send![Leave::alloc(mtm), init] };
        unsafe { web.setUIDelegate(Some(ProtocolObject::from_ref(&*leave))) }; // it holds it only weakly
        let stay: Retained<Stay> = unsafe { msg_send![Stay::alloc(mtm), init] };
        unsafe { web.setNavigationDelegate(Some(ProtocolObject::from_ref(&*stay))) };
        street.addSubview(&glass);
        Page { web, street, _leave: (leave, stay) }
    }
    /// The web view does its work in a process of its own, and what it weighs is not in our own number.
    pub fn process(&self) -> i32 { unsafe { if objc2::msg_send![&*self.web, respondsToSelector: objc2::sel!(_webProcessIdentifier)] { objc2::msg_send![&*self.web, _webProcessIdentifier] } else { 0 } } }
    pub fn run(&self, script: &str) {
        unsafe { self.web.evaluateJavaScript_completionHandler(&NSString::from_str(script), None) };
    }
    /// The one file that the app writes outside of its own folders, and only where somebody says. It waits for the answer: what the page asks for next, a site to send it to, would cover the question.
    pub fn save(&self, name: &str, d: &[u8]) {
        let p = objc2_app_kit::NSSavePanel::savePanel(MainThreadMarker::new().unwrap());
        p.setNameFieldStringValue(&NSString::from_str(name));
        p.setCanCreateDirectories(true);
        if p.runModal() != objc2_app_kit::NSModalResponseOK { return; }
        let Some(to) = p.URL().and_then(|u| u.path()) else { return };
        if let Err(e) = std::fs::write(to.to_string(), d) { println!("[save] {e}"); }
    }
    pub fn keys_to_page(&self) {
        if let Some(w) = self.street.window() { w.makeFirstResponder(Some(&self.web)); }
    }
    /// The keys go to the street again, as when a box to write in has been closed.
    pub fn keys_to_street(&self) {
        if let Some(w) = self.street.window() { w.makeFirstResponder(Some(&self.street)); }
    }
}

/// Somebody has asked for the end: from the menu, with its key, from the Dock, or because the Mac shuts down.
static ASKED: AtomicBool = AtomicBool::new(false);
pub fn asked_to_quit() -> bool { ASKED.swap(false, Ordering::Relaxed) }
/// The answer to `asked_to_quit`, once the game has saved. It does not come back.
pub fn quit() { NSApplication::sharedApplication(MainThreadMarker::new().unwrap()).replyToApplicationShouldTerminate(true); }

extern "C-unwind" fn should_terminate(_: &AnyObject, _: Sel, _: &NSApplication) -> usize {
    ASKED.store(true, Ordering::Relaxed);
    2 // NSTerminateLater: "cancel" would stop the Mac from shutting down
}

/// winit's own menu has no Edit, and it is that menu's paste: and its like that a web view waits for.
/// Nobody answers these while the street has the keys; then the menu lets them pass, and they reach the game.
pub fn menu() {
    let mtm = MainThreadMarker::new().unwrap();
    let app = NSApplication::sharedApplication(mtm);
    let (cmd, shift, alt) = (NSEventModifierFlags::Command, NSEventModifierFlags::Shift, NSEventModifierFlags::Option);
    let bar = NSMenu::new(mtm);
    let list: [(&str, &[(&str, Option<Sel>, &str, NSEventModifierFlags)]); 2] = [
        ("Ταρίφας", &[
            ("Απόκρυψη του Ταρίφα", Some(sel!(hide:)), "h", cmd),
            ("Απόκρυψη των άλλων", Some(sel!(hideOtherApplications:)), "h", cmd | alt),
            ("Εμφάνιση όλων", Some(sel!(unhideAllApplications:)), "", cmd),
            ("", None, "", cmd),
            ("Τερματισμός του Ταρίφα", Some(sel!(terminate:)), "q", cmd),
        ]),
        ("Επεξεργασία", &[
            ("Αναίρεση", Some(sel!(undo:)), "z", cmd),
            ("Επανάληψη", Some(sel!(redo:)), "z", cmd | shift),
            ("", None, "", cmd),
            ("Αποκοπή", Some(sel!(cut:)), "x", cmd),
            ("Αντιγραφή", Some(sel!(copy:)), "c", cmd),
            ("Επικόλληση", Some(sel!(paste:)), "v", cmd),
            ("Επιλογή όλων", Some(sel!(selectAll:)), "a", cmd),
        ]),
    ];
    for (title, items) in list {
        let sub = NSMenu::initWithTitle(NSMenu::alloc(mtm), &NSString::from_str(title));
        for &(name, does, key, with) in items {
            if name.is_empty() { sub.addItem(&NSMenuItem::separatorItem(mtm)); continue; }
            let i = unsafe { NSMenuItem::initWithTitle_action_keyEquivalent(NSMenuItem::alloc(mtm), &NSString::from_str(name), does, &NSString::from_str(key)) };
            i.setKeyEquivalentModifierMask(with);
            sub.addItem(&i);
        }
        let i = NSMenuItem::new(mtm);
        i.setSubmenu(Some(&sub));
        bar.addItem(&i);
    }
    app.setMainMenu(Some(&bar));
    // winit's delegate does not ask anybody before the end, and it lets no other delegate take its place
    if let Some(d) = app.delegate() {
        let d: &AnyObject = (*d).as_ref();
        let f: extern "C-unwind" fn(&AnyObject, Sel, &NSApplication) -> usize = should_terminate;
        unsafe { objc2::ffi::class_addMethod((d.class() as *const objc2::runtime::AnyClass).cast_mut(), sel!(applicationShouldTerminate:), std::mem::transmute::<_, Imp>(f), c"Q@:@".as_ptr()) };
    }
}

/// After it has quit unexpectedly twice macOS asks before the first window whether the old ones are to be opened again, and everything waits for the answer. There is nothing here that it could bring back.
pub fn alone() {
    use objc2_foundation::{NSDictionary, NSUserDefaults};
    let no = NSDictionary::from_retained_objects(&[ns_string!("ApplePersistenceIgnoreState")], &[Retained::into_super(Retained::into_super(NSNumber::new_bool(true)))]);
    unsafe { let _: () = msg_send![&*NSUserDefaults::standardUserDefaults(), registerDefaults: &*no]; }
}
