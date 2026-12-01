use std::fs;
use std::io::Write;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::Manager;

const DATA_FILE: &str = "app-data.json";
const PREV_FILE: &str = "app-data.prev.json";
const LAST_GOOD_FILE: &str = "app-data.lastgood.json";
const TMP_FILE: &str = "app-data.json.tmp";
const LOG_FILE: &str = "app-data.log";

fn data_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

/// Appends one line to app-data.log (kept under ~1 MB) so load/save problems can be traced.
fn log_line(dir: &PathBuf, msg: &str) {
    let path = dir.join(LOG_FILE);
    if fs::metadata(&path).map(|m| m.len() > 1_000_000).unwrap_or(false) {
        let _ = fs::remove_file(&path);
    }
    let secs = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    if let Ok(mut f) = fs::OpenOptions::new().create(true).append(true).open(&path) {
        let _ = writeln!(f, "{secs} {msg}");
    }
}

fn read_opt(path: &PathBuf) -> Option<String> {
    if path.exists() {
        fs::read_to_string(path).ok()
    } else {
        None
    }
}

#[derive(serde::Serialize)]
struct LoadedData {
    main: Option<String>,
    last_good: Option<String>,
}

/// The saved data file and the last copy that had customers or quotes (JSON text, either may be missing).
#[tauri::command]
fn load_app_data(app: tauri::AppHandle) -> Result<LoadedData, String> {
    let dir = data_dir(&app)?;
    let main = read_opt(&dir.join(DATA_FILE));
    let last_good = read_opt(&dir.join(LAST_GOOD_FILE));
    log_line(
        &dir,
        &format!(
            "load main={} last_good={} pid={}",
            main.as_ref().map(|s| s.len()).unwrap_or(0),
            last_good.as_ref().map(|s| s.len()).unwrap_or(0),
            std::process::id()
        ),
    );
    Ok(LoadedData { main, last_good })
}

/// Saves the app's data safely: write a temp file, keep the previous file as app-data.prev.json,
/// then move the new file into place. When the data has customers or quotes it is also kept as
/// app-data.lastgood.json, so an empty state can never wipe out the only good copy.
#[tauri::command]
fn save_app_data(app: tauri::AppHandle, json: String, has_data: bool) -> Result<(), String> {
    let dir = data_dir(&app)?;
    let path = dir.join(DATA_FILE);
    let tmp = dir.join(TMP_FILE);
    let result = (|| -> Result<(), String> {
        fs::write(&tmp, json.as_bytes()).map_err(|e| format!("write tmp: {e}"))?;
        if path.exists() {
            let _ = fs::copy(&path, dir.join(PREV_FILE));
        }
        fs::rename(&tmp, &path).map_err(|e| format!("rename: {e}"))?;
        if has_data {
            fs::write(dir.join(LAST_GOOD_FILE), json.as_bytes()).map_err(|e| format!("write last good: {e}"))?;
        }
        Ok(())
    })();
    log_line(
        &dir,
        &format!(
            "save bytes={} has_data={} pid={} result={}",
            json.len(),
            has_data,
            std::process::id(),
            match &result {
                Ok(()) => "ok".to_string(),
                Err(e) => e.clone(),
            }
        ),
    );
    result
}

#[tauri::command]
fn app_data_file_path(app: tauri::AppHandle) -> Result<String, String> {
    Ok(data_dir(&app)?.join(DATA_FILE).to_string_lossy().into_owned())
}

/// Lets the app record which copy it chose on startup.
#[tauri::command]
fn log_app_data(app: tauri::AppHandle, message: String) -> Result<(), String> {
    let dir = data_dir(&app)?;
    log_line(&dir, &message);
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_http::init())
        .invoke_handler(tauri::generate_handler![load_app_data, save_app_data, app_data_file_path, log_app_data])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
