use super::*;
use crate::providers::{ModelDescriptor, ProviderConfig};
use crate::security::UnavailableSecretStore;
use crate::storage::models::NewConversation;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;

#[test]
#[ignore = "requires a Windows desktop event loop"]
fn desktop_send_answers_card_and_streams_reply() {
    let app = tauri::Builder::default()
        .any_thread()
        .build(tauri::generate_context!())
        .unwrap();
    let db = Database::open_in_memory().unwrap();
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let provider = ProviderConfig {
        id: new_id(),
        kind: "custom".into(),
        display_name: "Local test".into(),
        base_url: Some(format!("http://{}/v1", listener.local_addr().unwrap())),
        enabled: true,
        is_default: true,
        status: "configured".into(),
        credential_profile_id: None,
        has_credential: false,
    };
    db.save_provider(&provider, None, || Ok(())).unwrap();
    let model = ModelDescriptor {
        id: new_id(),
        provider_id: provider.id.clone(),
        model_key: "test".into(),
        display_name: "Test".into(),
        context_window: None,
        max_output_tokens: None,
        supports_tools: false,
        supports_vision: false,
        enabled: true,
        favorite: false,
        is_local: true,
        input_price_per_mtok: None,
        output_price_per_mtok: None,
    };
    db.upsert_model(&model).unwrap();
    db.set_setting("agent.includeAgentsMd", "false", "global")
        .unwrap();
    db.set_setting("behavior.autoTitleConversations", "false", "global")
        .unwrap();
    let folder = std::env::temp_dir();
    let ws = db
        .insert_workspace(&folder.to_string_lossy(), "My project", "folder", true)
        .unwrap();
    db.set_setting("agent.team",&json!([{"id":"a","providerId":provider.id,"modelId":model.id,"name":"Ada","enabled":true}]).to_string(),"global").unwrap();
    let conversation = db
        .create_conversation(&NewConversation {
            workspace_id: Some(ws.id),
            title: None,
            model_id: Some(model.id.clone()),
            provider_id: Some(provider.id.clone()),
            mode: None,
            permission_profile: None,
            kind: None,
        })
        .unwrap();
    let (seen, wait) = std::sync::mpsc::channel();
    let live = std::env::var_os("ONEMIND_WEB_TEST").is_some();
    let server = std::thread::spawn(move || {
        for turn in 0..6 {
            let (mut socket, _) = listener.accept().unwrap();
            socket
                .set_read_timeout(Some(Duration::from_secs(5)))
                .unwrap();
            let mut reader = BufReader::new(&socket);
            let mut headers = String::new();
            while !headers.ends_with("\r\n\r\n") {
                assert_ne!(reader.read_line(&mut headers).unwrap(), 0);
            }
            let length = headers
                .to_ascii_lowercase()
                .lines()
                .find_map(|s| s.strip_prefix("content-length: "))
                .unwrap()
                .parse::<usize>()
                .unwrap();
            let mut body = vec![0; length];
            reader.read_exact(&mut body).unwrap();
            let body = String::from_utf8(body).unwrap();
            assert_eq!(body.matches("test prompt").count(), usize::from(turn != 3));
            let payload: Value = serde_json::from_str(&body).unwrap();
            assert!(payload.get("tools").is_none());
            assert_eq!(payload["stream"], true);
            let system = payload["messages"][0]["content"].as_str().unwrap();
            if turn == 3 {
                assert!(system.contains("Reviewer"));
                assert!(body.contains("inspect plan"));
            } else {
                assert!(
                    system.contains("You are OneMind")
                        && system.contains("My project")
                        && system.contains("Ada")
                );
            }
            let packet =
                |delta: Value| format!("data: {}\n\n", json!({"choices":[{"delta":delta}]}));
            let (first, last) = if turn == 0 {
                (
                    packet(
                        json!({"content":r#"<onemind-question>{"question":"Which?","options":["Rust","TS"]}</onemind-question>"#}),
                    ),
                    String::new(),
                )
            } else if turn == 1 {
                assert_eq!(
                    payload["messages"].as_array().unwrap().last().unwrap()["content"],
                    "Rust"
                );
                (
                    packet(
                        json!({"content":r#"<onemind-question>{"question":"Platform?","options":[]}</onemind-question>"#}),
                    ),
                    String::new(),
                )
            } else if turn == 2 {
                assert_eq!(
                    payload["messages"].as_array().unwrap().last().unwrap()["content"],
                    "Windows"
                );
                (
                    packet(
                        json!({"content":r#"<onemind-team>[{"agent":1,"role":"Reviewer","task":"inspect plan"}]</onemind-team>"#}),
                    ),
                    String::new(),
                )
            } else if turn == 3 {
                (packet(json!({"content":"review complete"})), String::new())
            } else if turn == 4 {
                assert!(body.contains("review complete") && system.contains("onemind-web"));
                (
                    packet(json!({"content":"<onemind-w"}))
                        + &packet(
                            json!({"content":r#"eb>{"action":"news","query":"dünya haberleri"}</onemind-web>"#}),
                        ),
                    String::new(),
                )
            } else {
                if live {
                    assert!(body.contains("sources") && body.contains("published"));
                } else {
                    assert!(body.contains("permission declined"));
                }
                (
                    packet(json!({"reasoning_content":"summary"}))
                        + &packet(json!({"content":"test "})),
                    packet(json!({"content":"reply"})),
                )
            };
            let last = last + "data: [DONE]";
            write!(socket, "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{first}", first.len()+last.len()).unwrap();
            socket.flush().unwrap();
            if turn == 5 {
                wait.recv_timeout(Duration::from_secs(5)).unwrap();
            }
            socket.write_all(last.as_bytes()).unwrap();
        }
    });
    let engine = LocalAgentEngine::new(
        db.clone(),
        Arc::new(UnavailableSecretStore),
        std::env::temp_dir(),
    );
    assert!(tokio::runtime::Handle::try_current().is_err());
    let id = engine
        .start(
            app.handle().clone(),
            AgentRequest {
                conversation_id: conversation.id.clone(),
                workspace_id: None,
                prompt: "test prompt".into(),
                mode: AgentMode::Agent,
                model_id: Some(model.id),
                provider_id: Some(provider.id),
                permission_profile: None,
            },
        )
        .unwrap();
    let start = Instant::now();
    let mut answered = std::collections::HashSet::new();
    let mut streamed = false;
    let mut approved = false;
    while matches!(
        db.get_run(&id).unwrap().status.as_str(),
        "running" | "waiting"
    ) {
        for event in db.list_agent_events(&id).unwrap() {
            match event.payload {
                AgentEventKind::ApprovalRequested { approval } if !approved => {
                    assert_eq!(approval.arguments["query"], "dünya haberleri");
                    engine
                        .resolve_approval(
                            &approval.id,
                            ApprovalResolution {
                                allow: live,
                                scope: "once".into(),
                                modified_arguments: None,
                            },
                        )
                        .unwrap();
                    approved = true;
                }
                AgentEventKind::QuestionRequested { question_id, .. }
                    if answered.insert(question_id.clone()) =>
                {
                    let answer = if answered.len() == 1 {
                        "Rust"
                    } else {
                        "Windows"
                    };
                    engine.answer_question(&question_id, answer.into()).unwrap();
                }
                AgentEventKind::TextDelta { text, .. } if text == "test " && !streamed => {
                    seen.send(()).unwrap();
                    streamed = true;
                }
                _ => {}
            }
        }
        assert!(start.elapsed() < Duration::from_secs(40));
        std::thread::sleep(Duration::from_millis(20));
    }
    assert_eq!(db.get_run(&id).unwrap().status, "completed");
    server.join().unwrap();
    assert_eq!(
        db.get_conversation(&conversation.id).unwrap().title,
        "New chat"
    );
    let messages = engine.conversation_messages(&conversation.id).unwrap();
    assert!(answered.len() == 2 && streamed && approved);
    let ids = db
        .list_messages(&conversation.id)
        .unwrap()
        .into_iter()
        .map(|m| m.id)
        .collect::<Vec<_>>();
    assert_eq!(
        db.list_message_parts(&ids)
            .unwrap()
            .iter()
            .any(|p| p.part_type == "web_sources"),
        live
    );
    assert!(db
        .list_agent_events(&id)
        .unwrap()
        .iter()
        .any(|e| matches!(&e.payload, AgentEventKind::ReasoningDelta{text,..} if text=="summary")));
    assert_eq!(messages.len(), 6);
    assert_eq!(messages[4].content, "Windows");
    assert_eq!(messages[1].content, "Which?");
    assert_eq!(messages[2].content, "Rust");
    assert_eq!(messages[0].role, "user");
    assert_eq!(messages[0].content, "test prompt");
    assert_eq!(messages.last().unwrap().content, "test reply");
}

fn read_mock_request(reader: &mut BufReader<&std::net::TcpStream>) -> (String, Value) {
    let mut headers = String::new();
    while !headers.ends_with("\r\n\r\n") {
        assert_ne!(reader.read_line(&mut headers).unwrap(), 0);
    }
    let length = headers
        .to_ascii_lowercase()
        .lines()
        .find_map(|line| line.strip_prefix("content-length: "))
        .unwrap()
        .trim()
        .parse::<usize>()
        .unwrap();
    let mut body = vec![0; length];
    reader.read_exact(&mut body).unwrap();
    let body = String::from_utf8(body).unwrap();
    let value = serde_json::from_str(&body).unwrap();
    (body, value)
}

fn write_sse_reply(socket: &mut std::net::TcpStream, deltas: &[Value]) {
    let mut body = String::new();
    for delta in deltas {
        body.push_str(&format!(
            "data: {}\n\n",
            json!({"choices": [{"delta": delta}]})
        ));
    }
    body.push_str("data: [DONE]");
    write!(
        socket,
        "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}",
        body.len(),
        body
    )
    .unwrap();
    socket.flush().unwrap();
}

fn write_json_reply(socket: &mut std::net::TcpStream, status: &str, body: &str) {
    write!(
        socket,
        "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nRetry-After: 0\r\nConnection: close\r\n\r\n{}",
        body.len(),
        body
    )
    .unwrap();
    socket.flush().unwrap();
}

fn mock_model(provider_id: &str, model_key: &str) -> ModelDescriptor {
    ModelDescriptor {
        id: new_id(),
        provider_id: provider_id.into(),
        model_key: model_key.into(),
        display_name: model_key.into(),
        context_window: None,
        max_output_tokens: None,
        supports_tools: false,
        supports_vision: false,
        enabled: true,
        favorite: false,
        is_local: true,
        input_price_per_mtok: None,
        output_price_per_mtok: None,
    }
}

fn mock_provider(base_url: String) -> ProviderConfig {
    ProviderConfig {
        id: new_id(),
        kind: "custom".into(),
        display_name: "Local test".into(),
        base_url: Some(format!("{base_url}/v1")),
        enabled: true,
        is_default: true,
        status: "configured".into(),
        credential_profile_id: None,
        has_credential: false,
    }
}

#[test]
#[ignore = "requires a Windows desktop event loop"]
fn desktop_run_failure_surfaces_error_in_run_message_and_events() {
    let app = tauri::Builder::default()
        .any_thread()
        .build(tauri::generate_context!())
        .unwrap();
    let db = Database::open_in_memory().unwrap();
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let provider = mock_provider(format!("http://{}", listener.local_addr().unwrap()));
    db.save_provider(&provider, None, || Ok(())).unwrap();
    let model = mock_model(&provider.id, "test-model");
    db.upsert_model(&model).unwrap();
    db.set_setting("agent.includeAgentsMd", "false", "global")
        .unwrap();
    db.set_setting("behavior.autoTitleConversations", "false", "global")
        .unwrap();
    let conversation = db
        .create_conversation(&NewConversation {
            workspace_id: None,
            title: None,
            model_id: Some(model.id.clone()),
            provider_id: Some(provider.id.clone()),
            mode: None,
            permission_profile: None,
            kind: None,
        })
        .unwrap();
    let server = std::thread::spawn(move || {
        let mut requests = 0;
        for _ in 0..3 {
            let (mut socket, _) = listener.accept().unwrap();
            socket
                .set_read_timeout(Some(Duration::from_secs(5)))
                .unwrap();
            let mut reader = BufReader::new(&socket);
            let (_, payload) = read_mock_request(&mut reader);
            assert_eq!(payload["model"], "test-model");
            requests += 1;
            write_json_reply(
                &mut socket,
                "429 Too Many Requests",
                r#"{"error":{"message":"quota exhausted for test-model"}}"#,
            );
        }
        requests
    });
    let engine = LocalAgentEngine::new(
        db.clone(),
        Arc::new(UnavailableSecretStore),
        std::env::temp_dir(),
    );
    let id = engine
        .start(
            app.handle().clone(),
            AgentRequest {
                conversation_id: conversation.id.clone(),
                workspace_id: None,
                prompt: "Merhaba!".into(),
                mode: AgentMode::Agent,
                model_id: Some(model.id),
                provider_id: Some(provider.id),
                permission_profile: None,
            },
        )
        .unwrap();
    let started = Instant::now();
    while matches!(db.get_run(&id).unwrap().status.as_str(), "running" | "waiting") {
        assert!(started.elapsed() < Duration::from_secs(10));
        std::thread::sleep(Duration::from_millis(20));
    }
    assert_eq!(
        server.join().unwrap(),
        3,
        "provider rate limit should be retried at most three times"
    );
    let run = db.get_run(&id).unwrap();
    assert_eq!(run.status, "failed");
    assert_eq!(run.state, "failed");
    let error = run.error_message.expect("failed run records its error");
    assert!(error.contains("quota exhausted for test-model"), "{error}");
    let messages = db.list_messages(&conversation.id).unwrap();
    let assistant = messages
        .iter()
        .find(|message| message.role == "assistant")
        .expect("assistant failure message");
    assert_eq!(assistant.status, "error");
    assert!(assistant
        .error_message
        .as_deref()
        .unwrap_or_default()
        .contains("quota exhausted for test-model"));
    let events = db.list_agent_events(&id).unwrap();
    assert!(events.iter().any(|event| matches!(
        &event.payload,
        AgentEventKind::MessageUpdated { message_id, status, error_message: Some(text) }
            if *message_id == assistant.id && status == "error" && text.contains("quota exhausted for test-model")
    )));
    assert!(events.iter().any(|event| matches!(
        &event.payload,
        AgentEventKind::StateChanged { status, error_message: Some(text) }
            if status == "failed" && text.contains("quota exhausted for test-model")
    )));
    let chat = engine.conversation_messages(&conversation.id).unwrap();
    assert_eq!(chat.len(), 1, "no assistant reply should be fabricated on failure");
    assert_eq!(chat[0].content, "Merhaba!");
}

#[test]
#[ignore = "requires a Windows desktop event loop"]
fn desktop_team_worker_failure_is_reported_and_lead_still_answers() {
    let app = tauri::Builder::default()
        .any_thread()
        .build(tauri::generate_context!())
        .unwrap();
    let db = Database::open_in_memory().unwrap();
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let provider = mock_provider(format!("http://{}", listener.local_addr().unwrap()));
    db.save_provider(&provider, None, || Ok(())).unwrap();
    let lead = mock_model(&provider.id, "lead-model");
    let worker = mock_model(&provider.id, "worker-model");
    db.upsert_model(&lead).unwrap();
    db.upsert_model(&worker).unwrap();
    db.set_setting("agent.includeAgentsMd", "false", "global")
        .unwrap();
    db.set_setting("behavior.autoTitleConversations", "false", "global")
        .unwrap();
    db.set_setting(
        "agent.team",
        &json!([{"id":"worker-1","providerId":provider.id,"modelId":worker.id,"orchestratorModelId":lead.id,"name":"Ada","enabled":true}]).to_string(),
        "global",
    )
    .unwrap();
    db.set_setting("agent.maxParallelAgents", "2", "global")
        .unwrap();
    let conversation = db
        .create_conversation(&NewConversation {
            workspace_id: None,
            title: None,
            model_id: Some(lead.id.clone()),
            provider_id: Some(provider.id.clone()),
            mode: None,
            permission_profile: None,
            kind: None,
        })
        .unwrap();
    let server = std::thread::spawn(move || {
        let mut lead_turns = 0;
        let mut worker_attempts = 0;
        let mut saw_worker_error_report = false;
        for _ in 0..5 {
            let (mut socket, _) = listener.accept().unwrap();
            socket
                .set_read_timeout(Some(Duration::from_secs(5)))
                .unwrap();
            let mut reader = BufReader::new(&socket);
            let (_, payload) = read_mock_request(&mut reader);
            match payload["model"].as_str() {
                Some("lead-model") => {
                    lead_turns += 1;
                    if lead_turns == 1 {
                        write_sse_reply(
                            &mut socket,
                            &[json!({"content": r#"<onemind-team>[{"agent":1,"role":"Researcher","task":"check the greeting"}]</onemind-team>"#})],
                        );
                    } else {
                        let last = payload["messages"]
                            .as_array()
                            .unwrap()
                            .last()
                            .unwrap()["content"]
                            .as_str()
                            .unwrap_or_default();
                        if last.contains("\"error\"") && last.contains("quota exhausted") {
                            saw_worker_error_report = true;
                        }
                        write_sse_reply(&mut socket, &[json!({"content": "Lead final answer"})]);
                    }
                }
                Some("worker-model") => {
                    worker_attempts += 1;
                    write_json_reply(
                        &mut socket,
                        "429 Too Many Requests",
                        r#"{"error":{"message":"worker quota exhausted"}}"#,
                    );
                }
                other => panic!("unexpected model request: {other:?}"),
            }
        }
        (lead_turns, worker_attempts, saw_worker_error_report)
    });
    let engine = LocalAgentEngine::new(
        db.clone(),
        Arc::new(UnavailableSecretStore),
        std::env::temp_dir(),
    );
    let id = engine
        .start(
            app.handle().clone(),
            AgentRequest {
                conversation_id: conversation.id.clone(),
                workspace_id: None,
                prompt: "Selam!".into(),
                mode: AgentMode::Agent,
                model_id: Some(lead.id),
                provider_id: Some(provider.id),
                permission_profile: None,
            },
        )
        .unwrap();
    let started = Instant::now();
    while matches!(db.get_run(&id).unwrap().status.as_str(), "running" | "waiting") {
        assert!(started.elapsed() < Duration::from_secs(15));
        std::thread::sleep(Duration::from_millis(20));
    }
    let (lead_turns, worker_attempts, saw_worker_error_report) = server.join().unwrap();
    assert_eq!(lead_turns, 2, "lead should delegate and then synthesize");
    assert_eq!(worker_attempts, 3, "worker rate limit should be retried at most three times");
    assert!(saw_worker_error_report, "lead must receive the worker failure report");
    let run = db.get_run(&id).unwrap();
    assert_eq!(run.status, "completed");
    assert_eq!(run.error_message, None);
    let events = db.list_agent_events(&id).unwrap();
    assert!(events.iter().any(|event| matches!(
        &event.payload,
        AgentEventKind::TeamMessage { kind, .. } if kind == "assignment"
    )));
    assert!(events.iter().any(|event| matches!(
        &event.payload,
        AgentEventKind::RunNotice { message, level }
            if level == "error" && message.contains("Ada failed") && message.contains("worker quota exhausted")
    )));
    assert!(events.iter().any(|event| matches!(
        &event.payload,
        AgentEventKind::ToolCallCompleted { tool_name, ok: false, output, .. }
            if tool_name == "Ada · Researcher"
                && output["agent"] == 1
                && output["error"].as_str().is_some_and(|message| message.contains("worker quota exhausted"))
    )));
    let chat = engine.conversation_messages(&conversation.id).unwrap();
    assert_eq!(chat.last().unwrap().content, "Lead final answer");
    let assistant = db
        .list_messages(&conversation.id)
        .unwrap()
        .into_iter()
        .find(|message| message.role == "assistant")
        .unwrap();
    assert_eq!(assistant.status, "complete");
}

include!("../../../film/demo.rs");
