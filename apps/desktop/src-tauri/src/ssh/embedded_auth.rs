use std::collections::VecDeque;
use std::future::Future;
use std::sync::Arc;
use std::time::Duration;

use russh::client::{AuthResult, Handle, KeyboardInteractiveAuthResponse, Prompt};
use russh::keys::{load_secret_key, PrivateKey, PrivateKeyWithHashAlg};
use russh::{MethodKind, MethodSet};
use tokio::sync::mpsc;
use zeroize::Zeroizing;

use super::embedded::{Client, Control, EmbeddedSshTimeouts, PingFailure, SharedSessionCallback};
use super::{SshConnectionConfig, SshControl, SshEvent};
use crate::errors::{LumaError, Result};

const PROMPT_TIMEOUT: Duration = Duration::from_secs(180);
const MAX_PROMPT_ATTEMPTS: usize = 3;
const MAX_KEYBOARD_INTERACTIVE_ROUNDS: usize = 16;
const MAX_AUTH_METHOD_ATTEMPTS: usize = 12;

#[derive(Debug)]
pub(super) enum AuthAbort {
    Disconnect,
    Error(LumaError),
}

pub(super) struct AuthDriver {
    control_rx: mpsc::UnboundedReceiver<Control>,
    answers: VecDeque<Zeroizing<String>>,
    partial_answer: Zeroizing<String>,
    swallow_lf: bool,
    dimensions: (u16, u16),
}

impl AuthDriver {
    pub(super) fn new(control_rx: mpsc::UnboundedReceiver<Control>, cols: u16, rows: u16) -> Self {
        Self {
            control_rx,
            answers: VecDeque::new(),
            partial_answer: Zeroizing::new(String::new()),
            swallow_lf: false,
            dimensions: (cols, rows),
        }
    }

    pub(super) fn into_parts(self) -> (mpsc::UnboundedReceiver<Control>, (u16, u16)) {
        (self.control_rx, self.dimensions)
    }

    async fn operation<T, F>(
        &mut self,
        timeout: Duration,
        timeout_message: &'static str,
        operation: F,
    ) -> std::result::Result<T, AuthAbort>
    where
        F: Future<Output = std::result::Result<T, russh::Error>>,
    {
        tokio::pin!(operation);
        let timeout = tokio::time::sleep(timeout);
        tokio::pin!(timeout);
        loop {
            tokio::select! {
                result = &mut operation => return result.map_err(|error| AuthAbort::Error(super::embedded::connect_error(error))),
                _ = &mut timeout => {
                    return Err(AuthAbort::Error(LumaError::SshConnection {
                        category: "timeout",
                        message: timeout_message.into(),
                    }));
                }
                control = self.control_rx.recv() => self.handle_control(control)?,
            }
        }
    }

    async fn answer(&mut self) -> std::result::Result<Zeroizing<String>, AuthAbort> {
        if let Some(answer) = self.answers.pop_front() {
            return Ok(answer);
        }
        tokio::time::timeout(PROMPT_TIMEOUT, async {
            loop {
                let control = self.control_rx.recv().await;
                self.handle_control(control)?;
                if let Some(answer) = self.answers.pop_front() {
                    return Ok(answer);
                }
            }
        })
        .await
        .map_err(|_| {
            AuthAbort::Error(LumaError::SshConnection {
                category: "auth-failed",
                message: "SSH authentication timed out waiting for a credential".into(),
            })
        })?
    }

    fn handle_control(&mut self, control: Option<Control>) -> std::result::Result<(), AuthAbort> {
        match control {
            Some(Control::Write(data)) => {
                self.push_input(&String::from_utf8_lossy(&data));
                Ok(())
            }
            Some(Control::Resize(cols, rows)) => {
                self.dimensions = (cols, rows);
                Ok(())
            }
            Some(Control::Ping(reply)) => {
                let _ = reply.send(Err(PingFailure::Authenticating));
                Ok(())
            }
            Some(Control::EnableAgentForwarding(reply)) => {
                let _ = reply.send(Err(
                    "wait for SSH authentication to finish before enabling agent forwarding".into(),
                ));
                Ok(())
            }
            // Still running the first command's connection, so not idle.
            Some(Control::Exec(_, accepted)) => {
                let _ = accepted.send(false);
                Ok(())
            }
            Some(Control::Disconnect) | None => Err(AuthAbort::Disconnect),
        }
    }

