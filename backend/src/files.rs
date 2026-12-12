//! Penyimpanan berkas upload ke disk (UPLOAD_DIR), berkunci hash isi
//! seperti blob storage artifact lama: katalog `catalog-<hash>.<ext>`,
//! logo orderan `order-logo-<hash>.<ext>`. Path publik "/uploads/<nama>".

use std::path::Path;

use crate::domain::{
    decode_catalog_file, sha256_hex, FileKind, MAX_CATALOG_FILES, MAX_CATALOG_FILE_BYTES,
    MAX_CATALOG_TOTAL_BYTES,
};
use crate::error::{AppError, AppResult};

/// Budget berkas satu snapshot katalog (extractBlobs actions.ts).
#[derive(Default)]
pub struct CatalogFileBudget {
    pub files: usize,
    pub bytes: usize,
}

impl CatalogFileBudget {
    fn charge(&mut self, bytes: usize) -> AppResult<()> {
        self.files += 1;
        self.bytes += bytes;
        if bytes > MAX_CATALOG_FILE_BYTES
            || self.files > MAX_CATALOG_FILES
            || self.bytes > MAX_CATALOG_TOTAL_BYTES
        {
            return Err(AppError::too_large(
                "Berkas katalog terlalu besar (maks. 10 MB per berkas).",
            ));
        }
        Ok(())
    }
}

pub fn is_upload_path(value: &str) -> bool {
    let Some(name) = value.strip_prefix("/uploads/") else {
        return false;
    };
    !name.is_empty()
        && !name.contains("..")
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
}

/// Tulis berkas bila belum ada (dedup hash isi), kembalikan path publik.
pub async fn write_hashed_file(
    upload_dir: &Path,
    file_name: &str,
    bytes: &[u8],
) -> AppResult<String> {
    tokio::fs::create_dir_all(upload_dir).await?;
    let path = upload_dir.join(file_name);
    if tokio::fs::metadata(&path).await.is_err() {
        tokio::fs::write(&path, bytes).await?;
    }
    Ok(format!("/uploads/{file_name}"))
}

/// Selesaikan satu referensi berkas katalog menjadi path publik:
/// data URL -> validasi + simpan; path "/uploads/..." -> pertahankan;
/// selain itu ditolak.
pub async fn resolve_catalog_ref(
    upload_dir: &Path,
    raw: Option<String>,
    kind: FileKind,
    budget: &mut CatalogFileBudget,
) -> AppResult<Option<String>> {
    let Some(raw) = raw else {
        return Ok(None);
    };
    if raw.starts_with("data:") {
        let decoded = decode_catalog_file(&raw, kind)?;
        budget.charge(decoded.bytes.len())?;
        let file_name = format!("catalog-{}.{}", sha256_hex(&raw), decoded.ext);
        let path = write_hashed_file(upload_dir, &file_name, &decoded.bytes).await?;
        Ok(Some(path))
    } else if is_upload_path(&raw) {
        Ok(Some(raw))
    } else {
        Err(AppError::unsupported_media(
            "Berkas katalog tidak didukung (gambar/font saja).",
        ))
    }
}
