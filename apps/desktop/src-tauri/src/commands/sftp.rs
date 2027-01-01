use serde::Serialize;
use tauri::ipc::Channel;
use tauri::State;

#[cfg(any(target_os = "android", target_os = "ios"))]
use crate::errors::LumaError;
use crate::errors::Result;
use crate::keystore::KeystoreState;
use crate::sftp::{
    self, DirectoryListing, SftpConnectResponse, SftpManager, SftpSessionInfo, TransferProgress,
    TransferStartResponse,
};
use crate::ssh;
use crate::AppState;

#[tauri::command]
pub async fn sftp_connect(
    state: State<'_, AppState>,
    manager: State<'_, SftpManager>,
    keystore_state: State<'_, KeystoreState>,
    host_id: String,
) -> Result<SftpConnectResponse> {
    manager
        .connect(&state.pool, &keystore_state, &host_id)
        .await
}

#[tauri::command]
pub async fn sftp_disconnect(
    manager: State<'_, SftpManager>,
    sftp_session_id: String,
) -> Result<()> {
    manager.disconnect(&sftp_session_id).await
}

#[tauri::command]
pub async fn sftp_sessions(manager: State<'_, SftpManager>) -> Result<Vec<SftpSessionInfo>> {
    Ok(manager.list())
}

#[tauri::command]
pub async fn sftp_list(
    manager: State<'_, SftpManager>,
    session_id: String,
    path: String,
) -> Result<DirectoryListing> {
    sftp::list(&manager, &session_id, &path).await
}

#[tauri::command]
pub async fn sftp_mkdir(
    manager: State<'_, SftpManager>,
    session_id: String,
    path: String,
) -> Result<()> {
    sftp::mkdir(&manager, &session_id, &path).await
}

#[tauri::command]
pub async fn sftp_rename(
    manager: State<'_, SftpManager>,
    session_id: String,
    from: String,
    to: String,
) -> Result<()> {
    sftp::rename(&manager, &session_id, &from, &to).await
}

#[tauri::command]
pub async fn sftp_delete(
    manager: State<'_, SftpManager>,
    session_id: String,
    path: String,
    recursive: bool,
) -> Result<()> {
    sftp::delete(&manager, &session_id, &path, recursive).await
}

#[tauri::command]
#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub async fn local_list(path: Option<String>) -> Result<DirectoryListing> {
    sftp::local_list(path).await
}

#[tauri::command]
#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub async fn local_drives() -> Result<Vec<String>> {
    sftp::local_drives()
}

#[tauri::command]
#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub async fn local_mkdir(state: State<'_, AppState>, path: String) -> Result<()> {
    sftp::local_mkdir(path, state.app_data_dir.clone()).await
}

#[tauri::command]
#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub async fn local_rename(state: State<'_, AppState>, from: String, to: String) -> Result<()> {
    sftp::local_rename(from, to, state.app_data_dir.clone()).await
}

#[tauri::command]
#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub async fn local_delete(state: State<'_, AppState>, path: String, recursive: bool) -> Result<()> {
    sftp::local_delete(path, recursive, state.app_data_dir.clone()).await
}

#[tauri::command]
pub async fn sftp_upload(
    manager: State<'_, SftpManager>,
    session_id: String,
    local_path: String,
    remote_path: String,
    on_progress: Channel<TransferProgress>,
) -> Result<TransferStartResponse> {
    sftp::sftp_upload(
        &manager,
        &session_id,
        &local_path,
        &remote_path,
        on_progress,
    )
    .await
}

#[tauri::command]
pub async fn sftp_download(
    state: State<'_, AppState>,
    manager: State<'_, SftpManager>,
    session_id: String,
    remote_path: String,
    local_path: String,
    on_progress: Channel<TransferProgress>,
) -> Result<TransferStartResponse> {
    sftp::sftp_download(
        &manager,
        &session_id,
        &remote_path,
        &local_path,
        &state.app_data_dir,
        on_progress,
    )
    .await
}

#[tauri::command]
pub async fn sftp_copy(
    manager: State<'_, SftpManager>,
    source_session_id: String,
    source_path: String,
    dest_session_id: String,
    dest_path: String,
    on_progress: Channel<TransferProgress>,
) -> Result<TransferStartResponse> {
    sftp::sftp_copy(
        &manager,
        &source_session_id,
        &source_path,
        &dest_session_id,
        &dest_path,
        on_progress,
    )
    .await
}

#[tauri::command]
pub async fn sftp_cancel(manager: State<'_, SftpManager>, transfer_id: String) -> Result<()> {
    manager.cancel_transfer(&transfer_id)
}