    fn push_input(&mut self, input: &str) {
        for character in input.chars() {
            match character {
                '\r' => {
                    self.answers
                        .push_back(Zeroizing::new(std::mem::take(&mut *self.partial_answer)));
                    self.swallow_lf = true;
                }
                '\n' if self.swallow_lf => self.swallow_lf = false,
                '\n' => {
                    self.answers
                        .push_back(Zeroizing::new(std::mem::take(&mut *self.partial_answer)));
                }
                _ => {
                    self.swallow_lf = false;
                    self.partial_answer.push(character);
                }
            }
        }
    }
}

fn emit(sink: &SharedSessionCallback, bytes: &[u8]) {
    (sink.lock().unwrap())(SshEvent::Data(bytes));
}

fn emit_text(sink: &SharedSessionCallback, text: &str) {
    emit(sink, text.as_bytes());
}

fn emit_control(sink: &SharedSessionCallback, control: SshControl) {
    (sink.lock().unwrap())(SshEvent::Control(control));
}

/* The overlay is asked for the credential out of band, while the prompt the
 * user would see on a terminal still goes to the terminal. Nothing a remote
 * host prints can raise this dialog: the request does not travel in the byte
 * stream at all. */
async fn prompt(
    driver: &mut AuthDriver,
    sink: &SharedSessionCallback,
    label: &str,
    secret: bool,
    target: &str,
    text: &str,
) -> std::result::Result<Zeroizing<String>, AuthAbort> {
    emit_control(
        sink,
        SshControl::Prompt {
            label: label.to_string(),
            secret,
            target: target.to_string(),
        },
    );
    // Own line: a retry after a wrong password would otherwise print the second
    // prompt against the tail of the first.
    emit_text(sink, &format!("\r\n{text}"));
    driver.answer().await
}

fn method_available(methods: &MethodSet, method: MethodKind) -> bool {
    methods.contains(&method)
}

/// Whether a keyboard-interactive round is the account password under another
/// name, as PAM servers that disable the `password` method ask for it. One-time
/// codes are hidden prompts too, and some call themselves passwords, so a saved
/// password must not be spent on those.
fn is_account_password_prompt(prompts: &[Prompt]) -> bool {
    let [prompt] = prompts else {
        return false;
    };
    let text = prompt.prompt.to_lowercase();
    !prompt.echo
        && text.contains("passwor")
        && !["one-time", "one time", "otp"]
            .iter()
            .any(|marker| text.contains(marker))
}

fn auth_failure(result: AuthResult) -> Option<MethodSet> {
    match result {
        AuthResult::Success => None,
        AuthResult::Failure {
            remaining_methods, ..
        } => Some(remaining_methods),
    }
}

fn key_passphrase_error() -> LumaError {
    LumaError::SshConnection {
        category: "key-passphrase-invalid",
        message: "The configured passphrase could not decrypt the private key".into(),
    }
}

fn authentication_type(config: &SshConnectionConfig) -> &str {
    &config.authentication_type
}

fn prompt_target(config: &SshConnectionConfig) -> String {
    match config.username.as_deref() {
        Some(username) => format!("{username}@{}", config.hostname),
        None => config.hostname.clone(),
    }
}

fn load_saved_key(config: &SshConnectionConfig) -> Result<PrivateKey> {
    let identity_file = config
        .identity_file
        .as_deref()
        .ok_or_else(|| LumaError::KeyUnavailable("host has no private key file".into()))?;
    let passphrase = config.key_passphrase.as_deref().map(|value| value.as_str());
    load_secret_key(identity_file, passphrase)
        .map_err(|error| LumaError::KeyUnavailable(format!("could not load private key: {error}")))
}

async fn load_key_with_prompts(
    config: &SshConnectionConfig,
    driver: &mut AuthDriver,
    sink: &SharedSessionCallback,
) -> std::result::Result<PrivateKey, AuthAbort> {
    let identity_file = config.identity_file.as_deref().ok_or_else(|| {
        AuthAbort::Error(LumaError::KeyUnavailable(
            "host has no private key file".into(),
        ))
    })?;
    if let Ok(key) = load_secret_key(
        identity_file,
        config.key_passphrase.as_deref().map(|value| value.as_str()),
    ) {
        return Ok(key);
    }

    let prompt_text = format!("Enter passphrase for key '{identity_file}':");
    let target = prompt_target(config);
    for _ in 0..MAX_PROMPT_ATTEMPTS {
        let passphrase =
            prompt(driver, sink, "Key passphrase", true, &target, &prompt_text).await?;
        if let Ok(key) = load_secret_key(identity_file, Some(passphrase.as_str())) {
            return Ok(key);
        }
    }
    Err(AuthAbort::Error(key_passphrase_error()))
}

