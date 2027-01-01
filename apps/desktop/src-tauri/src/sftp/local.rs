use std::fs;
#[cfg(not(any(target_os = "android", target_os = "ios")))]
use std::io;
use std::path::{Component, Path, PathBuf};
#[cfg(not(any(target_os = "android", target_os = "ios")))]
use std::time::UNIX_EPOCH;

#[cfg(not(any(target_os = "android", target_os = "ios")))]
use super::{sort_entries, DeleteBudget, DirectoryListing, FileEntry, MAX_DIRECTORY_ENTRIES};
use super::{MAX_DELETE_DEPTH, MAX_DELETE_ENTRIES, MAX_PATH_BYTES};
use crate::errors::{LumaError, Result};
#[cfg(not(any(target_os = "android", target_os = "ios")))]
use crate::platform::home_dir;

#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct LocalTransferFile {
    pub source: PathBuf,
    pub relative_path: String,
    pub size: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct TransferWalkIssue {
    pub path: String,
    pub message: String,
    pub retryable: bool,
    pub skipped: bool,
}

#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub(super) struct LocalTransferPlan {
    pub directories: Vec<String>,
    pub files: Vec<LocalTransferFile>,
    pub issues: Vec<TransferWalkIssue>,
}

pub(super) fn build_local_transfer_plan(root: &Path) -> Result<LocalTransferPlan> {
    let metadata = fs::symlink_metadata(root)
        .map_err(|error| local_io_error("could not inspect upload source", error))?;
    if !metadata.file_type().is_dir() {
        return Err(LumaError::InvalidInput(
            "upload source must be a local file or directory".into(),
        ));
    }

    let mut plan = LocalTransferPlan::default();
    let mut stack = vec![(root.to_path_buf(), 0_usize)];
    let mut entries = 1_usize;
    while let Some((directory, depth)) = stack.pop() {
        if depth > MAX_DELETE_DEPTH {
            return Err(LumaError::SftpFailed(format!(
                "recursive transfer exceeds the maximum depth of {MAX_DELETE_DEPTH}"
            )));
        }
        let relative = relative_transfer_path(root, &directory)?;
        plan.directories.push(relative.clone());
        let read_dir = match fs::read_dir(&directory) {
            Ok(read_dir) => read_dir,
            Err(error) => {
                plan.issues.push(TransferWalkIssue {
                    path: relative,
                    message: format!("could not read local directory: {error}"),
                    retryable: true,
                    skipped: false,
                });
                continue;
            }
        };
        let mut children = Vec::new();
        for child in read_dir {
            entries += 1;
            if entries > MAX_DELETE_ENTRIES {
                return Err(LumaError::SftpFailed(format!(
                    "recursive transfer exceeds the maximum of {MAX_DELETE_ENTRIES} entries"
                )));
            }
            let child = match child {
                Ok(child) => child,
                Err(error) => {
                    plan.issues.push(TransferWalkIssue {
                        path: relative.clone(),
                        message: format!("could not read local entry: {error}"),
                        retryable: true,
                        skipped: false,
                    });
                    continue;
                }
            };
            let path = child.path();
            let relative_path = match relative_transfer_path(root, &path) {
                Ok(path) => path,
                Err(error) => {
                    plan.issues.push(TransferWalkIssue {
                        path: path.to_string_lossy().into_owned(),
                        message: error.to_string(),
                        retryable: false,
                        skipped: true,
                    });
                    continue;
                }
            };
            let metadata = match fs::symlink_metadata(&path) {
                Ok(metadata) => metadata,
                Err(error) => {
                    plan.issues.push(TransferWalkIssue {
                        path: relative_path,
                        message: format!("could not inspect local entry: {error}"),
                        retryable: true,
                        skipped: false,
                    });
                    continue;
                }
            };
            let file_type = metadata.file_type();
            if file_type.is_symlink() {
                plan.issues.push(TransferWalkIssue {
                    path: relative_path,
                    message: "symlink skipped".into(),
                    retryable: false,
                    skipped: true,
                });
            } else if file_type.is_dir() {
                children.push(path);
            } else if file_type.is_file() {
                plan.files.push(LocalTransferFile {
                    source: path,
                    relative_path,
                    size: metadata.len(),
                });
            } else {
                plan.issues.push(TransferWalkIssue {
                    path: relative_path,
                    message: "non-regular filesystem entry skipped".into(),
                    retryable: false,
                    skipped: true,
                });
            }
        }
        children.sort();
        for child in children.into_iter().rev() {
            stack.push((child, depth + 1));
        }
    }
    plan.directories
        .sort_by_key(|path| path.matches('/').count());
    plan.files
        .sort_by(|left, right| left.relative_path.cmp(&right.relative_path));
    Ok(plan)
}

