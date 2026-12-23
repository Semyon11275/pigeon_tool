use std::{io::Read, path::Path};
fn run() -> Result<serde_json::Value, String> {
    let mut args = std::env::args_os().skip(1);
    match args.next().and_then(|a| a.into_string().ok()).as_deref() {
        Some("scan") => pigeon_core::scan(Path::new(&args.next().ok_or("root")?)),
        Some("validate") => {
            let mut buf = Vec::new();
            std::io::stdin()
                .take(16 * 1024 * 1024 + 1)
                .read_to_end(&mut buf)
                .map_err(|_| "input")?;
            pigeon_core::check(&buf).map(|n| serde_json::json!({"count":n}))
        }
        _ => Err("usage: pigeon-core scan ROOT | validate".into()),
    }
}
fn main() {
    match run() {
        Ok(v) => println!("{v}"),
        Err(e) => {
            eprintln!("{e}");
            std::process::exit(1)
        }
    }
}
