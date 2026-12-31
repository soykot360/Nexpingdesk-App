//! In-app updates: finds the newest release, downloads the package this copy
//! was installed from, checks it and installs it in place.
//!
//! The updater plugin fetches `latest.json` from the latest release and refuses
//! a download that isn't signed with the release key (`signing/minisign.pub`,
//! repeated in `tauri.conf.json`) for exactly the announced version, so neither
//! a changed file nor an older release can be passed off as an update.
//! `.github/scripts/checksums.sh` writes that file. Installing is up to the platform:
//! the setup program, the package manager, or replacing the program itself.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use nexpingdesk_ipc::{AgentStatus, Request, TransferState};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_updater::{Update, UpdaterExt as _};

use crate::link::Link;

const FIRST_CHECK: Duration = Duration::from_secs(20);
const CHECK_EVERY: Duration = Duration::from_secs(6 * 3600);
const CHECK_TIMEOUT: Duration = Duration::from_secs(30);
const DOWNLOAD_TIMEOUT: Duration = Duration::from_secs(20 * 60);
const NOT_UPDATABLE: &str = "This copy was not installed from a Nexpingdesk package, so it can't update itself.";

/// What is known about updates; kept here because the window comes and goes.
#[derive(Default)]
pub struct Updates {
    found: Mutex<Option<Update>>,
    installing: AtomicBool,
    /// Percent downloaded.
    progress: Mutex<Option<u64>>,
}

/// A newer release, as the settings window shows it.
#[derive(Clone, Debug, Serialize)]
pub struct Found {
    version: String,
    notes: String,
}

#[derive(Debug, Serialize)]
pub struct UpdateState {
    found: Option<Found>,
    installing: bool,
    progress: Option<u64>,
    supported: bool,
}

impl Updates {
    fn get(&self) -> Option<Update> {
        self.found.lock().unwrap_or_else(PoisonError::into_inner).clone()
    }

    fn progress(&self) -> Option<u64> {
        *self.progress.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn version(&self) -> Option<String> {
        self.get().map(|u| u.version)
    }
}

/// Kept as well as sent: a window opened later asks for it.
fn show_progress(app: &AppHandle, percent: Option<u64>) {
    *app.state::<Updates>().progress.lock().unwrap_or_else(PoisonError::into_inner) = percent;
    let _ = app.emit("update-progress", percent);
}

impl From<&Update> for Found {
    fn from(u: &Update) -> Self {
        Self { version: u.version.clone(), notes: u.body.clone().unwrap_or_default() }
    }
}

/// This program's path. Not `std::env::current_exe`: once a package manager has
/// replaced the file, Linux answers that with "… (deleted)".
fn exe() -> Result<PathBuf, String> {
    tauri::utils::platform::current_exe().map_err(|e| e.to_string())
}

/// The entry of `latest.json` for the way this copy was installed; `None` for a
/// copy that didn't come from a package (a development build, a moved file).
/// Asks the package manager on Linux, so not for the main thread.
fn target(exe: &Path) -> Option<String> {
    let kind = install_kind(exe)?;
    Some(format!("{}-{}-{kind}", std::env::consts::OS, std::env::consts::ARCH))
}

#[cfg(target_os = "macos")]
fn install_kind(exe: &Path) -> Option<&'static str> {
    exe.parent()?.ends_with("Contents/MacOS").then_some("app")
}

#[cfg(windows)]
fn install_kind(exe: &Path) -> Option<&'static str> {
    if crate::is_portable() {
        return Some("portable");
    }
    exe.with_file_name("uninstall.exe").is_file().then_some("setup")
}

#[cfg(target_os = "linux")]
fn install_kind(exe: &Path) -> Option<&'static str> {
    if exe == Path::new("/usr/local/bin/nexpingdesk") {
        return Some("tar"); // where install.sh puts it
    }
    let owned_by = |program: &str, query: &str| {
        std::process::Command::new(program)
            .arg(query)
            .arg(exe)
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .status()
            .is_ok_and(|s| s.success())
    };
    if owned_by("dpkg", "-S") {
        Some("deb")
    } else if owned_by("rpm", "-qf") {
        Some("rpm")
    } else {
        None
    }
}

