use super::{TELL, Told, inside, taken};
use raw_window_handle::{HasWindowHandle, RawWindowHandle};
use std::cell::{Cell, RefCell};
use std::rc::Rc;
use std::sync::mpsc;
use webview2_com::Microsoft::Web::WebView2::Win32::*;
use webview2_com::*;
use windows::Win32::Foundation::{E_POINTER, ERROR_ALREADY_EXISTS, GetLastError, HWND, POINT, RECT};
use windows::Win32::Graphics::DirectComposition::*;
use windows::Win32::System::Com::{COINIT_APARTMENTTHREADED, CoInitializeEx};
use windows::Win32::UI::Input::KeyboardAndMouse::SetFocus;
use windows::Win32::System::Threading::CreateMutexW;
use windows::Win32::UI::Shell::{SHCreateMemStream, ShellExecuteW};
use windows::Win32::UI::WindowsAndMessaging::{FindWindowW, GetClientRect, GetForegroundWindow, HCURSOR, IDYES, IsIconic, MB_ICONINFORMATION, MB_YESNO, MessageBoxW, SW_RESTORE, SW_SHOWNORMAL, SetCursor, SetForegroundWindow, ShowWindow};
use windows::core::{HSTRING, Interface, Result, w};
use winit::event::{ElementState, MouseButton, MouseScrollDelta, WindowEvent};
use winit::window::Window;

/// WebView2 as a picture among others (visual hosting) and not as a window of its own: a window that lies over one that Direct3D draws into cannot be clear.
/// It then gets no mouse from the system either. We hand it over, which is what we want: only we know what lies on the street.
pub struct Page {
    web: ICoreWebView2,
    control: ICoreWebView2Controller,
    seen: ICoreWebView2CompositionController,
    window: HWND,
    scale: Cell<f64>,
    writing: Cell<bool>,
    ahead: Cell<bool>,
    away: Cell<bool>,
    rects: Rc<RefCell<Vec<[f64; 4]>>>,
    at: Cell<(f64, f64)>,
    over: Cell<bool>,
    held: Cell<i32>,
    _layers: (IDCompositionDesktopDevice, IDCompositionTarget, IDCompositionVisual2),
}