#[tauri::command]
pub async fn sftp_forget_transfers(
    manager: State<'_, SftpManager>,
    transfer_ids: Vec<String>,
) -> Result<()> {
    manager.forget_transfers(&transfer_ids)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalAttachUploadResponse {
    pub remote_path: String,
}

/// Upload a local file to a private staging directory on an SSH host so the
/// terminal UI can insert the returned remote path at the prompt.
///
/// Reuses an SFTP session the user already has open for the host — a second
/// authenticated connection per attachment costs a full handshake and can put
/// an interactive or 2FA prompt in the middle of attaching a file. Only a
/// session this command opened itself is closed afterwards.
#[tauri::command]
pub async fn terminal_attach_upload(
    state: State<'_, AppState>,
    keystore_state: State<'_, KeystoreState>,
    manager: State<'_, SftpManager>,
    host_id: String,
    local_path: String,
    file_name: Option<String>,
) -> Result<TerminalAttachUploadResponse> {
    ssh::validate_host_id(&host_id)?;
    // Reading the home directory doubles as the liveness check: a session that
    // has since died falls through to opening a dedicated one.
    let reusable = match manager.session_for_host(&host_id) {
        Some(session_id) => match manager.home_directory(&session_id).await {
            Ok(home) => Some((session_id, home)),
            Err(error) => {
                tracing::debug!(%error, "reusable SFTP session was unusable; opening a new one");
                None
            }
        },
        None => None,
    };
    let (session_id, home, opened_here) = match reusable {
        Some((session_id, home)) => (session_id, home, false),
        None => {
            let session = manager
                .connect(&state.pool, &keystore_state, &host_id)
                .await?;
            (session.sftp_session_id, session.initial_path, true)
        }
    };
    let upload_result = sftp::upload_attachment(
        &manager,
        &session_id,
        &home,
        &local_path,
        file_name.as_deref(),
    )
    .await;
    // Never close a session the user opened; only the one this command made.
    if opened_here {
        if let Err(error) = manager.disconnect(&session_id).await {
            tracing::warn!(%error, "failed to close SFTP session after attachment upload");
        }
    }
    upload_result.map(|remote_path| TerminalAttachUploadResponse { remote_path })
}

#[tauri::command]
pub async fn sftp_retry(
    manager: State<'_, SftpManager>,
    transfer_id: String,
    on_progress: Channel<TransferProgress>,
) -> Result<TransferStartResponse> {
    sftp::sftp_retry(&manager, &transfer_id, on_progress).await
}

/// Resolve the directory mobile downloads land in, creating it if needed.
///
/// iOS and Android have no folder picker (`tauri-plugin-dialog` returns
/// `FolderPickerNotImplemented` on both), so a folder download cannot ask the
/// user where to put it. It goes to the app's own Documents directory instead,
/// which `UIFileSharingEnabled` exposes in Files.app.
#[cfg(any(target_os = "android", target_os = "ios"))]
#[tauri::command]
pub async fn sftp_mobile_download_dir(app: tauri::AppHandle) -> Result<String> {
    use tauri::Manager;

    let dir = app
        .path()
        .document_dir()
        .map_err(|error| LumaError::InvalidInput(format!("no document directory: {error}")))?;
    tokio::fs::create_dir_all(&dir).await?;
    dir.to_str()
        .map(str::to_owned)
        .ok_or_else(|| LumaError::InvalidInput("document directory path is not valid UTF-8".into()))
}

/// Discard the empty placeholder an iOS save dialog leaves in Documents.
///
/// `saveFileDialog` cannot ask iOS for a destination path directly, so it
/// creates an empty file in the app's Documents directory and exports *that*,
/// returning the location the user picked. The placeholder is never cleaned up,
/// and `UIFileSharingEnabled` makes the strays visible in Files.app.
///
/// Only ever removes a zero-byte regular file directly inside Documents, and
/// never the path the save dialog returned: a finished download is not empty,
/// so a real file cannot be destroyed by a name collision.
#[cfg(any(target_os = "android", target_os = "ios"))]
#[tauri::command]
pub async fn sftp_discard_save_placeholder(
    app: tauri::AppHandle,
    file_name: String,
    saved_path: String,
) -> Result<()> {
    use tauri::Manager;

    // A bare file name only: anything with separators or traversal could point
    // outside Documents.
    if file_name.is_empty()
        || file_name.contains('/')
        || file_name.contains('\\')
        || file_name.contains('\0')
        || file_name == "."
        || file_name == ".."
    {
        return Err(LumaError::InvalidInput(
            "placeholder name must be a bare file name".into(),
        ));
    }

    let documents = app
        .path()
        .document_dir()
        .map_err(|error| LumaError::InvalidInput(format!("no document directory: {error}")))?;
    let placeholder = documents.join(&file_name);

    // The save dialog returns where the user actually put the file. If that is
    // the same path, there is no placeholder to discard -- only the real file.
    if let Some(saved) = crate::platform::picker_path(&saved_path) {
        if saved == placeholder {
            return Ok(());
        }
    }

    let metadata = match tokio::fs::symlink_metadata(&placeholder).await {
        Ok(metadata) => metadata,
        // Nothing there is the normal outcome on platforms that do not stage a
        // placeholder at all.
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(error.into()),
    };
    if !metadata.is_file() || metadata.len() != 0 {
        return Ok(());
    }
    tokio::fs::remove_file(&placeholder).await?;
    Ok(())
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub use remote_edit::*;

/// Remote file editing. The frontend names an editor only by the id
/// `remote_edit_editors` returned; the executable and its arguments never come
/// from it.
#[cfg(not(any(target_os = "android", target_os = "ios")))]
mod remote_edit {
    use serde::Serialize;
    use tauri::State;

    use crate::errors::{LumaError, Result};
    use crate::sftp::editors::{self, DetectedEditor, EditorInfo};
    use crate::sftp::{ConflictReview, RemoteEditInfo, RemoteEditManager, Resolution, SftpManager};
    use crate::storage::settings;
    use crate::AppState;

    const EDITOR_SETTING_KEY: &str = "sftp.editor";

    #[derive(Debug, Clone, Serialize)]
    #[serde(rename_all = "camelCase")]
    pub struct RemoteEditorsResponse {
        pub editors: Vec<EditorInfo>,
        /// The remembered editor, only while it is still installed.
        pub preferred_id: Option<String>,
    }

    fn editor(editor_id: &str) -> Result<DetectedEditor> {
        editors::find(editor_id)
            .ok_or_else(|| LumaError::InvalidInput("that editor is not installed".into()))
    }

    #[tauri::command]
    pub async fn remote_edit_editors(state: State<'_, AppState>) -> Result<RemoteEditorsResponse> {
        let editors = tauri::async_runtime::spawn_blocking(editors::detect)
            .await
            .map_err(|error| {
                LumaError::InvalidInput(format!("editor detection failed: {error}"))
            })?;
        let stored = settings::all(&state.pool).await?;
        let preferred_id = stored
            .get(EDITOR_SETTING_KEY)
            .and_then(serde_json::Value::as_str)
            .filter(|id| editors.iter().any(|editor| editor.id == *id))
            .map(str::to_owned);
        Ok(RemoteEditorsResponse {
            editors: editors.iter().map(DetectedEditor::info).collect(),
            preferred_id,
        })
    }

    #[tauri::command]
    pub async fn remote_edit_open(
        state: State<'_, AppState>,
        manager: State<'_, SftpManager>,
        edits: State<'_, RemoteEditManager>,
        session_id: String,
        path: String,
        editor_id: String,
        remember_editor: bool,
    ) -> Result<RemoteEditInfo> {
        let editor = editor(&editor_id)?;
        let host_id = manager.host_id(&session_id)?;
        let client = manager.client(&session_id)?;
        let info = edits
            .open(&host_id, &client, &path, editor.id, |file| {
                editor.launch(file)
            })
            .await?;
        if remember_editor {
            settings::set(
                &state.pool,
                EDITOR_SETTING_KEY,
                &serde_json::Value::String(editor.id.into()),
            )
            .await?;
        }
        Ok(info)
    }

    #[tauri::command]
    pub async fn remote_edit_list(
        edits: State<'_, RemoteEditManager>,
    ) -> Result<Vec<RemoteEditInfo>> {
        Ok(edits.list().await)
    }

    #[tauri::command]
    pub async fn remote_edit_reopen(
        edits: State<'_, RemoteEditManager>,
        edit_id: String,
        editor_id: String,
    ) -> Result<RemoteEditInfo> {
        let editor = editor(&editor_id)?;
        edits
            .reopen(&edit_id, editor.id, |file| editor.launch(file))
            .await
    }

    #[tauri::command]
    pub async fn remote_edit_review(
        edits: State<'_, RemoteEditManager>,
        edit_id: String,
    ) -> Result<ConflictReview> {
        edits.review(&edit_id).await
    }

    #[tauri::command]
    pub async fn remote_edit_resolve(
        edits: State<'_, RemoteEditManager>,
        edit_id: String,
        resolution: Resolution,
    ) -> Result<()> {
        edits.resolve(&edit_id, resolution).await
    }

    #[tauri::command]
    pub async fn remote_edit_upload(
        edits: State<'_, RemoteEditManager>,
        edit_id: String,
    ) -> Result<()> {
        edits.upload(&edit_id).await
    }

    #[tauri::command]
    pub async fn remote_edit_close(
        edits: State<'_, RemoteEditManager>,
        edit_id: String,
        discard: bool,
    ) -> Result<()> {
        edits.close(&edit_id, discard).await
    }

    /// Show the working copy, or the backup "use remote" made, in the system
    /// file manager. Selects the file without opening it.
    #[tauri::command]
    pub async fn remote_edit_reveal(
        edits: State<'_, RemoteEditManager>,
        edit_id: String,
        backup: bool,
    ) -> Result<()> {
        let path = edits.local_path(&edit_id, backup).await?;
        tauri_plugin_opener::reveal_item_in_dir(path)
            .map_err(|error| LumaError::InvalidInput(format!("couldn't show the file: {error}")))
    }
}
