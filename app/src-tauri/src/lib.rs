//! SplashSwap —— 这个文件是桃华帮 Minagi 写的。
//! 只做一件事：把 Photoshop 2025 的开屏图换成 Minagi 喜欢的那个。

mod commands;
mod image_job;
mod psdat;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            commands::pick_dat,
            commands::pick_image,
            commands::inspect_dat,
            commands::load_preview,
            commands::render_preview,
            commands::apply,
            commands::restore,
        ])
        .run(tauri::generate_context!())
        .expect("SplashSwap 启动失败");
}
