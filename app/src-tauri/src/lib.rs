// SPDX-License-Identifier: AGPL-3.0-only

use std::process::Command;
use tauri::{webview::NewWindowResponse, Url, WebviewWindowBuilder};

fn trusted_page(url: &Url) -> bool {
    if !url.username().is_empty() || url.password().is_some() {
        return false;
    }
    matches!(
        (url.scheme(), url.host_str(), url.port()),
        ("tauri", Some("localhost"), None) | ("http" | "https", Some("tauri.localhost"), None)
    ) || (cfg!(debug_assertions)
        && url.scheme() == "http"
        && url.host_str() == Some("localhost")
        && url.port() == Some(8081))
}

fn external_link(url: &Url) -> bool {
    url.scheme() == "https"
        && url.host_str().is_some()
        && url.username().is_empty()
        && url.password().is_none()
        && url.as_str().len() <= 8192
}

// Pass one parsed HTTPS URL as a single process argument. Do not expose a
// shell command or a general filesystem opener to the webview.
fn system_browser(url: &Url) -> Result<(), &'static str> {
    if !external_link(url) {
        return Err("Invalid external link");
    }

    #[cfg(target_os = "macos")]
    let command = Command::new("/usr/bin/open");
    #[cfg(target_os = "linux")]
    let command = Command::new("/usr/bin/xdg-open");
    #[cfg(target_os = "windows")]
    let command = {
        use std::os::windows::process::CommandExt;
        let mut open = Command::new("rundll32.exe");
        open.creation_flags(0x08000000).arg("url.dll,FileProtocolHandler");
        open
    };
    #[cfg(not(any(target_os = "macos", target_os = "linux", target_os = "windows")))]
    return Err("Desktop handoff is unavailable");

    #[cfg(any(target_os = "macos", target_os = "linux", target_os = "windows"))]
    {
        let mut open = command;
        let mut child = open.arg(url.as_str()).spawn().map_err(|_| "Cannot open the browser")?;
        std::thread::spawn(move || {
            let _ = child.wait();
        });
        Ok(())
    }
}

fn identity_url(url: &Url) -> bool {
    external_link(url)
        && url.host_str() == Some("id.xcenter.it")
        && url.port().is_none()
        && url.path() == "/auth"
        && url.fragment().is_none()
        && url.query_pairs().any(|(key, value)| key == "client_id" && value.starts_with("xid-"))
}

#[tauri::command]
fn open_identity(url: String) -> Result<(), &'static str> {
    let target = Url::parse(&url).map_err(|_| "Invalid sign-in link")?;
    if !identity_url(&target) {
        return Err("Unexpected identity provider");
    }
    system_browser(&target)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![open_identity])
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            let window = &app.config().app.windows[0];
            WebviewWindowBuilder::from_config(app, window)?
                .on_navigation(trusted_page)
                .on_new_window(|url, _| {
                    let _ = system_browser(&url);
                    NewWindowResponse::Deny
                })
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running School Manager");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_issuer_sign_in_can_use_the_bridge() {
        assert!(identity_url(&Url::parse("https://id.xcenter.it/auth?client_id=xid-example").unwrap()));
        for value in [
            "https://id.xcenter.it.attacker.test/auth?client_id=xid-example",
            "https://id.xcenter.it:8080/auth?client_id=xid-example",
            "http://id.xcenter.it/auth?client_id=xid-example",
            "https://name@id.xcenter.it/auth?client_id=xid-example",
            "https://id.xcenter.it/settings",
            "file:///tmp/other",
        ] {
            let url = Url::parse(value).unwrap();
            assert!(!identity_url(&url));
            assert!(!trusted_page(&url));
        }
    }

    #[test]
    fn navigation_stays_in_the_packaged_app() {
        assert!(trusted_page(&Url::parse("tauri://localhost/profile/settings/all").unwrap()));
        assert!(trusted_page(&Url::parse("http://tauri.localhost/").unwrap()));
        assert!(!trusted_page(&Url::parse("https://other.test/").unwrap()));
        assert!(!trusted_page(&Url::parse("https://tauri.localhost:8000/").unwrap()));
        assert!(!external_link(&Url::parse("javascript:void(0)").unwrap()));
    }
}
