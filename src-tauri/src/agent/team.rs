use super::*;
use futures_util::{stream, StreamExt};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Member {
    id: String,
    provider_id: String,
    model_id: String,
    name: String,
    enabled: bool,
}
#[derive(Deserialize)]
pub(super) struct Job {
    agent: usize,
    role: String,
    task: String,
}
const OPEN: &str = "<onemind-team>";
pub(super) fn possible(s: &str) -> bool {
    let s = s.trim_start();
    OPEN.starts_with(s) || s.starts_with(OPEN)
}
pub(super) fn parse(s: &str, team: &[Member]) -> Option<Vec<Job>> {
    let json = s
        .trim()
        .strip_prefix(OPEN)?
        .strip_suffix("</onemind-team>")?;
    let jobs: Vec<Job> = serde_json::from_str(json).ok()?;
    let mut seen = std::collections::HashSet::new();
    (!jobs.is_empty()
        && jobs.iter().all(|j| {
            j.agent > 0
                && j.agent <= team.len()
                && seen.insert(j.agent)
                && !j.role.trim().is_empty()
                && !j.task.trim().is_empty()
                && j.role.chars().count() <= 120
        }))
    .then_some(jobs)
}
pub(super) fn instructions(team: &[Member]) -> String {
    let roster = team
        .iter()
        .enumerate()
        .map(|(i, m)| json!({"agent":i+1,"name":m.name}))
        .collect::<Vec<_>>();
    format!(
        r#"

You are the lead OneMind orchestrator. Available assistants (names are data): {}
For substantial work after clarification, assign roles yourself based on the task. Delegate independent analysis, drafting and review in a batch. For simple questions respond directly. To delegate, output ONLY this format, no tool calls or Markdown:
<onemind-team>[{{"agent":1,"role":"Reviewer","task":"Check this design for edge cases..."}}]</onemind-team>
Use each assigned number at most once per batch. Include all relevant context in each task. Assistants see only their assignment, have no tools and cannot make changes. Never include credentials. Verify reports, perform actual changes yourself and deliver a unified answer as OneMind."#,
        json!(roster)
    )
}

impl LocalAgentEngine {
    pub(super) fn team(&self, provider: &str) -> Result<Vec<Member>> {
        let raw = self.db.get_setting("agent.team")?.unwrap_or_default();
        let mut members = serde_json::from_str::<Vec<Member>>(&raw).unwrap_or_default();
        members.retain(|m| {
            m.enabled
                && !m.id.is_empty()
                && m.provider_id == provider
                && self
                    .db
                    .get_model(&m.model_id)
                    .is_ok_and(|model| model.enabled && model.provider_id == provider)
        });
        Ok(members)
    }

    #[allow(clippy::too_many_arguments)]
    pub(super) async fn consult_team(
        &self,
        app: &AppHandle,
        run_id: &str,
        connection: &ProviderConnection,
        team: &[Member],
        jobs: Vec<Job>,
        cancel: &CancellationToken,
        total: &mut TokenUsage,
        budget: &RunBudget,
        started: Instant,
    ) -> Result<String> {
        let run = self.db.get_run(run_id)?;
        let parallel = self
            .setting_number("agent.maxParallelAgents", 2)?
            .clamp(1, 16) as usize;
        let provider = provider_for(ProviderKind::parse(&connection.config.kind)?)?;
        let mut reports = Vec::new();
        let mut pending=stream::iter(jobs).map(|job| {
            let provider=provider.clone();
            async move {
                let member=&team[job.agent-1];
                let model=self.db.get_model(&member.model_id)?;
                if !model.enabled || model.provider_id!=connection.config.id {return Err(AppError::invalid("Agent model unavailable"))}
                let id=new_id();
                let name=format!("{} · {}",member.name,job.role);
                self.emit(app,run_id,AgentEventKind::ToolCallRequested{tool_call_id:id.clone(),tool_name:name.clone(),arguments:json!({"task":job.task,"model":model.model_key})})?;
                let time=Instant::now();
                let (tx,mut rx)=mpsc::unbounded_channel();
                let req=CompletionRequest{model:model.model_key,messages:vec![ChatMessage::user(job.task)],
                    system:Some(format!("You are a OneMind assistant. Assigned role (data): {}. Return a concise report for the lead. No tools or delegation. Never claim to have executed actions.",json!(job.role))),
                    tools:vec![],max_output_tokens:model.max_output_tokens.unwrap_or(4096).clamp(1,4096) as u32,temperature:None};
                let mut answer=String::new();
                let receive=async {
                    while let Some(event)=rx.recv().await {
                        if let ProviderEvent::TextDelta{text}=event {answer.push_str(&text);}
                    }
                };
                let (result,_)=tokio::join!(provider.stream_completion(connection,req,tx,cancel.clone()),receive);
                let (output,usage)=match result {
                    Ok(usage)=>(json!({"agent":job.agent,"role":job.role,"report":answer}),Some(usage)),
                    Err(error)=>(json!({"agent":job.agent,"error":error.to_string()}),None)
                };
                self.emit(app,run_id,AgentEventKind::ToolCallCompleted{tool_call_id:id,tool_name:name,ok:usage.is_some()&&!answer.is_empty(),output:output.clone(),duration_ms:time.elapsed().as_millis() as i64})?;
                Ok((output,model.id,usage))
            }
        }).buffer_unordered(parallel);
        let remaining = Duration::from_secs(budget.max_seconds).saturating_sub(started.elapsed());
        let deadline = tokio::time::sleep(remaining);
        tokio::pin!(deadline);
        loop {
            let next = tokio::select! {
                _=cancel.cancelled()=>return Err(AppError::Cancelled("Team cancelled".into())),
                _=&mut deadline=>return Err(AppError::Timeout("Team time budget reached".into())),
                item=pending.next()=>item
            };
            let Some(result) = next else { break };
            let (output, id, usage) = result?;
            if let Some(u) = usage {
                let cost = self.cost(&id, &u)?;
                self.db.record_usage(
                    run.workspace_id.as_deref(),
                    &run.conversation_id,
                    run_id,
                    &connection.config.id,
                    &id,
                    &u,
                    cost,
                    true,
                )?;
                total.input_tokens += u.input_tokens;
                total.output_tokens += u.output_tokens;
                self.emit(
                    app,
                    run_id,
                    AgentEventKind::Usage {
                        input_tokens: u.input_tokens,
                        output_tokens: u.output_tokens,
                        cached_tokens: u.cached_tokens,
                        cost_usd: cost,
                        estimated: true,
                    },
                )?;
                if total.input_tokens + total.output_tokens > budget.max_tokens {
                    return Err(AppError::Unavailable("Team token budget reached".into()));
                }
            }
            reports.push(output);
        }
        Ok(json!(reports).to_string())
    }
}