async fn authenticate_key(
    handle: &mut Handle<Client>,
    username: &str,
    key: PrivateKey,
    driver: &mut AuthDriver,
    timeouts: EmbeddedSshTimeouts,
) -> std::result::Result<AuthResult, AuthAbort> {
    let hash = driver
        .operation(
            timeouts.signature_negotiation,
            "SSH signature negotiation timed out",
            handle.best_supported_rsa_hash(),
        )
        .await?
        .flatten();
    driver
        .operation(
            timeouts.authentication,
            "SSH key authentication timed out",
            handle
                .authenticate_publickey(username, PrivateKeyWithHashAlg::new(Arc::new(key), hash)),
        )
        .await
}

/// Whether the agent holds `key`, compared on key material alone.
///
/// `PublicKey`'s `PartialEq` also compares the OpenSSH comment. Agents report
/// identities with their comment attached while Luma strips it before storing
/// the reference, so comparing whole keys would reject every commented agent
/// key — which is nearly all of them.
pub(super) fn agent_holds_key(
    identities: &[russh::keys::agent::AgentIdentity],
    key: &russh::keys::PublicKey,
) -> bool {
    identities
        .iter()
        .any(|identity| identity.public_key().key_data() == key.key_data())
}

async fn authenticate_agent_key(
    handle: &mut Handle<Client>,
    username: &str,
    key: &russh::keys::PublicKey,
    driver: &mut AuthDriver,
    sink: &SharedSessionCallback,
    timeouts: EmbeddedSshTimeouts,
) -> std::result::Result<AuthResult, AuthAbort> {
    let mut agent = super::agent::connect_client()
        .await
        .map_err(AuthAbort::Error)?;
    let identities = agent.request_identities().await.map_err(|error| {
        AuthAbort::Error(LumaError::KeyUnavailable(format!(
            "could not read SSH-agent identities: {error}"
        )))
    })?;
    if !agent_holds_key(&identities, key) {
        return Err(AuthAbort::Error(LumaError::KeyUnavailable(
            "the selected SSH-agent key is not available on this device".into(),
        )));
    }
    let hash = driver
        .operation(
            timeouts.signature_negotiation,
            "SSH signature negotiation timed out",
            handle.best_supported_rsa_hash(),
        )
        .await?
        .flatten();
    emit_text(
        sink,
        "\r\nConfirm the SSH signature with your security key or agent provider if prompted.\r\n",
    );

    // Hardware-backed providers may wait for a touch or biometric confirmation,
    // so use the credential prompt budget rather than the normal 15s auth budget.
    let operation = handle.authenticate_publickey_with(username, key.clone(), hash, &mut agent);
    tokio::pin!(operation);
    let timeout = tokio::time::sleep(PROMPT_TIMEOUT);
    tokio::pin!(timeout);
    loop {
        tokio::select! {
            result = &mut operation => {
                return result.map_err(|error| AuthAbort::Error(LumaError::SshConnection {
                    category: "auth-failed",
                    message: format!("SSH-agent signing failed: {error}"),
                }));
            }
            _ = &mut timeout => {
                return Err(AuthAbort::Error(LumaError::SshConnection {
                    category: "timeout",
                    message: "SSH-agent authentication timed out waiting for confirmation".into(),
                }));
            }
            control = driver.control_rx.recv() => driver.handle_control(control)?,
        }
    }
}

struct AuthenticationBudget {
    timeouts: EmbeddedSshTimeouts,
    method_attempts: usize,
}