async fn check(app: &AppHandle) -> Result<Option<Found>, String> {
    let target = target(&exe()?).ok_or(NOT_UPDATABLE)?;
    // By default the plugin takes the tray icon away before it starts the Windows
    // setup, which the user can still refuse.
    let updater = app
        .updater_builder()
        .target(target)
        .timeout(CHECK_TIMEOUT)
        .on_before_exit(|| {})
        .build()
        .map_err(|e| e.to_string())?;
    let update = updater.check().await.map_err(|e| format!("Could not check for updates: {e}"))?;
    let found = update.as_ref().map(Found::from);
    *app.state::<Updates>().found.lock().unwrap_or_else(PoisonError::into_inner) = update;
    let _ = app.emit("update-found", &found);
    crate::link::refresh_tray(app, app.state::<Arc<Link>>().status());
    Ok(found)
}

/// Looks for updates in the background while "Check for updates automatically" is on.
pub async fn watch(app: AppHandle, link: Arc<Link>) {
    tokio::time::sleep(FIRST_CHECK).await;
    loop {
        let wanted = link
            .request(Request::GetConfig)
            .await
            .is_ok_and(|c| c.pointer("/general/auto_update").and_then(serde_json::Value::as_bool) == Some(true));
        if wanted && !app.state::<Updates>().installing.load(Ordering::SeqCst) {
            let known = app.state::<Updates>().version();
            match check(&app).await {
                Ok(Some(f)) if known.as_ref() != Some(&f.version) => announce(&app, &f.version),
                Ok(_) => {}
                Err(e) => tracing::info!(error = %e, "no update check"),
            }
        }
        tokio::time::sleep(CHECK_EVERY).await;
    }
}

fn announce(app: &AppHandle, version: &str) {
    use tauri_plugin_notification::NotificationExt as _;
    if crate::notifications_enabled(app) {
        let _ = app
            .notification()
            .builder()
            .title(format!("Nexpingdesk {version} is available"))
            .body("Open Nexpingdesk to install it.")
            .show();
    }
}

#[tauri::command]
pub async fn update_state(updates: State<'_, Updates>) -> Result<UpdateState, String> {
    Ok(UpdateState {
        found: updates.get().as_ref().map(Found::from),
        installing: updates.installing.load(Ordering::SeqCst),
        progress: updates.progress(),
        supported: exe().is_ok_and(|e| target(&e).is_some()),
    })
}

#[tauri::command]
pub async fn update_check(app: AppHandle) -> Result<Option<Found>, String> {
    check(&app).await
}

/// Downloads, checks and installs the update found before, then starts the new version.
#[tauri::command]
pub async fn update_install(app: AppHandle, link: State<'_, Arc<Link>>) -> Result<(), String> {
    let updates = app.state::<Updates>();
    let update = updates.get().ok_or("There is no update to install.")?;
    not_while_copying(&link)?;
    if updates.installing.swap(true, Ordering::SeqCst) {
        return Err("The update is already being installed.".into());
    }
    show_progress(&app, None);
    let result = install(&app, &link, update).await;
    updates.installing.store(false, Ordering::SeqCst);
    // The window that asked may be closed and another one open.
    if let Err(e) = &result {
        let _ = app.emit("update-failed", e);
    }
    result
}

fn not_while_copying(link: &Link) -> Result<(), String> {
    if transferring(&link.status()) {
        return Err("Files are still being copied. Install the update when they are done.".into());
    }
    Ok(())
}

fn transferring(s: &AgentStatus) -> bool {
    let server = s.server.iter().flat_map(|v| &v.transfers);
    let client = s.client.iter().flat_map(|c| &c.transfers);
    server.chain(client).any(|t| matches!(t.state, TransferState::Active))
}