impl Page {
    /// at: `html:` and the page itself, or a place that src/files.rs knows.
    pub fn new(window: &Window, at: &str, told: Told) -> Page {
        Self::make(window, at, told).expect("the page over the street")
    }
    fn make(w: &Window, at: &str, told: Told) -> Result<Page> {
        let RawWindowHandle::Win32(h) = w.window_handle().unwrap().as_raw() else { unreachable!() };
        let window = HWND(h.hwnd.get() as *mut _);
        let failed = |e: webview2_com::Error| match e { webview2_com::Error::WindowsError(e) => e, _ => windows::core::Error::from(E_POINTER) };
        unsafe {
            let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
            let device: IDCompositionDesktopDevice = DCompositionCreateDevice2(None)?;
            let target = device.CreateTargetForHwnd(window, true)?; // over what the window's own swap chain shows
            let root = device.CreateVisual()?;
            target.SetRoot(&root)?;

            let (tx, rx) = mpsc::channel();
            let own = CoTaskMemPWSTR::from(crate::files::browser().to_string_lossy().as_ref());
            let how = CoreWebView2EnvironmentOptions::default();
            how.set_additional_browser_arguments("--autoplay-policy=no-user-gesture-required".into()); // the press that begins the game may be one on the street
            let how: ICoreWebView2EnvironmentOptions = how.into();
            CreateCoreWebView2EnvironmentCompletedHandler::wait_for_async_operation(
                Box::new(move |done| CreateCoreWebView2EnvironmentWithOptions(None, *own.as_ref().as_pcwstr(), &how, &done).map_err(webview2_com::Error::WindowsError)),
                Box::new(move |code, env| { code?; let _ = tx.send(env); Ok(()) }),
            ).map_err(failed)?;
            let env: ICoreWebView2Environment3 = rx.recv().ok().flatten().ok_or(E_POINTER)?.cast()?;
            let files: ICoreWebView2Environment = env.cast()?;
            let (tx, rx) = mpsc::channel();
            CreateCoreWebView2CompositionControllerCompletedHandler::wait_for_async_operation(
                Box::new(move |done| env.CreateCoreWebView2CompositionController(window, &done).map_err(webview2_com::Error::WindowsError)),
                Box::new(move |code, seen| { code?; let _ = tx.send(seen); Ok(()) }),
            ).map_err(failed)?;
            let seen: ICoreWebView2CompositionController = rx.recv().ok().flatten().ok_or(E_POINTER)?;
            seen.SetRootVisualTarget(&root)?;
            let control: ICoreWebView2Controller = seen.cast()?;
            control.cast::<ICoreWebView2Controller2>()?.SetDefaultBackgroundColor(COREWEBVIEW2_COLOR { A: 0, R: 0, G: 0, B: 0 })?;
            let mut size = RECT::default();
            GetClientRect(window, &mut size)?;
            control.SetBounds(size)?;
            control.SetIsVisible(true)?;
            let web = control.CoreWebView2()?;

            let rects = Rc::new(RefCell::new(vec![]));
            let known = rects.clone();
            let mut token = 0;
            web.add_WebMessageReceived(&WebMessageReceivedEventHandler::create(Box::new(move |_, args| {
                let Some(args) = args else { return Ok(()) };
                let mut s = windows::core::PWSTR::null();
                args.TryGetWebMessageAsString(&mut s)?;
                let s = take_pwstr(s);
                match s.strip_prefix("taken ") {
                    Some(list) => *known.borrow_mut() = taken(list),
                    None => told(&s),
                }
                Ok(())
            })), &mut token)?;
            // Windows has one switch for the microphone and all programs. The web view would ask on top of that, on behalf of an address that nobody knows
            web.add_PermissionRequested(&PermissionRequestedEventHandler::create(Box::new(|_, args| {
                let Some(args) = args else { return Ok(()) };
                let mut what = COREWEBVIEW2_PERMISSION_KIND::default();
                args.PermissionKind(&mut what)?;
                args.SetState(if what == COREWEBVIEW2_PERMISSION_KIND_MICROPHONE { COREWEBVIEW2_PERMISSION_STATE_ALLOW } else { COREWEBVIEW2_PERMISSION_STATE_DENY })
            })), &mut token)?;
            let first = CoTaskMemPWSTR::from(TELL);
            // our own page and never another one, which would have the way to the game and the microphone
            web.add_NavigationStarting(&NavigationStartingEventHandler::create(Box::new(move |_, args| {
                let Some(args) = args else { return Ok(()) };
                let mut u = windows::core::PWSTR::null();
                args.Uri(&mut u)?;
                let u = take_pwstr(u);
                if !["https://app.invalid/", "about:", "data:text/html"].iter().any(|own| u.starts_with(own)) { args.SetCancel(true)?; }
                Ok(())
            })), &mut token)?;
            web.AddScriptToExecuteOnDocumentCreated(*first.as_ref().as_pcwstr(), None)?;
            if let Some(html) = at.strip_prefix("html:") {
                let html = CoTaskMemPWSTR::from(html);
                web.NavigateToString(*html.as_ref().as_pcwstr())?;
            } else {
                // a scheme of our own would have to be said to the system beforehand; an address that nobody has does as well
                web.AddWebResourceRequestedFilter(w!("https://app.invalid/*"), COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL)?;
                web.add_WebResourceRequested(&WebResourceRequestedEventHandler::create(Box::new(move |_, args| {
                    let Some(args) = args else { return Ok(()) };
                    let mut u = windows::core::PWSTR::null();
                    args.Request()?.Uri(&mut u)?;
                    let u = take_pwstr(u);
                    let path = u.trim_start_matches("https://app.invalid/").split(['?', '#']).next().unwrap_or("").to_string();
                    let d = crate::files::read(&path, false);
                    let head = CoTaskMemPWSTR::from(format!("Content-Type: {}", crate::files::sort(&path)).as_str());
                    let body = d.as_ref().and_then(|d| SHCreateMemStream(Some(d)));
                    args.SetResponse(&files.CreateWebResourceResponse(body.as_ref(), if d.is_some() { 200 } else { 404 }, w!("OK"), *head.as_ref().as_pcwstr())?)
                })), &mut token)?;
                let url = CoTaskMemPWSTR::from(format!("https://app.invalid/{at}").as_str());
                web.Navigate(*url.as_ref().as_pcwstr())?;
            }
            device.Commit()?;
            Ok(Page { web, control, seen, window, scale: Cell::new(w.scale_factor()), writing: Cell::new(false), ahead: Cell::new(true), away: Cell::new(false), rects, at: Cell::new((0., 0.)), over: Cell::new(false), held: Cell::new(0), _layers: (device, target, root) })
        }
    }
    /// The web view does its work in processes of its own; this is the one with the page in it.
    pub fn process(&self) -> i32 {
        let find = || unsafe {
            let all = self.web.cast::<ICoreWebView2_2>()?.Environment()?.cast::<ICoreWebView2Environment8>()?.GetProcessInfos()?;
            let (mut many, mut id) = (0, 0);
            all.Count(&mut many)?;
            for i in 0..many {
                let (one, mut kind) = (all.GetValueAtIndex(i)?, COREWEBVIEW2_PROCESS_KIND::default());
                one.Kind(&mut kind)?;
                if kind == COREWEBVIEW2_PROCESS_KIND_RENDERER { one.ProcessId(&mut id)?; }
            }
            Ok::<_, windows::core::Error>(id)
        };
        find().unwrap_or(0)
    }
    /// Whether the player has turned to another program or put the window away, and back. winit calls it turning away as soon as the web view gets the keys, says nothing when the player really goes, and of a window put away only that it has no width.
    pub fn turned(&self, news: &mut Vec<String>) -> bool {
        self.whose();
        let (ahead, away) = unsafe { (GetForegroundWindow() == self.window, IsIconic(self.window).as_bool()) };
        if self.away.replace(away) != away { news.push(format!("[\"seen\",{}]", !away)); }
        if self.ahead.replace(ahead) == ahead { return away; }
        news.push(format!("[\"focus\",{ahead}]"));
        // Windows gives the keys back to the window, not to the box in it
        if ahead && self.writing.get() { self.keys_to_page(); }
        away
    }
    pub fn run(&self, script: &str) {
        let s = CoTaskMemPWSTR::from(script);
        let _ = unsafe { self.web.ExecuteScript(*s.as_ref().as_pcwstr(), None) };
    }
    pub fn keys_to_page(&self) {
        self.writing.set(true);
        let _ = unsafe { self.control.MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC) };
    }
    pub fn keys_to_street(&self) {
        self.writing.set(false);
        let _ = unsafe { SetFocus(Some(self.window)) };
    }
    /// Whether this belongs to the page. What was pressed on one side is also let go there.
    /// held: the street has the mouse for itself, and where it was last means nothing.
    pub fn takes(&self, e: &WindowEvent, held: bool) -> bool {
        match e {
            WindowEvent::CursorMoved { .. } | WindowEvent::MouseInput { .. } | WindowEvent::MouseWheel { .. } if held => false,
            // put away: it would lay the whole page out anew for a window without any width
            WindowEvent::Resized(s) if s.width == 0 => false,
            WindowEvent::ScaleFactorChanged { scale_factor, .. } => { self.scale.set(*scale_factor); false }
            // lists that fold out are windows of their own, and stay where the window was
            WindowEvent::Moved(_) => { let _ = unsafe { self.control.NotifyParentWindowPositionChanged() }; false }
            WindowEvent::Resized(s) => {
                let _ = unsafe { self.control.SetBounds(RECT { left: 0, top: 0, right: s.width as i32, bottom: s.height as i32 }) };
                false
            }
            WindowEvent::CursorMoved { position: p, .. } => {
                self.at.set((p.x, p.y));
                if !self.whose() && self.over.get() { self.point(); }
                self.over.get()
            }
            WindowEvent::MouseInput { state, button, .. } => {
                let down = *state == ElementState::Pressed;
                self.whose();
                if !self.over.get() {
                    if down { self.keys_to_street(); }
                    return false;
                }
                let bit = match button { MouseButton::Left => 1, MouseButton::Right => 2, _ => return true };
                self.held.set(if down { self.held.get() | bit } else { self.held.get() & !bit });
                self.send(match (bit, down) {
                    (1, true) => COREWEBVIEW2_MOUSE_EVENT_KIND_LEFT_BUTTON_DOWN,
                    (1, false) => COREWEBVIEW2_MOUSE_EVENT_KIND_LEFT_BUTTON_UP,
                    (_, true) => COREWEBVIEW2_MOUSE_EVENT_KIND_RIGHT_BUTTON_DOWN,
                    (_, false) => COREWEBVIEW2_MOUSE_EVENT_KIND_RIGHT_BUTTON_UP,
                }, 0);
                if down { self.keys_to_page(); }
                true
            }
            WindowEvent::MouseWheel { delta, .. } if self.over.get() => {
                let y = match delta { MouseScrollDelta::LineDelta(_, y) => *y * 120., MouseScrollDelta::PixelDelta(p) => p.y as f32 };
                self.send(COREWEBVIEW2_MOUSE_EVENT_KIND_WHEEL, y as i32 as u32);
                true
            }
            _ => false,
        }
    }
    /// The page says a moment after the mouse has stopped whether there is something to press under it, and no move comes any more. True if that has changed.
    fn whose(&self) -> bool {
        let (x, y) = self.at.get();
        let now = if self.held.get() == 0 { inside(&self.rects.borrow(), x / self.scale.get(), y / self.scale.get()) } else { self.over.get() };
        if self.over.replace(now) == now { return false; }
        if now { self.point() } else { self.send(COREWEBVIEW2_MOUSE_EVENT_KIND_LEAVE, 0) }
        true
    }
    fn point(&self) {
        self.send(COREWEBVIEW2_MOUSE_EVENT_KIND_MOVE, 0);
        let mut c = HCURSOR::default();
        unsafe { if self.seen.Cursor(&mut c).is_ok() { SetCursor(Some(c)); } }
    }
    fn send(&self, kind: COREWEBVIEW2_MOUSE_EVENT_KIND, data: u32) {
        let (x, y) = self.at.get();
        // the numbers of the buttons are those of MK_LBUTTON and MK_RBUTTON
        let _ = unsafe { self.seen.SendMouseInput(kind, COREWEBVIEW2_MOUSE_EVENT_VIRTUAL_KEYS(self.held.get()), data, POINT { x: x as i32, y: y as i32 }) };
    }
}

