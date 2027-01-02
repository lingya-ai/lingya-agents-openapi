import { updateChannelContract } from "./channel-contract.mjs";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import YAML from "yaml";
import { groupGuides, operationGuides, formatOperationDescription } from "./documentation-data.mjs";
import { createCanonicalRequest, signCanonicalRequest } from "./hmac.mjs";

const root = new URL("../", import.meta.url);
const contractDir = new URL("openapi/", root);
await mkdir(contractDir, { recursive: true });

const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const jsonResponse = (description, schema) => ({
  description,
  content: { "application/json": { schema } },
});
const emptyResponse = (description) => ({ description });
const body = (schema, required = true) => ({
  required,
  content: { "application/json": { schema } },
});
const pathParam = (name, format) => ({
  name,
  in: "path",
  required: true,
  schema: format === "int64" ? { type: "integer", format } : { type: "string", minLength: 1 },
  ...(name === "channelId" ? { "x-lingya-sdk-bound-from": "channelId" } : {}),
});
const queryParam = (name, schema = { type: "string" }, required = false, description) => ({
  name,
  in: "query",
  required,
  schema,
  ...(description ? { description } : {}),
});
const headerParam = (name, description) => ({
  name,
  in: "header",
  required: false,
  schema: { type: "string" },
  description,
});
const pageParams = [
  queryParam("current", { type: "integer", format: "int32", minimum: 0 }),
  queryParam("size", { type: "integer", format: "int32", minimum: 0, maximum: 1000, default: 30 }),
  queryParam("orderBy", { type: "array", items: { type: "string" } }),
  queryParam("orderDirection", { type: "string", enum: ["ASC", "DESC"], default: "ASC" }),
  queryParam("orderNullHandling", { type: "string", enum: ["NATIVE", "NULLS_FIRST", "NULLS_LAST"], default: "NATIVE" }),
  queryParam("keyword"),
];

const schemas = {
  CodeMessage: {
    type: "object",
    required: ["code", "message"],
    properties: { code: { type: "string" }, message: { type: "string" } },
  },
  FieldError: {
    type: "object",
    required: ["field", "message"],
    properties: { field: { type: "string" }, message: { type: "string" } },
  },
  ValidationError: {
    type: "object",
    required: ["code", "message", "fields"],
    properties: {
      code: { type: "string" },
      message: { type: "string" },
      fields: { type: "array", items: ref("FieldError") },
    },
  },
  PageInfo: {
    type: "object",
    required: ["current", "size", "total"],
    properties: {
      current: { type: "integer", format: "int32", minimum: 0 },
      size: { type: "integer", format: "int32", minimum: 0 },
      total: { type: "integer", format: "int64", minimum: 0 },
    },
  },
  ChatModelSpec: {
    type: "object",
    properties: {
      provider: { type: "string" }, model: { type: "string" }, keyGroupId: { type: "integer", format: "int64" },
    },
    additionalProperties: true,
  },
  AttachmentExtension: {
    type: "object",
    required: ["ext", "media"],
    properties: {
      ext: { type: "string" },
      media: { type: "string" },
    },
  },
  ThinkingLevel: {
    type: "string",
    enum: ["MINIMAL", "LOW", "MEDIUM", "HIGH", "XHIGH", "MAX"],
    description: "平台统一标准逻辑思考等级（按推理强度由低到高有序排列）。 / Canonical platform thinking intensity level ordered from lowest to highest.",
  },
  ThinkingCapabilityConfig: {
    type: "object",
    additionalProperties: false,
    required: ["alwaysOn", "supportedLevels"],
    properties: {
      alwaysOn: { type: "boolean" },
      supportedLevels: { type: "array", items: ref("ThinkingLevel") },
      defaultLevel: { oneOf: [ref("ThinkingLevel"), { type: "null" }] },
    },
  },
  DefaultModel: {
    type: "object",
    required: ["keyGroupId", "model"],
    properties: {
      keyGroupId: { type: "integer", format: "int64" },
      model: { type: "string" },
      thinking: { oneOf: [{ type: "boolean" }, { type: "null" }] },
      thinkingLevel: { oneOf: [ref("ThinkingLevel"), { type: "null" }] },
    },
  },
  ChatModelConfig: {
    type: "object",
    required: ["maker", "modelName", "modelLabel", "modelDescription", "maxContextTokens", "maxOutputTokens", "supportImage", "supportVideo", "thinkingMode"],
    properties: {
      maker: { type: "string" },
      modelName: { type: "string" },
      modelLabel: { type: "string" },
      modelDescription: { type: "string" },
      maxContextTokens: { type: "integer", format: "int32" },
      maxOutputTokens: { type: "integer", format: "int32" },
      supportImage: { type: "boolean" },
      supportVideo: { type: "boolean" },
      thinkingMode: { type: "boolean" },
      thinkingConfig: { oneOf: [ref("ThinkingCapabilityConfig"), { type: "null" }] },
    },
  },
  ModelKeyGroup: {
    type: "object",
    required: ["keyGroupId", "keyGroupName", "models"],
    properties: {
      keyGroupId: { type: "integer", format: "int64" },
      keyGroupName: { type: "string" },
      models: { type: "array", items: ref("ChatModelConfig") },
    },
  },
  ModelConfig: {
    type: "object",
    required: ["defaultModel", "modelKeyGroups"],
    properties: {
      defaultModel: { oneOf: [ref("DefaultModel"), { type: "null" }] },
      modelKeyGroups: { type: "array", items: ref("ModelKeyGroup") },
    },
  },
  AiChatFileRef: {
    type: "object",
    required: ["fileId"],
    properties: { fileId: { type: "integer", format: "int64" }, fileName: { type: "string" } },
    additionalProperties: true,
  },
  AiChatInput: {
    type: "object",
    properties: {
      query: { type: "string", description: "用户消息内容；只上传附件时可为空串，query 与 files 至少一个非空。 / Message text; may be empty when sending attachments only. At least one of query or files must be non-empty." },
      conversationId: { type: ["string", "null"] },
      chatModelSpec: { oneOf: [ref("ChatModelSpec"), { type: "null" }] },
      files: { type: ["array", "null"], items: ref("AiChatFileRef") },
    },
  },
  AiChatStreamInput: {
    type: "object",
    required: ["messageId"],
    properties: { messageId: { type: "string", minLength: 1 } },
  },
  AiChatSubmission: {
    type: "object",
    required: ["conversationId", "messageId", "disposition", "status"],
    properties: {
      conversationId: { type: "string" }, messageId: { type: "string" },
      disposition: { type: "string", description: "Dispatch disposition. Unknown future values must be preserved." },
      status: { type: "string", description: "Persisted message status. Unknown future values must be preserved." },
    },
  },
  AgentsConfig: {
    type: "object",
    required: ["modelConfig", "supportAttachmentExt", "maxAttachmentCount"],
    properties: {
      modelConfig: ref("ModelConfig"),
      supportAttachmentExt: { type: "array", items: ref("AttachmentExtension") },
      maxAttachmentCount: { type: "integer", format: "int32", minimum: 0 },
    },
  },
  ConversationConfig: {
    type: "object",
    properties: { lastChatModelSpec: { oneOf: [ref("ChatModelSpec"), { type: "null" }] } },
  },
  ConversationSummary: {
    type: "object",
    required: ["conversationId"],
    properties: {
      conversationId: { type: "string" }, title: { type: ["string", "null"] }, status: { type: "string" },
      createdTime: { type: "string", format: "date-time" }, lastUpdateTime: { type: "string", format: "date-time" },
    },
    additionalProperties: true,
  },
  ConversationSummaryList: {
    type: "object", required: ["records"],
    properties: { records: { type: "array", items: ref("ConversationSummary") } },
  },
  ConversationStats: {
    type: "object",
    required: ["publishId", "totalConversations", "activeConversations", "totalMessages", "totalTokens", "avgMessagesPerConversation"],
    properties: {
      publishId: { type: "string" }, totalConversations: { type: "integer", format: "int64" },
      activeConversations: { type: "integer", format: "int64" }, totalMessages: { type: "integer", format: "int64" },
      totalTokens: { type: "integer", format: "int64" }, avgMessagesPerConversation: { type: "number", format: "double" },
    },
  },
  ConversationIds: {
    type: "object", required: ["conversationIds"],
    properties: { conversationIds: { type: "array", items: { type: "string" } } },
  },
  ConversationActivityBatchInput: {
    type: "object", required: ["conversationIds"],
    properties: { conversationIds: { type: "array", minItems: 1, maxItems: 1000, items: { type: "string", minLength: 1, maxLength: 64 } } },
  },
  ConversationActivity: {
    type: "object", required: ["conversationId", "hasUnreadCompletion"],
    properties: {
      conversationId: { type: "string" }, executionStatus: { type: ["string", "null"] },
      activeMessageId: { type: ["string", "null"] }, executionEpoch: { type: ["integer", "null"], format: "int64" },
      executionStartedTime: { type: ["string", "null"], format: "date-time" }, latestTerminalMessageId: { type: ["string", "null"] },
      latestTerminalTime: { type: ["string", "null"], format: "date-time" }, hasUnreadCompletion: { type: "boolean" },
    },
  },
  ConversationActivityList: {
    type: "object", required: ["records"], properties: { records: { type: "array", items: ref("ConversationActivity") } },
  },
  ConversationReadReceiptInput: {
    type: "object", required: ["messageId"], properties: { messageId: { type: "string", minLength: 1, maxLength: 64 } },
  },
  ConversationReadReceipt: { allOf: [ref("ConversationActivity")] },
  ConversationContextUsage: {
    type: "object",
    properties: {
      usedTokens: { type: "integer", format: "int64" }, maxTokens: { type: "integer", format: "int64" },
      usageRatio: { type: "number", format: "double" },
    }, additionalProperties: true,
  },
  ConversationTitle: {
    type: "object", required: ["title"],
    properties: { title: { type: "string" }, generating: { type: "boolean", default: false } }, additionalProperties: true,
  },
  ConversationTitleInput: {
    type: "object", required: ["title"], properties: { title: { type: "string", minLength: 1, maxLength: 255 } },
  },
  ConversationStatusInput: {
    type: "object", required: ["status"], properties: { status: { type: "string" } },
  },
  ConversationUserMessage: {
    type: "object", properties: { query: { type: "string" }, files: { type: "array", items: ref("AiChatFileRef") } }, additionalProperties: true,
  },
  ConversationMessage: {
    type: "object", required: ["messageId", "userMessage", "inputTokens", "outputTokens", "totalTokens", "status", "createdTime", "lastUpdateTime"],
    properties: {
      messageId: { type: "string" }, userMessage: ref("ConversationUserMessage"), inputTokens: { type: "integer", format: "int64" },
      outputTokens: { type: "integer", format: "int64" }, totalTokens: { type: "integer", format: "int64" },
      executionTimeMillis: { type: "integer", format: "int64" }, processingSteps: { type: "integer" }, totalToolCalls: { type: "integer" },
      status: { type: "string" }, createdTime: { type: "string", format: "date-time" }, lastUpdateTime: { type: "string", format: "date-time" },
      executionType: { type: "string" }, parentMessageId: { type: ["string", "null"] },
    }, additionalProperties: true,
  },
  ConversationMessagePage: {
    type: "object", required: ["records", "page"],
    properties: { records: { type: "array", items: ref("ConversationMessage") }, page: ref("PageInfo") },
  },
  AsyncTask: {
    type: "object", required: ["asyncTaskId", "status"],
    properties: { asyncTaskId: { type: "string" }, status: { type: "string" }, createdTime: { type: "string", format: "date-time" } },
    additionalProperties: true,
  },
  AsyncTaskPage: {
    type: "object", required: ["records", "page"], properties: { records: { type: "array", items: ref("AsyncTask") }, page: ref("PageInfo") },
  },
  AiChatEventsBatchInput: {
    type: "object", required: ["conversationId", "messageIds"],
    properties: { conversationId: { type: "string", minLength: 1 }, messageIds: { type: "array", minItems: 1, maxItems: 50, items: { type: "string", minLength: 1 } } },
  },
  ChatStreamProbeInput: {
    type: "object", required: ["probeId"], properties: { probeId: { type: "string", pattern: "^[A-Za-z0-9_-]{1,80}$" } },
  },
  ChatStreamProbeEvent: {
    type: "object", required: ["probeId", "sequence", "serverElapsedMs"],
    properties: { probeId: { type: "string" }, sequence: { type: "integer" }, serverElapsedMs: { type: "integer", format: "int64" } },
  },
  BaseAiChatBriefEvent: {
    type: "object", required: ["type"], properties: { type: { type: "string" } }, additionalProperties: true,
  },
  AiChatTextBriefEvent: {
    allOf: [ref("BaseAiChatBriefEvent"), { type: "object", required: ["message"], properties: { message: { type: "string" } } }],
  },
  AiChatErrorBriefEvent: {
    allOf: [ref("BaseAiChatBriefEvent"), { type: "object", required: ["message"], properties: { type: { const: "error" }, message: { type: "string" } } }],
  },
  AiChatUserQueryBriefEvent: {
    allOf: [ref("BaseAiChatBriefEvent"), { type: "object", required: ["query"], properties: { type: { const: "user-query" }, query: { type: "string" }, attachments: { type: ["array", "null"], items: { type: "object", additionalProperties: true } } } }],
  },
  AiChatToolExecutionBriefEvent: {
    allOf: [ref("BaseAiChatBriefEvent"), { type: "object", required: ["toolCallId", "toolName", "status"], properties: { type: { const: "tool-execution" }, toolCallId: { type: "string" }, toolName: { type: "string" }, status: { type: "string" }, action: { type: "string" }, summary: { type: ["string", "null"] }, extension: { type: ["object", "null"], additionalProperties: true } } }],
  },
  AiChatAwaitingInputBriefEvent: {
    allOf: [ref("BaseAiChatBriefEvent"), { type: "object", required: ["questionId", "conversationId", "messageId", "question", "options", "multiple", "timeoutSeconds"], properties: { type: { const: "tool-execution-awaiting-user-input" }, questionId: { type: "string" }, conversationId: { type: "string" }, messageId: { type: "string" }, question: { type: "string" }, questionDetails: { type: "string" }, options: { type: "array", items: { type: "string" } }, multiple: { type: "boolean" }, timeoutSeconds: { type: "integer" }, expiresAt: { type: ["string", "null"], format: "date-time" }, serverNow: { type: ["string", "null"], format: "date-time" } } }],
  },
  AiChatSubAgentCallBriefEvent: {
    allOf: [ref("BaseAiChatBriefEvent"), { type: "object", required: ["toolCallId", "toolName", "subAgentConversationId", "subAgentMessageId"], properties: { type: { const: "tool-execution-sub-agent-call" }, toolCallId: { type: "string" }, toolName: { type: "string" }, subAgentConversationId: { type: "string" }, subAgentMessageId: { type: "string" } } }],
  },
  AiChatCompactorWarningBriefEvent: {
    allOf: [ref("BaseAiChatBriefEvent"), { type: "object", required: ["level", "warning"], properties: { type: { const: "compactor-warning" }, level: { type: "string" }, warning: { type: "string" } } }],
  },
  AiChatEndBriefEvent: {
    allOf: [ref("BaseAiChatBriefEvent"), { type: "object", properties: { type: { const: "end" }, totalTokens: { type: "integer", format: "int64" }, artifacts: { type: "array", items: { type: "object", additionalProperties: true } }, nonFileArtifacts: { type: "array", items: { type: "object", additionalProperties: true } } }, additionalProperties: true }],
  },
  AiChatObjectBriefEvent: { allOf: [ref("BaseAiChatBriefEvent"), { type: "object", additionalProperties: true }] },
  AiChatBriefEvent: {
    oneOf: [ref("AiChatTextBriefEvent"), ref("AiChatErrorBriefEvent"), ref("AiChatUserQueryBriefEvent"), ref("AiChatToolExecutionBriefEvent"), ref("AiChatAwaitingInputBriefEvent"), ref("AiChatSubAgentCallBriefEvent"), ref("AiChatCompactorWarningBriefEvent"), ref("AiChatEndBriefEvent"), ref("AiChatObjectBriefEvent")],
    discriminator: {
      propertyName: "type",
      mapping: {
        message: "#/components/schemas/AiChatTextBriefEvent", think: "#/components/schemas/AiChatTextBriefEvent",
        error: "#/components/schemas/AiChatErrorBriefEvent", "user-query": "#/components/schemas/AiChatUserQueryBriefEvent",
        "tool-execution": "#/components/schemas/AiChatToolExecutionBriefEvent",
        "tool-execution-awaiting-user-input": "#/components/schemas/AiChatAwaitingInputBriefEvent",
        "tool-execution-sub-agent-call": "#/components/schemas/AiChatSubAgentCallBriefEvent",
        "compactor-warning": "#/components/schemas/AiChatCompactorWarningBriefEvent", end: "#/components/schemas/AiChatEndBriefEvent",
        start: "#/components/schemas/AiChatObjectBriefEvent", "manual-interrupt": "#/components/schemas/AiChatObjectBriefEvent",
        "compressor-context-start": "#/components/schemas/AiChatObjectBriefEvent", "compressor-context-end": "#/components/schemas/AiChatObjectBriefEvent",
        "chat-client-request": "#/components/schemas/AiChatObjectBriefEvent", "chat-client-response": "#/components/schemas/AiChatObjectBriefEvent",
      },
    },
  },
  AiChatBriefEventList: {
    type: "object", required: ["records"], properties: { records: { type: "array", items: ref("AiChatBriefEvent") } },
  },
  AiChatEventsBatch: {
    type: "object", properties: { messages: { type: "array", items: { type: "object", additionalProperties: true } }, skipped: { type: "array", items: { type: "object", additionalProperties: true } } }, additionalProperties: true,
  },
  ConversationShareInput: {
    type: "object", properties: { password: { type: ["string", "null"], pattern: "^[0-9]{6}$" }, expiresAt: { type: ["string", "null"], format: "date-time" } },
  },
  ConversationShare: {
    type: "object", required: ["shareId"], properties: { shareId: { type: "integer", format: "int64" }, url: { type: "string", format: "uri" }, expiresAt: { type: ["string", "null"], format: "date-time" } }, additionalProperties: true,
  },
  ConversationShareList: { type: "object", required: ["records"], properties: { records: { type: "array", items: ref("ConversationShare") } } },
  PlanApprovalInput: {
    type: "object", required: ["conversationId", "messageId", "approved"],
    properties: {
      conversationId: { type: "string", minLength: 1 },
      messageId: { type: "string", minLength: 1 },
      approved: { type: "boolean" },
      feedback: { type: ["string", "null"], maxLength: 4000, description: "审批附带说明（批准时的微调约束或拒绝时的修改意见，最多 4000 字符）。 / Optional approval feedback (refinements when approving or revision notes when rejecting, up to 4000 characters)." },
    },
  },
  OperationResult: { type: "object", required: ["success"], properties: { success: { type: "boolean" }, message: { type: ["string", "null"] } }, additionalProperties: true },
  PlanStatus: { type: "object", required: ["pending", "status"], properties: { pending: { type: "boolean" }, status: { type: "string" } } },
  UserInputStatus: {
    type: "object", required: ["pending"],
    properties: {
      pending: { type: "boolean" },
      question: { type: ["string", "null"] },
      questionDetails: { type: ["string", "null"] },
      options: { type: ["array", "null"], items: ref("AskUserQuestionOption") },
      multiple: { type: ["boolean", "null"] },
      questions: {
        type: ["array", "null"],
        items: ref("AskUserQuestionItem"),
        description: "单卡多题完整问题列表（仅 pending=true 时返回）；顶层 question/options/multiple 保持首题兼容投影。 / Full list of questions for multi-question cards (returned when pending=true); top-level question/options/multiple remain a first-question compatibility projection.",
      },
    },
  },
  UserInputAnswerInput: {
    type: "object", required: ["conversationId", "messageId", "questionId", "selectedOptions"],
    properties: {
      conversationId: { type: "string", minLength: 1 },
      messageId: { type: "string", minLength: 1 },
      questionId: { type: "string", minLength: 1 },
      selectedOptions: { type: "array", items: { type: "string" } },
      customInput: { type: ["string", "null"] },
      answers: {
        type: ["array", "null"],
        items: ref("AskUserQuestionItemAnswer"),
        description: "单卡多题场景的逐题回答列表；非空时长度必须与待回答问题数一致，提交逐题回答时 selectedOptions 传空列表。 / Per-question answers for multi-question cards; when non-empty, its length must match the pending questions and selectedOptions should be empty.",
      },
    },
  },
  GeneratePreSignedUrlInput: {
    type: "object",
    required: ["fileName", "module", "contentMd5"],
    properties: {
      fileName: { type: "string", maxLength: 255 },
      module: {
        type: "string",
        pattern: "^ai-chat-attachments$",
        example: "ai-chat-attachments",
        description: "Registered file module for public Agent chat attachments.",
      },
      contentMd5: { type: "string", maxLength: 64 },
      fileId: { type: ["integer", "null"], format: "int64" },
      metadata: { type: ["object", "null"], additionalProperties: true },
    },
  },
  GeneratePreSignedUrlOutput: { type: "object", required: ["url"], properties: { url: { type: "string", format: "uri" }, fileUk: { type: ["string", "null"] }, headers: { type: "object", additionalProperties: { type: "string" } } }, additionalProperties: true },
  ConfirmUploadInput: { type: "object", required: ["fileUk", "contentMd5"], properties: { fileUk: { type: "string", maxLength: 128 }, contentMd5: { type: "string", maxLength: 64 } } },
  CreateFileInput: { type: "object", required: ["fileName", "contentMd5"], properties: { fileName: { type: "string", maxLength: 255 }, contentMd5: { type: "string", maxLength: 128 } } },
  AgentFile: { type: "object", required: ["id", "fileName"], properties: { id: { type: "integer", format: "int64" }, fileName: { type: "string" }, contentMd5: { type: ["string", "null"] }, size: { type: ["integer", "null"], format: "int64" }, contentType: { type: ["string", "null"] } }, additionalProperties: true },
  FileExists: { type: "object", required: ["exists"], properties: { exists: { type: "boolean" } } },
  PreSignedReadUrl: { type: "object", required: ["url"], properties: { url: { type: "string", format: "uri" }, expiresAt: { type: ["string", "null"], format: "date-time" } }, additionalProperties: true },
  ReturnedReference: { type: "object", required: ["citationType", "referenceId"], properties: { citationType: { type: "string" }, referenceId: { type: "integer", format: "int64" } } },
  CitationMetadata: { type: "object", required: ["citationType", "referenceId"], properties: { citationType: { type: "string" }, referenceId: { type: "integer", format: "int64" }, title: { type: ["string", "null"] }, content: { type: ["string", "null"] } }, additionalProperties: true },
  CitationMetadataList: { type: "object", required: ["records"], properties: { records: { type: "array", items: ref("CitationMetadata") } } },
  WorkspaceArtifactList: { type: "object", properties: { files: { type: "array", items: ref("AgentFile") }, nonFileArtifacts: { type: "array", items: { type: "object", additionalProperties: true } } }, additionalProperties: true },
  SqlQueryResultPage: { type: "object", properties: { columns: { type: "array", items: { type: "object", additionalProperties: true } }, records: { type: "array", items: { type: "array", items: {} } }, page: ref("PageInfo") }, additionalProperties: true },
  SqlChartDataset: { type: "object", additionalProperties: true },
};

