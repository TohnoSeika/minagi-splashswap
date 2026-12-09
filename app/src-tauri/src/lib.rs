//! Minagi SplashSwap —— 这个文件是桃华帮 Minagi 写的。
//! 读入 Photoshop 的 dat 和桃华准备好的两张成品图，导出替换好的副本。

mod commands;
mod image_prep;
mod psdat;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            commands::pick_dat,
            commands::pick_image,
            commands::pick_output_folder,
            commands::inspect_dat,
            commands::inspect_image,
            commands::export_dats,
            commands::export_stock_pngs,
        ])
        .run(tauri::generate_context!())
        .expect("Minagi SplashSwap 启动失败");
}
