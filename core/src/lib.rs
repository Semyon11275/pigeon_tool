//! Read-only boundary. No user data is changed by this crate.
use serde_json::{json, Value};
use std::{collections::HashSet, fs, path::Path};

fn valid_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 128
        && id != "."
        && id != ".."
        && !id.chars().any(|c| c.is_control() || "/\\:".contains(c))
}

fn metadata(file: &Path) -> Result<Value, String> {
    let m = file.symlink_metadata().map_err(|_| "missing")?;
    if !m.is_file() || m.len() > 16 * 1024 * 1024 {
        return Err("unsafe or oversized".into());
    }
    let bytes = fs::read(file).map_err(|_| "read")?;
    serde_json::from_slice(bytes.strip_prefix(&[239, 187, 191]).unwrap_or(&bytes))
        .map_err(|_| "json".into())
}

pub fn scan(root: &Path) -> Result<Value, String> {
    let header = metadata(&root.join("metadata.json"))?;
    if !header.is_object() {
        return Err("invalid library".into());
    }
    let dir = root.join("images");
    if !dir.symlink_metadata().is_ok_and(|m| m.is_dir()) {
        return Err("invalid images".into());
    }
    let mut items = Vec::new();
    let mut warnings = Vec::new();
    for entry in fs::read_dir(dir).map_err(|_| "images")? {
        let entry = entry.map_err(|_| "entry")?;
        let name = entry.file_name().to_string_lossy().into_owned();
        let Some(id) = name.strip_suffix(".info") else {
            continue;
        };
        if valid_id(id) && entry.file_type().is_ok_and(|m| m.is_dir()) {
            if let Ok(v) = metadata(&entry.path().join("metadata.json")) {
                if v["id"].as_str() == Some(id) && v["name"].is_string() {
                    items.push(v);
                    continue;
                }
            }
        }
        warnings.push(name);
    }
    items.sort_by(|a, b| a["id"].as_str().cmp(&b["id"].as_str()));
    Ok(json!({"protocol":1,"items":items,"warnings":warnings}))
}

// Portable preview v1 is intentionally smaller than the editable library.
pub fn check(bytes: &[u8]) -> Result<usize, String> {
    if bytes.len() > 16 * 1024 * 1024 {
        return Err("size".into());
    }
    let doc: Value = serde_json::from_slice(bytes).map_err(|_| "json")?;
    if doc["format"] != "pigeon.preview" || doc["version"] != 1 {
        return Err("version".into());
    }
    let items = doc["items"].as_array().ok_or("items")?;
    if items.is_empty() || items.len() > 500 {
        return Err("count".into());
    }
    let mut seen = HashSet::new();
    for it in items {
        let id = it["id"].as_str().ok_or("id")?;
        if !valid_id(id)
            || !seen.insert(id)
            || !it["name"].is_string()
            || !it["tags"]
                .as_array()
                .is_some_and(|ts| ts.iter().all(Value::is_string))
        {
            return Err("item".into());
        }
        if !it["thumb"].is_null() {
            let s = it["thumb"].as_str().ok_or("thumb")?;
            if s.len() > 524288
                || !s.starts_with("iVBORw0KGgo")
                || s.len() % 4 != 0
                || !s
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b"+/=".contains(&b))
            {
                return Err("thumb".into());
            }
        }
    }
    Ok(items.len())
}

/// # Safety
/// Caller owns a readable buffer of len bytes until this function returns.
#[no_mangle]
pub unsafe extern "C" fn pigeon_validate(ptr: *const u8, len: usize) -> i32 {
    if ptr.is_null() || len > 16 * 1024 * 1024 {
        return -1;
    }
    std::panic::catch_unwind(|| {
        check(std::slice::from_raw_parts(ptr, len))
            .map(|n| n as i32)
            .unwrap_or(-1)
    })
    .unwrap_or(-1)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn boundaries() {
        let mut d = json!({"format":"pigeon.preview","version":1,"items":[{"id":"a","name":"海","tags":[]}]});
        assert_eq!(check(d.to_string().as_bytes()), Ok(1));
        d["version"] = json!(2);
        assert!(check(d.to_string().as_bytes()).is_err());
        d["version"] = json!(1);
        let duplicate = d["items"][0].clone();
        d["items"].as_array_mut().unwrap().push(duplicate);
        assert!(check(d.to_string().as_bytes()).is_err());
        assert!(!valid_id("../x"));
        assert!(!valid_id("a\\b"));
    }
}