async fn install(app: &AppHandle, link: &Link, mut update: Update) -> Result<(), String> {
    // A connection that went quiet must not block updating until the next start.
    update.timeout = Some(DOWNLOAD_TIMEOUT);
    let (mut done, mut shown) = (0u64, None);
    let bytes = update
        .download(
            |chunk, total| {
                done += chunk as u64;
                let percent = total.filter(|t| *t > 0).map(|t| (done * 100 / t).min(100));
                if percent != shown {
                    shown = percent;
                    show_progress(app, percent);
                }
            },
            || {},
        )
        .await
        .map_err(|e| format!("The update could not be downloaded: {e}"))?;
    not_while_copying(link)?; // a copy may have started during the download
    show_progress(app, Some(100));
    let version = update.version.clone();
    // Waits for the package manager or an administrator prompt. On Windows the
    // setup program takes over here: it closes this app and starts the new one.
    tokio::task::spawn_blocking(move || apply(&update, &bytes)).await.map_err(|e| e.to_string())??;
    restart(app, link, &version).await
}

#[cfg(target_os = "macos")]
fn apply(update: &Update, bytes: &[u8]) -> Result<(), String> {
    update.install(bytes).map_err(|e| format!("The update could not be installed: {e}"))
}

#[cfg(windows)]
fn apply(update: &Update, bytes: &[u8]) -> Result<(), String> {
    if crate::is_portable() {
        return replace_portable(&exe()?, bytes).map_err(|e| format!("The update could not be installed: {e}"));
    }
    update.install(bytes).map_err(|e| format!("The update could not be installed: {e}"))
}

/// Windows lets a running program be renamed, not overwritten.
#[cfg(any(windows, test))]
fn replace_portable(exe: &Path, zip: &[u8]) -> std::io::Result<()> {
    let mut archive = zip::ZipArchive::new(std::io::Cursor::new(zip))?;
    let mut program = archive.by_name("Nexpingdesk/Nexpingdesk.exe")?;
    let (new, old) = (exe.with_extension("exe.new"), old_portable(exe));
    let mut file = std::fs::File::create(&new)?;
    std::io::copy(&mut program, &mut file)?;
    file.sync_all()?; // on the disk before it takes the old one's place
    drop(file);
    let _ = std::fs::remove_file(&old);
    std::fs::rename(exe, &old)?;
    std::fs::rename(&new, exe).inspect_err(|_| {
        let _ = std::fs::rename(&old, exe);
    })
}

/// Where a portable update leaves the version it replaced; removed at the next start.
#[cfg(any(windows, test))]
pub fn old_portable(exe: &Path) -> PathBuf {
    exe.with_extension("exe.old")
}

/// Installs through `pkexec`, which shows the system's own administrator prompt;
/// this app never sees the password. The checked bytes go straight to root:
/// a file waiting for the prompt could be swapped by any program of this user.
#[cfg(target_os = "linux")]
fn apply(_update: &Update, bytes: &[u8]) -> Result<(), String> {
    use std::io::Write as _;

    let mut child = std::process::Command::new("pkexec")
        .args(["/bin/sh", "-c", INSTALL, "sh", install_kind(&exe()?).ok_or(NOT_UPDATABLE)?])
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::piped())
        .spawn()
        .map_err(|e| format!("The administrator prompt could not be opened (pkexec): {e}"))?;
    // Fails when the prompt is dismissed; the exit code below says so.
    let sent = child.stdin.take().map_or(Ok(()), |mut i| i.write_all(bytes));
    let out = child.wait_with_output().map_err(|e| e.to_string())?;
    match out.status.code() {
        Some(0) => sent.map_err(|e| format!("The update could not be installed: {e}")),
        // pkexec's own codes: prompt dismissed, not authorised.
        Some(126 | 127) => Err("The update needs an administrator's approval. Nothing was changed.".into()),
        _ => {
            let why = String::from_utf8_lossy(&out.stderr);
            Err(format!("The update could not be installed: {}", why.lines().last().unwrap_or("unknown error")))
        }
    }
}

