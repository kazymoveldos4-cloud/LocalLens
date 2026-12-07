fn validated_ticket_url(value: &str) -> Result<tauri::Url, String> {
    if value.len() > 2048 || value.chars().any(|c| c.is_whitespace() || c.is_control()) || value.contains('\\') {
        return Err("Invalid ticket URL".into());
    }
    let url = tauri::Url::parse(value).map_err(|_| "Invalid ticket URL")?;
    let host = url.host_str().ok_or("Invalid ticket host")?;
    let bare = host.strip_prefix("www.").unwrap_or(host);
    let allowed = include_str!("../../src/shared/data/ticketDomains.json")
        .lines().map(|line| line.trim().trim_end_matches(',').trim_matches('"'))
        .any(|domain| domain == bare);
    if url.scheme() != "https" || !url.username().is_empty() || url.password().is_some()
        || url.port().is_some_and(|p| p != 443) || !allowed
        || url.query().is_some() || url.fragment().is_some() {
        return Err("Untrusted ticket URL".into());
    }
    Ok(url)
}

#[tauri::command]
fn open_event_ticket(url: String) -> Result<(), String> {
    let checked = validated_ticket_url(&url)?;
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::ffi::OsStrExt;
        use std::ffi::{c_void, OsStr};
        #[link(name = "shell32")]
        extern "system" {
            fn ShellExecuteW(hwnd: *mut c_void, operation: *const u16, file: *const u16,
                parameters: *const u16, directory: *const u16, show: i32) -> isize;
        }
        let wide = |s: &str| OsStr::new(s).encode_wide().chain(Some(0)).collect::<Vec<u16>>();
        let operation = wide("open");
        let target = wide(checked.as_str());
        // Direct Windows URL association, no command interpreter or arbitrary shell arguments.
        let result = unsafe { ShellExecuteW(std::ptr::null_mut(), operation.as_ptr(),
            target.as_ptr(), std::ptr::null(), std::ptr::null(), 1) };
        if result <= 32 { return Err("Unable to open ticket URL".into()); }
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    { let _ = checked; Err("Native ticket links require Windows".into()) }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![open_event_ticket])
        .run(tauri::generate_context!())
        .expect("LocalLens desktop runtime failed");
}

#[cfg(test)]
mod tests {
    use super::validated_ticket_url;
    #[test]
    fn accepts_only_reviewed_https_event_hosts() {
        assert!(validated_ticket_url("https://www.ticketmaster.com/event/test").is_ok());
        assert!(validated_ticket_url("https://www.kew.org/kew-gardens/whats-on/orchids").is_ok());
        assert!(validated_ticket_url("https://www.harpa.is/en/events/21697").is_ok());
        assert!(validated_ticket_url("https://www.kew.org.evil.test/").is_err());
        for value in ["http://www.ticketmaster.com/event/test", "file:///C:/windows/system32/cmd.exe",
            "https://ticketmaster.com.evil.test/event/test", "https://evil.test/",
            "https://user@ticketmaster.com/event/test", "https://ticketmaster.com:444/event/test",
            "https://ticketmaster.com/event/test?redirect=evil", "https://ticketmaster.com/\n"] {
            assert!(validated_ticket_url(value).is_err(), "{value}");
        }
    }
}