fn relative_transfer_path(root: &Path, path: &Path) -> Result<String> {
    let relative = path
        .strip_prefix(root)
        .map_err(|_| LumaError::SftpFailed("local transfer path escaped its source root".into()))?;
    let mut components = Vec::new();
    for component in relative.components() {
        let Component::Normal(value) = component else {
            return Err(LumaError::SftpFailed(
                "local transfer path contains an invalid component".into(),
            ));
        };
        let value = value.to_str().ok_or_else(|| {
            LumaError::SftpFailed("local transfer filename is not valid Unicode".into())
        })?;
        if value.contains('\0') {
            return Err(LumaError::SftpFailed(
                "local transfer filename contains NUL".into(),
            ));
        }
        components.push(value);
    }
    Ok(components.join("/"))
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub async fn local_list(path: Option<String>) -> Result<DirectoryListing> {
    tokio::task::spawn_blocking(move || list_blocking(path.as_deref()))
        .await
        .map_err(|error| LumaError::SftpFailed(format!("local directory task failed: {error}")))?
}

/// Roots the local pane can jump to. Only Windows has more than one; elsewhere
/// everything hangs off `/`, which the breadcrumbs already reach.
#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub fn local_drives() -> Result<Vec<String>> {
    #[cfg(windows)]
    {
        use windows_sys::Win32::Storage::FileSystem::GetLogicalDrives;
        // SAFETY: takes no arguments and only returns a bitmask.
        let mask = unsafe { GetLogicalDrives() };
        if mask == 0 {
            return Err(local_io_error(
                "could not list local drives",
                std::io::Error::last_os_error(),
            ));
        }
        Ok(drive_roots(mask))
    }
    #[cfg(not(windows))]
    {
        Ok(Vec::new())
    }
}