async fn authenticate_password_with_prompts(
    handle: &mut Handle<Client>,
    config: &SshConnectionConfig,
    fallback: bool,
    remaining_methods: &mut MethodSet,
    driver: &mut AuthDriver,
    sink: &SharedSessionCallback,
    budget: &mut AuthenticationBudget,
) -> std::result::Result<bool, AuthAbort> {
    let username = config.username.as_deref().ok_or_else(|| {
        AuthAbort::Error(LumaError::InvalidInput("SSH username is required".into()))
    })?;
    let saved_password = if fallback {
        config.fallback_password.as_deref()
    } else {
        config.password.as_deref()
    };
    let mut saved_password = saved_password.map(|value| Zeroizing::new(value.to_string()));
    for prompt_attempt in 0..=MAX_PROMPT_ATTEMPTS {
        if budget.method_attempts >= MAX_AUTH_METHOD_ATTEMPTS
            || !method_available(remaining_methods, MethodKind::Password)
        {
            return Ok(false);
        }
        let password = if prompt_attempt == 0 {
            let Some(password) = saved_password.take() else {
                continue;
            };
            password
        } else {
            let target = prompt_target(config);
            let text = format!("{target}'s password:");
            prompt(driver, sink, "Password", true, &target, &text).await?
        };
        budget.method_attempts += 1;
        let result = driver
            .operation(
                budget.timeouts.authentication,
                "SSH password authentication timed out",
                handle.authenticate_password(username, password.as_str()),
            )
            .await?;
        match auth_failure(result) {
            None => return Ok(true),
            Some(methods) => *remaining_methods = methods,
        }
    }
    Ok(false)
}

async fn authenticate_keyboard_interactive(
    handle: &mut Handle<Client>,
    username: &str,
    target: &str,
    mut saved_password: Option<&str>,
    driver: &mut AuthDriver,
    sink: &SharedSessionCallback,
    budget: &mut AuthenticationBudget,
) -> std::result::Result<std::result::Result<(), MethodSet>, AuthAbort> {
    if budget.method_attempts >= MAX_AUTH_METHOD_ATTEMPTS {
        return Ok(Err(MethodSet::empty()));
    }
    budget.method_attempts += 1;
    let timeouts = budget.timeouts;
    let mut response = driver
        .operation(
            timeouts.authentication,
            "SSH keyboard-interactive authentication timed out",
            handle.authenticate_keyboard_interactive_start(username, None),
        )
        .await?;
    for _ in 0..MAX_KEYBOARD_INTERACTIVE_ROUNDS {
        match response {
            KeyboardInteractiveAuthResponse::Success => return Ok(Ok(())),
            KeyboardInteractiveAuthResponse::Failure {
                remaining_methods, ..
            } => return Ok(Err(remaining_methods)),
            KeyboardInteractiveAuthResponse::InfoRequest {
                name,
                instructions,
                prompts,
            } => {
                if !name.is_empty() {
                    emit_text(sink, &format!("{name}\r\n"));
                }
                if !instructions.is_empty() {
                    emit_text(sink, &format!("{instructions}\r\n"));
                }
                let mut answers = Vec::with_capacity(prompts.len());
                let saved_answer = if is_account_password_prompt(&prompts) {
                    saved_password.take()
                } else {
                    None
                };
                if let Some(password) = saved_answer {
                    response = driver
                        .operation(
                            timeouts.authentication,
                            "SSH keyboard-interactive authentication timed out",
                            handle.authenticate_keyboard_interactive_respond(vec![
                                password.to_string()
                            ]),
                        )
                        .await?;
                    continue;
                }
                for server_prompt in prompts {
                    let answer = prompt(
                        driver,
                        sink,
                        &server_prompt.prompt,
                        !server_prompt.echo,
                        target,
                        &server_prompt.prompt,
                    )
                    .await?;
                    answers.push(answer.as_str().to_string());
                }
                response = driver
                    .operation(
                        timeouts.authentication,
                        "SSH keyboard-interactive authentication timed out",
                        handle.authenticate_keyboard_interactive_respond(answers),
                    )
                    .await?;
            }
        }
    }
    Err(AuthAbort::Error(LumaError::SshConnection {
        category: "auth-failed",
        message: "SSH keyboard-interactive authentication exceeded the allowed prompt rounds"
            .into(),
    }))
}