const nullable = (schema) => ({ oneOf: [schema, { type: "null" }] });
const stringEnum = (...values) => ({ type: "string", enum: values });
const arrayOf = (schema) => ({ type: "array", items: schema });
const objectOf = (required, properties) => ({
  type: "object",
  additionalProperties: false,
  required,
  properties,
});

// These overrides mirror the concrete DTOs returned by AbstractAgentsController.
// Keeping them beside the contract generator makes an untyped fallback visible in review.
Object.assign(schemas, {
  ConversationActivity: objectOf(["conversationId", "executionStatus", "hasUnreadCompletion", "requiresUserConfirmation"], {
    conversationId: { type: "string" }, executionStatus: { type: "string" }, activeMessageId: nullable({ type: "string" }),
    executionEpoch: nullable({ type: "string" }), executionStartedTime: nullable({ type: "string", format: "date-time" }),
    latestTerminalMessageId: nullable({ type: "string" }), latestTerminalTime: nullable({ type: "string", format: "date-time" }),
    hasUnreadCompletion: { type: "boolean" }, requiresUserConfirmation: { type: "boolean" },
  }),
  ConversationReadReceipt: objectOf(["conversationId", "executionStatus", "hasUnreadCompletion"], {
    conversationId: { type: "string" }, executionStatus: { type: "string" }, activeMessageId: nullable({ type: "string" }),
    executionEpoch: nullable({ type: "string" }), executionStartedTime: nullable({ type: "string", format: "date-time" }),
    latestTerminalMessageId: nullable({ type: "string" }), latestTerminalTime: nullable({ type: "string", format: "date-time" }),
    hasUnreadCompletion: { type: "boolean" },
  }),
  ChatModelSpec: objectOf(["keyGroupId", "model"], {
    keyGroupId: { type: "integer", format: "int64", minimum: 1 },
    model: { type: "string", minLength: 1 },
    thinking: nullable({ type: "boolean" }),
    thinkingLevel: nullable(ref("ThinkingLevel")),
    stopSequences: nullable(arrayOf({ type: "string" })),
    temperature: nullable({ type: "number", format: "double", minimum: 0, maximum: 2 }),
    maxTokens: nullable({ type: "integer", format: "int32", minimum: 1 }),
    topP: nullable({ type: "number", format: "double", minimum: 0, maximum: 1 }),
    topK: nullable({ type: "integer", format: "int32", minimum: 1 }),
    frequencyPenalty: nullable({ type: "number", format: "double", minimum: -2, maximum: 2 }),
    presencePenalty: nullable({ type: "number", format: "double", minimum: -2, maximum: 2 }),
  }),
  AiChatFileRef: objectOf(["id"], {
    id: { type: "integer", format: "int64" },
  }),
  ConversationSummary: objectOf(
    ["conversationId", "conversationType", "titleState", "status", "messageCount", "totalTokens", "totalInputTokens", "totalOutputTokens", "usage", "createdTime", "lastUpdateTime"],
    {
      conversationId: { type: "string" },
      conversationType: { type: "string" },
      title: nullable({ type: "string" }),
      titleState: { type: "string" },
      status: { type: "string" },
      messageCount: { type: "integer", format: "int32", minimum: 0 },
      totalTokens: { type: "integer", format: "int64", minimum: 0 },
      totalInputTokens: { type: "integer", format: "int64", minimum: 0 },
      totalOutputTokens: { type: "integer", format: "int64", minimum: 0 },
      usage: ref("Usage"),
      createdTime: { type: "string", format: "date-time" },
      lastUpdateTime: { type: "string", format: "date-time" },
    },
  ),
  ConversationContextUsage: objectOf(
    ["systemPromptTokens", "sessionMessageTokens", "maxContextTokens", "toolDefinitionTokens", "protocolReserveTokens", "activeContextTokens", "requestedOutputTokens", "messageAssemblyReserveTokens", "requiredContextTokens", "calculationSource"],
    {
      systemPromptTokens: { type: "integer", format: "int32", minimum: 0 },
      sessionMessageTokens: { type: "integer", format: "int32", minimum: 0 },
      maxContextTokens: { type: "integer", format: "int32", minimum: 0 },
      toolDefinitionTokens: { type: "integer", format: "int32", minimum: 0 },
      protocolReserveTokens: { type: "integer", format: "int32", minimum: 0 },
      activeContextTokens: { type: "integer", format: "int64", minimum: 0 },
      requestedOutputTokens: { type: "integer", format: "int32", minimum: 0 },
      messageAssemblyReserveTokens: { type: "integer", format: "int32", minimum: 0 },
      requiredContextTokens: { type: "integer", format: "int64", minimum: 0 },
      activeUsageRatio: nullable({ type: "number", format: "double" }),
      requiredUsageRatio: nullable({ type: "number", format: "double" }),
      calculationSource: { type: "string" },
      providerConfirmedInputTokens: nullable({
        type: "integer",
        format: "int64",
        minimum: 0,
        description: "供应商最近一次真实计费回报确认的纯输入 Token 数；无有效锚点时为 null。 / Provider-confirmed input token count from the latest billing anchor; null when unavailable.",
      }),
    },
  ),
  ConversationTitle: objectOf(["conversationId", "titleState"], {
    conversationId: { type: "string" },
    title: nullable({ type: "string" }),
    titleState: { type: "string" },
  }),
  InputTokenBreakdown: objectOf(["observedInputTokens", "uncachedInputTokens", "cachedInputTokens"], {
    observedInputTokens: { type: "integer", format: "int64", minimum: 0 },
    uncachedInputTokens: { type: "integer", format: "int64", minimum: 0 },
    cachedInputTokens: { type: "integer", format: "int64", minimum: 0 },
    cacheCreationInputTokens: nullable({ type: "integer", format: "int64", minimum: 0 }),
  }),
  Usage: objectOf(["inputTokens", "outputTokens", "totalTokens"], {
    inputTokens: { type: "integer", format: "int64", minimum: 0 },
    outputTokens: { type: "integer", format: "int64", minimum: 0 },
    totalTokens: { type: "integer", format: "int64", minimum: 0, readOnly: true },
    inputTokenBreakdown: nullable(ref("InputTokenBreakdown")),
    reasoningTokens: nullable({ type: "integer", format: "int64", minimum: 0 }),
    cacheHitRate: nullable({ type: "number", format: "double", readOnly: true }),
    inputBreakdownCoverageRate: nullable({ type: "number", format: "double", readOnly: true }),
  }),
  EventUsage: objectOf(["inputTokens", "outputTokens", "totalTokens"], {
    inputTokens: { type: "integer", format: "int64", minimum: 0 },
    outputTokens: { type: "integer", format: "int64", minimum: 0 },
    totalTokens: { type: "integer", format: "int64", minimum: 0, readOnly: true },
    promptTokens: nullable({ type: "integer", format: "int64", minimum: 0, description: "输入 Token 数的兼容别名（过渡期双写）。 / Compatibility alias of inputTokens emitted during transition." }),
    completionTokens: nullable({ type: "integer", format: "int64", minimum: 0, description: "输出 Token 数的兼容别名（过渡期双写）。 / Compatibility alias of outputTokens emitted during transition." }),
    inputTokenBreakdown: nullable(ref("InputTokenBreakdown")),
    reasoningTokens: nullable({ type: "integer", format: "int64", minimum: 0 }),
  }),
  MediaAttachment: objectOf(["fileId", "path", "fileSize", "fileName", "mimeType"], {
    fileId: { type: "integer", format: "int64" },
    path: { type: "string" },
    fileSize: { type: "integer", format: "int64", minimum: 0 },
    fileName: { type: "string" },
    mimeType: { type: "string" },
  }),
  MultimodalMediaAttachment: objectOf(["fileName", "mimeType", "data"], {
    fileName: { type: "string" },
    mimeType: { type: "string" },
    data: { type: "string" },
  }),
  ConversationUserMessage: objectOf(["text", "executionType", "type"], {
    text: { type: "string" },
    multimodalAttachments: nullable(arrayOf(ref("MultimodalMediaAttachment"))),
    attachments: nullable(arrayOf(ref("MediaAttachment"))),
    metadataRawJson: nullable({ type: "string", contentMediaType: "application/json" }),
    executionType: { type: "string" },
    type: { type: "string", const: "USER" },
  }),
  ConversationMessage: objectOf(
    ["messageId", "userMessage", "inputTokens", "outputTokens", "totalTokens", "usage", "executionTimeMillis", "processingSteps", "totalToolCalls", "status", "createdTime", "lastUpdateTime", "executionType"],
    {
      messageId: { type: "string" }, userMessage: ref("ConversationUserMessage"),
      inputTokens: { type: "integer", format: "int64", minimum: 0 }, outputTokens: { type: "integer", format: "int64", minimum: 0 },
      totalTokens: { type: "integer", format: "int64", minimum: 0 }, usage: ref("Usage"),
      executionTimeMillis: { type: "integer", format: "int64", minimum: 0 }, processingSteps: { type: "integer", format: "int32", minimum: 0 },
      totalToolCalls: { type: "integer", format: "int32", minimum: 0 }, status: { type: "string" },
      createdTime: { type: "string", format: "date-time" }, lastUpdateTime: { type: "string", format: "date-time" },
      executionType: { type: "string" }, parentMessageId: nullable({ type: "string" }),
    },
  ),
  AsyncTask: objectOf(
    ["taskId", "taskType", "title", "status", "resultAvailable", "cancellable", "originConversationId", "originMessageId", "originToolId", "originToolName", "targetMessageId", "notificationStatus", "createdTime", "lastUpdateTime", "trackingStatus"],
    {
      taskId: { type: "string" }, taskType: { type: "string" }, title: { type: "string" }, status: { type: "string" },
      progressPercent: nullable({ type: "integer", format: "int32", minimum: 0, maximum: 100 }), phase: nullable({ type: "string" }),
      statusMessage: nullable({ type: "string" }), resultAvailable: { type: "boolean" }, cancellable: { type: "boolean" },
      failureCode: nullable({ type: "string" }), failureMessage: nullable({ type: "string" }), originConversationId: { type: "string" },
      originMessageId: { type: "string" }, originToolId: { type: "string" }, originToolName: { type: "string" }, targetMessageId: { type: "string" },
      notificationStatus: { type: "string" }, notificationMessageId: nullable({ type: "string" }), createdTime: { type: "string", format: "date-time" },
      startedTime: nullable({ type: "string", format: "date-time" }), completedTime: nullable({ type: "string", format: "date-time" }),
      lastUpdateTime: { type: "string", format: "date-time" }, trackingStatus: { type: "string" },
      trackingFailureCode: nullable({ type: "string" }), lastPollError: nullable({ type: "string" }),
    },
  ),
  AgentAsyncTaskSync: objectOf(["activeTasks", "notificationMessages", "nextMessageId", "hasMore", "pollingRequired"], {
    activeTasks: arrayOf(ref("AsyncTask")), notificationMessages: arrayOf(ref("ConversationMessage")),
    nextMessageId: nullable({ type: "string" }), hasMore: { type: "boolean" }, pollingRequired: { type: "boolean" },
  }),
  SubagentTask: objectOf(
    ["taskId", "description", "subagentType", "status", "parentConversationId", "parentMessageId", "resultAvailable", "artifactCount", "notificationStatus", "createdTime", "lastUpdateTime", "cancellable"],
    {
      taskId: { type: "string" }, description: { type: "string" }, subagentType: { type: "string" }, status: { type: "string" },
      phase: nullable({ type: "string" }),
      parentConversationId: { type: "string" }, parentMessageId: { type: "string" }, childConversationId: nullable({ type: "string" }),
      childMessageId: nullable({ type: "string" }), resultAvailable: { type: "boolean" }, artifactCount: { type: "integer", format: "int32", minimum: 0 },
      notificationStatus: { type: "string" }, failureCode: nullable({ type: "string" }), failureMessage: nullable({ type: "string" }),
      createdTime: { type: "string", format: "date-time" }, startedTime: nullable({ type: "string", format: "date-time" }),
      completedTime: nullable({ type: "string", format: "date-time" }), lastUpdateTime: { type: "string", format: "date-time" },
      cancellable: { type: "boolean" },
    },
  ),
  SubagentTaskPage: objectOf(["records", "page"], { records: arrayOf(ref("SubagentTask")), page: ref("PageInfo") }),
  SubagentTaskSync: objectOf(["activeTasks", "changedTasks", "nextCursor", "pollingRequired", "hasUnreadTerminalResults"], {
    activeTasks: arrayOf(ref("SubagentTask")), changedTasks: arrayOf(ref("SubagentTask")), nextCursor: nullable({ type: "string" }),
    pollingRequired: { type: "boolean" }, hasUnreadTerminalResults: { type: "boolean" },
  }),
  SubagentTaskArtifact: objectOf(["artifactId", "name", "deliveryStatus", "issueCodes", "recoverable"], {
    artifactId: { type: "string" }, name: { type: "string" }, mimeType: nullable({ type: "string" }), size: nullable({ type: "integer", format: "int64", minimum: 0 }),
    relativePath: nullable({ type: "string" }), deliveryStatus: { type: "string", enum: ["NOT_APPLICABLE", "UNVALIDATED", "ACCEPTED", "ACCEPTED_WITH_WARNINGS", "BLOCKED"] },
    issueCodes: arrayOf({ type: "string" }), recoverable: { type: "boolean" },
  }),
  SubagentTaskResult: objectOf(["task", "artifacts", "inputTokens", "outputTokens", "nonFileArtifacts"], {
    task: ref("SubagentTask"), resultText: nullable({ type: "string" }), artifacts: arrayOf(ref("SubagentTaskArtifact")),
    inputTokens: { type: "integer", format: "int64", minimum: 0 }, outputTokens: { type: "integer", format: "int64", minimum: 0 },
    nonFileArtifacts: arrayOf(ref("WorkspaceNonFileArtifact")),
  }),
  GeneratePreSignedUrlInput: objectOf(["fileName", "module", "contentMd5"], {
    fileName: { type: "string", maxLength: 255 }, module: { type: "string", const: "ai-chat-attachments", maxLength: 50 },
    contentMd5: { type: "string", maxLength: 64 }, fileId: nullable({ type: "integer", format: "int64" }),
    sizeBytes: nullable({ type: "integer", format: "int64", minimum: 0 }),
  }),
  GeneratePreSignedUrlOutput: objectOf(["support"], {
    support: { type: "boolean" }, fileUk: nullable({ type: "string" }), url: nullable({ type: "string", format: "uri" }),
    uploadMethod: stringEnum("PUT", "POST_FORM"),
    formFields: { type: "object", additionalProperties: { type: "string" } },
    maximumBytes: nullable({ type: "integer", format: "int64", minimum: 0 }),
  }),
  AgentFile: objectOf(["id", "fileName", "createdTime", "lastUpdateTime"], {
    id: { type: "integer", format: "int64" }, fileName: { type: "string" }, contentMd5: nullable({ type: "string" }),
    size: nullable({ type: "integer", format: "int64", minimum: 0 }), createdTime: { type: "string", format: "date-time" },
    lastUpdateTime: { type: "string", format: "date-time" },
  }),
  PreSignedReadUrl: objectOf(["url"], { url: { type: "string", format: "uri" } }),
  ReturnedReference: objectOf(["citationType", "referenceId"], { citationType: { type: "string" }, referenceId: { type: "integer", format: "int64" } }),
  CitationMetadata: objectOf(["type", "referenceId", "sourceDeleted"], {
    type: { type: "string" }, referenceId: { type: "integer", format: "int64" },
    title: nullable({ type: "string" }), description: nullable({ type: "string" }),
    sourceDeleted: { type: "boolean", description: "来源知识库是否已软删除。 / Whether the source knowledge item has been soft-deleted." },
  }),
  WorkspaceFile: objectOf(["fileId", "relativePath", "size", "fileName", "mimeType", "lastUpdateTime"], {
    fileId: { type: "integer", format: "int64" },
    relativePath: { type: "string" }, size: { type: "integer", format: "int64", minimum: 0 }, fileName: { type: "string" },
    mimeType: { type: "string" }, lastUpdateTime: { type: "string", format: "date-time" },
  }),
  WorkspaceNonFileArtifact: objectOf(["artifactId", "kind", "title", "description", "lastUpdateTime"], {
    artifactId: { type: "integer", format: "int64" }, kind: { type: "string" }, title: { type: "string" }, description: { type: "string" },
    lastUpdateTime: { type: "string", format: "date-time" }, previewUrl: nullable({ type: "string", format: "uri" }),
    htmlPageAuthoringMode: nullable(stringEnum("SOURCE", "DIAGRAM")),
  }),
  WorkspaceFilePage: objectOf(["records", "page"], { records: arrayOf(ref("WorkspaceFile")), page: ref("PageInfo") }),
  WorkspaceArtifactList: objectOf(["fileArtifacts", "nonFileArtifacts"], {
    fileArtifacts: ref("WorkspaceFilePage"), nonFileArtifacts: arrayOf(ref("WorkspaceNonFileArtifact")),
  }),
  SqlResultColumnSchema: objectOf(["name", "type", "nullable"], {
    name: { type: "string" }, type: { type: "string" }, nullable: { type: "boolean" },
    precision: nullable({ type: "integer", format: "int32" }), scale: nullable({ type: "integer", format: "int32" }),
  }),
  SqlQueryResultRow: objectOf(["values"], { values: arrayOf(nullable({ type: "string" })) }),
  SqlQueryResultPage: objectOf(["resultId", "sql", "columns", "rowCount", "columnCount", "current", "size", "total", "records"], {
    resultId: { type: "string" }, sql: { type: "string" }, columns: arrayOf({ type: "string" }), rowCount: { type: "integer", format: "int64" },
    columnCount: { type: "integer", format: "int32" }, current: { type: "integer", format: "int32" }, size: { type: "integer", format: "int32" },
    total: { type: "integer", format: "int64" }, records: arrayOf(ref("SqlQueryResultRow")),
  }),
});

