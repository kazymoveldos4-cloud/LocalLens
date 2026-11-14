#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // No shell/fs plugins or frontend-invokable native commands.
    // Python runs separately for now; sidecar lifecycle will be owned here later.
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("LocalLens desktop runtime failed");
}