pub(super) async fn authenticate_with_prompts(
    handle: &mut Handle<Client>,
    config: &SshConnectionConfig,
    driver: &mut AuthDriver,
    sink: &SharedSessionCallback,
    timeouts: EmbeddedSshTimeouts,
) -> std::result::Result<(), AuthAbort> {
    let username = config.username.as_deref().ok_or_else(|| {
        AuthAbort::Error(LumaError::InvalidInput("SSH username is required".into()))
    })?;
    let none = driver
        .operation(
            timeouts.authentication,
            "SSH authentication negotiation timed out",
            handle.authenticate_none(username),
        )
        .await?;
    let mut remaining_methods = match auth_failure(none) {
        None => return Ok(()),
        Some(methods) => methods,
    };
    let mut budget = AuthenticationBudget {
        timeouts,
        method_attempts: 0,
    };

    let authentication_type = authentication_type(config);
    let target = prompt_target(config);
    if authentication_type == "key" && method_available(&remaining_methods, MethodKind::PublicKey) {
        budget.method_attempts += 1;
        let uses_agent = config.agent_public_key.is_some();
        let result = if let Some(key) = config.agent_public_key.as_ref() {
            authenticate_agent_key(handle, username, key, driver, sink, budget.timeouts).await?
        } else {
            let key = load_key_with_prompts(config, driver, sink).await?;
            authenticate_key(handle, username, key, driver, budget.timeouts).await?
        };
        match auth_failure(result) {
            None => return Ok(()),
            Some(methods) => {
                // The server rejected the key. Luma still tries the remaining
                // methods (as OpenSSH does), but the downgrade must never be
                // silent: a user who expects a hardware-backed key to be in use
                // needs to know it was not accepted before typing a password.
                emit_text(
                    sink,
                    if uses_agent {
                        "\r\nThe server rejected your SSH-agent key. Falling back to the remaining authentication methods.\r\n"
                    } else {
                        "\r\nThe server rejected your SSH key. Falling back to the remaining authentication methods.\r\n"
                    },
                );
                remaining_methods = methods;
            }
        }
    }

    if authentication_type == "interactive"
        && method_available(&remaining_methods, MethodKind::KeyboardInteractive)
    {
        match authenticate_keyboard_interactive(
            handle,
            username,
            &target,
            None,
            driver,
            sink,
            &mut budget,
        )
        .await?
        {
            Ok(()) => return Ok(()),
            Err(methods) => remaining_methods = methods,
        }
    }

    // A password the server already turned down is not worth a second attempt.
    let unspent_password = if method_available(&remaining_methods, MethodKind::Password) {
        None
    } else if authentication_type == "key" {
        config.fallback_password.as_deref()
    } else {
        config.password.as_deref()
    };
    if authenticate_password_with_prompts(
        handle,
        config,
        authentication_type == "key",
        &mut remaining_methods,
        driver,
        sink,
        &mut budget,
    )
    .await?
    {
        return Ok(());
    }

    if method_available(&remaining_methods, MethodKind::KeyboardInteractive) {
        if let Ok(()) = authenticate_keyboard_interactive(
            handle,
            username,
            &target,
            unspent_password.map(|value| value.as_str()),
            driver,
            sink,
            &mut budget,
        )
        .await?
        {
            return Ok(());
        }
    }

    Err(AuthAbort::Error(LumaError::SshConnection {
        category: "auth-failed",
        message: "SSH authentication failed".into(),
    }))
}

async fn authenticate_saved_password<H>(
    handle: &mut Handle<H>,
    username: &str,
    password: &str,
    methods: &MethodSet,
    timeouts: EmbeddedSshTimeouts,
) -> Result<bool>
where
    H: russh::client::Handler<Error = russh::Error>,
{
    if method_available(methods, MethodKind::Password) {
        let result = tokio::time::timeout(
            timeouts.authentication,
            handle.authenticate_password(username, password),
        )
        .await
        .map_err(|_| LumaError::SshConnection {
            category: "timeout",
            message: "SSH password authentication timed out".into(),
        })?
        .map_err(super::embedded::connect_error)?;
        return Ok(result.success());
    }
    if !method_available(methods, MethodKind::KeyboardInteractive) {
        return Ok(false);
    }

    let timed_out = |_| LumaError::SshConnection {
        category: "timeout",
        message: "SSH keyboard-interactive authentication timed out".into(),
    };
    let mut response = tokio::time::timeout(
        timeouts.authentication,
        handle.authenticate_keyboard_interactive_start(username, None),
    )
    .await
    .map_err(timed_out)?
    .map_err(super::embedded::connect_error)?;
    let mut password = Some(password);
    for _ in 0..MAX_KEYBOARD_INTERACTIVE_ROUNDS {
        let answers = match response {
            KeyboardInteractiveAuthResponse::Success => return Ok(true),
            KeyboardInteractiveAuthResponse::Failure { .. } => return Ok(false),
            // PAM may send rounds that only carry a message.
            KeyboardInteractiveAuthResponse::InfoRequest { prompts, .. } if prompts.is_empty() => {
                Vec::new()
            }
            KeyboardInteractiveAuthResponse::InfoRequest { prompts, .. } => {
                if !is_account_password_prompt(&prompts) {
                    return Ok(false);
                }
                let Some(password) = password.take() else {
                    return Ok(false);
                };
                vec![password.to_string()]
            }
        };
        response = tokio::time::timeout(
            timeouts.authentication,
            handle.authenticate_keyboard_interactive_respond(answers),
        )
        .await
        .map_err(timed_out)?
        .map_err(super::embedded::connect_error)?;
    }
    Ok(false)
}

