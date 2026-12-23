#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::net::TcpStream;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};

/// The Node process serving the game, its saves and its LLM relay to the window.
struct ServerProcess(Mutex<Option<Child>>);

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

fn free_port() -> u16 {
    std::net::TcpListener::bind("127.0.0.1:0")
        .ok()
        .and_then(|listener| listener.local_addr().ok())
        .map(|address| address.port())
        .unwrap_or(4173)
}

/// Windows gives some directories in their long form (`\\?\C:\…`), which Node does not always follow.
fn plain(path: PathBuf) -> PathBuf {
    if let Some(short) = path.to_str().and_then(|text| text.strip_prefix(r"\\?\")) {
        if !short.starts_with("UNC") {
            return PathBuf::from(short);
        }
    }
    path
}

fn start_server(app: &tauri::AppHandle) -> Result<u16, String> {
    // Bundled resources keep their relative path: everything sits under `resources/`.
    let root = plain(app.path().resource_dir().map_err(|error| error.to_string())?).join("resources");
    let port = free_port();

    let bundled = root.join(if cfg!(windows) { "node.exe" } else { "node" });
    let node = if bundled.exists() { bundled } else { PathBuf::from("node") };

    let mut command = Command::new(node);
    command
        .arg("--disable-warning=ExperimentalWarning")
        .arg(root.join("server").join("standalone.ts"))
        .current_dir(&root)
        .env("PORT", port.to_string())
        .env("NO_OPEN", "1")
        // Updates are handled inside the game by its own server (server/update.ts), which downloads this
        // application's setup program and runs it when the player asks: it only needs to know what it runs in.
        .env("PETIT_PEUPLE_SHELL", "tauri")
        .env("PETIT_PEUPLE_VERSION", env!("CARGO_PKG_VERSION"))
        .env("PETIT_PEUPLE_ARCH", if cfg!(target_arch = "aarch64") { "arm64" } else { "x64" })
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(CREATE_NO_WINDOW);
    }

    let child = command
        .spawn()
        .map_err(|error| format!("Le serveur du jeu n'a pas pu démarrer : {error}"))?;
    app.state::<ServerProcess>().0.lock().unwrap().replace(child);

    let address = format!("127.0.0.1:{port}").parse().unwrap();
    let deadline = Instant::now() + Duration::from_secs(20);
    while Instant::now() < deadline {
        if TcpStream::connect_timeout(&address, Duration::from_millis(100)).is_ok() {
            return Ok(port);
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    stop_server(app);
    Err("Le serveur du jeu n'a pas pu démarrer.".into())
}

fn stop_server(app: &tauri::AppHandle) {
    let child = app.state::<ServerProcess>().0.lock().unwrap().take();
    if let Some(mut child) = child {
        let _ = child.kill();
        let _ = child.wait();
    }
}

/// The window leaves the screen before anything is taken apart: closing a page that draws in 3D takes a while,
/// and a window that no longer answers looks like a crash.
fn vanish(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }
}

/// « Enregistrer et quitter » stops the server from the page: the window follows it.
fn close_with_server(app: tauri::AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_millis(50));
        let state = app.state::<ServerProcess>();
        let mut server = state.0.lock().unwrap();
        match server.as_mut().map(|child| child.try_wait()) {
            // Taken away by `stop_server`: the application is already closing.
            None => return,
            Some(Ok(None)) => {}
            Some(_) => {
                server.take();
                drop(server);
                vanish(&app);
                app.exit(0);
                return;
            }
        }
    });
}

/// How long the page has to write the game once its window has been closed.
const LAST_WRITE: Duration = Duration::from_secs(4);

/// The window's cross: gone at once, while the page writes the game behind it, then stops the server
/// (`petit-peuple:quit` in src/save/saves.ts), which `close_with_server` follows.
fn leave_quietly(window: &WebviewWindow) {
    static LEAVING: AtomicBool = AtomicBool::new(false);
    let page = window.clone();
    window.on_window_event(move |event| {
        let WindowEvent::CloseRequested { api, .. } = event else { return };
        api.prevent_close();
        let _ = page.hide();
        if LEAVING.swap(true, Ordering::SeqCst) {
            return;
        }
        let _ = page.eval("window.dispatchEvent(new Event('petit-peuple:quit'))");
        // A page that no longer answers does not keep the game running unseen.
        let app = page.app_handle().clone();
        std::thread::spawn(move || {
            std::thread::sleep(LAST_WRITE);
            app.exit(0);
        });
    });
}

fn open_window(app: &tauri::AppHandle, url: &str) -> tauri::Result<WebviewWindow> {
    WebviewWindowBuilder::new(app, "main", WebviewUrl::External(Url::parse(url).unwrap()))
        .title("Petit Peuple")
        .inner_size(1280.0, 800.0)
        .min_inner_size(900.0, 600.0)
        .build()
}

fn main() {
    let app = tauri::Builder::default()
        .manage(ServerProcess(Mutex::new(None)))
        .setup(|app| {
            let handle = app.handle();
            if cfg!(debug_assertions) {
                // In development the page and its relay come from Vite (`beforeDevCommand`).
                open_window(handle, "http://127.0.0.1:5173/")?;
            } else {
                let port = start_server(handle)?;
                leave_quietly(&open_window(handle, &format!("http://127.0.0.1:{port}/"))?);
                close_with_server(handle.clone());
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("erreur au démarrage de Petit Peuple");

    app.run(|app, event| {
        if matches!(event, tauri::RunEvent::Exit) {
            stop_server(app);
        }
    });
}
