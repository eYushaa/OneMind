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
        .enumerate()
        .map(|(i, n)| {
            let mut worker = provider.clone();
            worker.id = new_id();
            worker.display_name = format!("Worker {i}");
            worker.is_default = false;
            worker.base_url = Some(format!("http://{}/worker-{i}/v1", listener.local_addr().unwrap()));
            db.save_provider(&worker, None, || Ok(())).unwrap();
            let mut assigned = model.clone();
            assigned.id = new_id();
            assigned.provider_id = worker.id.clone();
            assigned.model_key = format!("agent-{i}");
            db.upsert_model(&assigned).unwrap();
            json!({"id":n,"orchestratorModelId":model.id,"providerId":worker.id,"modelId":assigned.id,"name":n,"enabled":true})
        })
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
        for turn in 0..10 {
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
            let demo: Value = serde_json::from_str(include_str!("relay.json")).unwrap();
            let mut jobs = json!([
              {"agent":1,"role":"HTML","task":"Build the dispatch dashboard"},
              {"agent":2,"role":"CSS","task":"Style the map and stop list"},
              {"agent":3,"role":"JavaScript","task":"Find the shortest round trip"},
              {"agent":4,"role":"Controls","task":"Connect routing, ETAs and CSV export"}
            ]);
            for k in 0..4 {
                jobs[k]["file"] = demo["files"][k].clone();
            }
            let delta = match turn {
                0 => json!({"content":format!("<onemind-team>{jobs}</onemind-team>")}),
                1..=8 => {
                    let msg = &payload["messages"][1]["content"];
                    let k = jobs
                        .as_array()
                        .unwrap()
                        .iter()
                        .position(|j| j["task"] == *msg)
                        .unwrap();
                    assert!(headers.starts_with(&format!("POST /worker-{k}/v1/chat/completions ")));
                    assert_eq!(payload["model"], format!("agent-{k}"));
                    let peer = k ^ 1;
                    let mut action = json!({"report":demo["files"][k]});
                    if turn > 4 {
                        let (_, raw) = last["content"].as_str().unwrap().split_once('\n').unwrap();
                        let mail: Value = serde_json::from_str(raw).unwrap();
                        assert_eq!(mail[0]["message"], demo["messages"][peer]);
                        if k == 3 {
                            assert_eq!(mail[0]["file"], "route.js");
                        }
                    }
                    // Leo implements the requested API before replying. Ivy waits for that reply.
                    if (turn <= 4 && k < 2) || (turn > 4 && k >= 2) {
                        action["content"] = demo["code"][k].clone();
                    }
                    if (turn <= 4 && (k == 0 || k == 3)) || (turn > 4 && (k == 1 || k == 2)) {
                        action["to"] = json!(peer + 1);
                        action["message"] = demo["messages"][k].clone();
                    }
                    json!({"content":format!("<onemind-work>{action}</onemind-work>")})
                }
                _ => {
                    assert!(body.contains("discussion"));
                    json!({"content":"Relay is ready. Optimize the run and export the manifest."})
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
    assert_eq!(engine.team(&model).unwrap().len(), 4);
    let other = db.get_model(team[0]["modelId"].as_str().unwrap()).unwrap();
    assert!(engine.team(&other).unwrap().is_empty());
    assert!(tokio::runtime::Handle::try_current().is_err());
    let id = engine
        .start(
            app.handle().clone(),
            AgentRequest {
                conversation_id: conversation.id.clone(),
                workspace_id: None,
                prompt:
                    "Build a delivery planner with route optimization and CSV export. Return to depot."
                        .into(),
                mode: AgentMode::Agent,
                model_id: Some(model.id),
                provider_id: Some(provider.id),
                permission_profile: None,
            },
        )
        .unwrap();
    let start = Instant::now();

    let mut approved = std::collections::HashSet::new();
    while matches!(
        db.get_run(&id).unwrap().status.as_str(),
        "running" | "waiting"
    ) {
        for event in db.list_agent_events(&id).unwrap() {
            if let AgentEventKind::ApprovalRequested { approval } = event.payload {
                if approved.insert(approval.id.clone()) {
                    assert!(["index.html", "style.css", "route.js", "dispatch.js"]
                        .contains(&approval.arguments["path"].as_str().unwrap()));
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
                }
            }
        }
        assert!(start.elapsed() < Duration::from_secs(25));
        std::thread::sleep(Duration::from_millis(20));
    }
    let events = db.list_agent_events(&id).unwrap();
    assert_eq!(db.get_run(&id).unwrap().status, "completed");
    server.join().unwrap();
    assert_eq!(
        events
            .iter()
            .filter(|e| matches!(&e.payload,AgentEventKind::TeamMessage{kind,..} if kind=="chat"))
            .count(),
        4
    );
    let demo: Value = serde_json::from_str(include_str!("relay.json")).unwrap();
    for (k, name) in demo["files"].as_array().unwrap().iter().enumerate() {
        let file = name.as_str().unwrap();
        let body = std::fs::read_to_string(folder.join(file)).unwrap();
        assert_eq!(
            body.replace("\r\n", "\n"),
            demo["code"][k].as_str().unwrap().replace("\r\n", "\n")
        );
        if std::env::var("ONEMIND_CAPTURE").as_deref() == Ok("1") {
            std::fs::write(
                std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                    .join("../film")
                    .join(file),
                body,
            )
            .unwrap();
        }
    }
    if std::env::var("ONEMIND_CAPTURE").as_deref() == Ok("1") {
        let out = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../film");
        std::fs::write(
            out.join("events.local"),
            serde_json::to_vec(&events).unwrap(),
        )
        .unwrap();
    }
}