const chartColumn = (name, type, valueSchema) => objectOf(["name", "type", "values"], {
  name: { type: "string" }, type: { type: "string", enum: Array.isArray(type) ? type : [type] }, values: arrayOf(nullable(valueSchema)),
});
Object.assign(schemas, {
  StringChartColumn: chartColumn("StringChartColumn", "STRING", { type: "string" }),
  IntegerChartColumn: chartColumn("IntegerChartColumn", ["INTEGER", "LONG"], { type: "integer", format: "int64" }),
  DecimalChartColumn: chartColumn("DecimalChartColumn", "DECIMAL", { type: "string" }),
  DoubleChartColumn: chartColumn("DoubleChartColumn", "DOUBLE", { type: "number", format: "double" }),
  BooleanChartColumn: chartColumn("BooleanChartColumn", "BOOLEAN", { type: "boolean" }),
  LocalDateChartColumn: chartColumn("LocalDateChartColumn", "LOCAL_DATE", { type: "string", format: "date" }),
  LocalDateTimeChartColumn: chartColumn("LocalDateTimeChartColumn", "LOCAL_DATE_TIME", { type: "string", format: "local-date-time" }),
  LocalTimeChartColumn: chartColumn("LocalTimeChartColumn", "LOCAL_TIME", { type: "string", format: "time" }),
  InstantChartColumn: chartColumn("InstantChartColumn", "INSTANT", { type: "string", format: "date-time" }),
  ChartColumnData: {
    oneOf: ["String", "Integer", "Decimal", "Double", "Boolean", "LocalDate", "LocalDateTime", "LocalTime", "Instant"].map((kind) => ref(`${kind}ChartColumn`)),
    discriminator: { propertyName: "type", mapping: {
      STRING: "#/components/schemas/StringChartColumn", INTEGER: "#/components/schemas/IntegerChartColumn", LONG: "#/components/schemas/IntegerChartColumn",
      DECIMAL: "#/components/schemas/DecimalChartColumn", DOUBLE: "#/components/schemas/DoubleChartColumn", BOOLEAN: "#/components/schemas/BooleanChartColumn",
      LOCAL_DATE: "#/components/schemas/LocalDateChartColumn", LOCAL_DATE_TIME: "#/components/schemas/LocalDateTimeChartColumn",
      LOCAL_TIME: "#/components/schemas/LocalTimeChartColumn", INSTANT: "#/components/schemas/InstantChartColumn",
    } },
  },
  SqlChartDataset: objectOf(["resultId", "schema", "rowCount", "columns"], {
    resultId: { type: "string" }, schema: arrayOf(ref("SqlResultColumnSchema")), rowCount: { type: "integer", format: "int64" },
    columns: arrayOf(ref("ChartColumnData")),
  }),
});

