//! Windows takes the icon, the name and the version of a program from the program itself.
fn main() {
    println!("cargo:rerun-if-changed=build.rs");
    // the page's engine lies beside the program, wherever that is
    #[cfg(target_os = "linux")]
    println!("cargo:rustc-link-arg-bins=-Wl,-rpath,$ORIGIN");
    // the page's engine has to find ours before the system's (src/page/linux.rs)
    #[cfg(target_os = "linux")]
    println!("cargo:rustc-link-arg-bins=-Wl,--export-dynamic-symbol=mallinfo");
    #[cfg(windows)]
    {
        let (to, from) = (std::env::var("OUT_DIR").unwrap() + "\\icon.ico", "../public/icons/icon-512.png");
        println!("cargo:rerun-if-changed={from}");
        println!("cargo:rerun-if-env-changed=COMMIT");
        println!("cargo:rerun-if-changed=versions/windows.json");
        let is = std::fs::read_to_string("versions/windows.json").unwrap();
        let of = |k: &str| is.split(&format!("\"{k}\":")).nth(1).unwrap().trim_start_matches([' ', '"']).split(['"', ',']).next().unwrap().to_string();
        let whole = format!("{}.{}", of("version"), of("build"));
        let all = image::open(from).unwrap();
        let sizes = [16, 24, 32, 48, 64, 128, 256].map(|n| { let d = all.resize_exact(n, n, image::imageops::FilterType::Lanczos3).into_rgba8(); image::codecs::ico::IcoFrame::as_png(&d, n, n, image::ExtendedColorType::Rgba8).unwrap() });
        image::codecs::ico::IcoEncoder::new(std::fs::File::create(&to).unwrap()).encode_images(&sizes).unwrap();
        let mut r = winresource::WindowsResource::new();
        r.set_icon(&to).set_language(0x0408);
        for (k, v) in [("ProductName", "Ταρίφας"), ("FileDescription", "Ταρίφας"), ("InternalName", "tarifas"), ("FileVersion", &whole), ("OriginalFilename", "Tarifas.exe"), ("ProductVersion", &format!("{whole} ({})", std::env::var("COMMIT").unwrap_or("of today".into())))] { r.set(k, v); }
        // the same once more as a number, by which an installer sees which of two is the newer one
        let number = whole.split('.').fold(0, |all, n| all << 16 | n.parse::<u64>().unwrap());
        r.set_version_info(winresource::VersionInfo::FILEVERSION, number).set_version_info(winresource::VersionInfo::PRODUCTVERSION, number);
        // whole dots on every screen, also before winit asks for them
        r.set_manifest(r#"<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0"><application xmlns="urn:schemas-microsoft-com:asm.v3"><windowsSettings><dpiAwareness xmlns="http://schemas.microsoft.com/SMI/2016/WindowsSettings">PerMonitorV2</dpiAwareness><longPathAware xmlns="http://schemas.microsoft.com/SMI/2016/WindowsSettings">true</longPathAware></windowsSettings></application><compatibility xmlns="urn:schemas-microsoft-com:compatibility.v1"><application><supportedOS Id="{8e0f7a12-bfb3-4fe8-b9a5-48fd50a15a9a}"/></application></compatibility></assembly>"#);
        r.compile().unwrap();
        // on a laptop with two cards both makers look for these, and give the game the faster one
        for n in ["NvOptimusEnablement", "AmdPowerXpressRequestHighPerformance"] { println!("cargo:rustc-link-arg-bins=/EXPORT:{n},DATA"); }
    }
}