/// An address of the web, in the browser of whoever plays.
pub fn open(url: &str) { unsafe { ShellExecuteW(None, w!("open"), &HSTRING::from(url), None, None, SW_SHOWNORMAL); } }

/// Before there is a window: false if this start ends here.
/// Whether the app is open already, and then that one comes to the front: two would write over each other's shift, and over the log.
pub fn runs_already(title: &str) -> bool {
    unsafe {
        let one = CreateMutexW(None, true, w!("cab.tarifas.desktop"));
        // going to another city, the app starts itself again while it is still there
        if one.is_err() || GetLastError() != ERROR_ALREADY_EXISTS || std::env::var("AGAIN").is_ok() { return false; }
        // the web view has a window with the same title that nobody sees; this is what winit calls its own
        if let Ok(first) = FindWindowW(w!("Window Class"), &HSTRING::from(title)) {
            if IsIconic(first).as_bool() { let _ = ShowWindow(first, SW_RESTORE); }
            let _ = SetForegroundWindow(first);
        }
        true
    }
}
pub fn may_start(title: &str) -> bool {
    unsafe {
        let mut version = windows::core::PWSTR::null();
        let there = GetAvailableCoreWebView2BrowserVersionString(None, &mut version).is_ok() && !version.is_null();
        println!("web view {}", if there { take_pwstr(version) } else { "is missing".into() });
        if !there && MessageBoxW(None, w!("Ο Ταρίφας χρειάζεται το Microsoft Edge WebView2, που λείπει από αυτόν τον υπολογιστή.\n\nΝα το κατεβάσω από τη Microsoft; Ανοίξτε το αρχείο που θα κατέβει και μετά ξεκινήστε πάλι τον Ταρίφα."), &HSTRING::from(title), MB_YESNO | MB_ICONINFORMATION) == IDYES {
            open("https://go.microsoft.com/fwlink/p/?LinkId=2124703");
        }
        there
    }
}