const discriminatedObject = (propertyName, propertyValue, required, properties) => objectOf(
  [propertyName, ...required],
  { [propertyName]: { type: "string", const: propertyValue }, ...properties },
);
const messageMetadata = { metadataRawJson: nullable({ type: "string", contentMediaType: "application/json" }) };
Object.assign(schemas, {
  ToolCall: objectOf(["id", "type", "name", "arguments"], {
    id: { type: "string" }, type: { type: "string" }, name: { type: "string" }, arguments: { type: "string", contentMediaType: "application/json" },
  }),
  ToolResponse: objectOf(["id", "name", "status", "responseData", "metadataRawJson"], {
    id: { type: "string" }, name: { type: "string" }, status: { type: "string" }, responseData: { type: "string" },
    metadataRawJson: { type: "string", contentMediaType: "application/json" },
  }),
  SystemChatMessage: discriminatedObject("type", "SYSTEM", ["text"], { text: { type: "string" }, ...messageMetadata }),
  UserChatMessage: discriminatedObject("type", "USER", ["text"], {
    text: { type: "string" }, multimodalAttachments: nullable(arrayOf(ref("MultimodalMediaAttachment"))),
    attachments: nullable(arrayOf(ref("MediaAttachment"))), ...messageMetadata,
  }),
  AssistantChatMessage: discriminatedObject("type", "ASSISTANT", ["toolCalls"], {
    text: nullable({ type: "string" }), reasoningText: nullable({ type: "string" }), toolCalls: arrayOf(ref("ToolCall")), ...messageMetadata,
  }),
  ToolResponseChatMessage: discriminatedObject("type", "TOOL", ["responses"], { responses: arrayOf(ref("ToolResponse")), ...messageMetadata }),
  ChatMessage: {
    oneOf: [ref("SystemChatMessage"), ref("UserChatMessage"), ref("AssistantChatMessage"), ref("ToolResponseChatMessage")],
    discriminator: { propertyName: "type", mapping: {
      SYSTEM: "#/components/schemas/SystemChatMessage", USER: "#/components/schemas/UserChatMessage",
      ASSISTANT: "#/components/schemas/AssistantChatMessage", TOOL: "#/components/schemas/ToolResponseChatMessage",
    } },
  },
  ChatOptions: objectOf([], {
    model: nullable({ type: "string" }), frequencyPenalty: nullable({ type: "number", format: "double" }),
    maxTokens: nullable({ type: "integer", format: "int32" }), presencePenalty: nullable({ type: "number", format: "double" }),
    stopSequences: nullable(arrayOf({ type: "string" })), temperature: nullable({ type: "number", format: "double" }),
    topP: nullable({ type: "number", format: "double" }),
  }),
  ArtifactInfo: objectOf(["fileId", "fileSize", "fileName", "mimeType", "deliveryStatus", "issueCodes", "recoverable"], {
    fileId: { type: "integer", format: "int64" }, fileSize: { type: "integer", format: "int64", minimum: 0 }, fileName: { type: "string" },
    mimeType: { type: "string" }, relativePath: nullable({ type: "string" }), deliveryStatus: { type: "string" },
    issueCodes: arrayOf({ type: "string" }), recoverable: { type: "boolean" },
  }),
  AskUserQuestionOption: objectOf(["text", "recommended"], { text: { type: "string" }, recommended: { type: "boolean" } }),
  AskUserQuestionItem: objectOf(["question", "questionDetails", "options", "multiple"], {
    question: { type: "string", description: "单道问题的简短标题。 / Short title for a single question." },
    questionDetails: { type: "string", description: "该问题的详细说明（背景、影响与选择依据）。 / Detailed explanation for the question (context, impact, and decision criteria)." },
    options: { ...arrayOf(ref("AskUserQuestionOption")), description: "供用户选择的候选选项列表。 / Candidate options for the user to choose from." },
    multiple: { type: "boolean", description: "是否允许选择多个选项；false 表示单选。 / Whether multiple options may be selected; false means single-select." },
  }),
  AskUserQuestionItemAnswer: objectOf([], {
    question: { type: "string", default: "", description: "问题标题快照，便于回显与模型核对。 / Question title snapshot for display and model verification." },
    selectedOptions: { ...arrayOf({ type: "string" }), description: "用户在该题选择的预设选项；使用自定义输入时为空列表。 / Preset options selected for this question; empty when using custom input." },
    customInput: { ...nullable({ type: "string" }), description: "用户在该题填写的自定义输入；与 selectedOptions 互斥。 / Custom free-text input for this question; mutually exclusive with selectedOptions." },
  }),
  NormalizedMaskBox: objectOf(["x", "y", "width", "height"], {
    x: { type: "number", format: "double", minimum: 0, maximum: 1 },
    y: { type: "number", format: "double", minimum: 0, maximum: 1 },
    width: { type: "number", format: "double", minimum: 0, maximum: 1 },
    height: { type: "number", format: "double", minimum: 0, maximum: 1 },
  }),
  ImageEditIntent: objectOf(["sourcePath"], {
    sourcePath: { type: "string" },
    sourceFileId: nullable({ type: "integer", format: "int64" }),
    resolvedSourceFileId: nullable({ type: "integer", format: "int64" }),
    sourceFileName: nullable({ type: "string" }),
    sourceMimeType: nullable({ type: "string" }),
    sourceFileSize: nullable({ type: "integer", format: "int64", minimum: 0 }),
    editMode: stringEnum("REPAINT_SELECTED", "LOCK_SELECTED", "REFERENCE_EDIT"),
    maskBoxes: nullable(arrayOf(ref("NormalizedMaskBox"))),
    maskFileId: nullable({ type: "integer", format: "int64" }),
    maskPath: nullable({ type: "string" }),
    maskFileName: nullable({ type: "string" }),
    maskFileSize: nullable({ type: "integer", format: "int64", minimum: 0 }),
  }),
  ImageEditIntentInput: objectOf([], {
    sourcePath: nullable({ type: "string" }),
    sourceFileId: nullable({ type: "integer", format: "int64" }),
    editMode: { ...stringEnum("REPAINT_SELECTED", "LOCK_SELECTED", "REFERENCE_EDIT"), default: "REFERENCE_EDIT" },
    maskBoxes: nullable(arrayOf(ref("NormalizedMaskBox"))),
    maskFileId: nullable({ type: "integer", format: "int64" }),
  }),
  AiChatUserQueryBriefEvent: discriminatedObject("type", "user-query", ["query"], {
    query: { type: "string" }, attachments: nullable(arrayOf(ref("MediaAttachment"))),
    referenceConversations: { ...nullable(arrayOf(ref("ConversationReference"))), description: "本条用户消息显式引用的历史会话回执列表。 / Historical conversations explicitly referenced by this user message." },
    imageEditIntents: nullable(arrayOf(ref("ImageEditIntent"))),
    elementAnnotations: { ...nullable(arrayOf(ref("ElementAnnotation"))), description: "本条用户消息关联的界面元素批注列表。 / Structured UI element annotations attached to this user message." },
    selectedSkills: { ...nullable(arrayOf(ref("SelectedSkillView"))), description: "本条用户消息显式选择的技能公开视图列表。 / Public views of skills explicitly selected for this user message." },
    turnMode: { ...nullable(ref("UserMessageTurnMode")), description: "本条用户消息的单轮显式模式回执（PLAN / GOAL）；普通消息为 null。 / Explicit single-turn mode receipt (PLAN or GOAL); null for normal messages." },
    executionType: nullable(stringEnum("USER_MESSAGE", "ASYNC_TASK_NOTIFICATION", "SUBAGENT_ASYNC_EXECUTION", "SUBAGENT", "CONTEXT_COMPRESSION", "CONTEXT_INSPECTION", "COLLABORATION_TURN", "COLLABORATION_STEER", "COLLABORATION_NOTIFICATION", "GOAL_CONTINUATION", "SCHEDULE_WAKEUP")),
    createdTime: nullable({ type: "string", format: "date-time" }),
  }),
  AiChatUserSteerBriefEvent: discriminatedObject("type", "user-steer", ["steerMessageId", "query"], {
    steerMessageId: { type: "string" }, query: { type: "string" },
    attachments: nullable(arrayOf(ref("MediaAttachment"))),
    referenceConversations: nullable(arrayOf(ref("ConversationReference"))),
    imageEditIntents: nullable(arrayOf(ref("ImageEditIntent"))),
    elementAnnotations: { ...nullable(arrayOf(ref("ElementAnnotation"))), description: "本条插队用户消息关联的界面元素批注列表。 / Structured UI element annotations attached to this steering message." },
    selectedSkills: { ...nullable(arrayOf(ref("SelectedSkillView"))), description: "本条插队用户消息显式选择的技能公开视图列表。 / Public views of skills explicitly selected for this steering message." },
    executionType: nullable(stringEnum("USER_MESSAGE", "ASYNC_TASK_NOTIFICATION", "SUBAGENT_ASYNC_EXECUTION", "SUBAGENT", "CONTEXT_COMPRESSION", "CONTEXT_INSPECTION", "COLLABORATION_TURN", "COLLABORATION_STEER", "COLLABORATION_NOTIFICATION", "GOAL_CONTINUATION", "SCHEDULE_WAKEUP")),
    createdTime: nullable({ type: "string", format: "date-time" }),
  }),
  AiChatCompressorContextStartBriefEvent: discriminatedObject("type", "compressor-context-start", [], {}),
  AiChatCompressorContextEndBriefEvent: discriminatedObject("type", "compressor-context-end", [], {}),
  AiChatCompactorWarningBriefEvent: discriminatedObject("type", "compactor-warning", ["level", "warning"], {
    level: { type: "string" }, warning: { type: "string" },
  }),
  AiChatManualInterruptBriefEvent: discriminatedObject("type", "manual-interrupt", [], {}),
  AiChatErrorBriefEvent: discriminatedObject("type", "error", ["message"], {
    message: { type: "string" },
    terminalReason: nullable(stringEnum("COMPLETED", "EXECUTION_ERROR", "INTERRUPTED", "USER_INTERRUPTED", "SYSTEM_INTERRUPTED", "WORKSPACE_COMMIT_FAILED", "EXECUTION_LEASE_EXPIRED", "EXECUTION_DEADLINE_EXCEEDED", "TERMINAL_EVENT_RECONCILED", "TERMINAL_EVENT_MISSING_RECONCILED", "LEGACY_STATE_RECONCILED", "STEERED")),
  }),
  AiChatStartBriefEvent: discriminatedObject("type", "start", [], {}),
  AiChatThinkBriefEvent: discriminatedObject("type", "think", ["message"], { message: { type: "string" } }),
  AiChatRequestBriefEvent: discriminatedObject("type", "chat-client-request", ["messages"], {
    messages: arrayOf(ref("ChatMessage")), chatOptions: nullable(ref("ChatOptions")),
  }),
  AiChatResponseBriefEvent: discriminatedObject("type", "chat-client-response", ["assistantMessages", "usage"], {
    assistantMessages: arrayOf(ref("AssistantChatMessage")), usage: ref("Usage"),
  }),
  AiChatMessageBriefEvent: discriminatedObject("type", "message", ["message"], { message: { type: "string" } }),
  AiChatToolExecutionBriefEvent: discriminatedObject("type", "tool-execution", ["toolId", "toolName", "status", "action"], {
    toolId: { type: "string" }, toolName: { type: "string" }, status: { type: "string" }, action: { type: "string" },
    summary: nullable({ type: "string" }), extension: nullable(ref("ToolExtension")),
  }),
  AiChatSubAgentCallBriefEvent: discriminatedObject("type", "tool-execution-sub-agent-call", ["toolCallId", "toolName", "subAgentConversationId", "subAgentMessageId"], {
    toolCallId: { type: "string" }, toolName: { type: "string" }, subAgentConversationId: { type: "string" }, subAgentMessageId: { type: "string" },
  }),
  AiChatAwaitingInputBriefEvent: discriminatedObject("type", "tool-execution-awaiting-user-input", ["toolCallId", "toolName", "questionId", "question", "options", "multiple", "timeoutSeconds"], {
    toolCallId: { type: "string" }, toolName: { type: "string" }, questionId: { type: "string" }, question: { type: "string" },
    options: arrayOf(ref("AskUserQuestionOption")), multiple: { type: "boolean" }, serverNow: nullable({ type: "string", format: "date-time" }),
    timeoutSeconds: { type: "integer", format: "int32", minimum: 1 }, questionDetails: nullable({ type: "string" }),
    questions: { ...arrayOf(ref("AskUserQuestionItem")), description: "单卡多题完整问题列表；顶层 question/options/multiple 保持首题兼容投影，旧版事件缺少该字段时为空列表。 / Full list of questions for multi-question cards; top-level question/options/multiple keep a first-question compatibility projection, and legacy events default to an empty list." },
  }),
  AiChatAwaitingClientActionBriefEvent: discriminatedObject("type", "tool-execution-awaiting-client-action", ["callId", "toolCallId", "toolName", "arguments", "timeoutSeconds"], {
    callId: { type: "string" }, toolCallId: { type: "string" }, toolName: { type: "string" },
    arguments: {
      type: "object", additionalProperties: true,
      example: { baseRevision: "v1", ops: [{ op: "replace", path: "/amount", value: 500 }] },
      description: "模型传入客户端工具的结构化参数对象。 / Structured JSON arguments passed by the model to the client tool.",
    },
    serverNow: nullable({ type: "string", format: "date-time" }),
    timeoutSeconds: { type: "integer", format: "int32", minimum: 1 },
  }),
  KnowledgeEndCitationItem: objectOf(["type", "referenceId"], {
    type: { type: "string", description: "引用类型（CHUNK / ENTITY / CLAIM）。 / Citation type (CHUNK / ENTITY / CLAIM)." },
    referenceId: { type: "integer", format: "int64", description: "对应实体的真实主键 ID。 / Primary key ID of the referenced knowledge entity." },
    documentId: nullable({ type: "integer", format: "int64", description: "关联文档 ID（仅 CHUNK 类型非空）。 / Associated document ID (non-null for CHUNK citations)." }),
    knowledgeBaseId: nullable({ type: "integer", format: "int64", description: "关联知识库 ID。 / Associated knowledge base ID." }),
    versionId: nullable({ type: "integer", format: "int64", description: "关联知识版本 ID。 / Associated knowledge version ID." }),
  }),
  AiChatEndBriefEvent: discriminatedObject("type", "end", ["executionTimeMillis", "totalUsage", "artifacts", "nonFileArtifacts"], {
    executionTimeMillis: { type: "integer", format: "int64", minimum: 0 }, totalUsage: ref("EventUsage"),
    messageContextUsageRatio: nullable({ type: "number", format: "double" }), contextWindowUsage: nullable(ref("ConversationContextUsage")),
    artifacts: arrayOf(ref("ArtifactInfo")), nonFileArtifacts: arrayOf(ref("WorkspaceNonFileArtifact")),
    conflictPaths: arrayOf({ type: "string" }),
    knowledgeCitations: nullable(arrayOf(ref("KnowledgeEndCitationItem"))),
    citationValidationStatus: nullable({ type: "string", description: "知识引用白名单校验状态（PASSED / NORMALIZED / SANITIZED）；未触发时为 null。 / Knowledge citation whitelist validation status (PASSED / NORMALIZED / SANITIZED); null when not triggered." }),
    invalidCitationCount: nullable({ type: "integer", format: "int32", minimum: 0, description: "本轮检出的非法或幻觉引用数量；未触发时为 null。 / Number of invalid or hallucinated citations detected in this turn; null when not triggered." }),
    createdTime: nullable({ type: "string", format: "date-time" }),
  }),
  UnknownAiChatBriefEvent: objectOf(["type", "rawJson"], {
    type: { type: "string" }, rawJson: { type: "string", contentMediaType: "application/json" },
  }),
});

const eventKinds = [
  ["user-query", "AiChatUserQueryBriefEvent"], ["compressor-context-start", "AiChatCompressorContextStartBriefEvent"],
  ["compressor-context-end", "AiChatCompressorContextEndBriefEvent"], ["compactor-warning", "AiChatCompactorWarningBriefEvent"],
  ["manual-interrupt", "AiChatManualInterruptBriefEvent"], ["error", "AiChatErrorBriefEvent"], ["start", "AiChatStartBriefEvent"],
  ["think", "AiChatThinkBriefEvent"], ["chat-client-request", "AiChatRequestBriefEvent"], ["chat-client-response", "AiChatResponseBriefEvent"],
  ["message", "AiChatMessageBriefEvent"], ["tool-execution", "AiChatToolExecutionBriefEvent"],
  ["tool-execution-sub-agent-call", "AiChatSubAgentCallBriefEvent"],
  ["tool-execution-awaiting-user-input", "AiChatAwaitingInputBriefEvent"],
  ["tool-execution-awaiting-client-action", "AiChatAwaitingClientActionBriefEvent"], ["user-steer", "AiChatUserSteerBriefEvent"],
  ["end", "AiChatEndBriefEvent"],
];
schemas.AiChatBriefEvent = {
  oneOf: [...eventKinds.map(([, name]) => ref(name)), ref("UnknownAiChatBriefEvent")],
  discriminator: {
    propertyName: "type",
    mapping: Object.fromEntries(eventKinds.map(([type, name]) => [type, `#/components/schemas/${name}`])),
  },
};

