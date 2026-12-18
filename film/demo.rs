#[test]
#[ignore = "requires a Windows desktop event loop"]
fn film_four_agents() {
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
        supports_tools: true,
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
    let folder = std::env::temp_dir().join(new_id());
    std::fs::create_dir(&folder).unwrap();
    let ws = db
        .insert_workspace(&folder.to_string_lossy(), "My project", "folder", true)
        .unwrap();
    let team: Vec<_> = ["Ada", "Milo", "Leo", "Ivy"]
        .iter()
        .map(
            |n| json!({"id":n,"providerId":provider.id,"modelId":model.id,"name":n,"enabled":true}),
        )
        .collect();
    db.set_setting("agent.team", &json!(team).to_string(), "global")
        .unwrap();
    db.set_setting("agent.maxParallelAgents", "4", "global")
        .unwrap();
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
    let server = std::thread::spawn(move || {
        for turn in 0..7 {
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

            let payload: Value = serde_json::from_str(&body).unwrap();
            let last = payload["messages"].as_array().unwrap().last().unwrap();
            let jobs = json!([
              {"agent":1,"role":"HTML","task":"Build the timer layout"},
              {"agent":2,"role":"CSS","task":"Style the progress ring"},
              {"agent":3,"role":"JavaScript","task":"Write the countdown logic"},
              {"agent":4,"role":"Controls","task":"Wire up start, pause and reset"}
            ]);
            let delta = match turn {
                0 => json!({"content":format!("<onemind-team>{jobs}</onemind-team>")}),
                1..=4 => {
                    let parts: Vec<String> =
                        serde_json::from_str(include_str!("timer.json")).unwrap();
                    let k = jobs
                        .as_array()
                        .unwrap()
                        .iter()
                        .position(|j| j["task"] == last["content"])
                        .unwrap();
                    json!({"content":parts[k]})
                }
                5 => {
                    let mut reports: Vec<Value> = serde_json::from_str(
                        last["content"]
                            .as_str()
                            .unwrap()
                            .split_once('\n')
                            .unwrap()
                            .1,
                    )
                    .unwrap();
                    assert_eq!(reports.len(), 4);
                    reports.sort_by_key(|v| v["agent"].as_u64());
                    let html = reports
                        .iter()
                        .map(|r| r["report"].as_str().unwrap())
                        .collect::<Vec<_>>()
                        .join("\n");
                    json!({"tool_calls":[{"index":0,"id":"timer","type":"function","function":{"name":"write_file","arguments":json!({"path":"index.html","content":html}).to_string()}}]})
                }
                _ => {
                    json!({"content":"Still is ready. Open index.html to start a 25-minute focus session."})
                }
            };
            let first = format!("data: {}\n\n", json!({"choices":[{"delta":delta}]}));
            let last = "data: [DONE]\n\n";
            write!(socket, "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{first}", first.len()+last.len()).unwrap();
            socket.flush().unwrap();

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
                prompt: "Build a 25-minute focus timer with a progress ring, pause and reset."
                    .into(),
                mode: AgentMode::Agent,
                model_id: Some(model.id),
                provider_id: Some(provider.id),
                permission_profile: None,
            },
        )
        .unwrap();
    let start = Instant::now();

    let mut approved = false;
    while matches!(
        db.get_run(&id).unwrap().status.as_str(),
        "running" | "waiting"
    ) {
        for event in db.list_agent_events(&id).unwrap() {
            if let AgentEventKind::ApprovalRequested { approval } = event.payload {
                if !approved {
                    assert_eq!(approval.arguments["path"], "index.html");
                    engine
                        .resolve_approval(
                            &approval.id,
                            ApprovalResolution {
                                allow: true,
                                scope: "once".into(),
                                modified_arguments: None,
                            },
                        )
                        .unwrap();
                    approved = true;
                }
            }
        }
        assert!(start.elapsed() < Duration::from_secs(25));
        std::thread::sleep(Duration::from_millis(20));
    }
    let events = db.list_agent_events(&id).unwrap();
    assert_eq!(db.get_run(&id).unwrap().status, "completed");
    server.join().unwrap();
    let html = std::fs::read_to_string(folder.join("index.html")).unwrap();
    assert!(html.contains("toggle.onclick"));
    assert_eq!(events.iter().filter(|e| matches!(&e.payload, AgentEventKind::ToolCallCompleted{ok:true,output,..} if output.get("report").is_some())).count(),4);
    if std::env::var("ONEMIND_CAPTURE").as_deref() == Ok("1") {
        let out = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../film");
        std::fs::write(
            out.join("events.local"),
            serde_json::to_vec(&events).unwrap(),
        )
        .unwrap();
        std::fs::write(out.join("index.html"), html).unwrap();
    }
}
