#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::Deserialize;
use std::net::TcpStream;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{Manager, Url, WebviewUrl, WebviewWindowBuilder};

struct ServerProcess(Mutex<Option<Child>>);

fn free_port() -> u16 {
    std::net::TcpListener::bind("127.0.0.1:0")
        .ok()
        .and_then(|listener| listener.local_addr().ok())
        .map(|address| address.port())
        .unwrap_or(4173)
}

fn start_server(app: &tauri::AppHandle) -> Result<(u16, String), String> {
    let resource_dir = app
        .path()
        .resource_dir()
        .map_err(|error| error.to_string())?;
    let port = free_port();

    #[cfg(windows)]
    let node = resource_dir.join("node.exe");
    #[cfg(not(windows))]
    let node = resource_dir.join("node");

    let node = if node.exists() {
        node
    } else {
        #[cfg(windows)]
        { "node.exe".into() }
        #[cfg(not(windows))]
        { "node".into() }
    };

    let server = resource_dir.join("server").join("standalone.ts");
    let mut command = Command::new(node);
    command
        .arg("--disable-warning=ExperimentalWarning")
        .arg(&server)
        .current_dir(&resource_dir)
        .env("PORT", port.to_string())
        .env("NO_OPEN", "1")
        .env("NO_UPDATE", "1")
        .stdin(Stdio::null())
        .stdout(Stdio::inherit())
        .stderr(Stdio::inherit());

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000); // CREATE_NO_WINDOW
    }

    let child = command.spawn().map_err(|error| error.to_string())?;
    app.state::<ServerProcess>().0.lock().unwrap().replace(child);

    let deadline = Instant::now() + Duration::from_secs(15);
    while Instant::now() < deadline {
        if TcpStream::connect_timeout(
            &format!("127.0.0.1:{port}").parse().unwrap(),
            Duration::from_millis(100),
        )
        .is_ok()
        {
            return Ok((port, resource_dir.to_string_lossy().into_owned()));
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    Err("Le serveur du jeu n'a pas pu demarrer.".into())
}

#[derive(Deserialize)]
struct ReleaseAsset {
    name: String,
    browser_download_url: String,
    digest: Option<String>,
}

#[derive(Deserialize)]
struct LatestRelease {
    tag_name: String,
    assets: Vec<ReleaseAsset>,
}

fn parsed_version(value: &str) -> Option<(u64, u64, u64)> {
    let value = value.trim().trim_start_matches('v');
    let mut parts = value.split('.');
    Some((
        parts.next()?.parse().ok()?,
        parts.next()?.parse().ok()?,
        parts.next()?.parse().ok()?,
    ))
}

fn is_newer(candidate: &str, current: &str) -> bool {
    matches!(
        (parsed_version(candidate), parsed_version(current)),
        (Some(candidate), Some(current)) if candidate > current
    )
}

async fn check_for_update(app: tauri::AppHandle) {
    #[cfg(not(windows))]
    let _ = &app;
    #[cfg(windows)]
    {
            use sha2::{Digest, Sha256};
        if std::env::var_os("NO_UPDATE").is_some() {
            return;
        }
        let client = reqwest::Client::builder()
            .user_agent("petit-peuple-tauri-updater")
            .timeout(Duration::from_secs(15))
            .build();
        let Ok(client) = client else { return };
        let release = client
            .get("https://api.github.com/repos/Wifsimster/petit-peuple/releases/latest")
            .send()
            .await
            .ok()
            .filter(|response| response.status().is_success())
            .and_then(|response| response);
        let Some(release) = release else { return };
        let Ok(release) = release.json::<LatestRelease>().await else { return };
        let current = env!("CARGO_PKG_VERSION");
        if !is_newer(&release.tag_name, current) {
            return;
        }

        let arch = if std::env::consts::ARCH == "aarch64" { "arm64" } else { "x64" };
        let asset_name = format!("PetitPeuple-{arch}-setup.exe");
        let Some(asset) = release.assets.iter().find(|asset| asset.name == asset_name) else { return };

        let Ok(response) = client.get(&asset.browser_download_url).send().await else { return };
        if !response.status().is_success() {
            return;
        }
        let Ok(bytes) = response.bytes().await else { return };
        if let Some(digest) = &asset.digest {
            if let Some(expected) = digest.strip_prefix("sha256:") {
                let actual = format!("{:x}", Sha256::digest(&bytes));
                if actual != expected.to_lowercase() {
                    return;
                }
            }
        }

        let work = std::env::temp_dir().join(format!("petit-peuple-update-{}", std::process::id()));
        let _ = std::fs::create_dir_all(&work);
        let package = work.join(&asset.name);
        if std::fs::write(&package, &bytes).is_err() {
            return;
        }
        let script = work.join("install.ps1");
        let script_text = format!(
            "$ErrorActionPreference = 'Stop'\nWait-Process -Id {} -Timeout 30 -ErrorAction SilentlyContinue\nStart-Process -FilePath '{}' -ArgumentList '/S' -Wait\nRemove-Item -LiteralPath '{}' -Force -ErrorAction SilentlyContinue\n",
            std::process::id(),
            package.to_string_lossy().replace('\'', "''"),
            package.to_string_lossy().replace('\'', "''"),
        );
        if std::fs::write(&script, script_text).is_err() {
            return;
        }
        let _ = Command::new("powershell.exe")
            .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-File"])
            .arg(&script)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn();
        app.exit(0);
    }
}

fn main() {
    let app = tauri::Builder::default()
        .manage(ServerProcess(Mutex::new(None)))
        .setup(|app| {
            if cfg!(debug_assertions) {
                WebviewWindowBuilder::new(app.handle(), "main", WebviewUrl::External(
                    Url::parse("http://127.0.0.1:5173").unwrap(),
                ))
                .title("Petit Peuple")
                .inner_size(1280.0, 800.0)
                .build()?;
            } else {
                let (port, _resource_dir) = start_server(app.handle())
                    .map_err(|error| -> Box<dyn std::error::Error> {
                        Box::new(std::io::Error::new(std::io::ErrorKind::Other, error))
                    })?;
                WebviewWindowBuilder::new(app.handle(), "main", WebviewUrl::External(
                    Url::parse(&format!("http://127.0.0.1:{port}/")).unwrap(),
                ))
                .title("Petit Peuple")
                .inner_size(1280.0, 800.0)
                .build()?;

                let app_handle = app.handle().clone();
                tauri::async_runtime::spawn(async move { check_for_update(app_handle).await });
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("erreur au demarrage de Petit Peuple");

    app.run(|app_handle: &tauri::AppHandle, event| {
            if matches!(event, tauri::RunEvent::Exit) {
                if let Some(server) = app_handle.try_state::<ServerProcess>() {
                    if let Ok(mut child) = server.0.lock() {
                        if let Some(mut process) = child.take() {
                            let _ = process.kill();
                            let _ = process.wait();
                        }
                    }
                }
            }
        });
}