const extensionContent = {
  PlanApprovalExtensionContent: objectOf(["previewFileId", "serverNow", "approvalTimeoutAt"], {
    previewFileId: { type: "integer", format: "int64" }, serverNow: { type: "string", format: "date-time" }, approvalTimeoutAt: { type: "string", format: "date-time" },
    approved: nullable({ type: "boolean" }), feedback: nullable({ type: "string" }),
  }),
  AskUserQuestionExtensionContent: objectOf(["selectedOptions"], {
    selectedOptions: arrayOf({ type: "string" }), customInput: nullable({ type: "string" }),
    answers: { ...arrayOf(ref("AskUserQuestionItemAnswer")), description: "单卡多题场景的逐题回答明细；旧版记录或整卡全局自由输入时为空列表。 / Per-question answer details for multi-question cards; empty for legacy records or whole-card custom input." },
  }),
  GeneratedImageItemInfo: objectOf(["fileId", "path", "fileName", "mimeType"], {
    fileId: { type: "integer", format: "int64" }, path: { type: "string" }, fileName: { type: "string" }, mimeType: { type: "string" },
    width: nullable({ type: "integer", format: "int32" }), height: nullable({ type: "integer", format: "int32" }),
  }),
  ImageToolsetFrontendCapabilities: objectOf(["enabled", "canReferenceEdit", "maxReferenceImages", "regionEditStrategy", "supportsLockRegion"], {
    enabled: { type: "boolean" }, canReferenceEdit: { type: "boolean" }, maxReferenceImages: { type: "integer", format: "int32", minimum: 0 },
    regionEditStrategy: stringEnum("DISABLED", "NONE", "BOX_GUIDED_PROMPT", "PIXEL_MASK"), supportsLockRegion: { type: "boolean" },
  }),
  ImageGenerationExtensionContent: objectOf(["fileId"], {
    fileId: { type: "integer", format: "int64" },
    fileIds: arrayOf({ type: "integer", format: "int64" }),
    items: arrayOf(ref("GeneratedImageItemInfo")),
    capabilities: nullable(ref("ImageToolsetFrontendCapabilities")),
  }),
  SqlQueryExtensionContent: objectOf(["sql"], { sql: { type: "string" } }),
  SqlQueryResultExtensionContent: objectOf(["resultId", "rowCount", "totalRowCount", "columnCount", "columns", "schema", "truncated", "limit"], {
    resultId: { type: "string" }, rowCount: { type: "integer", format: "int64" }, totalRowCount: { type: "integer", format: "int64" },
    columnCount: { type: "integer", format: "int32" }, columns: arrayOf({ type: "string" }), schema: arrayOf(ref("SqlResultColumnSchema")),
    truncated: { type: "boolean" }, limit: { type: "integer", format: "int32" },
  }),
  ChartNumberFormat: objectOf(["type", "decimalPlaces"], {
    type: { type: "string" }, currency: nullable({ type: "string" }), decimalPlaces: { type: "integer", format: "int32" }, valueScale: nullable({ type: "string" }),
  }),
  ChartBoxplotColumns: objectOf(["minColumn", "q1Column", "medianColumn", "q3Column", "maxColumn"], {
    minColumn: { type: "string", description: "预聚合箱线图最小值列名。 / Minimum value column name for precomputed boxplots." },
    q1Column: { type: "string", description: "预聚合箱线图第一四分位数（Q1）列名。 / First quartile (Q1) column name for precomputed boxplots." },
    medianColumn: { type: "string", description: "预聚合箱线图中位数列名。 / Median column name for precomputed boxplots." },
    q3Column: { type: "string", description: "预聚合箱线图第三四分位数（Q3）列名。 / Third quartile (Q3) column name for precomputed boxplots." },
    maxColumn: { type: "string", description: "预聚合箱线图最大值列名。 / Maximum value column name for precomputed boxplots." },
  }),
  ChartSeries: objectOf(["name", "valueColumn", "renderType", "axis", "numberFormat"], {
    name: { type: "string" }, valueColumn: { type: "string" },
    renderType: stringEnum("BAR", "LINE", "PIE", "AREA", "FUNNEL", "RADAR", "SCATTER", "HEATMAP", "BOXPLOT", "SANKEY"),
    axis: stringEnum("PRIMARY", "SECONDARY"), numberFormat: ref("ChartNumberFormat"), stack: nullable({ type: "string" }),
  }),
  ChartSpec: objectOf(["version", "type", "title", "orientation", "series", "legend", "dataZoom", "nullPolicy"], {
    version: { type: "integer", format: "int32" },
    type: stringEnum("BAR", "LINE", "BAR_LINE", "STACKED_BAR", "PIE", "AREA", "FUNNEL", "RADAR", "SCATTER", "HEATMAP", "BOXPLOT", "SANKEY"),
    title: { type: "string" },
    subtitle: nullable({ type: "string" }),
    categoryColumn: { ...nullable({ type: "string" }), description: "类目轴列名；无类目轴的 V2 图表（如散点图、桑基图、热力图）可省略或为 null。 / Category axis column name; omitted or null for V2 charts without a category axis (such as scatter, Sankey, or heatmap)." },
    categoryType: { ...nullable(stringEnum("CATEGORY", "TIME")), description: "类目轴类型（CATEGORY / TIME）；无类目轴的 V2 图表可省略或为 null。 / Category axis type (CATEGORY / TIME); omitted or null for V2 charts without a category axis." },
    orientation: stringEnum("VERTICAL", "HORIZONTAL"), series: arrayOf(ref("ChartSeries")), legend: { type: "boolean" },
    dataZoom: stringEnum("NONE", "AUTO"), nullPolicy: stringEnum("GAP", "ZERO", "REJECT"),
    xColumn: { ...nullable({ type: "string" }), description: "散点图或二维图表 X 轴列名（V2）。 / X-axis column name for scatter or 2D charts (V2)." },
    xAxisType: { ...nullable(stringEnum("VALUE", "TIME")), description: "散点图 X 轴语义类型（VALUE / TIME，V2）。 / Semantic X-axis type for scatter charts (VALUE / TIME, V2)." },
    xNumberFormat: { ...nullable(ref("ChartNumberFormat")), description: "散点图数值 X 轴格式化配置（V2）。 / Number formatting configuration for numeric X-axis in scatter charts (V2)." },
    yColumn: { ...nullable({ type: "string" }), description: "二维图表（如热力图）Y 轴列名（V2）。 / Y-axis column name for 2D charts such as heatmaps (V2)." },
    groupColumn: { ...nullable({ type: "string" }), description: "分组列名（如散点图系列分组，V2）。 / Grouping column name (such as series grouping in scatter charts, V2)." },
    sizeColumn: { ...nullable({ type: "string" }), description: "气泡图点大小绑定列名（V2）。 / Column name controlling point size in bubble/scatter charts (V2)." },
    labelColumn: { ...nullable({ type: "string" }), description: "数据点标签列名（V2）。 / Column name providing point labels (V2)." },
    boxplotMode: { ...nullable(stringEnum("RAW", "PRECOMPUTED")), description: "箱线图数据输入模式（RAW 原始明细 / PRECOMPUTED 预聚合五数，V2）。 / Boxplot data input mode (RAW detail rows or PRECOMPUTED five-number summary, V2)." },
    boxplotColumns: { ...nullable(ref("ChartBoxplotColumns")), description: "预聚合箱线图五数概括列绑定（V2）。 / Column bindings for precomputed boxplot five-number summaries (V2)." },
    sourceColumn: { ...nullable({ type: "string" }), description: "桑基图起点节点列名（V2）。 / Source node column name for Sankey diagrams (V2)." },
    targetColumn: { ...nullable({ type: "string" }), description: "桑基图终点节点列名（V2）。 / Target node column name for Sankey diagrams (V2)." },
    funnelSort: { ...nullable(stringEnum("NONE", "DESCENDING")), description: "漏斗图阶段排序方式（NONE 保持查询顺序 / DESCENDING 降序，V2）。 / Stage sorting mode for funnel charts (NONE to preserve query order, or DESCENDING, V2)." },
  }),
  ChartQualitySummary: objectOf(["nullValueCount", "nullValueColumns", "zeroFilledValueCount"], {
    nullValueCount: { type: "integer", format: "int64" }, nullValueColumns: arrayOf({ type: "string" }), zeroFilledValueCount: { type: "integer", format: "int64" },
  }),
  ChartTimeContext: objectOf(["asOfInstant", "tenantZoneId"], {
    asOfInstant: { type: "string", format: "date-time" }, tenantZoneId: { type: "string" },
  }),
  SqlChartResultExtensionContent: objectOf(["resultId", "rowCount", "columnCount", "columns", "schema", "chart", "qualitySummary", "timeContext"], {
    resultId: { type: "string" }, rowCount: { type: "integer", format: "int64" }, columnCount: { type: "integer", format: "int32" },
    columns: arrayOf({ type: "string" }), schema: arrayOf(ref("SqlResultColumnSchema")), chart: ref("ChartSpec"),
    qualitySummary: ref("ChartQualitySummary"), timeContext: ref("ChartTimeContext"),
  }),
  VariableBinding: objectOf(["name", "value"], { name: { type: "string" }, value: { type: "string" } }),
  MathFormulaExtensionContent: objectOf(["expression"], { expression: { type: "string" }, variables: nullable(arrayOf(ref("VariableBinding"))) }),
  MathResultExtensionContent: objectOf(["result"], { result: { type: "string" } }),
  JsRunScriptExtensionContent: objectOf(["script"], { script: { type: "string" } }),
  JsRunScriptResultExtensionContent: objectOf(["stdout"], { result: nullable({ type: "string" }), stdout: { type: "string" } }),
  SkillResourceExtensionContent: objectOf(["operationType", "filepath"], { operationType: { type: "string" }, filepath: { type: "string" } }),
  TaskSummary: objectOf(["id", "content", "status"], {
    id: { type: "string" }, content: { type: "string", description: "任务内容 / task content。" }, status: { type: "string" },
  }),
  TaskProgressExtensionContent: objectOf(["action", "total", "pending", "inProgress", "completed", "progressPercent", "tasks"], {
    action: { type: "string" },
    total: { type: "integer", format: "int32" }, pending: { type: "integer", format: "int32" }, inProgress: { type: "integer", format: "int32" },
    completed: { type: "integer", format: "int32" }, progressPercent: { type: "integer", format: "int32" }, tasks: arrayOf(ref("TaskSummary")),
  }),
  ConversationScheduleExtensionItem: objectOf(["scheduleUk", "kind", "status", "title", "zone", "revision"], {
    scheduleUk: { type: "string" }, kind: { type: "string" }, status: { type: "string" }, title: { type: "string" },
    fireAt: nullable({ type: "string" }), cron: nullable({ type: "string" }), zone: { type: "string" },
    nextFireTime: nullable({ type: "string" }), lastFireTime: nullable({ type: "string" }),
    revision: { type: "integer", format: "int64" },
  }),
  ConversationScheduleExtensionContent: objectOf(["operation", "schedules", "hasNext"], {
    operation: stringEnum("CREATE_ONCE", "CREATE_RECURRING", "LIST", "PAUSE", "RESUME", "EDIT", "CANCEL"),
    schedule: nullable(ref("ConversationScheduleExtensionItem")),
    schedules: arrayOf(ref("ConversationScheduleExtensionItem")),
    hasNext: { type: "boolean" },
  }),
  ChunkKnowledgeCitation: discriminatedObject("type", "CHUNK", ["chunkId", "score", "source"], {
    chunkId: { type: "integer", format: "int64" },
    score: { type: "number", format: "double" },
    source: stringEnum("VECTOR", "FULLTEXT", "HYBRID", "GRAPH", "TRAJECTORY", "DIRECT", "MULTI_HOP"),
    referenceId: { type: "integer", format: "int64" },
  }),
  EntityKnowledgeCitation: discriminatedObject("type", "ENTITY", ["entityId", "name", "entityType"], {
    entityId: { type: "integer", format: "int64" }, name: { type: "string" }, entityType: { type: "string" },
    description: nullable({ type: "string" }), referenceId: { type: "integer", format: "int64" },
  }),
  CommunityKnowledgeCitation: discriminatedObject("type", "COMMUNITY", ["communityId", "title"], {
    communityId: { type: "integer", format: "int64" }, title: { type: "string" },
    summary: nullable({ type: "string" }), referenceId: { type: "integer", format: "int64" },
  }),
  ClaimKnowledgeCitation: discriminatedObject("type", "CLAIM", ["claimId", "subject", "predicate"], {
    claimId: { type: "integer", format: "int64" }, subject: { type: "string" }, predicate: { type: "string" },
    value: nullable({ type: "string" }), referenceId: { type: "integer", format: "int64" },
  }),
  UnknownKnowledgeCitation: objectOf(["type", "rawJson"], {
    type: { type: "string" }, rawJson: { type: "string", contentMediaType: "application/json" },
  }),
  ClientToolExecutionExtensionContent: objectOf(["callId", "toolName", "outcome"], {
    callId: { type: "string" }, toolName: { type: "string" },
    outcome: stringEnum("SUCCESS", "ERROR", "REJECTED", "TIMEOUT", "INTERRUPTED"),
    summary: nullable({ type: "string", maxLength: 500 }),
  }),
};
Object.assign(schemas, extensionContent);

const knowledgeCitationKinds = [
  ["CHUNK", "ChunkKnowledgeCitation"], ["ENTITY", "EntityKnowledgeCitation"],
  ["COMMUNITY", "CommunityKnowledgeCitation"], ["CLAIM", "ClaimKnowledgeCitation"],
];
schemas.KnowledgeCitation = {
  oneOf: [...knowledgeCitationKinds.map(([, name]) => ref(name)), ref("UnknownKnowledgeCitation")],
  discriminator: {
    propertyName: "type",
    mapping: Object.fromEntries(knowledgeCitationKinds.map(([type, name]) => [type, `#/components/schemas/${name}`])),
  },
};

const extensionKinds = [
  ["planApproval", "PlanApprovalExtensionContent"], ["askUserQuestion", "AskUserQuestionExtensionContent"],
  ["imageGeneration", "ImageGenerationExtensionContent"], ["sqlQuery", "SqlQueryExtensionContent"],
  ["sqlQueryResult", "SqlQueryResultExtensionContent"], ["sqlChartResult", "SqlChartResultExtensionContent"],
  ["mathFormula", "MathFormulaExtensionContent"], ["mathResult", "MathResultExtensionContent"],
  ["jsRunScript", "JsRunScriptExtensionContent"], ["jsRunScriptResult", "JsRunScriptResultExtensionContent"],
  ["skillResource", "SkillResourceExtensionContent"], ["taskProgress", "TaskProgressExtensionContent"],
  ["conversationSchedule", "ConversationScheduleExtensionContent"],
  ["clientToolExecution", "ClientToolExecutionExtensionContent"],
];
for (const [category, content] of extensionKinds) {
  schemas[`${content.replace("Content", "")}ToolExtension`] = discriminatedObject("category", category, ["content", "specialRender"], {
    content: ref(content), specialRender: { type: "boolean" },
  });
}
schemas.KnowledgeCitationExtensionToolExtension = discriminatedObject("category", "knowledgeCitation", ["content", "specialRender"], {
  content: arrayOf(ref("KnowledgeCitation")), specialRender: { type: "boolean" },
});
schemas.UnknownToolExtension = objectOf(["category", "rawJson"], {
  category: { type: "string" }, rawJson: { type: "string", contentMediaType: "application/json" },
});
const toolExtensionEntries = [
  ...extensionKinds.map(([category, content]) => [category, `${content.replace("Content", "")}ToolExtension`]),
  ["knowledgeCitation", "KnowledgeCitationExtensionToolExtension"],
];
schemas.ToolExtension = {
  oneOf: [...toolExtensionEntries.map(([, name]) => ref(name)), ref("UnknownToolExtension")],
  discriminator: {
    propertyName: "category",
    mapping: Object.fromEntries(toolExtensionEntries.map(([category, name]) => [category, `#/components/schemas/${name}`])),
  },
};

Object.assign(schemas, {
  AiChatMessageEvent: objectOf(["messageId", "events"], { messageId: { type: "string" }, events: arrayOf(ref("AiChatBriefEvent")) }),
  AiChatEventsBatchSkipped: objectOf(["messageId", "reason"], { messageId: { type: "string" }, reason: { type: "string" } }),
  AiChatEventsBatch: objectOf(["records", "skipped"], {
    records: arrayOf(ref("AiChatMessageEvent")), skipped: arrayOf(ref("AiChatEventsBatchSkipped")),
  }),
  ConversationShareCreated: objectOf(["shareId", "shareCode", "serverName", "passwordRequired"], {
    shareId: { type: "integer", format: "int64" }, shareCode: { type: "string" }, serverName: { type: "string" },
    passwordRequired: { type: "boolean" }, expiresAt: nullable({ type: "string", format: "date-time" }),
  }),
  ConversationShareRecord: objectOf(["shareId", "shareCode", "serverName", "accessMode", "status", "createdTime", "lastUpdateTime"], {
    shareId: { type: "integer", format: "int64" }, shareCode: { type: "string" }, serverName: { type: "string" }, accessMode: { type: "string" },
    status: { type: "string" }, expiresAt: nullable({ type: "string", format: "date-time" }), createdTime: { type: "string", format: "date-time" },
    lastUpdateTime: { type: "string", format: "date-time" },
  }),
  ConversationShareRevoked: objectOf(["shareId"], { shareId: { type: "integer", format: "int64" } }),
  ConversationShareList: objectOf(["records"], { records: arrayOf(ref("ConversationShareRecord")) }),
  OperationResult: objectOf(["success"], { success: { type: "boolean" }, message: nullable({ type: "string" }) }),
});

for (const obsolete of [
  "BaseAiChatBriefEvent", "AiChatTextBriefEvent", "AiChatObjectBriefEvent", "ConversationShare",
]) delete schemas[obsolete];