pub(super) async fn authenticate_without_prompts<H>(
    handle: &mut Handle<H>,
    config: &SshConnectionConfig,
    timeouts: EmbeddedSshTimeouts,
) -> Result<()>
where
    H: russh::client::Handler<Error = russh::Error>,
{
    let username = config
        .username
        .as_deref()
        .ok_or_else(|| LumaError::InvalidInput("SSH username is required".into()))?;
    let none = tokio::time::timeout(timeouts.authentication, handle.authenticate_none(username))
        .await
        .map_err(|_| LumaError::SshConnection {
            category: "timeout",
            message: "SSH authentication negotiation timed out".into(),
        })?
        .map_err(super::embedded::connect_error)?;
    let Some(methods) = auth_failure(none) else {
        return Ok(());
    };
    let authentication_type = authentication_type(config);

    if authentication_type == "key" {
        if let Some(key) = config.agent_public_key.as_ref() {
            let mut agent = super::agent::connect_client().await?;
            let identities = agent.request_identities().await.map_err(|error| {
                LumaError::KeyUnavailable(format!("could not read SSH-agent identities: {error}"))
            })?;
            if !agent_holds_key(&identities, key) {
                return Err(LumaError::KeyUnavailable(
                    "the selected SSH-agent key is not available on this device".into(),
                ));
            }
            let hash = tokio::time::timeout(
                timeouts.signature_negotiation,
                handle.best_supported_rsa_hash(),
            )
            .await
            .map_err(|_| LumaError::SshConnection {
                category: "timeout",
                message: "SSH signature negotiation timed out".into(),
            })?
            .map_err(super::embedded::connect_error)?
            .flatten();
            let result = tokio::time::timeout(
                PROMPT_TIMEOUT,
                handle.authenticate_publickey_with(username, key.clone(), hash, &mut agent),
            )
            .await
            .map_err(|_| LumaError::SshConnection {
                category: "timeout",
                message: "SSH-agent authentication timed out waiting for confirmation".into(),
            })?
            .map_err(|error| LumaError::SshConnection {
                category: "auth-failed",
                message: format!("SSH-agent signing failed: {error}"),
            })?;
            if result.success() {
                return Ok(());
            }
            return Err(LumaError::SshConnection {
                category: "auth-failed",
                message: "SSH-agent authentication failed".into(),
            });
        }
        let key = load_saved_key(config).map_err(|error| {
            if config.key_passphrase.is_some() {
                key_passphrase_error()
            } else {
                error
            }
        })?;
        let hash = tokio::time::timeout(
            timeouts.signature_negotiation,
            handle.best_supported_rsa_hash(),
        )
        .await
        .map_err(|_| LumaError::SshConnection {
            category: "timeout",
            message: "SSH signature negotiation timed out".into(),
        })?
        .map_err(super::embedded::connect_error)?
        .flatten();
        let result = tokio::time::timeout(
            timeouts.authentication,
            handle
                .authenticate_publickey(username, PrivateKeyWithHashAlg::new(Arc::new(key), hash)),
        )
        .await
        .map_err(|_| LumaError::SshConnection {
            category: "timeout",
            message: "SSH key authentication timed out".into(),
        })?
        .map_err(super::embedded::connect_error)?;
        let remaining_methods = match auth_failure(result) {
            None => return Ok(()),
            Some(methods) => methods,
        };
        if let Some(password) = config.fallback_password.as_deref() {
            if authenticate_saved_password(handle, username, password, &remaining_methods, timeouts)
                .await?
            {
                return Ok(());
            }
        }
    } else if let Some(password) = config.password.as_deref() {
        if authenticate_saved_password(handle, username, password, &methods, timeouts).await? {
            return Ok(());
        }
    } else {
        return Err(LumaError::SshConnection {
            category: "credentials-required",
            message: "This connection cannot ask for a password and none is saved for the host"
                .into(),
        });
    }

    Err(LumaError::SshConnection {
        category: "auth-failed",
        message: "SSH authentication failed".into(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use russh::keys::agent::AgentIdentity;
    use tokio::sync::oneshot;

    const TEST_KEY: &str =
        "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIF+tP7Kz5sc4nKp0oxc8/+UP+SYwF+ngP7yqAipixtx7";
    const OTHER_KEY: &str =
        "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAILqVtJTt0VJqmTkQu2OaVQeTRKl/IDZn98/67kgzZZ/w";

    fn test_public_key(line: &str, comment: &str) -> russh::keys::PublicKey {
        let mut key = russh::keys::PublicKey::from_openssh(line).expect("parse key");
        key.set_comment(comment);
        key
    }

    #[test]
    fn saved_password_only_answers_account_password_prompts() {
        let prompt = |text: &str, echo| Prompt {
            prompt: text.into(),
            echo,
        };
        for text in ["Password: ", "(alice@host) Password:", "Passwort: "] {
            assert!(is_account_password_prompt(&[prompt(text, false)]), "{text}");
        }
        for text in [
            "Verification code:",
            "One-time password (OATH) for `alice': ",
            "OTP password:",
        ] {
            assert!(
                !is_account_password_prompt(&[prompt(text, false)]),
                "{text}"
            );
        }
        assert!(!is_account_password_prompt(&[prompt("Password:", true)]));
        assert!(!is_account_password_prompt(&[
            prompt("Password:", false),
            prompt("Verification code:", false),
        ]));
        assert!(!is_account_password_prompt(&[]));
    }

    #[test]
    fn agent_key_lookup_ignores_the_identity_comment() {
        // The agent reports identities with their comment; Luma stores the key
        // with the comment stripped. Matching must still succeed.
        let stored = test_public_key(TEST_KEY, "");
        let identities = vec![AgentIdentity::PublicKey {
            key: test_public_key(TEST_KEY, "user@laptop"),
            comment: "user@laptop".into(),
        }];

        assert!(agent_holds_key(&identities, &stored));
    }

    #[test]
    fn agent_key_lookup_rejects_a_key_the_agent_does_not_hold() {
        let identities = vec![AgentIdentity::PublicKey {
            key: test_public_key(OTHER_KEY, "other@laptop"),
            comment: "other@laptop".into(),
        }];

        assert!(!agent_holds_key(
            &identities,
            &test_public_key(TEST_KEY, "")
        ));
    }

    #[tokio::test]
    async fn auth_driver_assembles_split_writes_and_coalesces_crlf() {
        let (tx, rx) = mpsc::unbounded_channel();
        let mut driver = AuthDriver::new(rx, 80, 24);
        tx.send(Control::Write(b"sec".to_vec())).unwrap();
        tx.send(Control::Write(b"ret\r".to_vec())).unwrap();
        tx.send(Control::Write(b"\nnext\n".to_vec())).unwrap();

        let first = driver.answer().await.unwrap();
        let second = driver.answer().await.unwrap();
        assert_eq!(first.as_str(), "secret");
        assert_eq!(second.as_str(), "next");
        let _: &Zeroizing<String> = &first;
    }

    #[tokio::test]
    async fn auth_driver_tracks_resize_and_reports_authenticating_ping() {
        let (tx, rx) = mpsc::unbounded_channel();
        let mut driver = AuthDriver::new(rx, 80, 24);
        let (reply, response) = oneshot::channel();
        tx.send(Control::Resize(132, 44)).unwrap();
        tx.send(Control::Ping(reply)).unwrap();
        tx.send(Control::Write(b"answer\n".to_vec())).unwrap();

        assert_eq!(driver.answer().await.unwrap().as_str(), "answer");
        assert!(matches!(
            response.await.unwrap(),
            Err(PingFailure::Authenticating)
        ));
        let (_, dimensions) = driver.into_parts();
        assert_eq!(dimensions, (132, 44));
    }
}
