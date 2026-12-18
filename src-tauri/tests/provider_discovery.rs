use onemind_lib::providers::{
    ChatMessage, CompletionRequest, HttpProvider, ModelProvider, ProviderConfig,
    ProviderConnection, ProviderKind,
};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::time::Duration;
use tokio_util::sync::CancellationToken;

#[tokio::test]
async fn selected_catalogue_key_reaches_chat_endpoint() {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}/v1", listener.local_addr().unwrap());
    let server = std::thread::spawn(move || {
        for (path, body) in [
            (
                "GET /v1/models",
                r#"{"data":[{"id":"other"},{"id":"vendor/chat","name":"Chat"}]}"#,
            ),
            ("POST /v1/chat/completions", "data: [DONE]\n\n"),
        ] {
            let (mut stream, _) = listener.accept().unwrap();
            stream
                .set_read_timeout(Some(Duration::from_secs(5)))
                .unwrap();
            let mut reader = BufReader::new(&stream);
            let mut length = 0;
            let mut headers = String::new();
            while !headers.ends_with("\r\n\r\n") {
                assert_ne!(reader.read_line(&mut headers).unwrap(), 0);
            }
            assert!(headers.starts_with(path));
            let lower = headers.to_ascii_lowercase();
            assert!(lower.contains("authorization: bearer test-key\r\n"));
            for line in lower.lines() {
                if let Some(value) = line.strip_prefix("content-length: ") {
                    length = value.parse().unwrap();
                }
            }
            if path.starts_with("POST") {
                let mut bytes = vec![0; length];
                reader.read_exact(&mut bytes).unwrap();
                let request: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
                assert_eq!(request["model"], "vendor/chat");
            }
            write!(
                stream,
                "HTTP/1.1 200 OK\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{body}",
                body.len()
            )
            .unwrap();
        }
    });
    let provider = HttpProvider::new(ProviderKind::OpenRouter).unwrap();
    let connection = ProviderConnection {
        config: ProviderConfig {
            id: "p".into(),
            kind: "openrouter".into(),
            display_name: "Test".into(),
            base_url: Some(url),
            enabled: true,
            is_default: false,
            status: "configured".into(),
            credential_profile_id: None,
            has_credential: true,
        },
        api_key: Some("test-key".into()),
    };
    tokio::time::timeout(Duration::from_secs(10), async {
        let models = provider.list_models(&connection).await.unwrap();
        assert_eq!(models[1].display_name, "Chat");
        let request = CompletionRequest {
            model: models[1].model_key.clone(),
            messages: vec![ChatMessage::user("Hello")],
            system: None,
            tools: vec![],
            max_output_tokens: 16,
            temperature: None,
        };
        let (events, _receiver) = tokio::sync::mpsc::unbounded_channel();
        provider
            .stream_completion(&connection, request, events, CancellationToken::new())
            .await
            .unwrap();
    })
    .await
    .unwrap();
    server.join().unwrap();
}