/// Runs as root with the kind of package as `$1` and the package on stdin.
#[cfg(target_os = "linux")]
const INSTALL: &str = r#"set -eu
PATH=/usr/sbin:/usr/bin:/sbin:/bin
export PATH DEBIAN_FRONTEND=noninteractive
dir="$(mktemp -d)"
trap 'rm -rf "$dir"' EXIT
cat > "$dir/nexpingdesk.$1"
exec < /dev/null
case "$1" in
  deb) apt-get install -y "$dir/nexpingdesk.deb" ;;
  rpm) rpm -U "$dir/nexpingdesk.rpm" ;;
  tar) tar -xzf "$dir/nexpingdesk.tar" --no-same-owner -C "$dir"; sh "$dir/install.sh" ;;
  *) exit 2 ;;
esac"#;

/// Swaps the agent first and waits until the new one answers, then this app.
async fn restart(app: &AppHandle, link: &Link, version: &str) -> Result<(), String> {
    link.restarting.store(true, Ordering::SeqCst);
    let _ = link.request(Request::Quit).await;
    for _ in 0..60 {
        if link.status().version == version {
            break;
        }
        tokio::time::sleep(Duration::from_millis(250)).await;
    }
    relaunch(app)
}

/// Only a portable copy gets here; the setup program starts an installed one.
#[cfg(windows)]
#[allow(clippy::unnecessary_wraps)] // the same signature as on Unix
fn relaunch(app: &AppHandle) -> Result<(), String> {
    app.request_restart();
    Ok(())
}

/// Starts the app again once this process is gone (only one may run), without
/// `--background`, so the window comes back. macOS: through `LaunchServices`,
/// see `autostart`.
#[cfg(unix)]
fn relaunch(app: &AppHandle) -> Result<(), String> {
    let exe = exe()?;
    let mut cmd = std::process::Command::new("/bin/sh");
    cmd.args(["-c", r#"while kill -0 "$1" 2>/dev/null; do sleep 0.2; done; shift; exec "$@""#, "sh"])
        .arg(std::process::id().to_string());
    match exe.ancestors().find(|p| p.extension().is_some_and(|e| e == "app")) {
        Some(bundle) if cfg!(target_os = "macos") => cmd.arg("open").arg(bundle),
        _ => cmd.arg(&exe),
    };
    cmd.spawn().map_err(|e| format!("The update is installed. Start Nexpingdesk again to use it ({e})."))?;
    app.exit(0);
    Ok(())
}

#[cfg(test)]
mod tests {
    use std::io::Write as _;

    use super::*;

    fn portable_zip(name: &str) -> Vec<u8> {
        let mut zip = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
        zip.start_file(name, zip::write::SimpleFileOptions::default()).unwrap();
        zip.write_all(b"new").unwrap();
        zip.finish().unwrap().into_inner()
    }

    #[test]
    fn portable_update_replaces_the_program_and_keeps_the_old_one() {
        let dir = tempfile::tempdir().unwrap();
        let exe = dir.path().join("Nexpingdesk.exe");
        std::fs::write(&exe, "old").unwrap();
        replace_portable(&exe, &portable_zip("Nexpingdesk/Nexpingdesk.exe")).unwrap();
        assert_eq!(std::fs::read(&exe).unwrap(), b"new");
        assert_eq!(std::fs::read(old_portable(&exe)).unwrap(), b"old");
        // A second update replaces the leftover of the first.
        replace_portable(&exe, &portable_zip("Nexpingdesk/Nexpingdesk.exe")).unwrap();
        assert_eq!(std::fs::read(old_portable(&exe)).unwrap(), b"new");
    }

    #[test]
    fn a_wrong_archive_leaves_the_portable_program_alone() {
        let dir = tempfile::tempdir().unwrap();
        let exe = dir.path().join("Nexpingdesk.exe");
        std::fs::write(&exe, "old").unwrap();
        assert!(replace_portable(&exe, &portable_zip("other.txt")).is_err());
        assert!(replace_portable(&exe, b"not a zip").is_err());
        assert_eq!(std::fs::read(&exe).unwrap(), b"old");
    }

    #[test]
    fn a_build_outside_a_package_is_not_updatable() {
        assert_eq!(target(Path::new("/tmp/target/debug/nexpingdesk")), None);
    }
}