const spec = {
  openapi: "3.1.0",
  info: {
    title: "Lingya Agents OpenAPI",
    version: "1.7.0",
    description: [
      "本契约描述灵涯 Agents 面向可信服务端的公开渠道 API，支持 OPENAPI-HMAC-SHA256-V1 签名或短期渠道令牌验证请求，不包含 Studio 管理接口。在线文档只展示请求，不会在浏览器中收集或保存 secret。",
      "This contract describes the public Lingya Agents channel API for trusted servers. Requests use OPENAPI-HMAC-SHA256-V1 or short-lived channel tokens, and Studio administration endpoints are excluded. The online reference only displays requests and never collects or stores a secret in the browser.",
      "## 快速开始 / Quick start",
      "1. 读取 Configuration，确认模型和附件限制。 / Read Configuration to discover model and attachment limits.",
      "2. 在本地固定最终 method、raw path、raw query、Content-Type 和 body 字节，再生成签名。 / Finalize method, raw path, raw query, Content-Type, and body bytes locally before signing.",
      "3. 按业务分组调用接口；SSE 断开后使用 Events 补取。 / Call the appropriate business group and use Events for recovery after an SSE disconnect.",
      "## 签名生成规则 / HTTP request signing",
      "使用普通 HTTP 客户端时，必须先确定最终请求方法、原始路径、原始查询串、Content-Type 和请求体字节，再计算签名。签名后不得再次序列化 JSON、重排或重新编码查询参数，也不得改写路径。",
      "When using a regular HTTP client, finalize the method, raw path, raw query, Content-Type, and body bytes before signing. Do not reserialize JSON, reorder or re-encode query parameters, or rewrite the path after signing.",
      "### 固定请求字节 / Finalize the wire request",
      "路径使用实际发送的 path（含路径变量的百分号编码）；查询串不含开头的 `?`，保留参数顺序及实际编码。无请求体时，body 字节为空，Content-Type 也为空；有请求体时，对实际发送的同一组字节计算摘要。请求体上限为 2 MiB，不支持 Content-Encoding。",
      "Use the exact path sent on the wire, including percent-encoded path variables. The raw query excludes the leading `?` and preserves parameter order and encoding. With no body, use empty body bytes and an empty Content-Type; otherwise hash the exact bytes sent. Bodies are limited to 2 MiB, and Content-Encoding is unsupported.",
      "### 拼接规范原文 / Build the canonical string",
      "将下列十个值按顺序用单个 LF（`\\n`）连接；末尾不添加换行。`encodedUser` 是外部用户 ID 的 UTF-8 字节经 Base64URL 编码且去掉填充后的值。`sha256(body)` 是请求体字节 SHA-256 的小写十六进制值。",
      "Join these ten values in order with a single LF (`\\n`) and no trailing newline. `encodedUser` is the external user ID's UTF-8 bytes encoded as unpadded Base64URL. `sha256(body)` is the lowercase hexadecimal SHA-256 digest of the body bytes.",
      "```text\nOPENAPI-HMAC-SHA256-V1\n<access-key value>\n<Unix timestamp in seconds>\n<nonce>\n<uppercase HTTP method>\n<raw path>\n<raw query without ?>\n<base64url external user ID>\n<Content-Type value or empty>\n<lowercase SHA-256 of body bytes>\n```",
      "Nonce 必须是 16–64 个密码学安全随机字节的无填充 Base64URL 编码，且不可重复使用。时间戳为 Unix 秒，必须在服务器时间前后 300 秒内。",
      "The nonce must be an unpadded Base64URL encoding of 16–64 cryptographically secure random bytes and must never be reused. The timestamp is Unix time in seconds and must be within 300 seconds of server time.",
      "### 计算签名并发送 / Sign and send",
      "使用 HMAC-SHA256，以 UTF-8 编码的规范原文为消息、OpenAPI secret 为密钥；将结果编码为小写十六进制，作为 `X-OpenAPI-Signature`。每个请求都发送 `X-OpenAPI-AK`、`X-OpenAPI-Timestamp`、`X-OpenAPI-Nonce`、`X-OpenAPI-User`（即 encodedUser）和 `X-OpenAPI-Signature`。secret 只用于本地签名，绝不能发送给服务器或放入浏览器。",
      "Compute HMAC-SHA256 over the UTF-8 canonical string using the OpenAPI secret as the key. Encode the digest as lowercase hexadecimal for `X-OpenAPI-Signature`. Send `X-OpenAPI-AK`, `X-OpenAPI-Timestamp`, `X-OpenAPI-Nonce`, `X-OpenAPI-User` (the encodedUser value), and `X-OpenAPI-Signature`. Use the secret only to sign locally; never send it or expose it in a browser.",
      "可信服务端可使用仓库中的 [`scripts/sign-request.mjs`](https://github.com/lingya-ai/lingya-agents-openapi/blob/main/scripts/sign-request.mjs) 生成请求头或 cURL header 片段。该工具只读取环境变量 `OPENAPI_AK` 和 `OPENAPI_SK`，不会发送请求，也不会输出 secret。",
      "Trusted servers can use [`scripts/sign-request.mjs`](https://github.com/lingya-ai/lingya-agents-openapi/blob/main/scripts/sign-request.mjs) from this repository to generate headers or cURL header fragments. It reads `OPENAPI_AK` and `OPENAPI_SK` from the environment, sends no requests, and never prints the secret.",
      "## 公共错误 / Common errors",
      "`401` 签名、时间戳或 nonce 无效；`403` 资源不属于当前渠道用户；`409` 会话状态冲突（如等待计划审批或用户问答期间提交消息/插队，或资源修订冲突）；`413` 请求体过大；`422` 参数校验失败；`429` 请求过于频繁；`500` 服务内部错误；`503` 依赖或执行服务暂不可用。",
      "`401` invalid signature, timestamp, or nonce; `403` resource not owned by the current channel user; `409` conversation state conflict (such as submitting or steering a message while awaiting plan approval or user input, or a revision conflict); `413` request body too large; `422` validation failed; `429` rate limited; `500` internal error; `503` dependency or execution service unavailable.",
    ].join("\n\n"),
    license: { name: "MIT", identifier: "MIT" },
  },
  servers: [{ url: "https://{tenantHost}", variables: { tenantHost: { default: "lingtong.lingya.tech", description: "灵涯网关路由的租户域名。 / Tenant host routed by the Lingya gateway." } } }],
  tags: ["Configuration", "Chat", "Conversations", "Messages", "Events", "Interactions", "Files", "Knowledge", "Workspace", "SQL"].map((name) => ({
    name,
    description: `${groupGuides[name].zh}\n\n${groupGuides[name].en}`,
  })),
  security: [{ OpenApiAccessKey: [], OpenApiTimestamp: [], OpenApiNonce: [], OpenApiUser: [], OpenApiSignature: [] }],
  paths: {},
  components: {
    securitySchemes: {
      OpenApiAccessKey: { type: "apiKey", in: "header", name: "X-OpenAPI-AK", description: "32-character access key." },
      OpenApiTimestamp: { type: "apiKey", in: "header", name: "X-OpenAPI-Timestamp", description: "Unix epoch seconds within ±300 seconds of server time." },
      OpenApiNonce: { type: "apiKey", in: "header", name: "X-OpenAPI-Nonce", description: "Unpadded Base64URL encoding of 16-64 cryptographically random bytes. A nonce can be used only once." },
      OpenApiUser: { type: "apiKey", in: "header", name: "X-OpenAPI-User", description: "Unpadded Base64URL encoding of the 1-256 byte UTF-8 external user identifier." },
      OpenApiSignature: { type: "apiKey", in: "header", name: "X-OpenAPI-Signature", description: "Lowercase hexadecimal HMAC-SHA256 signature. The secret is never sent." },
    },
    responses: {
      Error: {
        ...jsonResponse("接口错误。 / API error.", ref("CodeMessage")),
        content: {
          "application/json": {
            schema: ref("CodeMessage"),
            example: { code: "OPENAPI_UNAUTHORIZED", message: "Request authentication failed" },
          },
        },
      },
      ValidationError: {
        ...jsonResponse("参数校验错误。 / Validation error.", ref("ValidationError")),
        content: {
          "application/json": {
            schema: ref("ValidationError"),
            example: {
              code: "VALIDATION_ERROR",
              message: "Request validation failed",
              fields: [{ field: "query", message: "must not be blank" }],
            },
          },
        },
      },
    },
    schemas,
  },
  "x-lingya-hmac": {
    algorithm: "HMAC-SHA256",
    version: "OPENAPI-HMAC-SHA256-V1",
    canonicalFields: ["version", "accessKey", "timestamp", "nonce", "method", "rawPath", "rawQuery", "encodedUser", "contentType", "sha256(body)"],
    separator: "\\n",
    signatureEncoding: "lowercase-hex",
    notes: ["Build the final request URI and body bytes before signing.", "Do not re-encode the path, query, JSON, or Content-Type after signing.", "Content-Encoding is not supported. Request bodies are limited to 2 MiB."],
  },
};

const prefix = "/api/agents/channel/openapi/v1/{channelId}/chat";
function add(method, suffix, operationId, tag, responseStatus, responseSchema, options = {}) {
  const path = `${prefix}${suffix}`;
  const parameters = [pathParam("channelId"), ...(options.parameters ?? [])];
  const operation = {
    operationId,
    tags: [tag],
    summary: options.summary ?? operationId,
    parameters,
    responses: {
      [responseStatus]: responseSchema ? jsonResponse(options.responseDescription ?? "Successful response", ref(responseSchema)) : emptyResponse(options.responseDescription ?? "Successful response"),
      "401": { $ref: "#/components/responses/Error" }, "403": { $ref: "#/components/responses/Error" },
      "413": { $ref: "#/components/responses/Error" }, "422": { $ref: "#/components/responses/ValidationError" },
      "429": { $ref: "#/components/responses/Error" }, "500": { $ref: "#/components/responses/Error" },
      "503": { $ref: "#/components/responses/Error" },
    },
  };
  if (options.body) operation.requestBody = body(ref(options.body));
  if (options.requestId) operation.parameters.push(headerParam("X-Request-ID", "Optional diagnostic request identifier."));
  if (options.sse) {
    operation["x-sse"] = true;
    operation.responses[responseStatus] = {
      description: "Server-Sent Events stream",
      content: { "text/event-stream": { schema: ref(options.sse), "x-sse-wire-format": "Each SSE data field is one JSON value matching this schema." } },
    };
  }
  if (options.binary) {
    operation.responses[responseStatus] = {
      description: "Streaming export",
      headers: { "Content-Disposition": { schema: { type: "string" } } },
      content: {
        "text/csv": { schema: { type: "string", format: "binary" } },
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": { schema: { type: "string", format: "binary" } },
      },
    };
  }
  spec.paths[path] ??= {};
  spec.paths[path][method] = operation;
}

add("get", "/config", "getAgentsConfig", "Configuration", "200", "AgentsConfig");
add("get", "/conversations/{conversationId}/config", "getConversationConfig", "Configuration", "200", "ConversationConfig", { parameters: [pathParam("conversationId")] });
add("post", "", "createChat", "Chat", "201", "AiChatSubmission", { body: "AiChatInput" });
add("post", "/conversations/{conversationId}", "continueChat", "Chat", "201", "AiChatSubmission", { parameters: [pathParam("conversationId")], body: "AiChatInput" });
add("post", "/conversations/{conversationId}/stream", "streamChatEvents", "Chat", "200", null, { parameters: [pathParam("conversationId")], body: "AiChatStreamInput", requestId: true, sse: "AiChatBriefEvent" });
add("post", "/stream-probe", "probeEventStream", "Chat", "200", null, { body: "ChatStreamProbeInput", requestId: true, sse: "ChatStreamProbeEvent" });
add("delete", "/conversations/{conversationId}/interrupt", "interruptConversation", "Chat", "200", null, { parameters: [pathParam("conversationId")] });
add("post", "/conversations/{conversationId}/compact", "compactConversation", "Chat", "202", null, { parameters: [pathParam("conversationId"), queryParam("force", { type: "boolean", default: true })] });
add("get", "/conversations/{conversationId}/context-usage", "getConversationContextUsage", "Conversations", "200", "ConversationContextUsage", { parameters: [pathParam("conversationId")] });
add("get", "/conversations", "listConversations", "Conversations", "200", "ConversationSummaryList", { parameters: [...pageParams, queryParam("status")] });
add("get", "/conversations/active", "listActiveConversations", "Conversations", "200", "ConversationIds");
add("get", "/conversations/unread", "listUnreadConversations", "Conversations", "200", "ConversationIds");
add("post", "/conversations/activity/query", "queryConversationActivities", "Conversations", "200", "ConversationActivityList", { body: "ConversationActivityBatchInput" });
add("put", "/conversations/{conversationId}/read-receipt", "markConversationRead", "Conversations", "200", "ConversationReadReceipt", { parameters: [pathParam("conversationId")], body: "ConversationReadReceiptInput" });
add("get", "/conversations/stats", "getConversationStats", "Conversations", "200", "ConversationStats");
add("get", "/conversations/{conversationId}/title", "getConversationTitle", "Conversations", "200", "ConversationTitle", { parameters: [pathParam("conversationId")] });
add("patch", "/conversations/{conversationId}/title", "updateConversationTitle", "Conversations", "202", null, { parameters: [pathParam("conversationId")], body: "ConversationTitleInput" });
add("patch", "/conversations/{conversationId}/status", "updateConversationStatus", "Conversations", "202", null, { parameters: [pathParam("conversationId")], body: "ConversationStatusInput" });
add("delete", "/conversations/{conversationId}", "deleteConversation", "Conversations", "200", null, { parameters: [pathParam("conversationId")] });
add("get", "/conversations/{conversationId}/sql-query-results/{resultId}", "getSqlQueryResult", "SQL", "200", "SqlQueryResultPage", { parameters: [pathParam("conversationId"), pathParam("resultId"), queryParam("current", { type: "integer", minimum: 0, default: 0 }), queryParam("size", { type: "integer", minimum: 1, maximum: 1000, default: 100 })] });
add("get", "/conversations/{conversationId}/sql-query-results/{resultId}/chart-data", "getSqlQueryChartData", "SQL", "200", "SqlChartDataset", { parameters: [pathParam("conversationId"), pathParam("resultId")] });
add("get", "/conversations/{conversationId}/sql-query-results/{resultId}/export", "exportSqlQueryResult", "SQL", "200", null, { parameters: [pathParam("conversationId"), pathParam("resultId"), queryParam("format", { type: "string", enum: ["CSV", "XLSX"] }, true), headerParam("Accept", "Requested export media type.")], binary: true });
add("get", "/conversations/{conversationId}/messages", "listConversationMessages", "Messages", "200", "ConversationMessagePage", { parameters: [pathParam("conversationId"), ...pageParams, queryParam("hideInlinedSteering", { type: "boolean", default: false })] });
add("get", "/conversations/{conversationId}/messages/{messageId}", "getConversationMessage", "Messages", "200", "ConversationMessage", { parameters: [pathParam("conversationId"), pathParam("messageId")] });
add("get", "/conversations/{conversationId}/async-tasks", "listConversationAsyncTasks", "Messages", "200", "AsyncTaskPage", { parameters: [pathParam("conversationId"), ...pageParams, queryParam("status", { type: "array", items: { type: "string" } })] });
add("get", "/conversations/{conversationId}/async-tasks/sync", "syncConversationAsyncTasks", "Messages", "200", "AgentAsyncTaskSync", { parameters: [pathParam("conversationId"), queryParam("afterMessageId", { type: "string", maxLength: 64 }), queryParam("size", { type: "integer", minimum: 1, maximum: 50, default: 50 })] });
add("get", "/conversations/{conversationId}/async-tasks/{asyncTaskId}", "getConversationAsyncTask", "Messages", "200", "AsyncTask", { parameters: [pathParam("conversationId"), pathParam("asyncTaskId")] });
add("get", "/conversations/{conversationId}/subagents", "listConversationSubagents", "Messages", "200", "SubagentTaskPage", { parameters: [pathParam("conversationId"), ...pageParams, queryParam("status", { type: "array", items: { type: "string" } })] });
add("get", "/conversations/{conversationId}/subagents/sync", "syncConversationSubagents", "Messages", "200", "SubagentTaskSync", { parameters: [pathParam("conversationId"), queryParam("cursor", { type: "string", maxLength: 1048576 }), queryParam("size", { type: "integer", minimum: 1, maximum: 100, default: 50 })] });
add("get", "/conversations/{conversationId}/subagents/{subagentTaskId}", "getConversationSubagent", "Messages", "200", "SubagentTask", { parameters: [pathParam("conversationId"), pathParam("subagentTaskId")] });
add("get", "/conversations/{conversationId}/subagents/{subagentTaskId}/result", "getConversationSubagentResult", "Messages", "200", "SubagentTaskResult", { parameters: [pathParam("conversationId"), pathParam("subagentTaskId")] });
add("delete", "/conversations/{conversationId}/subagents/{subagentTaskId}", "cancelConversationSubagent", "Messages", "200", "SubagentTask", { parameters: [pathParam("conversationId"), pathParam("subagentTaskId")] });
add("delete", "/conversations/{conversationId}/messages/{messageId}/queue", "cancelQueuedMessage", "Messages", "200", "ConversationMessage", { parameters: [pathParam("conversationId"), pathParam("messageId")] });
add("get", "/events", "getChatEvents", "Events", "200", "AiChatBriefEventList", { parameters: [queryParam("conversationId", { type: "string" }, true), queryParam("messageId", { type: "string" }, true)] });
add("post", "/events/batch", "getChatEventsBatch", "Events", "201", "AiChatEventsBatch", { body: "AiChatEventsBatchInput" });
add("get", "/conversations/{conversationId}/shares", "listConversationShares", "Conversations", "200", "ConversationShareList", { parameters: [pathParam("conversationId")] });
add("post", "/conversations/{conversationId}/shares", "createConversationShare", "Conversations", "201", "ConversationShareCreated", { parameters: [pathParam("conversationId")], body: "ConversationShareInput" });
add("delete", "/conversations/{conversationId}/shares/{shareId}", "revokeConversationShare", "Conversations", "200", "ConversationShareRevoked", { parameters: [pathParam("conversationId"), pathParam("shareId", "int64")] });
add("post", "/plan/approve", "approvePlan", "Interactions", "201", "PlanApprovalResult", { body: "PlanApprovalInput" });
add("get", "/plan/{planId}/status", "getPlanStatus", "Interactions", "200", "PlanStatus", { parameters: [pathParam("planId")] });
add("get", "/user-input/{questionId}/status", "getUserInputStatus", "Interactions", "200", "UserInputStatus", { parameters: [pathParam("questionId"), queryParam("conversationId", { type: "string" }, true), queryParam("messageId", { type: "string" }, true)] });
add("post", "/user-input/answer", "answerUserInput", "Interactions", "201", "OperationResult", { body: "UserInputAnswerInput" });
add("post", "/files/pre-signed-url/write", "createPreSignedUpload", "Files", "201", "GeneratePreSignedUrlOutput", { body: "GeneratePreSignedUrlInput" });
add("post", "/files/pre-signed-url/confirm", "confirmPreSignedUpload", "Files", "201", "AgentFile", { body: "ConfirmUploadInput" });
add("post", "/files/contentMd5", "createFileByContentMd5", "Files", "201", "AgentFile", { body: "CreateFileInput" });
add("get", "/files/meta/contentMd5", "fileExistsByContentMd5", "Files", "200", "FileExists", { parameters: [queryParam("contentMd5", { type: "string" }, true)] });
add("get", "/conversations/{conversationId}/files/{fileId}/preview", "getConversationFilePreview", "Files", "200", "PreSignedReadUrl", { parameters: [pathParam("conversationId"), pathParam("fileId", "int64")] });
add("get", "/conversations/{conversationId}/messages/{messageId}/plan-intermediate-files/{fileId}/preview", "getPlanIntermediateFilePreview", "Files", "200", "PreSignedReadUrl", { parameters: [pathParam("conversationId"), pathParam("messageId"), pathParam("fileId", "int64")] });
add("post", "/knowledge-bases/citations/metadata", "getCitationMetadataBatch", "Knowledge", "201", "CitationMetadataList", { body: "ReturnedReferenceList" });
add("get", "/knowledge-bases/citations/{citationType}/{referenceId}/metadata", "getCitationMetadata", "Knowledge", "200", "CitationMetadata", { parameters: [pathParam("citationType"), pathParam("referenceId", "int64")] });
add("get", "/conversations/{conversationId}/workspace/files", "listWorkspaceArtifacts", "Workspace", "200", "WorkspaceArtifactList", { parameters: [pathParam("conversationId"), ...pageParams, queryParam("prefix")] });
add("get", "/conversations/{conversationId}/workspace/files/preview", "getWorkspaceFilePreview", "Workspace", "200", "PreSignedReadUrl", { parameters: [pathParam("conversationId"), queryParam("path", { type: "string" }, true)] });
schemas.ReturnedReferenceList = { type: "array", items: ref("ReturnedReference"), minItems: 1 };

