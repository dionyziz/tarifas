//! PROFILE=<from second>:<for seconds>: where the game's thread spends its time, as Chrome's own tools write it down, so that the two can be laid side by side (tools/costs.mjs).
use v8::inspector::*;

struct Client;
impl V8InspectorClientImpl for Client {}
struct Out;
impl ChannelImpl for Out {
    fn send_response(&self, id: i32, m: v8::UniquePtr<StringBuffer>) {
        if id != 4 { return; }
        let Some(m) = m.as_ref() else { return };
        let to = std::path::PathBuf::from(crate::switch("PROFILE_TO").unwrap_or("profile.json".into()));
        println!("[probe] {} {:?}", to.display(), std::fs::write(&to, m.string().to_string()).err());
    }
    fn send_notification(&self, _: v8::UniquePtr<StringBuffer>) {}
    fn flush_protocol_notifications(&self) {}
}
pub struct Probe { from: f64, to: f64, on: Option<(V8Inspector, V8InspectorSession)> }
impl Probe {
    pub fn new() -> Option<Probe> { let w = crate::switch("PROFILE").ok()?; let (a, b) = w.split_once(':')?; let (a, b) = (a.parse::<f64>().ok()?, b.parse::<f64>().ok()?); Some(Probe { from: a * 1e3, to: (a + b) * 1e3, on: None }) }
    /// Whether there is more to come.
    pub fn turn(&mut self, isolate: &mut v8::Isolate, context: &v8::Global<v8::Context>) -> bool {
        let now = crate::js::uptime();
        if self.on.is_none() && now > self.from {
            let i = V8Inspector::create(isolate, V8InspectorClient::new(Box::new(Client)));
            v8::scope!(let scope, isolate);
            let c = v8::Local::new(scope, context);
            i.context_created(c, 1, StringView::from(&b"game"[..]), StringView::empty());
            let s = i.connect(1, Channel::new(Box::new(Out)), StringView::empty(), V8InspectorClientTrustLevel::FullyTrusted);
            for m in [r#"{"id":1,"method":"Profiler.enable"}"#, r#"{"id":2,"method":"Profiler.setSamplingInterval","params":{"interval":250}}"#, r#"{"id":3,"method":"Profiler.start"}"#] { s.dispatch_protocol_message(StringView::from(m.as_bytes())); }
            self.on = Some((i, s));
        }
        if now < self.to { return true; }
        v8::scope!(let _scope, isolate);
        if let Some((_, s)) = &self.on { s.dispatch_protocol_message(StringView::from(&br#"{"id":4,"method":"Profiler.stop"}"#[..])); }
        // the engine still points to it
        std::mem::forget(self.on.take());
        false
    }
}
