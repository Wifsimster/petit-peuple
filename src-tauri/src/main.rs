#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::net::TcpStream;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{Manager, Url, WebviewUrl, WebviewWindowBuilder};

/// The Node process serving the game, its saves and its LLM relay to the window.
struct ServerProcess(Mutex<Option<Child>>);

/// A newer installer, downloaded and checked while the player plays; it is run when the game closes.
struct PendingUpdate(Mutex<Option<PathBuf>>);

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
        // The window updates the whole application itself (see `update` below).
        .env("NO_UPDATE", "1")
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

/// Runs the installer fetched by `update::fetch`, silently, once the game has let go of its files.
fn install_pending_update(app: &tauri::AppHandle) {
    let Some(installer) = app.state::<PendingUpdate>().0.lock().unwrap().take() else {
        return;
    };
    let mut command = Command::new(installer);
    command
        .arg("/S")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    let _ = command.spawn();
}

/// Self-update: asks GitHub for the latest release, downloads its installer and checks it
/// against the SHA-256 GitHub publishes. Any failure leaves the game exactly as it is.
#[cfg(windows)]
mod update {
    use serde::Deserialize;
    use sha2::{Digest, Sha256};
    use std::path::PathBuf;
    use std::time::Duration;
    use tauri::Manager;

    const LATEST: &str = "https://api.github.com/repos/Wifsimster/petit-peuple/releases/latest";

    #[derive(Deserialize)]
    struct Asset {
        name: String,
        browser_download_url: String,
        digest: Option<String>,
    }

    #[derive(Deserialize)]
    struct Release {
        tag_name: String,
        assets: Vec<Asset>,
    }

    fn version(value: &str) -> Option<(u64, u64, u64)> {
        let mut parts = value.trim().trim_start_matches('v').split('.');
        Some((
            parts.next()?.parse().ok()?,
            parts.next()?.parse().ok()?,
            parts.next()?.parse().ok()?,
        ))
    }

    async fn download() -> Option<PathBuf> {
        let client = reqwest::Client::builder()
            .user_agent("petit-peuple")
            .connect_timeout(Duration::from_secs(15))
            .build()
            .ok()?;
        let release: Release = client
            .get(LATEST)
            .timeout(Duration::from_secs(20))
            .send()
            .await
            .ok()?
            .error_for_status()
            .ok()?
            .json()
            .await
            .ok()?;
        if version(&release.tag_name)? <= version(env!("CARGO_PKG_VERSION"))? {
            return None;
        }

        let arch = if cfg!(target_arch = "aarch64") { "arm64" } else { "x64" };
        let name = format!("PetitPeuple-{arch}-setup.exe");
        let asset = release.assets.iter().find(|asset| asset.name == name)?;
        // No published fingerprint, no install: nothing unverified is ever run.
        let expected = asset.digest.as_deref()?.strip_prefix("sha256:")?.to_lowercase();

        let bytes = client
            .get(&asset.browser_download_url)
            .timeout(Duration::from_secs(900))
            .send()
            .await
            .ok()?
            .error_for_status()
            .ok()?
            .bytes()
            .await
            .ok()?;
        if format!("{:x}", Sha256::digest(&bytes)) != expected {
            return None;
        }

        let folder = std::env::temp_dir().join("petit-peuple-update");
        std::fs::create_dir_all(&folder).ok()?;
        let installer = folder.join(format!("PetitPeuple-{}-setup.exe", release.tag_name));
        std::fs::write(&installer, &bytes).ok()?;
        Some(installer)
    }

    pub async fn fetch(app: tauri::AppHandle) {
        if std::env::var_os("NO_UPDATE").is_some() {
            return;
        }
        if let Some(installer) = download().await {
            app.state::<super::PendingUpdate>().0.lock().unwrap().replace(installer);
        }
    }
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
        .manage(PendingUpdate(Mutex::new(None)))
        .setup(|app| {
            let handle = app.handle();
            if cfg!(debug_assertions) {
                // In development the page and its relay come from Vite (`beforeDevCommand`).
                open_window(handle, "http://127.0.0.1:5173/")?;
            } else {
                let port = start_server(handle)?;
                open_window(handle, &format!("http://127.0.0.1:{port}/"))?;
                close_with_server(handle.clone());
                #[cfg(windows)]
                tauri::async_runtime::spawn(update::fetch(handle.clone()));
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("erreur au démarrage de Petit Peuple");

    app.run(|app, event| {
        if matches!(event, tauri::RunEvent::Exit) {
            stop_server(app);
            install_pending_update(app);
        }
    });
}