const operationSummaries = {
  getAgentsConfig: "读取 Agent 配置 / Get Agent configuration",
  getConversationConfig: "读取会话配置 / Get conversation configuration",
  createChat: "创建会话并提交消息 / Create a conversation and submit a message",
  continueChat: "向已有会话提交消息 / Submit a message to an existing conversation",
  streamChatEvents: "订阅消息事件流 / Stream message events",
  probeEventStream: "探测 SSE 连接 / Probe the SSE connection",
  interruptConversation: "中断会话执行 / Interrupt conversation execution",
  compactConversation: "压缩会话上下文 / Compact conversation context",
  getConversationContextUsage: "读取上下文占用 / Get context usage",
  listConversations: "分页查询会话 / List conversations",
  listActiveConversations: "查询活动会话 / List active conversations",
  listUnreadConversations: "查询未读会话 / List unread conversations",
  queryConversationActivities: "批量查询会话活动 / Query conversation activities",
  markConversationRead: "推进会话已读游标 / Mark a conversation as read",
  getConversationStats: "读取会话统计 / Get conversation statistics",
  getConversationTitle: "读取会话标题 / Get conversation title",
  updateConversationTitle: "更新会话标题 / Update conversation title",
  updateConversationStatus: "更新会话状态 / Update conversation status",
  deleteConversation: "删除会话 / Delete a conversation",
  getSqlQueryResult: "分页读取 SQL 结果 / Get paged SQL results",
  getSqlQueryChartData: "读取 SQL 图表数据 / Get SQL chart data",
  exportSqlQueryResult: "导出 SQL 结果 / Export SQL results",
  listConversationMessages: "分页查询会话消息 / List conversation messages",
  getConversationMessage: "读取单条会话消息 / Get a conversation message",
  listConversationAsyncTasks: "分页查询异步任务 / List asynchronous tasks",
  syncConversationAsyncTasks: "增量同步异步任务 / Sync asynchronous task updates",
  getConversationAsyncTask: "读取异步任务 / Get an asynchronous task",
  listConversationSubagents: "分页查询子 Agent 任务 / List subagent tasks",
  syncConversationSubagents: "增量同步子 Agent 状态 / Sync subagent task updates",
  getConversationSubagent: "读取子 Agent 状态 / Get a subagent task",
  getConversationSubagentResult: "读取子 Agent 结果 / Get a subagent result",
  cancelConversationSubagent: "取消子 Agent 任务 / Cancel a subagent task",
  cancelQueuedMessage: "取消排队消息 / Cancel a queued message",
  getChatEvents: "读取消息事件 / Get message events",
  getChatEventsBatch: "批量读取消息事件 / Get message events in batch",
  listConversationShares: "查询会话分享 / List conversation shares",
  createConversationShare: "创建会话分享 / Create a conversation share",
  revokeConversationShare: "撤销会话分享 / Revoke a conversation share",
  approvePlan: "提交计划审批 / Submit plan approval",
  getPlanStatus: "查询计划审批状态 / Get plan approval status",
  getUserInputStatus: "查询用户问答状态 / Get user-input status",
  answerUserInput: "提交用户回答 / Submit a user answer",
  createPreSignedUpload: "创建预签名上传地址 / Create a presigned upload URL",
  confirmPreSignedUpload: "确认预签名上传 / Confirm a presigned upload",
  createFileByContentMd5: "按 MD5 复用文件 / Reuse a file by MD5",
  fileExistsByContentMd5: "检查 MD5 文件是否存在 / Check file existence by MD5",
  getConversationFilePreview: "创建会话文件预览地址 / Create a conversation file preview URL",
  getPlanIntermediateFilePreview: "创建计划快照预览地址 / Create a plan snapshot preview URL",
  getCitationMetadataBatch: "批量读取引用元数据 / Get citation metadata in batch",
  getCitationMetadata: "读取引用元数据 / Get citation metadata",
  listWorkspaceArtifacts: "分页查询工作区制品 / List workspace artifacts",
  getWorkspaceFilePreview: "创建工作区文件预览地址 / Create a workspace file preview URL",
  transcribeSpeech: "转写已上传音频 / Transcribe an uploaded audio file",
  listConversationSchedules: "查询会话日程 / List conversation schedules",
  getConversationSchedule: "读取日程详情 / Get a conversation schedule",
  listConversationScheduleFires: "查询日程触发记录 / List schedule fire history",
  pauseConversationSchedule: "暂停日程 / Pause a conversation schedule",
  resumeConversationSchedule: "恢复日程 / Resume a conversation schedule",
  updateConversationSchedule: "编辑日程 / Update a conversation schedule",
  cancelConversationSchedule: "取消日程 / Cancel a conversation schedule",
  listConversationReferenceCandidates: "查询可引用会话 / List referenceable conversations",
  getConversationExecution: "读取执行状态 / Get conversation execution state",
  getCollaborationChildConversation: "读取协作子会话 / Get a collaboration child conversation",
  getCollaborationChildEventsBatch: "批量读取协作子会话事件 / Get collaboration child events in batch",
  syncCollaborationChildMessages: "增量同步协作子会话消息 / Sync collaboration child messages",
  updateQueuedMessage: "调整排队消息 / Update a queued message",
  listWorkspaceFileVersions: "查询工作区文件版本 / List workspace file versions",
};

updateChannelContract({ spec, schemas, add, pathParam, queryParam, summaries: operationSummaries, guides: operationGuides });

// WebSocket is a read-only transport extension, not an HTTP JSON operation.
spec['x-lingya-websocket'] = {
  path: '/api/agents/channel/openapi/v1/{channelId}/chat/conversations/{conversationId}/stream/ws',
  method: 'GET', query: { messageId: { type: 'string', required: true } },
  authentication: { tokenSubprotocolPrefix: 'xlt-openapi-token.', hmac: 'request-headers' },
  frames: {
    ready: { required: ['id', 'event'], event: 'ready' },
    business: { required: ['id', 'event', 'data'], dataSchema: 'AiChatBriefEvent' },
    complete: { required: ['id', 'event'], event: 'complete' },
    transportError: { required: ['id', 'event', 'data'], event: 'transport-error', data: { code: 'string', message: 'string' } },
  },
  completion: { endEvent: 'end', closeOnEnd: true, completeFrame: 'complete', normalCloseCode: 1000 },
};
// Only models reachable from public operations belong in the published SDK surface.
const publicSchemas = new Set();
const visitPublicSchema = (value) => {
  if (!value || typeof value !== "object") return;
  if (value.$ref?.startsWith("#/components/schemas/")) {
    const name = value.$ref.split("/").at(-1);
    if (!publicSchemas.has(name)) {
      publicSchemas.add(name);
      visitPublicSchema(schemas[name]);
    }
  }
  for (const child of Object.values(value)) visitPublicSchema(child);
};
visitPublicSchema(spec.paths);
visitPublicSchema(spec.components.responses);
for (const name of Object.keys(schemas)) if (!publicSchemas.has(name)) delete schemas[name];

const parameterDescriptions = {
  channelId: "Agent OpenAPI 渠道 UUID。 / Agent OpenAPI channel UUID.",
  conversationId: "会话 ID；必须属于当前外部用户。 / Conversation ID owned by the current external user.",
  messageId: "用户消息 ID；必须属于指定会话。 / User-message ID owned by the specified conversation.",
  asyncTaskId: "异步任务 ID。 / Asynchronous task ID.",
  subagentTaskId: "子 Agent 任务 ID。 / Subagent task ID.",
  afterMessageId: "通知消息同步游标。 / Notification-message sync cursor.",
  cursor: "子 Agent 状态同步游标。 / Subagent-state sync cursor.",
  resultId: "SQL 查询结果 ID。 / SQL query-result ID.",
  shareId: "会话分享记录 ID。 / Conversation-share record ID.",
  planId: "等待审批的计划 ID。 / Pending plan-approval ID.",
  questionId: "等待回答的问题 ID。 / Pending question ID.",
  callId: "等待执行的客户端工具调用 ID。 / Pending client-tool call ID.",
  fileId: "文件记录 ID。 / File record ID.",
  referenceId: "知识引用记录 ID。 / Knowledge-reference record ID.",
  citationType: "知识引用类型。 / Knowledge citation type.",
  current: "从 0 开始的页码。 / Zero-based page index.",
  size: "单页记录数。 / Number of records per page.",
  orderBy: "排序字段列表。 / Ordered list of sort fields.",
  orderDirection: "排序方向。 / Sort direction.",
  orderNullHandling: "空值排序策略。 / Null ordering strategy.",
  keyword: "标题或正文检索关键字。 / Title or content search keyword.",
  status: "状态过滤条件。 / Status filter.",
  force: "是否忽略当前阈值并强制压缩。 / Whether to compact regardless of the current threshold.",
  format: "导出格式。 / Export format.",
  Accept: "期望的导出媒体类型。 / Requested export media type.",
  contentMd5: "文件内容 MD5。 / MD5 digest of the file content.",
  prefix: "工作区相对路径前缀。 / Workspace-relative path prefix.",
  path: "工作区相对文件路径。 / Workspace-relative file path.",
  hideInlinedSteering: "是否隐藏已由插队事件内联承载的插队消息；默认 false。 / Whether to hide steering messages already inlined into parent turn events; defaults to false.",
  "X-Request-ID": "可选诊断请求 ID，便于关联客户端与服务端日志。 / Optional diagnostic request ID used to correlate client and server logs.",
};

const fieldLabels = {
  records: "记录列表 / records", page: "分页信息 / page metadata", rawJson: "未识别对象的原始 JSON / raw JSON for an unrecognized object",
  type: "类型判别值 / type discriminator", category: "扩展类别判别值 / extension category discriminator",
  content: "与类别对应的强类型内容 / strongly typed content for the category", specialRender: "是否使用独立视图渲染 / whether to use a dedicated view",
  createdTime: "创建时间 / creation time", lastUpdateTime: "最后更新时间 / last update time", status: "当前状态 / current status",
  conversationId: "会话 ID / conversation ID", messageId: "消息 ID / message ID", taskId: "异步任务 ID / asynchronous task ID",
  fileId: "文件 ID / file ID", fileName: "文件名 / file name", mimeType: "MIME 类型 / MIME type", size: "大小（字节）或分页容量 / byte size or page size",
  inputTokens: "输入 Token 数 / input token count", outputTokens: "输出 Token 数 / output token count", totalTokens: "总 Token 数 / total token count",
  description: "可读说明 / human-readable description", title: "标题 / title", message: "消息正文 / message text", query: "用户问题 / user query",
  url: "预签名 URL / presigned URL", support: "当前存储是否支持该操作 / whether the storage supports this operation",
  sizeBytes: "实际文件大小（字节） / actual file size in bytes", uploadMethod: "客户端上传方式 / upload method",
  formFields: "表单上传字段 / form fields", maximumBytes: "受限上传允许的最大字节数 / maximum bytes for bounded upload",
  providerConfirmedInputTokens: "供应商最近一次真实计费回报确认的纯输入 Token 数 / provider-confirmed input tokens from the latest billing anchor",
  knowledgeCitations: "回合终态权威知识引用白名单 / authoritative knowledge citation whitelist emitted at turn end",
  citationValidationStatus: "知识引用白名单校验状态 / knowledge citation whitelist validation status",
  invalidCitationCount: "本轮检出的非法或幻觉引用数量 / invalid or hallucinated citation count",
  documentId: "关联文档 ID / associated document ID",
  knowledgeBaseId: "关联知识库 ID / associated knowledge base ID",
  versionId: "关联知识版本 ID / associated knowledge version ID",
};

