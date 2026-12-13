#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::net::TcpStream;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{Manager, Url, WebviewUrl, WebviewWindowBuilder};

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

fn start_server(app: &tauri::AppHandle) -> Result<u16, String> {
    // Bundled resources keep their relative path: everything sits under `resources/`.
    let root = app
        .path()
        .resource_dir()
        .map_err(|error| error.to_string())?
        .join("resources");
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

/// « Enregistrer et quitter » stops the server from the page: the window follows it.
fn close_with_server(app: tauri::AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_millis(300));
        let state = app.state::<ServerProcess>();
        let mut server = state.0.lock().unwrap();
        match server.as_mut().map(|child| child.try_wait()) {
            // Taken away by `stop_server`: the application is already closing.
            None => return,
            Some(Ok(None)) => {}
            Some(_) => {
                server.take();
                drop(server);
                app.exit(0);
                return;
            }
        }
    });
}

fn open_window(app: &tauri::AppHandle, url: &str) -> tauri::Result<()> {
    WebviewWindowBuilder::new(app, "main", WebviewUrl::External(Url::parse(url).unwrap()))
        .title("Petit Peuple")
        .inner_size(1280.0, 800.0)
        .min_inner_size(900.0, 600.0)
        .build()?;
    Ok(())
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
                open_window(handle, &format!("http://127.0.0.1:{port}/"))?;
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