#[cfg(windows)]
fn drive_roots(mask: u32) -> Vec<String> {
    (0..26u8)
        .filter(|bit| mask & (1 << bit) != 0)
        .map(|bit| format!("{}:\\", char::from(b'A' + bit)))
        .collect()
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub async fn local_mkdir(path: String, app_data_dir: PathBuf) -> Result<()> {
    tokio::task::spawn_blocking(move || {
        let path = validated_creation_path(&path)?;
        reject_app_data_path(&path, &app_data_dir)?;
        fs::create_dir(&path)
            .map_err(|error| creation_error("could not create local directory", error))
    })
    .await
    .map_err(|error| LumaError::SftpFailed(format!("local directory task failed: {error}")))?
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub async fn local_rename(from: String, to: String, app_data_dir: PathBuf) -> Result<()> {
    tokio::task::spawn_blocking(move || {
        let from = validated_existing_path(&from)?;
        let to = validated_creation_path(&to)?;
        reject_filesystem_root(&from)?;
        reject_app_data_path(&from, &app_data_dir)?;
        reject_app_data_path(&to, &app_data_dir)?;
        rename_new(&from, &to).map_err(|error| creation_error("could not rename local path", error))
    })
    .await
    .map_err(|error| LumaError::SftpFailed(format!("local rename task failed: {error}")))?
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn creation_error(context: &str, error: io::Error) -> LumaError {
    if error.kind() == io::ErrorKind::AlreadyExists {
        LumaError::SftpFailed("local destination already exists".into())
    } else {
        local_io_error(context, error)
    }
}

// Let the filesystem check for conflicts as part of the rename. This also
// protects dangling symlinks, which Path::exists follows and fails to see.
#[cfg(any(target_os = "linux", target_os = "macos"))]
fn rename_new(from: &Path, to: &Path) -> io::Result<()> {
    use rustix::fs::{renameat_with, RenameFlags, CWD};
    renameat_with(CWD, from, CWD, to, RenameFlags::NOREPLACE)?;
    Ok(())
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
#[cfg(not(any(target_os = "linux", target_os = "macos", windows)))]
fn rename_new(from: &Path, to: &Path) -> io::Result<()> {
    // On platforms without a no-replace primitive here, check the directory
    // entry itself. Another writer can still create it after this check.
    match fs::symlink_metadata(to) {
        Ok(_) => Err(io::ErrorKind::AlreadyExists.into()),
        Err(error) if error.kind() == io::ErrorKind::NotFound => fs::rename(from, to),
        Err(error) => Err(error),
    }
}

#[cfg(windows)]
fn rename_new(from: &Path, to: &Path) -> io::Result<()> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::MoveFileW;
    let wide = |path: &Path| {
        path.as_os_str()
            .encode_wide()
            .chain([0])
            .collect::<Vec<_>>()
    };
    let from = wide(from);
    let to = wide(to);
    // SAFETY: both validated paths are NUL-terminated and live through the call.
    // MoveFileW refuses an existing target, unlike std::fs::rename on Windows.
    if unsafe { MoveFileW(from.as_ptr(), to.as_ptr()) } == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub async fn local_delete(path: String, recursive: bool, app_data_dir: PathBuf) -> Result<()> {
    tokio::task::spawn_blocking(move || {
        let path = validated_existing_path(&path)?;
        reject_filesystem_root(&path)?;
        reject_app_data_path(&path, &app_data_dir)?;
        let metadata = fs::symlink_metadata(&path)
            .map_err(|error| local_io_error("could not inspect local path", error))?;
        if !metadata.file_type().is_dir() {
            return fs::remove_file(&path)
                .map_err(|error| local_io_error("could not delete local file", error));
        }
        if !recursive {
            return fs::remove_dir(&path)
                .map_err(|error| local_io_error("could not delete local directory", error));
        }

        let plan = build_local_delete_plan(path)?;
        for operation in plan {
            match operation {
                LocalDeleteOperation::File(path) => fs::remove_file(path)
                    .map_err(|error| local_io_error("could not delete local file", error))?,
                LocalDeleteOperation::Directory(path) => fs::remove_dir(path)
                    .map_err(|error| local_io_error("could not delete local directory", error))?,
            }
        }
        Ok(())
    })
    .await
    .map_err(|error| LumaError::SftpFailed(format!("local delete task failed: {error}")))?
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn list_blocking(path: Option<&str>) -> Result<DirectoryListing> {
    let requested = match path {
        None | Some("") => home_dir().ok_or_else(|| {
            LumaError::SftpFailed("the current user's home directory is unavailable".into())
        })?,
        Some(path) => validate_local_path(path)?,
    };
    // std's canonicalize yields `\\?\C:\...` on Windows; the frontend splits the
    // returned path into breadcrumbs and must get back the plain `C:\...` form.
    let canonical = dunce::canonicalize(&requested)
        .map_err(|error| local_io_error("could not resolve local directory", error))?;
    if !canonical.is_dir() {
        return Err(LumaError::InvalidInput(
            "local path must identify a directory".into(),
        ));
    }
    let canonical_text = path_to_string(&canonical)?;
    let mut entries = Vec::new();
    let read_dir = fs::read_dir(&canonical)
        .map_err(|error| local_io_error("could not read local directory", error))?;
    for entry in read_dir {
        if entries.len() >= MAX_DIRECTORY_ENTRIES {
            return Err(LumaError::SftpFailed(format!(
                "directory contains more than {MAX_DIRECTORY_ENTRIES} entries"
            )));
        }
        let entry = entry.map_err(|error| local_io_error("could not read local entry", error))?;
        let name = entry
            .file_name()
            .into_string()
            .map_err(|_| LumaError::SftpFailed("local filename is not valid Unicode".into()))?;
        if name.contains('\0') {
            return Err(LumaError::SftpFailed("local filename contains NUL".into()));
        }
        let metadata = fs::symlink_metadata(entry.path())
            .map_err(|error| local_io_error("could not inspect local entry", error))?;
        entries.push(local_entry(name, entry.path(), &metadata)?);
    }
    sort_entries(&mut entries);
    Ok(DirectoryListing {
        path: canonical_text,
        entries,
    })
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn local_entry(name: String, path: PathBuf, metadata: &fs::Metadata) -> Result<FileEntry> {
    let file_type = metadata.file_type();
    let kind = if file_type.is_dir() {
        "dir"
    } else if file_type.is_file() {
        "file"
    } else if file_type.is_symlink() {
        "symlink"
    } else {
        "other"
    };
    let size = file_type.is_file().then_some(metadata.len());
    let modified_at = metadata
        .modified()
        .ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .and_then(|duration| i64::try_from(duration.as_secs()).ok());
    Ok(FileEntry {
        name,
        path: path_to_string(&path)?,
        kind: kind.into(),
        size,
        modified_at,
        permissions: local_permissions(metadata),
    })
}

#[cfg(unix)]
#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn local_permissions(metadata: &fs::Metadata) -> Option<String> {
    use std::os::unix::fs::PermissionsExt;
    Some(format_permissions(metadata.permissions().mode()))
}

#[cfg(windows)]
fn local_permissions(metadata: &fs::Metadata) -> Option<String> {
    let mode = if metadata.permissions().readonly() {
        0o555
    } else {
        0o777
    };
    Some(format_permissions(mode))
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn format_permissions(mode: u32) -> String {
    let flags = [
        0o400, 0o200, 0o100, 0o040, 0o020, 0o010, 0o004, 0o002, 0o001,
    ];
    let symbols = ['r', 'w', 'x', 'r', 'w', 'x', 'r', 'w', 'x'];
    flags
        .into_iter()
        .zip(symbols)
        .map(|(flag, symbol)| if mode & flag != 0 { symbol } else { '-' })
        .collect()
}

pub(super) fn validate_local_path(path: &str) -> Result<PathBuf> {
    if path.is_empty() {
        return Err(LumaError::InvalidInput("local path is empty".into()));
    }
    if path.contains('\0') {
        return Err(LumaError::InvalidInput(
            "local path may not contain NUL".into(),
        ));
    }
    if path.len() > MAX_PATH_BYTES {
        return Err(LumaError::InvalidInput(format!(
            "local path exceeds {MAX_PATH_BYTES} bytes"
        )));
    }
    let path = crate::platform::picker_path(path)
        .ok_or_else(|| LumaError::InvalidInput("local path is invalid".into()))?;
    let path_text = path.to_string_lossy();
    if path_text.contains('\0') {
        return Err(LumaError::InvalidInput(
            "local path may not contain NUL".into(),
        ));
    }
    if has_empty_component(&path_text) {
        return Err(LumaError::InvalidInput(
            "local path contains an empty component".into(),
        ));
    }
    if !path.is_absolute() {
        return Err(LumaError::InvalidInput(
            "local path must be absolute".into(),
        ));
    }
    normalize_absolute(&path)
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn validated_existing_path(path: &str) -> Result<PathBuf> {
    let path = validate_local_path(path)?;
    fs::symlink_metadata(&path)
        .map_err(|error| local_io_error("local path does not exist", error))?;
    Ok(path)
}

pub(super) fn validated_creation_path(path: &str) -> Result<PathBuf> {
    let path = validate_local_path(path)?;
    let parent = path
        .parent()
        .ok_or_else(|| LumaError::InvalidInput("local path has no parent directory".into()))?;
    let name = path
        .file_name()
        .ok_or_else(|| LumaError::InvalidInput("local path has no final component".into()))?;
    let parent = parent
        .canonicalize()
        .map_err(|error| local_io_error("local parent directory does not exist", error))?;
    if !parent.is_dir() {
        return Err(LumaError::InvalidInput(
            "local parent path must be a directory".into(),
        ));
    }
    Ok(parent.join(name))
}

fn normalize_absolute(path: &Path) -> Result<PathBuf> {
    let mut normalized = PathBuf::new();
    for component in path.components() {
        match component {
            Component::Prefix(prefix) => normalized.push(prefix.as_os_str()),
            Component::RootDir => normalized.push(component.as_os_str()),
            Component::CurDir => {}
            Component::ParentDir => {
                if !normalized.pop() {
                    return Err(LumaError::InvalidInput(
                        "local path escapes its filesystem root".into(),
                    ));
                }
            }
            Component::Normal(part) => normalized.push(part),
        }
    }
    if !normalized.is_absolute() {
        return Err(LumaError::InvalidInput(
            "local path must be absolute".into(),
        ));
    }
    Ok(normalized)
}

#[cfg(windows)]
fn has_empty_component(path: &str) -> bool {
    let normalized = path.replace('\\', "/");
    let remainder = if let Some(remainder) = normalized.strip_prefix("//") {
        remainder
    } else if let Some(remainder) = normalized.strip_prefix('/') {
        remainder
    } else {
        normalized.as_str()
    };
    remainder.contains("//")
}

#[cfg(not(windows))]
fn has_empty_component(path: &str) -> bool {
    path.strip_prefix('/').unwrap_or(path).contains("//") || path.starts_with("//")
}

pub(super) fn reject_app_data_path(path: &Path, app_data_dir: &Path) -> Result<()> {
    // Rename and delete operate on the last directory entry, even when it
    // points elsewhere. Check the entry itself as well as any existing target.
    let app = app_data_dir
        .canonicalize()
        .map_err(|error| local_io_error("could not locate application data", error))?;
    let entry = match (path.parent(), path.file_name()) {
        (Some(parent), Some(name)) => parent
            .canonicalize()
            .map_err(|error| local_io_error("could not resolve local parent", error))?
            .join(name),
        _ => path.to_path_buf(),
    };
    if path_is_within(&entry, &app)
        || path_is_within(&app, &entry)
        || path_is_within(app_data_dir, path)
        || entry
            .canonicalize()
            .is_ok_and(|target| path_is_within(&target, &app))
    {
        return Err(LumaError::InvalidInput(
            "local operation may not modify Luma's application data directory".into(),
        ));
    }
    Ok(())
}

#[cfg(windows)]
fn path_is_within(path: &Path, parent: &Path) -> bool {
    let path_components = path
        .components()
        .map(|component| component.as_os_str().to_string_lossy().to_lowercase())
        .collect::<Vec<_>>();
    let parent_components = parent
        .components()
        .map(|component| component.as_os_str().to_string_lossy().to_lowercase())
        .collect::<Vec<_>>();
    path_components.starts_with(&parent_components)
}

#[cfg(not(windows))]
fn path_is_within(path: &Path, parent: &Path) -> bool {
    path.starts_with(parent)
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn reject_filesystem_root(path: &Path) -> Result<()> {
    if path.parent().is_none() {
        return Err(LumaError::InvalidInput(
            "filesystem roots may not be renamed or deleted".into(),
        ));
    }
    Ok(())
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn path_to_string(path: &Path) -> Result<String> {
    path.to_str()
        .map(str::to_string)
        .ok_or_else(|| LumaError::SftpFailed("local path is not valid Unicode".into()))
}

fn local_io_error(context: &str, error: std::io::Error) -> LumaError {
    LumaError::SftpFailed(format!("{context}: {error}"))
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
enum LocalDeleteOperation {
    File(PathBuf),
    Directory(PathBuf),
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
enum PendingLocalDelete {
    Visit { path: PathBuf, depth: usize },
    RemoveDirectory(PathBuf),
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn build_local_delete_plan(root: PathBuf) -> Result<Vec<LocalDeleteOperation>> {
    let mut stack = vec![PendingLocalDelete::Visit {
        path: root,
        depth: 0,
    }];
    let mut budget = DeleteBudget::new(MAX_DELETE_DEPTH, MAX_DELETE_ENTRIES);
    budget.visit(0)?;
    let mut plan = Vec::new();

    while let Some(pending) = stack.pop() {
        match pending {
            PendingLocalDelete::RemoveDirectory(path) => {
                plan.push(LocalDeleteOperation::Directory(path));
            }
            PendingLocalDelete::Visit { path, depth } => {
                let metadata = fs::symlink_metadata(&path)
                    .map_err(|error| local_io_error("could not inspect local path", error))?;
                if !metadata.file_type().is_dir() {
                    plan.push(LocalDeleteOperation::File(path));
                    continue;
                }
                let mut children = Vec::new();
                for child in fs::read_dir(&path)
                    .map_err(|error| local_io_error("could not read local directory", error))?
                {
                    budget.visit(depth + 1)?;
                    children.push(
                        child
                            .map_err(|error| local_io_error("could not read local entry", error))?
                            .path(),
                    );
                }
                stack.push(PendingLocalDelete::RemoveDirectory(path));
                for child in children.into_iter().rev() {
                    stack.push(PendingLocalDelete::Visit {
                        path: child,
                        depth: depth + 1,
                    });
                }
            }
        }
    }
    Ok(plan)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(windows)]
    #[test]
    fn drive_roots_follow_the_logical_drive_bitmask() {
        assert_eq!(drive_roots((1 << 25) | 0b101), vec!["A:\\", "C:\\", "Z:\\"]);
        assert!(drive_roots(0).is_empty());
    }

    #[test]
    fn local_paths_must_be_absolute_bounded_and_nul_free() {
        assert_eq!(
            validate_local_path("relative/path").unwrap_err().category(),
            "invalid-input"
        );
        assert_eq!(
            validate_local_path("bad\0path").unwrap_err().category(),
            "invalid-input"
        );
        let long = if cfg!(windows) {
            format!("C:\\{}", "a".repeat(MAX_PATH_BYTES))
        } else {
            format!("/{}", "a".repeat(MAX_PATH_BYTES))
        };
        assert_eq!(
            validate_local_path(&long).unwrap_err().category(),
            "invalid-input"
        );
    }

    #[test]
    fn local_paths_normalize_dot_and_parent_components() {
        let input = if cfg!(windows) {
            r"C:\Users\.\alice\docs\..\file.txt"
        } else {
            "/home/./alice/docs/../file.txt"
        };
        let normalized = validate_local_path(input).unwrap();
        let text = normalized.to_string_lossy();
        assert!(!text.contains("/./"));
        assert!(!text.contains("\\.\\"));
        assert!(!text.contains("docs/.."));
        assert!(!text.contains("docs\\.."));
    }

    #[test]
    fn local_paths_reject_empty_components() {
        let input = if cfg!(windows) {
            r"C:\Users\\alice"
        } else {
            "/home//alice"
        };
        assert_eq!(
            validate_local_path(input).unwrap_err().category(),
            "invalid-input"
        );
    }

    #[cfg(windows)]
    #[test]
    fn local_listing_returns_paths_without_verbatim_prefix() {
        let base = std::env::temp_dir().join(format!("luma-list-test-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(base.join("child")).unwrap();

        let listing = list_blocking(Some(base.to_str().unwrap())).unwrap();
        assert!(!listing.path.starts_with(r"\\?\"), "{}", listing.path);
        assert!(listing
            .entries
            .iter()
            .all(|entry| !entry.path.starts_with(r"\\?\")));

        let drive_root = format!("{}\\", &listing.path[..2]);
        assert_eq!(list_blocking(Some(&drive_root)).unwrap().path, drive_root);
        let verbatim_root = format!(r"\\?\{drive_root}");
        assert_eq!(
            list_blocking(Some(&verbatim_root)).unwrap().path,
            drive_root
        );
        fs::remove_dir_all(base).unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn local_paths_accept_share_and_verbatim_roots() {
        for input in [
            r"\\?\C:\",
            r"\\?\C:\Users",
            r"\\nas\media\",
            r"\\nas\media\films",
            r"\\?\UNC\nas\media\",
            r"\\?\UNC\nas\media\films",
        ] {
            assert!(validate_local_path(input).is_ok(), "{input}");
        }
    }

    #[test]
    fn permission_format_is_nine_rwx_characters() {
        assert_eq!(format_permissions(0o755), "rwxr-xr-x");
        assert_eq!(format_permissions(0o600), "rw-------");
    }

    #[test]
    fn transfer_walker_preserves_structure_and_empty_directories() {
        let base = std::env::temp_dir().join(format!("luma-walk-test-{}", uuid::Uuid::new_v4()));
        let root = base.join("source");
        fs::create_dir_all(root.join("nested").join("empty")).unwrap();
        fs::create_dir_all(root.join("empty-root-child")).unwrap();
        fs::write(root.join("root.txt"), b"root").unwrap();
        fs::write(root.join("nested").join("child.txt"), b"child").unwrap();

        let plan = build_local_transfer_plan(&root).unwrap();
        assert!(plan.directories.contains(&String::new()));
        assert!(plan.directories.contains(&"nested".to_string()));
        assert!(plan.directories.contains(&"nested/empty".to_string()));
        assert!(plan.directories.contains(&"empty-root-child".to_string()));
        assert_eq!(
            plan.files
                .iter()
                .map(|file| file.relative_path.as_str())
                .collect::<Vec<_>>(),
            vec!["nested/child.txt", "root.txt"]
        );
        assert!(plan.issues.is_empty());
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn transfer_walker_skips_symlinks_without_following_them() {
        let base = std::env::temp_dir().join(format!("luma-walk-link-{}", uuid::Uuid::new_v4()));
        let root = base.join("source");
        fs::create_dir_all(&root).unwrap();
        let target = base.join("outside.txt");
        fs::write(&target, b"outside").unwrap();
        let link = root.join("link.txt");
        #[cfg(unix)]
        std::os::unix::fs::symlink(&target, &link).unwrap();
        #[cfg(windows)]
        if std::os::windows::fs::symlink_file(&target, &link).is_err() {
            let _ = fs::remove_dir_all(base);
            return;
        }

        let plan = build_local_transfer_plan(&root).unwrap();
        assert!(plan.files.is_empty());
        assert_eq!(plan.issues.len(), 1);
        assert_eq!(plan.issues[0].path, "link.txt");
        assert!(plan.issues[0].skipped);
        assert!(!plan.issues[0].retryable);
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn refuses_to_modify_app_data_descendants() {
        let base = std::env::temp_dir().join(format!("luma-sftp-test-{}", uuid::Uuid::new_v4()));
        let app_data = base.join("app-data");
        fs::create_dir_all(&app_data).unwrap();
        let protected = app_data.join("luma.db");
        fs::write(&protected, b"db").unwrap();
        let error = reject_app_data_path(&protected, &app_data).unwrap_err();
        assert_eq!(error.category(), "invalid-input");
        fs::remove_dir_all(base).unwrap();
    }
}

#[cfg(all(test, not(any(target_os = "android", target_os = "ios"))))]
mod local_operation_tests {
    use super::*;

    fn path_text(path: &Path) -> String {
        path.to_str().unwrap().to_owned()
    }

    #[tokio::test]
    async fn cannot_rename_a_parent_of_app_data() {
        check_parent_protected(true).await;
    }

    #[tokio::test]
    async fn cannot_recursively_delete_a_parent_of_app_data() {
        check_parent_protected(false).await;
    }

    async fn check_parent_protected(rename: bool) {
        let temp = tempfile::tempdir().unwrap();
        let parent = temp.path().join("settings");
        let app = parent.join("luma");
        let database = app.join("database");
        fs::create_dir_all(&app).unwrap();
        fs::write(&database, b"keep").unwrap();

        let result = if rename {
            let target = temp.path().join("other");
            local_rename(path_text(&parent), path_text(&target), app).await
        } else {
            local_delete(path_text(&parent), true, app).await
        };
        assert_eq!(result.unwrap_err().category(), "invalid-input");
        assert_eq!(fs::read(database).unwrap(), b"keep");
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn rename_preserves_a_dangling_link_at_the_destination() {
        use std::os::unix::fs::symlink;
        let temp = tempfile::tempdir().unwrap();
        let app = temp.path().join("app");
        fs::create_dir(&app).unwrap();
        let from = temp.path().join("report");
        let to = temp.path().join("link");
        fs::write(&from, b"contents").unwrap();
        symlink("missing", &to).unwrap();

        let result = local_rename(path_text(&from), path_text(&to), app).await;
        assert!(result.unwrap_err().to_string().contains("already exists"));
        assert_eq!(fs::read_link(to).unwrap(), Path::new("missing"));
        assert_eq!(fs::read(from).unwrap(), b"contents");
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn a_link_stored_in_app_data_is_protected_even_when_its_target_is_outside() {
        use std::os::unix::fs::symlink;
        let temp = tempfile::tempdir().unwrap();
        let app = temp.path().join("app");
        fs::create_dir(&app).unwrap();
        let target = temp.path().join("external");
        fs::write(&target, b"external file").unwrap();
        let link = app.join("link");
        symlink(&target, &link).unwrap();

        let result = local_delete(path_text(&link), false, app).await;
        assert_eq!(result.unwrap_err().category(), "invalid-input");
        assert_eq!(fs::read_link(link).unwrap(), target);
    }

    #[tokio::test]
    async fn moving_a_sibling_with_a_similar_name_does_not_affect_app_data() {
        let temp = tempfile::tempdir().unwrap();
        let app = temp.path().join("luma");
        let folder = temp.path().join("luma-files");
        let target = temp.path().join("working files");
        fs::create_dir(&app).unwrap();
        fs::create_dir(&folder).unwrap();
        fs::write(folder.join("📁.txt"), b"contents").unwrap();
        local_rename(path_text(&folder), path_text(&target), app.clone())
            .await
            .unwrap();
        assert_eq!(fs::read(target.join("📁.txt")).unwrap(), b"contents");
        assert!(local_delete(path_text(&target), false, app.clone())
            .await
            .is_err());
        local_delete(path_text(&target), true, app.clone())
            .await
            .unwrap();
        assert!(!target.exists());
        assert!(app.is_dir());
    }
    #[tokio::test]
    async fn creating_a_folder_checks_the_same_app_data_boundary() {
        let temp = tempfile::tempdir().unwrap();
        let app = temp.path().join("app");
        fs::create_dir(&app).unwrap();
        let protected = app.join("new folder");
        let result = local_mkdir(path_text(&protected), app.clone()).await;
        assert_eq!(result.unwrap_err().category(), "invalid-input");
        assert!(!protected.exists());

        let child = temp.path().join("new folder");
        local_mkdir(path_text(&child), app.clone()).await.unwrap();
        assert!(child.is_dir());
        let result = local_mkdir(path_text(&child), app).await;
        assert!(result.unwrap_err().to_string().contains("already exists"));
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn directory_aliases_cannot_redirect_a_creation_into_app_data() {
        let temp = tempfile::tempdir().unwrap();
        let app = temp.path().join("app");
        let alias = temp.path().join("alias");
        fs::create_dir(&app).unwrap();
        std::os::unix::fs::symlink(&app, &alias).unwrap();
        let result = local_mkdir(path_text(&alias.join("new")), app.clone()).await;
        assert_eq!(result.unwrap_err().category(), "invalid-input");
        assert!(!app.join("new").exists());
    }

    #[cfg(any(target_os = "linux", target_os = "macos", windows))]
    #[test]
    fn only_one_concurrent_rename_can_claim_a_filename() {
        let temp = tempfile::tempdir().unwrap();
        let to = temp.path().join("shared");
        let start = std::sync::Barrier::new(8);
        let sources: Vec<_> = (0..8)
            .map(|n| {
                let path = temp.path().join(format!("source-{n}"));
                fs::write(&path, [n]).unwrap();
                path
            })
            .collect();
        std::thread::scope(|scope| {
            for from in &sources {
                scope.spawn(|| {
                    start.wait();
                    if let Err(error) = rename_new(from, &to) {
                        assert_eq!(error.kind(), io::ErrorKind::AlreadyExists);
                    }
                });
            }
        });
        let winner = fs::read(&to).unwrap()[0] as usize;
        assert!(winner < sources.len());
        for (n, from) in sources.iter().enumerate() {
            if n == winner {
                assert!(!from.exists());
            } else {
                assert_eq!(fs::read(from).unwrap(), [n as u8]);
            }
        }
    }
}