const exampleValues = {
  accessMode: "READ_ONLY", action: "execute", activeMessageId: "message-demo-001", asyncTaskId: "task-demo-001",
  category: "task-progress", chatOrder: 1, citationType: "KNOWLEDGE_BASE", code: "SUCCESS", contentMd5: "1B2M2Y8AsgTpgAmY7PhCfg==",
  conversationId: "conversation-demo-001", customInput: "Please use the approved scope.", description: "Example generated artifact",
  disposition: "queued", executionEpoch: "1", executionStatus: "RUNNING", externalUserId: "external-user-demo", feedback: "Approved",
  fileId: 1001, fileName: "quarterly-report.pdf", fileUk: "temporary-file-key", keyGroupId: 42, keyGroupName: "Example models",
  kind: "FILE", lastChatModelSpec: null, level: "warning", maker: "OPENAI", maxAttachmentCount: 10, message: "Example response",
  messageId: "message-demo-001", mimeType: "application/pdf", model: "example-model", modelDescription: "Example model used for integration",
  modelLabel: "Example model", modelName: "example-model", module: "ai-chat-attachments", nonce: "bm9uY2UtZm9yLWRvY3M",
  planMode: false, goalMode: false, password: "123456", path: "reports/quarterly-report.pdf", planId: "plan-demo-001", prefix: "reports/", probeId: "probe-demo-001",
  callId: "call-demo-001", remainingSeconds: 55, timeoutSeconds: 60, accepted: true, pending: true,
  outcome: "SUCCESS", readOnly: false, errorMessage: null, requiresContinuation: false,
  sourceMessageId: "message-demo-001", toolId: "tool-call-demo-001", previewFileId: 1001, planFirst: false, source: "BUILTIN",
  publishId: "publish-demo-001", query: "Summarize the quarterly report", question: "Should the plan continue?", questionDetails: "Review the proposed steps.",
  questionId: "question-demo-001", rawJson: "{}", referenceId: 1001, resultId: "sql-result-demo-001", serverName: "lingtong.lingya.tech",
  shareCode: "share-demo-code", shareId: 1001, status: "COMPLETED", summary: "Example summary", title: "Quarterly report summary",
  toolCallId: "tool-call-demo-001", toolName: "example-tool", type: "message", url: "https://objects.example.com/preview/example",
  sizeBytes: 248832, uploadMethod: "POST_FORM", formFields: { key: "uploads/2026/10/quarterly-report.pdf", policy: "example-policy" }, maximumBytes: 262144,
  warning: "Context usage is approaching the configured limit.",
};

const parameterExamples = {
  channelId: "11111111-2222-4333-8444-555555555555", conversationId: "conversation-demo-001", messageId: "message-demo-001",
  asyncTaskId: "task-demo-001", subagentTaskId: "subagent-task-demo-001", resultId: "sql-result-demo-001", shareId: 1001, planId: "plan-demo-001", questionId: "question-demo-001", callId: "call-demo-001",
  fileId: 1001, referenceId: 1001, citationType: "KNOWLEDGE_BASE", current: 0, size: 30, orderBy: ["lastUpdateTime"],
  orderDirection: "DESC", orderNullHandling: "NATIVE", keyword: "quarterly", status: "COMPLETED", force: true, format: "CSV",
  Accept: "text/csv", contentMd5: "1B2M2Y8AsgTpgAmY7PhCfg==", prefix: "reports/", path: "reports/quarterly-report.pdf",
  hideInlinedSteering: false,
  "X-Request-ID": "request-demo-001",
};

function mergeExamples(left, right) {
  if (left && right && typeof left === "object" && typeof right === "object" && !Array.isArray(left) && !Array.isArray(right)) {
    return { ...left, ...right };
  }
  return right ?? left;
}

function schemaExample(schema, propertyName, seen = new Set()) {
  if (!schema || typeof schema !== "object") return null;
  if (schema.example !== undefined) return schema.example;
  if (schema.const !== undefined) return schema.const;
  if (schema.default !== undefined) return schema.default;
  if (schema.enum?.length) return schema.enum[0];
  if (schema.$ref) {
    const name = schema.$ref.split("/").at(-1);
    if (seen.has(name)) return null;
    return schemaExample(schemas[name], propertyName, new Set([...seen, name]));
  }
  if (schema.oneOf) {
    const branch = schema.oneOf.find((candidate) => candidate.type !== "null") ?? schema.oneOf[0];
    return schemaExample(branch, propertyName, seen);
  }
  if (schema.allOf) return schema.allOf.map((part) => schemaExample(part, propertyName, seen)).reduce(mergeExamples, {});
  const type = Array.isArray(schema.type) ? schema.type.find((candidate) => candidate !== "null") : schema.type;
  if (type === "object" || schema.properties) {
    return Object.fromEntries(Object.entries(schema.properties ?? {}).map(([name, child]) => [name, schemaExample(child, name, seen)]));
  }
  if (type === "array") return [schemaExample(schema.items, propertyName, seen)];
  if (propertyName in exampleValues) return exampleValues[propertyName];
  if (type === "integer" || type === "number") return schema.minimum ?? 1;
  if (type === "boolean") return true;
  if (schema.format === "date-time") return "2026-01-15T08:00:00Z";
  if (schema.format === "date") return "2026-01-15";
  if (schema.format === "time") return "08:00:00";
  if (schema.format === "uri") return "https://objects.example.com/preview/example";
  if (schema.format === "uuid") return "11111111-2222-4333-8444-555555555555";
  return "example";
}

function encodeQueryValue(value) {
  return encodeURIComponent(String(value));
}

function buildOperationExample(path, method, operation) {
  for (const parameter of operation.parameters) {
    const value = parameter.schema?.default ?? parameter.schema?.enum?.[0] ?? parameterExamples[parameter.name] ?? schemaExample(parameter.schema, parameter.name);
    parameter.example = parameter.schema?.type === "array" && !Array.isArray(value) ? [value] : value;
  }
  const rawPath = path.replaceAll(/\{([^}]+)\}/g, (_, name) => encodeURIComponent(String(parameterExamples[name] ?? name)));
  const queryParts = operation.parameters.filter((parameter) => parameter.in === "query").flatMap((parameter) => {
    const value = parameter.example;
    return (Array.isArray(value) ? value : [value]).map((item) => `${encodeURIComponent(parameter.name)}=${encodeQueryValue(item)}`);
  });
  const rawQuery = queryParts.join("&");
  const requestMedia = operation.requestBody?.content?.["application/json"];
  const requestBody = requestMedia ? schemaExample(requestMedia.schema) : null;
  if (requestMedia) requestMedia.example = requestBody;
  const bodyText = requestBody === null ? "" : JSON.stringify(requestBody, null, 2);
  const contentType = requestMedia ? "application/json" : "";
  const requestTarget = `${rawPath}${rawQuery ? `?${rawQuery}` : ""}`;
  const accept = operation.parameters.find((parameter) => parameter.in === "header" && parameter.name === "Accept")?.example;
  const rawHeaders = [
    "Host: lingtong.lingya.tech",
    "X-OpenAPI-AK: <access-key>",
    "X-OpenAPI-Timestamp: <unix-seconds>",
    "X-OpenAPI-Nonce: <base64url-nonce>",
    "X-OpenAPI-User: <base64url-external-user>",
    "X-OpenAPI-Signature: <lowercase-hex-signature>",
    ...(contentType ? [`Content-Type: ${contentType}`] : []),
    ...(accept ? [`Accept: ${accept}`] : []),
  ];
  const rawHttp = [`${method.toUpperCase()} ${requestTarget} HTTP/1.1`, ...rawHeaders, ...(bodyText ? ["", bodyText] : [])].join("\n");
  const curlPath = path.replace("{channelId}", "${CHANNEL_ID}").replaceAll(/\{([^}]+)\}/g, (_, name) => encodeURIComponent(String(parameterExamples[name] ?? name)));
  const shellBody = bodyText ? `BODY=$(cat <<'JSON'\n${bodyText}\nJSON\n)\n` : "";
  const signBody = bodyText ? ` --content-type ${contentType} --body "$BODY"` : "";
  const curlBody = bodyText ? " \\\n+  -H \"Content-Type: application/json\" \\\n+  --data-binary \"$BODY\"" : "";
  const curlAccept = accept ? ` \\\n+  -H \"Accept: ${accept}\"` : "";
  const curlMode = operation["x-sse"] ? " \\\n+  --no-buffer" : Object.values(operation.responses).some((response) => response.content?.["text/csv"]) ? " \\\n+  --output response.bin" : "";
  const curl = `BASE_URL="${"${BASE_URL:-https://lingtong.lingya.tech}"}"
CHANNEL_ID="${"${CHANNEL_ID:-11111111-2222-4333-8444-555555555555}"}"
EXTERNAL_USER_ID="${"${EXTERNAL_USER_ID:-external-user-demo}"}"
RAW_PATH="${curlPath}"
RAW_QUERY="${rawQuery}"
${shellBody}eval "$(node scripts/sign-request.mjs --method ${method.toUpperCase()} --path "$RAW_PATH" --query "$RAW_QUERY" --user "$EXTERNAL_USER_ID"${signBody} --format shell)"

curl --request ${method.toUpperCase()} "${"${BASE_URL}${RAW_PATH}${RAW_QUERY:+?${RAW_QUERY}}"}" \\
  -H "X-OpenAPI-AK: ${"${X_OPENAPI_AK}"}" \\
  -H "X-OpenAPI-Timestamp: ${"${X_OPENAPI_TIMESTAMP}"}" \\
  -H "X-OpenAPI-Nonce: ${"${X_OPENAPI_NONCE}"}" \\
  -H "X-OpenAPI-User: ${"${X_OPENAPI_USER}"}" \\
  -H "X-OpenAPI-Signature: ${"${X_OPENAPI_SIGNATURE}"}"${curlAccept}${curlMode}${curlBody}`.replaceAll("\n+", "\n");
  operation["x-codeSamples"] = [
    { lang: "HTTP", label: "Raw HTTP", source: rawHttp },
    { lang: "Shell", label: "cURL + local HMAC", source: curl },
  ];
  const success = Object.entries(operation.responses).find(([status]) => /^2\d\d$/.test(status));
  const responseContent = success?.[1]?.content ?? {};
  let responseExample = null;
  for (const [mediaType, media] of Object.entries(responseContent)) {
    if (media.schema?.format !== "binary") {
      media.example = schemaExample(media.schema);
      responseExample ??= media.example;
    }
    if (mediaType === "text/event-stream") media["x-sse-example"] = "test-vectors/sse-v1.txt";
  }
  return {
    operationId: operation.operationId,
    group: operation.tags[0],
    method: method.toUpperCase(),
    path,
    request: { rawPath, rawQuery, contentType, body: requestBody, rawHttp, curl },
    response: { status: success?.[0] ?? null, mediaTypes: Object.keys(responseContent), body: responseExample },
  };
}

const words = (name) => name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]/g, " ").toLowerCase();
const describeField = (name) => `${fieldLabels[name] ?? `字段 ${name} / ${words(name)} field`}。`;
// Explicit value maps (presign form fields and dynamic client-tool payloads) stay open; every other object schema is closed.
const openObjectMaps = new Set([
  schemas.GeneratePreSignedUrlOutput.properties.formFields,
  schemas.ClientToolDefinitionInput.properties.inputSchema,
  schemas.ClientContextInput.properties.state,
  schemas.AiChatAwaitingClientActionBriefEvent.properties.arguments,
]);
const walkSchema = (node, propertyName) => {
  if (!node || typeof node !== "object" || Array.isArray(node)) return;
  if (propertyName && !node.description?.includes(" / ")) node.description = `${describeField(propertyName)}${node.description ? ` ${node.description}` : ""}`;
  if (node.type === "object" && !openObjectMaps.has(node) && node !== schemas.ConversationUserMessage.properties.metadata) node.additionalProperties = false;
  if (node.properties) for (const [name, property] of Object.entries(node.properties)) walkSchema(property, name);
  if (node.items) walkSchema(node.items);
  for (const keyword of ["oneOf", "allOf", "anyOf"]) if (node[keyword]) node[keyword].forEach((child) => walkSchema(child));
};
for (const [name, schema] of Object.entries(schemas)) {
  schema.description ??= `${name} 的公开协议结构。 / Public contract for ${words(name)}.`;
  walkSchema(schema);
}
const httpExamples = [];
for (const [path, item] of Object.entries(spec.paths)) {
  for (const [method, operation] of Object.entries(item)) {
    operation.summary = operationSummaries[operation.operationId];
    const guide = operationGuides[operation.operationId];
    if (!guide) throw new Error(`Missing operation documentation for ${operation.operationId}`);
    operation.description = formatOperationDescription(operation.summary, guide);
    for (const parameter of operation.parameters) parameter.description = parameterDescriptions[parameter.name] ?? parameter.description ?? describeField(parameter.name);
    if (operation.requestBody) operation.requestBody.description = `${operation.summary} 的 JSON 请求参数。 / JSON request parameters for ${operation.operationId}.`;
    for (const response of Object.values(operation.responses)) {
      if (response.description === "Successful response") response.description = `${operation.summary} 的成功响应。 / Successful response for ${operation.operationId}.`;
    }
    httpExamples.push(buildOperationExample(path, method, operation));
  }
}

const yaml = YAML.stringify(spec, { indent: 2, lineWidth: 0, aliasDuplicateObjects: false });
await writeFile(new URL("lingya-agents-v1.yaml", contractDir), yaml, "utf8");
await writeFile(new URL("lingya-agents-v1.json", contractDir), `${JSON.stringify(spec, null, 2)}\n`, "utf8");
const schemaName = (schema) => schema?.$ref?.split("/").at(-1) ?? null;
const endpointManifest = Object.entries(spec.paths).flatMap(([path, item]) =>
  Object.entries(item).map(([method, operation]) => {
    const success = Object.entries(operation.responses).find(([status]) => /^2\d\d$/.test(status));
    const responseContent = success?.[1]?.content ?? {};
    const responseMediaType = Object.keys(responseContent)[0] ?? null;
    const responseSchema = responseContent[responseMediaType]?.schema;
    return {
      method: method.toUpperCase(),
      path,
      relativePath: path.slice(prefix.length),
      operationId: operation.operationId,
      group: operation.tags[0].toLowerCase(),
      summary: operation.summary,
      description: operation.description,
      parameters: operation.parameters.map((parameter) => ({
        name: parameter.name,
        in: parameter.in,
        required: parameter.required === true,
        description: parameter.description,
        schema: parameter.schema,
        boundFrom: parameter["x-lingya-sdk-bound-from"] ?? null,
      })),
      requestBodySchema: schemaName(operation.requestBody?.content?.["application/json"]?.schema),
      response: {
        status: success?.[0] ?? null,
        mediaType: responseMediaType,
        schema: schemaName(responseSchema),
        format: responseSchema?.format ?? null,
      },
      sse: operation["x-sse"] === true,
    };
  }),
);
await writeFile(new URL("endpoints.json", contractDir), `${JSON.stringify(endpointManifest, null, 2)}\n`, "utf8");
await writeFile(new URL("examples/http-requests.json", root), `${JSON.stringify({
  version: spec.info.version,
  baseUrl: "https://lingtong.lingya.tech",
  warning: "Use credentials only on a trusted server. Never expose OPENAPI_SK in a browser or untrusted client.",
  operations: httpExamples,
}, null, 2)}\n`, "utf8");

const vectorsUrl = new URL("test-vectors/hmac-v1.json", root);
const vectors = JSON.parse(await readFile(vectorsUrl, "utf8"));
for (const item of vectors.cases) {
  const bodyBytes = Buffer.from(item.bodyBase64, "base64url");
  item.canonical = createCanonicalRequest({
    version: vectors.version,
    accessKey: item.accessKey,
    timestamp: item.timestamp,
    nonce: item.nonce,
    method: item.method,
    rawPath: item.rawPath,
    rawQuery: item.rawQuery,
    encodedUser: item.encodedUser,
    contentType: item.contentType,
    bodyBytes,
  });
  item.signature = signCanonicalRequest(item.secret, item.canonical);
}
await writeFile(vectorsUrl, `${JSON.stringify(vectors, null, 2)}\n`, "utf8");

await writeFile(new URL('transports.json', contractDir), JSON.stringify(spec['x-lingya-websocket'], null, 2) + '\n', 'utf8');
