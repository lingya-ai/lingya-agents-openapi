// Public channel additions and corrections matching OpenApiChannelChatController.
export function updateChannelContract({ spec, schemas, add, pathParam, queryParam, summaries, guides }) {
  const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
  const str = { type: "string" };
  const int = { type: "integer", format: "int32" };
  const long = { type: "integer", format: "int64" };
  const bool = { type: "boolean" };
  const date = { type: "string", format: "date-time" };
  const nullable = (schema) => ({ oneOf: [schema, { type: "null" }] });
  const array = (schema) => ({ type: "array", items: schema });
  const object = (properties, required = Object.keys(properties)) => ({ type: "object", properties: JSON.parse(JSON.stringify(properties)), required });
  const enumeration = (...values) => ({ type: "string", enum: values });
  const prefix = "/api/agents/channel/openapi/v1/{channelId}/chat";
  const conversation = [pathParam("conversationId")];
  const goalRef = { goalId: { ...str, minLength: 1, maxLength: 64 }, goalRevision: { ...int, minimum: 1 } };
  Object.assign(schemas, {
    OpenApiToken: object({ token: str, expiresAt: date }),
    AgentGoalConfig: object({ supported: bool, continuationEnabled: bool }),
    AgentGoalRefInput: object(goalRef),
    EditAgentGoalInput: object({ ...goalRef, objective: { ...str, minLength: 1, maxLength: 4000 } }),
    AgentGoal: object({
      goalId: str, goalRevision: int, objective: str,
      phase: enumeration("ACTIVE", "PAUSED", "BLOCKED", "COMPLETE"),
      recordState: enumeration("CURRENT", "CLEARED", "REPLACED"),
      activationState: enumeration("ARMED", "DISARMED"), effectivelyArmed: bool,
      blockedCode: nullable(enumeration("ROUND_LIMIT", "STEP_LIMIT", "ARTIFACT_COMMIT_FAILED", "HUMAN_INPUT_REQUIRED", "QUEUE_FAILED", "PROMPT_REJECTED", "AUTH_REVOKED", "STORAGE_UNAVAILABLE", "EXECUTION_FAILED", "MODEL_REPORTED")),
      blockedMessage: nullable(str), completionMessage: nullable(str), statusVersion: long, nextExecutionDueTime: nullable(date),
    }),
    AgentGoalView: object({ goal: nullable(ref("AgentGoal")) }),
    AgentGoalHistory: object({ items: array(ref("AgentGoal")), page: int, size: int, hasNext: bool }),
    ConversationGroupNameInput: object({ name: { ...str, minLength: 1, maxLength: 60 } }),
    UpdateConversationGroupInput: object({ groupId: nullable(long) }),
    ConversationGroup: object({ id: long, name: str, createdTime: date, lastUpdateTime: date }),
    ConversationGroupList: object({ records: array(ref("ConversationGroup")) }),
    ConversationGroupDeleted: object({ groupId: long, movedConversationCount: int }),
    ConversationMetadata: object({ conversationId: str, status: enumeration("ACTIVE", "ARCHIVED", "DELETED"), title: nullable(str), titleState: str, groupId: nullable(long), groupName: nullable(str), lastUpdateTime: date }),
    PlanApprovalResult: object({
      success: { ...bool, description: "在线阻塞审批是否成功提交并唤醒原执行线程。 / Whether the live plan approval was submitted and resumed the waiting execution." },
      requiresContinuation: { ...bool, default: false, description: "原执行连接是否已中断，提示客户端通过 planApprovalResume 转入断线续接对话流。 / Whether the original execution was disconnected and the client should continue via planApprovalResume." },
      message: { ...nullable(str), description: "可选审批状态提示信息。 / Optional status message for the approval response." },
    }, ["success"]),
    ConversationMessageSync: object({ messages: array(ref("ConversationMessage")), nextMessageId: nullable(str), hasMore: bool }),
    ConversationScheduleConfig: object({ supported: bool }),
    ConversationScheduleFire: object({
      fireUk: str, scheduledFireTime: date, lateSeconds: int,
      wakeMode: nullable(enumeration("IN_CONTEXT", "STANDALONE_TURN", "PROMPT_REMINDER")),
      wakeModeSource: nullable(enumeration("INITIAL", "FALLBACK")),
      wakeDeliveredTime: nullable(date),
      status: enumeration("PENDING", "DELIVERED", "MISSED", "FAILED", "CANCELLED"),
      errorMessage: nullable(str), createdTime: date,
    }),
    ConversationSchedule: object({
      scheduleUk: str, kind: enumeration("ONCE", "CRON"),
      status: enumeration("ENABLED", "PAUSED", "CANCELLED", "COMPLETED", "MISSED"),
      title: str, prompt: str, fireAt: nullable({ type: "string", format: "local-date-time" }),
      cron: nullable(str), zone: str, nextFireTime: nullable(date), lastFireTime: nullable(date),
      pausedTime: nullable(date), cancelledTime: nullable(date), revision: long,
      createdTime: date, lastUpdateTime: date, lastFire: nullable(ref("ConversationScheduleFire")),
      missedTime: nullable(date),
    }),
    ConversationSchedulePage: object({ items: array(ref("ConversationSchedule")), page: int, size: int, hasNext: bool }),
    ConversationScheduleFirePage: object({ items: array(ref("ConversationScheduleFire")), page: int, size: int, hasNext: bool }),
    PauseConversationScheduleInput: object({ reason: nullable({ ...str, maxLength: 200 }), expectedRevision: nullable({ ...long, minimum: 1 }) }, []),
    ResumeConversationScheduleInput: object({ expectedRevision: nullable({ ...long, minimum: 1 }) }, []),
    UpdateConversationScheduleInput: object({
      expectedRevision: nullable({ ...long, minimum: 1 }), title: nullable({ ...str, maxLength: 80 }),
      prompt: nullable({ ...str, maxLength: 2000 }), fireAt: nullable({ type: "string", format: "local-date-time" }),
      cron: nullable({ ...str, maxLength: 255 }),
    }, []),
    CancelConversationScheduleInput: object({ reason: nullable({ ...str, maxLength: 200 }), expectedRevision: nullable({ ...long, minimum: 1 }) }, []),
    SpeechAudioProfile: object({
      format: enumeration("WAV_PCM16"), channels: { ...int, minimum: 1, maximum: 2 },
      sampleRateHz: { ...int, minimum: 1 },
      durationMillis: { ...long, minimum: 0 }, sizeBytes: { ...long, minimum: 1 },
    }, ["durationMillis", "sizeBytes"]),
    SpeechTranscriptionInput: object({
      fileId: { ...long, minimum: 1 }, asrConfigId: nullable(long), clientRequestId: nullable(str),
      audio: ref("SpeechAudioProfile"), language: enumeration("auto", "zh", "yue", "en", "ja", "ko"),
      waitMillis: nullable({ ...long, minimum: 0, maximum: 60000 }),
    }, ["fileId", "audio"]),
    SpeechTranscription: object({
      taskId: str, state: enumeration("RUNNING", "DONE", "FAILED"), text: nullable(str),
      durationMillis: nullable(long), provider: nullable(enumeration("onnx_sensevoice", "deepseek", "tencent_cloud")),
      failureCode: nullable(str), failureMessage: nullable(str),
    }),
    AgentsSpeechConfig: object({
      asrConfigId: nullable(long), provider: str, maxDurationMillis: long, maxFileSizeBytes: long,
      supportedLanguages: array(str),
    }),
    ConversationExecutionState: object({
      state: enumeration("IDLE", "ACQUIRED", "RUNNING", "INTERRUPTING", "COMPLETING", "RECOVERING", "SUCCEEDED", "FAILED", "CANCELLED", "EXPIRED"),
      epoch: long, messageId: nullable(str), userActionRequired: bool, userActionToolName: nullable(str),
      terminalReason: nullable(str), heartbeatTime: nullable(date),
    }),
    AgentQueueActionInput: object({ action: enumeration("STEER") }),
    AgentMessagePlacementIntent: {
      ...enumeration("QUEUE", "STEER"),
      description: "提交消息时请求的投递位置意图：QUEUE 按普通顺序排队，STEER 在存在活动回合时尽量插入当前执行。 / Requested message delivery placement intent: QUEUE queues sequentially; STEER attempts to steer an active turn.",
    },
    WorkspaceFileVersion: object({
      fileId: nullable(long), workspaceVersionId: str, versionNumber: nullable(long),
      changeType: enumeration("CREATE", "UPDATE", "DELETE", "REACTIVATE"),
      size: nullable(long), fileName: nullable(str), mimeType: nullable(str),
      contentMd5: nullable(str), contentSha256: nullable(str), committedTime: nullable(date),
      sourceMessageId: str, sourceConversationId: str, lastToolCallId: nullable(str),
    }),
    WorkspaceFileVersionPage: object({ records: array(ref("WorkspaceFileVersion")), page: ref("PageInfo") }),
    ConversationReference: object({ id: str, title: nullable(str) }),
    ConversationReferenceInput: object({ id: str, title: nullable(str) }, ["id"]),
    ConversationReferenceCandidate: object({ conversationId: str, title: nullable(str), messageCount: int, lastUpdateTime: date }),
    ConversationReferenceCandidateList: object({ records: array(ref("ConversationReferenceCandidate")) }),
    CollaborationChildSummary: object({
      kind: enumeration("ASYNC_SUBAGENT", "COLLABORATION_CHILD"), agentId: str, parentConversationId: str,
      title: nullable(str), lifecycle: enumeration("OPEN", "CLOSING", "CLOSED"), dispatchPaused: bool,
      pauseReason: nullable(enumeration("MANUAL_INTERRUPT", "SESSION_CLOSING")),
      executionState: nullable(enumeration("IDLE", "ACQUIRED", "RUNNING", "INTERRUPTING", "COMPLETING", "RECOVERING", "SUCCEEDED", "FAILED", "CANCELLED", "EXPIRED")),
      queuedMessageCount: long, latestRunId: nullable(str), lastUpdateTime: date,
    }),
    CollaborationChildConversation: object({ child: ref("CollaborationChildSummary"), messages: ref("ConversationMessagePage") }),
    // 1.2.0：客户端工具（Client-Side Tools）与宿主上下文（Host Context）。
    ClientToolDefinitionInput: object({
      name: { ...str, pattern: "^[a-zA-Z][a-zA-Z0-9_-]{0,55}$", maxLength: 56, example: "form_patch_fields", description: "外部工具名称（不含 client__ 前缀，字母开头，长度 1-56）。 / External client tool name without the client__ prefix (starts with a letter, 1-56 chars)." },
      description: { ...str, minLength: 1, maxLength: 1024, example: "Apply RFC 6902 JSON Patch operations to the host form.", description: "供模型理解的工具功能描述。 / Human-readable description for the model." },
      inputSchema: { type: "object", additionalProperties: true, example: { type: "object", properties: { amount: { type: "number" } } }, description: "工具输入参数的 JSON Schema 对象。 / JSON Schema object describing the tool input parameters." },
      readOnly: { ...bool, default: false, description: "是否为只读工具；计划模式下仅允许只读客户端工具。 / Whether the tool is read-only; plan mode permits only read-only client tools." },
      timeoutSeconds: { ...nullable({ ...int, minimum: 5, maximum: 300, default: 60 }), description: "等待外部客户端回传结果的超时秒数（5-300，默认 60）。 / Timeout in seconds waiting for the client tool result (5-300, default 60)." },
    }, ["name", "description", "inputSchema"]),
    ClientContextInput: object({
      type: { ...str, pattern: "^[a-zA-Z0-9._-]{1,32}$", minLength: 1, maxLength: 32, example: "form", description: "宿主上下文类型（如 form、page 等）。 / Host context type (such as form or page)." },
      revision: { ...nullable({ ...str, maxLength: 64 }), example: "v1" },
      summary: { ...nullable({ ...str, maxLength: 1000 }), example: "Expense claim draft" },
      state: { type: "object", additionalProperties: true, example: { amount: 500 }, description: "宿主当前结构化状态快照（如表单值与校验错误）。 / Structured host state snapshot (such as form values and validation errors)." },
    }, ["type", "state"]),
    ClientToolCallStatusOutput: object({
      pending: { ...bool, description: "该调用是否仍在等待客户端提交结果。 / Whether this client-tool call is still awaiting a result." },
      callId: nullable(str),
      toolCallId: nullable(str),
      toolName: nullable(str),
      arguments: { type: ["object", "null"], additionalProperties: true, example: { amount: 500 }, description: "挂起调用的参数对象；非挂起时为 null。 / Structured arguments of the pending call; null when no longer pending." },
      serverNow: nullable(date),
      remainingSeconds: nullable({ ...long, minimum: 0 }),
    }, ["pending"]),
    ClientToolResultInput: object({
      callId: { ...str, minLength: 1, maxLength: 64, description: "由 tool-execution-awaiting-client-action 下发的调用标识。 / Call identifier issued by tool-execution-awaiting-client-action." },
      conversationId: { ...str, minLength: 1, maxLength: 64, description: "会话 ID，用于归属校验。 / Conversation ID for ownership verification." },
      messageId: { ...str, minLength: 1, maxLength: 64, description: "消息 ID，用于归属校验。 / Message ID for ownership verification." },
      status: { ...enumeration("SUCCESS", "ERROR", "REJECTED"), description: "客户端执行结果状态。 / Client-side execution result status." },
      output: { type: ["object", "null"], additionalProperties: true, example: { applied: ["/amount"], currentRevision: "v2" }, description: "客户端返回的结构化结果对象（序列化后不超过 32 KiB）。 / Structured result object returned by the client (at most 32 KiB serialized)." },
      errorMessage: nullable({ ...str, maxLength: 2000 }),
      updatedContext: nullable(ref("ClientContextInput")),
      updatedTools: { type: ["array", "null"], maxItems: 20, items: ref("ClientToolDefinitionInput"), description: "可选的更新后客户端工具列表（如页面跳转后新路由挂载的表单工具，最多 20 个，总大小不超过 128 KiB），供同回合后续推理立即可用。 / Optional updated client-tool definitions (such as form tools mounted on a navigated route, at most 20 items and 128 KiB serialized) immediately available to subsequent reasoning in the same turn." },
    }, ["callId", "conversationId", "messageId", "status"]),
    ClientToolResultOutput: object({
      accepted: { ...bool, description: "结果是否被原子接收并唤醒等待线程。 / Whether the result was atomically accepted and resumed execution." },
      code: { ...enumeration("ACCEPTED", "EXPIRED_OR_ALREADY_SUBMITTED"), description: "业务结果码。 / Business result code." },
      message: nullable(str),
    }, ["accepted", "code"]),
    // 1.7.0：单轮显式技能、单轮模式回执与计划审批断线续接。
    UserMessageTurnMode: {
      ...enumeration("PLAN", "GOAL"),
      description: "用户消息的单轮显式模式回执（PLAN 计划模式 / GOAL 目标模式）；仅由技能 planFirst 派生的计划执行不记录为 PLAN。 / Explicit single-turn mode receipt for a user message (PLAN or GOAL); plan execution derived solely from a skill's planFirst flag is not recorded as PLAN.",
    },
    SelectedSkillInput: object({
      id: { ...str, minLength: 1, maxLength: 128, example: "builtin:data-analysis", description: "技能唯一标识（1-128 字符），由服务端按真实技能注册表权威解析。 / Unique skill identifier (1-128 characters) resolved authoritatively against the server skill registry." },
    }, ["id"]),
    SelectedSkillView: object({
      id: { ...str, example: "builtin:data-analysis", description: "与宿主目录及会话组合同源的稳定技能唯一标识。 / Stable skill identifier shared with the host catalog and conversation state." },
      title: { ...nullable(str), description: "服务端权威技能展示名称；缺省时客户端可以 id 兜底。 / Authoritative skill display name from the server; clients may fall back to id when null." },
      source: { ...nullable(str), description: "技能来源标识（如 BUILTIN、WORKSPACE、STUDIO 等）。 / Skill source identifier (such as BUILTIN, WORKSPACE, or STUDIO)." },
      planFirst: { ...bool, default: false, description: "该技能是否要求先规划再执行。 / Whether this skill requires planning before execution." },
    }, ["id", "planFirst"]),
    PlanApprovalResumeInput: object({
      sourceMessageId: { ...str, minLength: 1, description: "原计划审批所属的消息 ID（必须为会话当前末尾可见消息）。 / Source message ID of the pending plan approval (must be the latest visible message in the conversation)." },
      toolId: { ...str, minLength: 1, description: "原 submit_plan 工具调用 ID。 / Tool call ID of the original submit_plan invocation." },
      previewFileId: { ...long, minimum: 1, description: "原 submit_plan 生成的静态审批快照文件 ID。 / Static approval snapshot file ID produced by the original submit_plan call." },
      approved: { ...bool, description: "true 表示批准并立即继续执行（退出计划模式），false 表示提出修改意见（保持计划模式）。 / True to approve and resume execution (exiting plan mode); false to request revisions (staying in plan mode)." },
      feedback: { ...nullable({ ...str, maxLength: 4000 }), description: "批准附带说明或修改意见（可选，最多 4000 字符）。 / Optional approval notes or revision feedback (up to 4000 characters)." },
    }, ["sourceMessageId", "toolId", "previewFileId", "approved"]),
    ElementAnnotationFrame: object({
      file: { ...str, example: "src/pages/Home.tsx", description: "源码相对路径。 / Source-relative file path." },
      line: { ...int, example: 24, description: "源码行号（从 1 开始）。 / 1-based source line number." },
      column: { ...nullable(int), description: "源码列号（从 1 开始，可选）。 / Optional 1-based source column number." },
      componentName: { ...nullable(str), description: "本帧代表的目标组件名。 / Target component name represented by this frame." },
      callerComponentName: { ...nullable(str), description: "调用方组件名。 / Caller component name." },
      kind: { ...str, default: "definition", example: "definition", description: "帧角色（callsite 或 definition）。 / Frame role (callsite or definition)." },
      tagName: { ...nullable(str), description: "HTML 标签名。 / HTML tag name." },
    }, ["file", "line", "kind"]),
    ElementAnnotationInstance: object({
      domPath: { ...str, example: "main > section:nth-of-type(1) > button", description: "相对 body 的稳定 DOM 结构路径。 / Stable DOM path relative to body." },
      itemKey: { ...nullable(str), description: "列表项业务键。 / List-item business key." },
      occurrenceIndex: { ...nullable(int), description: "同源码坐标同类实例中的 1-based 序号。 / 1-based occurrence index among sibling instances at the same source location." },
      occurrenceTotal: { ...nullable(int), description: "同源码坐标同类实例的总数。 / Total number of instances at the same source location." },
    }, ["domPath"]),
    ElementAnnotation: object({
      id: { ...nullable(str), description: "批注条目稳定标识。 / Stable annotation entry identifier." },
      file: { ...str, example: "src/pages/Home.tsx", description: "当前生效的目标源码相对路径。 / Active target source-relative file path." },
      line: { ...int, example: 24, description: "当前生效的目标源码行号（从 1 开始）。 / Active 1-based target source line number." },
      column: { ...nullable(int), description: "当前生效的目标源码列号（从 1 开始，可选）。 / Optional active 1-based target source column number." },
      componentName: { ...nullable(str), description: "目标组件名。 / Target component name." },
      callerComponentName: { ...nullable(str), description: "调用方组件名。 / Caller component name." },
      targetKind: { ...nullable(str), description: "当前生效定位角色（callsite 或 definition）。 / Active target role (callsite or definition)." },
      tagName: { ...nullable(str), description: "底层 HTML 标签名。 / Underlying HTML tag name." },
      text: { ...nullable(str), description: "元素可见文本摘要。 / Visible text summary of the element." },
      routePath: { ...nullable(str), description: "点选时所处的页面相对路由。 / Relative page route where the element was selected." },
      stack: { ...nullable(array(ref("ElementAnnotationFrame"))), description: "不可变完整调用栈帧列表。 / Immutable full call-stack frames." },
      activeFrameIndex: { ...nullable(int), description: "当前生效帧在 stack 中的下标。 / Index of the active frame within stack." },
      definition: { ...nullable(ref("ElementAnnotationFrame")), description: "底层宿主元素的原始定义坐标。 / Original definition frame of the underlying host element." },
      instance: { ...nullable(ref("ElementAnnotationInstance")), description: "运行期多实例区分上下文。 / Runtime multi-instance disambiguation context." },
      note: { ...nullable(str), description: "用户针对该元素撰写的修改批注说明。 / User-authored modification note for this element." },
    }, ["file", "line"]),
    ElementAnnotationFrameInput: object({
      file: { ...str, minLength: 1, maxLength: 512, example: "src/pages/Home.tsx", description: "源码相对路径（1-512 字符）。 / Source-relative file path (1-512 characters)." },
      line: { ...int, minimum: 1, example: 24, description: "源码行号（>= 1）。 / 1-based source line number (>= 1)." },
      column: { ...nullable({ ...int, minimum: 1 }), description: "源码列号（>= 1，可选）。 / Optional 1-based source column number (>= 1)." },
      componentName: { ...nullable({ ...str, maxLength: 128 }), description: "本帧代表的目标组件名（最多 128 字符）。 / Target component name for this frame (up to 128 characters)." },
      callerComponentName: { ...nullable({ ...str, maxLength: 128 }), description: "调用方组件名（最多 128 字符）。 / Caller component name (up to 128 characters)." },
      kind: { ...str, minLength: 1, maxLength: 32, example: "definition", description: "帧角色（callsite 或 definition，1-32 字符）。 / Frame role (callsite or definition, 1-32 characters)." },
      tagName: { ...nullable({ ...str, maxLength: 64 }), description: "HTML 标签名（最多 64 字符）。 / HTML tag name (up to 64 characters)." },
    }, ["file", "line", "kind"]),
    ElementAnnotationInstanceInput: object({
      domPath: { ...str, minLength: 1, maxLength: 512, example: "main > section:nth-of-type(1) > button", description: "相对 body 的稳定 DOM 结构路径（1-512 字符）。 / Stable DOM path relative to body (1-512 characters)." },
      itemKey: { ...nullable({ ...str, maxLength: 200 }), description: "列表项业务键（最多 200 字符）。 / List-item business key (up to 200 characters)." },
      occurrenceIndex: { ...nullable({ ...int, minimum: 1 }), description: "同源码坐标同类实例中的 1-based 序号（>= 1）。 / 1-based occurrence index (>= 1)." },
      occurrenceTotal: { ...nullable({ ...int, minimum: 1 }), description: "同源码坐标同类实例的总数（>= 1）。 / Total number of instances (>= 1)." },
    }, ["domPath"]),
    ElementAnnotationInput: object({
      id: { ...nullable({ ...str, maxLength: 128 }), description: "批注条目稳定标识（可选，最多 128 字符）。 / Optional stable annotation entry identifier (up to 128 characters)." },
      file: { ...str, minLength: 1, maxLength: 512, example: "src/pages/Home.tsx", description: "当前生效的目标源码相对路径（1-512 字符）。 / Active target source-relative file path (1-512 characters)." },
      line: { ...int, minimum: 1, example: 24, description: "当前生效的目标源码行号（>= 1）。 / Active 1-based target source line number (>= 1)." },
      column: { ...nullable({ ...int, minimum: 1 }), description: "当前生效的目标源码列号（>= 1，可选）。 / Optional active 1-based target source column number (>= 1)." },
      componentName: { ...nullable({ ...str, maxLength: 128 }), description: "目标组件名（最多 128 字符）。 / Target component name (up to 128 characters)." },
      callerComponentName: { ...nullable({ ...str, maxLength: 128 }), description: "调用方组件名（最多 128 字符）。 / Caller component name (up to 128 characters)." },
      targetKind: { ...nullable({ ...str, maxLength: 32 }), description: "当前生效定位角色（callsite 或 definition，最多 32 字符）。 / Active target role (callsite or definition, up to 32 characters)." },
      tagName: { ...nullable({ ...str, maxLength: 64 }), description: "底层 HTML 标签名（最多 64 字符）。 / Underlying HTML tag name (up to 64 characters)." },
      text: { ...nullable({ ...str, maxLength: 500 }), description: "元素可见文本摘要（最多 500 字符）。 / Visible text summary of the element (up to 500 characters)." },
      routePath: { ...nullable({ ...str, maxLength: 512 }), description: "点选时所处的页面相对路由（最多 512 字符）。 / Relative page route where the element was selected (up to 512 characters)." },
      stack: { type: ["array", "null"], maxItems: 8, items: ref("ElementAnnotationFrameInput"), description: "不可变完整调用栈（最多 8 帧）。 / Immutable full call-stack frames (at most 8 frames)." },
      activeFrameIndex: { ...nullable({ ...int, minimum: 0 }), description: "当前生效帧在 stack 中的下标（>= 0）。 / Index of the active frame within stack (>= 0)." },
      definition: { ...nullable(ref("ElementAnnotationFrameInput")), description: "底层宿主元素的原始定义坐标。 / Original definition frame of the underlying host element." },
      instance: { ...nullable(ref("ElementAnnotationInstanceInput")), description: "运行期多实例区分上下文。 / Runtime multi-instance disambiguation context." },
      note: { ...nullable({ ...str, maxLength: 2000 }), description: "用户针对该元素撰写的修改批注说明（最多 2000 字符）。 / User-authored modification note for this element (up to 2000 characters)." },
    }, ["file", "line"]),
  });
  Object.assign(schemas.AiChatInput.properties, {
    planMode: { type: ["boolean", "null"], description: "计划模式；省略时沿用会话设置。 / Plan mode; omitted values preserve the conversation setting." },
    goalMode: { type: ["boolean", "null"], description: "创建新目标；不能与计划模式同时开启，目标正文最多 4000 字符。 / Create a goal; cannot be enabled together with plan mode, and the objective is limited to 4000 characters." },
    referenceConversations: { type: ["array", "null"], maxItems: 50, items: ref("ConversationReferenceInput"), description: "本条消息显式引用的历史会话；只表达意图，不授予读取权限。 / Historical conversations explicitly referenced by this message; intent only and grants no read access." },
    conversationGroupId: nullable(long),
    clientMessageId: nullable({ ...str, maxLength: 128 }),
    imageEditIntents: { type: ["array", "null"], maxItems: 16, items: ref("ImageEditIntentInput"), description: "结构化图片编辑意图列表（最多 16 条）。 / Structured image-edit intents (at most 16 items)." },
    clientTools: { type: ["array", "null"], maxItems: 20, items: ref("ClientToolDefinitionInput"), description: "本回合可用的客户端工具定义；仅当前请求生效，不跨回合持久保存，且在计划模式/目标模式/插队模式下受限。 / Client-side tool definitions available for this turn only; not persisted across turns and restricted in plan, goal, and steer modes." },
    clientContext: { oneOf: [ref("ClientContextInput"), { type: "null" }], description: "宿主当前状态快照（如表单值与修订号），每回合动态注入模型消息而不写入系统提示词。 / Current host state snapshot (such as form values and revision) injected dynamically per turn without mutating the system prompt." },
    placement: { oneOf: [ref("AgentMessagePlacementIntent"), { type: "null" }], description: "提交消息时请求的投递位置意图（QUEUE 或 STEER）；缺省按 QUEUE 排队，服务端可能按活动回合与模式限制降级为排队。 / Requested message placement intent (QUEUE or STEER); defaults to QUEUE and may fall back to queueing depending on turn state and mode restrictions." },
    elementAnnotations: { type: ["array", "null"], maxItems: 10, items: ref("ElementAnnotationInput"), description: "结构化界面元素批注列表（最多 10 条，仅开启元素批注能力的宿主渠道允许传入）。 / Structured UI element annotations (at most 10 items; accepted only on hosts with element annotations enabled)." },
    selectedSkills: { type: ["array", "null"], maxItems: 5, items: ref("SelectedSkillInput"), description: "本条消息主动指定的技能列表（最多 5 项，仅作用于本轮，由服务端按真实注册表权威校验）。 / Skills explicitly selected for this turn (at most 5 items, scoped to the current turn and validated by the server)." },
    planApprovalResume: { oneOf: [ref("PlanApprovalResumeInput"), { type: "null" }], description: "计划审批断线或超时后的结构化继续处理载荷（仅已有会话可用，不可降级排队）。 / Structured continuation payload after a plan approval disconnects or times out (existing conversations only; cannot fall back to queueing)." },
  });
  Object.assign(schemas.AgentsConfig.properties, {
    conversationSchedule: nullable(ref("ConversationScheduleConfig")),
    speech: nullable(ref("AgentsSpeechConfig")),
    asrConfigId: nullable(long),
    imageToolsetCapabilities: nullable(ref("ImageToolsetFrontendCapabilities")),
  });
  Object.assign(schemas.AiChatSubmission.properties, {
    placement: nullable(enumeration("STEERING")),
    parentMessageId: nullable(str),
  });
  schemas.ConversationUserMessage.properties.text = nullable(str);
  schemas.ConversationUserMessage.properties.referenceConversations = array(ref("ConversationReference"));
  schemas.ConversationUserMessage.properties.imageEditIntents = nullable(array(ref("ImageEditIntent")));
  schemas.ConversationUserMessage.properties.elementAnnotations = { ...array(ref("ElementAnnotation")), description: "本条用户消息关联的界面元素批注列表；未开启元素批注能力的渠道返回空列表。 / Structured UI element annotations attached to this user message; empty when element annotations are disabled." };
  schemas.ConversationUserMessage.properties.selectedSkills = { ...array(ref("SelectedSkillView")), description: "本条用户消息显式选择的技能公开视图列表。 / Public views of skills explicitly selected for this user message." };
  schemas.ConversationUserMessage.properties.turnMode = { ...nullable(ref("UserMessageTurnMode")), description: "本条用户消息的单轮显式模式回执（PLAN / GOAL）；普通消息为 null。 / Explicit single-turn mode receipt (PLAN or GOAL); null for normal messages." };
  Object.assign(schemas.ConversationMessage.properties, {
    executionStartedTime: nullable(date), terminalTime: nullable(date), placement: nullable(enumeration("STEERING")),
  });
  schemas.WorkspaceFile.properties.mimeType = nullable(str);
  Object.assign(schemas.WorkspaceFile.properties, { contentMd5: str, contentSha256: nullable(str) });
  schemas.SubagentTask.properties.kind = enumeration("ASYNC_SUBAGENT", "COLLABORATION_CHILD");
  Object.assign(schemas.SubagentTaskSync.properties, {
    collaborationChildren: array(ref("CollaborationChildSummary")), collaborationPollingRequired: bool,
  });
  Object.assign(schemas.GeneratePreSignedUrlInput.properties, {
    metadata: { type: ["object", "null"], additionalProperties: true },
  });
  schemas.AiChatStreamInput.properties.messageId.maxLength = 64;
  schemas.AgentsConfig.properties.goal = nullable(ref("AgentGoalConfig"));
  schemas.ConversationConfig.properties.planMode = { ...bool, default: false };
  schemas.ConversationConfig.properties.imageToolsetCapabilities = nullable(ref("ImageToolsetFrontendCapabilities"));
  schemas.ConversationConfig.required = ["lastChatModelSpec", "planMode"];
  Object.assign(schemas.ConversationSummary.properties, { groupId: nullable(long), groupName: nullable(str) });
  schemas.ConversationSummaryList.properties.page = ref("PageInfo");
  schemas.ConversationSummaryList.required.push("page");
  delete schemas.ConversationUserMessage.properties.metadataRawJson;
  schemas.ConversationUserMessage.properties.metadata = {
    type: "object", additionalProperties: true,
    description: "消息来源定义的动态 JSON 元数据。 / Dynamic JSON metadata defined by the message source.",
  };
  schemas.ConversationUserMessage.required.push("metadata");
  for (const name of ["AiChatRequestBriefEvent", "AiChatResponseBriefEvent"]) delete schemas[name];
  schemas.AiChatBriefEvent.oneOf = schemas.AiChatBriefEvent.oneOf.filter((item) => !/AiChat(Request|Response)BriefEvent$/.test(item.$ref));
  delete schemas.AiChatBriefEvent.discriminator.mapping["chat-client-request"];
  delete schemas.AiChatBriefEvent.discriminator.mapping["chat-client-response"];
  for (const path of Object.keys(spec.paths)) if (path.includes("/shares")) delete spec.paths[path];
  for (const name of Object.keys(schemas)) if (name.startsWith("ConversationShare")) delete schemas[name];

  spec.paths[`${prefix}/conversations`].get.parameters = [pathParam("channelId"),
    queryParam("current", { ...int, minimum: 0, default: 0 }),
    queryParam("size", { ...int, minimum: 1, maximum: 100, default: 30 }),
    queryParam("status", { ...enumeration("ACTIVE", "ARCHIVED", "ALL"), default: "ACTIVE" }),
    queryParam("keyword", { ...str, maxLength: 255 }, false, "标题子串。 / Title substring."),
    queryParam("groupFilter", { ...enumeration("ALL", "UNGROUPED", "GROUP"), default: "ALL" }),
    queryParam("groupId", long, false, "groupFilter 为 GROUP 时必填。 / Required when groupFilter is GROUP."),
    queryParam("pinned", bool, false, "置顶筛选；为空表示不筛选。 / Pinned filter; empty means no filter."),
  ];
  spec.paths[`${prefix}/conversations/{conversationId}/title`].patch.responses = {
    ...spec.paths[`${prefix}/conversations/{conversationId}/title`].patch.responses,
    "200": { description: "Successful response", content: { "application/json": { schema: ref("ConversationMetadata") } } },
  };
  delete spec.paths[`${prefix}/conversations/{conversationId}/title`].patch.responses["202"];
  add("post", "/presign", "createOpenApiToken", "Configuration", "201", "OpenApiToken");
  add("get", "/conversations/{conversationId}", "getConversationSummary", "Conversations", "200", "ConversationSummary", { parameters: conversation });
  add("get", "/conversation-groups", "listConversationGroups", "Conversations", "200", "ConversationGroupList");
  add("post", "/conversation-groups", "createConversationGroup", "Conversations", "201", "ConversationGroup", { body: "ConversationGroupNameInput" });
  add("patch", "/conversation-groups/{groupId}", "renameConversationGroup", "Conversations", "200", "ConversationGroup", { parameters: [pathParam("groupId", "int64")], body: "ConversationGroupNameInput" });
  add("delete", "/conversation-groups/{groupId}", "deleteConversationGroup", "Conversations", "200", "ConversationGroupDeleted", { parameters: [pathParam("groupId", "int64")] });
  add("patch", "/conversations/{conversationId}/group", "moveConversationToGroup", "Conversations", "200", "ConversationMetadata", { parameters: conversation, body: "UpdateConversationGroupInput" });
  add("get", "/conversations/{conversationId}/messages/sync", "syncConversationMessages", "Messages", "200", "ConversationMessageSync", { parameters: [...conversation,
    queryParam("afterMessageId", { ...str, minLength: 1, maxLength: 64 }), queryParam("size", { ...int, minimum: 1, maximum: 50, default: 50 })] });
  add("get", "/conversations/{conversationId}/messages/{messageId}/plan/status", "getMessagePlanStatus", "Interactions", "200", "PlanStatus", { parameters: [...conversation, pathParam("messageId")] });
  add("get", "/conversations/{conversationId}/goal", "getGoal", "Chat", "200", "AgentGoalView", { parameters: conversation });
  add("get", "/conversations/{conversationId}/goal/history", "getGoalHistory", "Chat", "200", "AgentGoalHistory", { parameters: [...conversation, queryParam("page", { ...int, default: 0 }), queryParam("size", { ...int, default: 20 })] });
  add("patch", "/conversations/{conversationId}/goal", "editGoal", "Chat", "200", "AgentGoal", { parameters: conversation, body: "EditAgentGoalInput" });
  for (const action of ["pause", "resume", "clear"]) add("post", `/conversations/{conversationId}/goal/${action}`, `${action}Goal`, "Chat", "201", "AgentGoal", { parameters: conversation, body: "AgentGoalRefInput" });
  // 1.1.0：OpenAPI 渠道补齐日程、语音、协作子会话、执行状态、排队调整与工作区版本。
  const listParams = [
    queryParam("current", { ...int, minimum: 0 }),
    queryParam("size", { ...int, minimum: 0, maximum: 1000, default: 30 }),
    queryParam("orderBy", array(str)),
    queryParam("orderDirection", { ...enumeration("ASC", "DESC"), default: "ASC" }),
    queryParam("orderNullHandling", { ...enumeration("NATIVE", "NULLS_FIRST", "NULLS_LAST"), default: "NATIVE" }),
    queryParam("keyword", str),
  ];
  add("post", "/speech/transcriptions", "transcribeSpeech", "Chat", "201", "SpeechTranscription", { body: "SpeechTranscriptionInput" });
  add("get", "/conversations/{conversationId}/schedules", "listConversationSchedules", "Conversations", "200", "ConversationSchedulePage", { parameters: [...conversation,
    queryParam("page", { ...int, minimum: 0, default: 0 }), queryParam("size", { ...int, minimum: 1, maximum: 100, default: 20 }), queryParam("includeTerminal", { ...bool, default: false })] });
  add("get", "/conversations/{conversationId}/schedules/{scheduleUk}", "getConversationSchedule", "Conversations", "200", "ConversationSchedule", { parameters: [...conversation, pathParam("scheduleUk")] });
  add("get", "/conversations/{conversationId}/schedules/{scheduleUk}/fires", "listConversationScheduleFires", "Conversations", "200", "ConversationScheduleFirePage", { parameters: [...conversation, pathParam("scheduleUk"),
    queryParam("page", { ...int, minimum: 0, default: 0 }), queryParam("size", { ...int, minimum: 1, maximum: 100, default: 20 })] });
  add("post", "/conversations/{conversationId}/schedules/{scheduleUk}/pause", "pauseConversationSchedule", "Conversations", "201", "ConversationSchedule", { parameters: [...conversation, pathParam("scheduleUk")], body: "PauseConversationScheduleInput" });
  add("post", "/conversations/{conversationId}/schedules/{scheduleUk}/resume", "resumeConversationSchedule", "Conversations", "201", "ConversationSchedule", { parameters: [...conversation, pathParam("scheduleUk")], body: "ResumeConversationScheduleInput" });
  add("patch", "/conversations/{conversationId}/schedules/{scheduleUk}", "updateConversationSchedule", "Conversations", "200", "ConversationSchedule", { parameters: [...conversation, pathParam("scheduleUk")], body: "UpdateConversationScheduleInput" });
  add("post", "/conversations/{conversationId}/schedules/{scheduleUk}/cancel", "cancelConversationSchedule", "Conversations", "201", "ConversationSchedule", { parameters: [...conversation, pathParam("scheduleUk")], body: "CancelConversationScheduleInput" });
  add("get", "/conversation-reference-candidates", "listConversationReferenceCandidates", "Conversations", "200", "ConversationReferenceCandidateList", { parameters: [
    queryParam("currentConversationId", str), queryParam("query", str),
    queryParam("limit", { ...int, minimum: 1, maximum: 50, default: 20 })] });
  add("get", "/conversations/{conversationId}/execution", "getConversationExecution", "Conversations", "200", "ConversationExecutionState", { parameters: conversation });
  add("get", "/conversations/{conversationId}/collaboration/children/{childConversationId}", "getCollaborationChildConversation", "Messages", "200", "CollaborationChildConversation", { parameters: [...conversation, pathParam("childConversationId"), ...listParams, queryParam("hideInlinedSteering", { ...bool, default: false })] });
  add("post", "/conversations/{conversationId}/collaboration/children/{childConversationId}/events/batch", "getCollaborationChildEventsBatch", "Messages", "201", "AiChatEventsBatch", { parameters: [...conversation, pathParam("childConversationId")], body: "AiChatEventsBatchInput" });
  add("get", "/conversations/{conversationId}/collaboration/children/{childConversationId}/messages/sync", "syncCollaborationChildMessages", "Messages", "200", "ConversationMessageSync", { parameters: [...conversation, pathParam("childConversationId"),
    queryParam("afterMessageId", { ...str, minLength: 1, maxLength: 64 }), queryParam("size", { ...int, minimum: 1, maximum: 50, default: 50 })] });
  add("patch", "/conversations/{conversationId}/messages/{messageId}/queue", "updateQueuedMessage", "Messages", "200", "ConversationMessage", { parameters: [...conversation, pathParam("messageId")], body: "AgentQueueActionInput" });
  add("get", "/conversations/{conversationId}/workspace/files/versions", "listWorkspaceFileVersions", "Workspace", "200", "WorkspaceFileVersionPage", { parameters: [...conversation, ...listParams,
    queryParam("path", { ...str, minLength: 1, maxLength: 1024 }, true), queryParam("includeDeleted", { ...bool, default: true })] });
  // 1.2.0：客户端工具挂起状态查询与结果提交端点（均返回 200 OK）。
  add("get", "/client-tool/{callId}/status", "getClientToolStatus", "Interactions", "200", "ClientToolCallStatusOutput", { parameters: [
    pathParam("callId"), queryParam("conversationId", { ...str, minLength: 1, maxLength: 64 }, true), queryParam("messageId", { ...str, minLength: 1, maxLength: 64 }, true)] });
  add("post", "/client-tool/result", "submitClientToolResult", "Interactions", "200", "ClientToolResultOutput", { body: "ClientToolResultInput" });
  const hmac = spec.security[0];
  const tokenUsage = "十分钟内有效的一次性渠道令牌，绑定签发时的渠道和用户身份。截止 expiresAt 前仅能认证一个新请求；认证成功即消费，业务失败不退还。每次新请求、重试或 SSE/WebSocket 重连都必须重新签发，不得缓存复用。使用 X-OpenAPI-Token，与所有 HMAC 鉴权头互斥，不能用于 presign。 / A single-use channel token valid for ten minutes, bound to the issuing channel and user. It authenticates only one new request before expiresAt and is consumed on successful authentication even if the business operation fails. Obtain a fresh token for every new request, retry, or SSE/WebSocket reconnection; never cache or reuse it. Send X-OpenAPI-Token without any HMAC authentication headers; tokens cannot call presign.";
  schemas.OpenApiToken.description = tokenUsage;
  schemas.OpenApiToken.properties.token.description = "一次性令牌原文，不得写入日志。 / Single-use token; never log its value.";
  schemas.OpenApiToken.properties.expiresAt.description = "未消费令牌的截止时间，不代表截止前可以重复使用。 / Deadline for an unused token, not a reusable session lifetime.";
  spec.components.securitySchemes.OpenApiToken = { type: "apiKey", in: "header", name: "X-OpenAPI-Token", description: tokenUsage };
  spec.security.push({ OpenApiToken: [] });
  const presign = spec.paths[`${prefix}/presign`].post;
  presign.security = [hmac];
  presign.responses["201"].headers = { "Cache-Control": { schema: { type: "string", const: "no-store" } } };
  const descriptions = {
    createOpenApiToken: ["签发一次性短期渠道令牌 / Create a single-use short-lived channel token", "仅接受 AK/SK 签名且请求体必须为空；返回 token 和 expiresAt。" + tokenUsage.split(" / ")[0], "Requires AK/SK signing with an empty request body; returns token and expiresAt. " + tokenUsage.split(" / ")[1]],
    getConversationSummary: ["读取会话摘要 / Get conversation summary", "按会话标识恢复当前用户的会话摘要。", "Restore the current user's conversation summary by ID."],
    listConversationGroups: ["查询会话分组 / List conversation groups", "一次读取当前用户作用域下的完整分组目录。", "Read the complete group directory for the current user."],
    createConversationGroup: ["创建会话分组 / Create conversation group", "去除名称首尾空白后创建分组，名称最多 60 字符。", "Create a group after trimming the name; names are limited to 60 characters."],
    renameConversationGroup: ["重命名会话分组 / Rename conversation group", "更新当前用户的分组名称。", "Update the name of a group owned by the current user."],
    deleteConversationGroup: ["删除会话分组 / Delete conversation group", "删除分组并将会话移回未分组，返回移动数量。", "Delete the group and move its conversations to ungrouped; return the moved count."],
    moveConversationToGroup: ["移动会话分组 / Move conversation to group", "必须显式提供 groupId；null 表示移回未分组。", "Supply groupId explicitly; null moves the conversation to ungrouped."],
    syncConversationMessages: ["增量同步消息 / Sync conversation messages", "按公开消息游标读取新增消息；无新增时保留原游标。", "Read new public messages after a cursor; retain the cursor if no new messages exist."],
    getMessagePlanStatus: ["查询消息计划审批状态 / Get message plan status", "使用 conversationId 和 messageId 检查计划审批是否仍在等待。", "Check whether plan approval is pending using conversationId and messageId."],
    getGoal: ["读取当前目标 / Get current goal", "无当前目标时返回 goal=null。", "Return goal=null when no current goal exists."],
    getGoalHistory: ["查询目标历史 / Get goal history", "分页读取当前会话的目标历史。", "Read paged goal history for the conversation."],
    editGoal: ["编辑目标 / Edit goal", "携带 goalId 和 goalRevision 更新目标正文，不改变激活状态；陈旧版本返回 409，失效目标返回 410。", "Update the objective with goalId and goalRevision without changing activation; stale revisions return 409 and invalidated goals return 410."],
    pauseGoal: ["暂停目标 / Pause goal", "携带目标标识与版本，暂停并撤销自动续跑授权。", "Pause the identified goal at the expected revision and revoke automatic continuation."],
    resumeGoal: ["恢复目标 / Resume goal", "携带目标标识与版本，恢复目标并重新授予自动续跑授权。", "Resume the identified goal at the expected revision and authorize automatic continuation."],
    clearGoal: ["清除目标 / Clear goal", "携带目标标识与版本，清除目标并保留墓碑。", "Clear the identified goal at the expected revision and preserve its tombstone."],
    getClientToolStatus: ["查询客户端工具挂起状态 / Get client-tool call status", "断线重连或页面刷新回放历史事件时，按 callId 确认该客户端工具调用是否仍处于等待状态（pending=true）。", "Verify whether a client-tool call is still pending after reconnecting or replaying history before executing it locally."],
    submitClientToolResult: ["提交客户端工具执行结果 / Submit client-tool execution result", "将本地执行结果（及可选 updatedContext、updatedTools）以 200 OK 回传给服务端唤醒 Agent 推理；重复或超时提交返回 accepted=false。", "Return the local client-tool execution result (and optional updatedContext and updatedTools) with 200 OK to resume Agent execution; duplicate or expired calls return accepted=false."],
  };
  for (const [id, [summary, zh, en]] of Object.entries(descriptions)) {
    summaries[id] = summary;
    guides[id] = { use: { zh, en }, prerequisite: { zh: "有效渠道身份；会话资源必须属于当前用户。", en: "Valid channel identity; conversation resources must belong to the current user." }, effect: { zh, en }, next: { zh: "根据返回的权威状态更新客户端。", en: "Update the client using the returned authoritative state." } };
  }
  for (const action of ["edit", "pause", "resume", "clear"]) {
    const method = action === "edit" ? "patch" : "post";
    const path = `${prefix}/conversations/{conversationId}/goal${action === "edit" ? "" : `/${action}`}`;
    for (const status of ["409", "410"]) spec.paths[path][method].responses[status] = { $ref: "#/components/responses/Error" };
  }
  for (const [path, method] of [
    [prefix, "post"],
    [`${prefix}/conversations/{conversationId}`, "post"],
    [`${prefix}/conversations/{conversationId}/messages/{messageId}/queue`, "patch"],
  ]) {
    spec.paths[path][method].responses["409"] = { $ref: "#/components/responses/Error" };
  }
  spec.info.description += "\n\n短期令牌 / Short-lived tokens: " + tokenUsage + " POST /chat/presign uses an empty AK/SK-signed request. Keep OPENAPI_SK on a trusted server.\n\nWebSocket: GET /chat/conversations/{conversationId}/stream/ws?messageId=... upgrades the connection; the full prefix is /api/agents/channel/openapi/v1/{channelId}. Authenticate with HMAC, X-OpenAPI-Token, or the xlt-openapi-token.<token> WebSocket subprotocol. A fresh token is required for every new connection; expiry limits connection authentication, not the lifetime of an established stream. Internal chat-client-request and chat-client-response events are excluded from the public protocol.";
  guides.updateConversationTitle.effect = { zh: "同步更新标题并返回权威会话元数据。", en: "Update the title and return authoritative conversation metadata." };
}
