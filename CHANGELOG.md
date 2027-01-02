# Changelog

## 1.7.0 - 2027-01-03

- Support single-card multi-question user input (`AskUserQuestionItem` and `AskUserQuestionItemAnswer`):
  - Add optional `questions` to `UserInputStatus` and `AiChatAwaitingInputBriefEvent` while keeping top-level `question`, `options`, and `multiple` as the first-question compatibility projection.
  - Add optional `answers` to `UserInputAnswerInput` and `AskUserQuestionExtensionContent`.
- Support single-turn skill selection and user-message turn mode receipts (`UserMessageTurnMode`, `SelectedSkillInput`, and `SelectedSkillView`):
  - Add optional `selectedSkills` (up to 5 items) to `AiChatInput`.
  - Add `selectedSkills` and `turnMode` (`PLAN` | `GOAL`) to `ConversationUserMessage` and `AiChatUserQueryBriefEvent`, add `referenceConversations` to `AiChatUserQueryBriefEvent`, and add `selectedSkills` to `AiChatUserSteerBriefEvent`.
- Support plan approval disconnect continuation (`PlanApprovalResumeInput`):
  - Add `requiresContinuation` and nullable `message` to `PlanApprovalResult`.
  - Add optional `planApprovalResume` to `AiChatInput` and enforce `maxLength: 4000` on `PlanApprovalInput.feedback`.
- Support structured UI element annotations (`ElementAnnotation`, `ElementAnnotationFrame`, `ElementAnnotationInstance`, and their `*Input` schemas):
  - Add optional `elementAnnotations` (up to 10 items) to `AiChatInput` and `elementAnnotations` to `ConversationUserMessage`, `AiChatUserQueryBriefEvent`, and `AiChatUserSteerBriefEvent`.

## 1.6.0 - 2026-12-30

- Upgrade `SqlChartResultExtensionContent.chart` (`ChartSpec`) and `ChartSeries` to V2 chart specifications:
  - Add `AREA`, `FUNNEL`, `RADAR`, `SCATTER`, `HEATMAP`, `BOXPLOT`, and `SANKEY` to `ChartSpec.type` and `ChartSeries.renderType`.
  - Make `ChartSpec.categoryColumn` and `ChartSpec.categoryType` optional and nullable for non-categorical V2 charts.
  - Add optional nullable V2 fields to `ChartSpec`: `xColumn`, `xAxisType` (`VALUE` | `TIME`), `xNumberFormat`, `yColumn`, `groupColumn`, `sizeColumn`, `labelColumn`, `boxplotMode` (`RAW` | `PRECOMPUTED`), `boxplotColumns` (`ChartBoxplotColumns`), `sourceColumn`, `targetColumn`, and `funnelSort` (`NONE` | `DESCENDING`).

## 1.5.0 - 2026-12-29

- Add optional `updatedTools` (`ClientToolDefinitionInput[] | null`, up to 20 items) to `ClientToolResultInput` on `submitClientToolResult` (`POST /client-tool/result`) so host applications can refresh available client-side tools mid-turn after navigation.

## 1.4.0 - 2026-12-24

- Align `ChunkKnowledgeCitation` with the rebuilt knowledge retrieval DTO: remove obsolete `fromSubchunk`, `matchedSubchunks`, `mainChunkScore`, and `SubchunkMatch`, and add `MULTI_HOP` to `ChunkKnowledgeCitation.source`.
- Add end-of-turn knowledge citation whitelist validation fields to `AiChatEndBriefEvent` (`knowledgeCitations` using new `KnowledgeEndCitationItem`, `citationValidationStatus`, and `invalidCitationCount`).
- Add `providerConfirmedInputTokens` to `ConversationContextUsage` (returned by `getConversationContextUsage` and `AiChatEndBriefEvent.contextWindowUsage`).
- Expose optional `placement` (`AgentMessagePlacementIntent`: `QUEUE` | `STEER`) on `AiChatInput` and optional `hideInlinedSteering` query parameter on `listConversationMessages` and `getCollaborationChildConversation`.
- Document `409 Conflict` responses on `createChat`, `continueChat`, and `updateQueuedMessage` (including awaiting human interaction gates).

## 1.1.0 - 2026-12-01

- Publish every OpenAPI-channel operation: the contract now covers 79 operations (was 64), including the capabilities previously excluded from the public surface.
- Add conversation-schedule control: `GET /conversations/{conversationId}/schedules`, `GET .../{scheduleUk}`, `GET .../{scheduleUk}/fires`, `POST .../pause`, `POST .../resume`, `PATCH .../{scheduleUk}`, `POST .../cancel`.
- Add `POST /speech/transcriptions` with `SpeechTranscriptionInput`, `SpeechAudioProfile`, and `SpeechTranscription`.
- Add collaboration child reads: `GET .../collaboration/children/{childConversationId}`, `POST .../events/batch`, and `GET .../messages/sync`.
- Add `GET /conversations/{conversationId}/execution`, `PATCH /conversations/{conversationId}/messages/{messageId}/queue`, `GET /conversations/{conversationId}/workspace/files/versions`, and `GET /conversation-reference-candidates`.
- Add the `user-steer` SSE event; add `createdTime` to `user-query` and `conflictPaths`/`createdTime` to `end`.
- Align models with server DTOs: `AiChatInput` gains `referenceConversations`, `conversationGroupId`, and `clientMessageId`; `AgentsConfig` gains `conversationSchedule`, `speech`, and `asrConfigId`; `ConversationMessage` gains `executionStartedTime`, `terminalTime`, and `placement`; `WorkspaceFile` gains `contentMd5`/`contentSha256` and nullable `mimeType`; `SubagentTask` gains `kind`; `SubagentTaskSync` gains collaboration fields; `GeneratePreSignedUrlInput` gains `metadata`; `ConversationUserMessage.text` is nullable and gains `referenceConversations`.
- Plan approval now returns `PlanApprovalResult` (`{success}`); `OperationResult.message` remains on user-input answers only.
- `AiChatInput.query` is optional and may be empty so attachment-only messages validate; the server still rejects a request where both `query` and `files` are empty.
- Add the `pinned` filter to conversation listing.

## 1.0.0 - 2026-10-23

- Promote the public contract to 1.0.0 together with all four SDKs; the HTTP base path remains `/api/agents/channel/openapi/v1/{channelId}/chat`.
- Presigned uploads: add `sizeBytes` to `GeneratePreSignedUrlInput` and `uploadMethod`, `formFields`, `maximumBytes` to `GeneratePreSignedUrlOutput`.
- Fix `ReturnedReference` to use the server-side `citationType` field; batch citation metadata previously could not bind.
- Align response models with server DTOs: `TaskSummary` is `{id, content, status}`; drop the nonexistent `currentTaskId`, `currentTaskStatus` and `archived` from `TaskProgressExtensionContent`; add `WorkspaceFile.fileId`; add `WorkspaceNonFileArtifact.htmlPageAuthoringMode`; add `AiChatErrorBriefEvent.terminalReason` and `AiChatUserQueryBriefEvent.executionType`.
- Remove fields the server never returns: `AiChatFileRef.fileName` and `SubagentTask.progressPercent`; correct `ConversationSummary.messageCount` to int32.

## 0.1.7 - 2026-10-20

- Centralize four SDK runtimes, facade generators, templates and shared lifecycle vectors; add deterministic generation manifests and full-source CI checks.
- Describe WebSocket handshake/control frames with x-lingya-websocket and generate transports.json.
- Clarify single-use token consumption, ten-minute expiry, identity binding, and fresh-token requirements for requests, retries, and stream reconnections.
- Align all 64 HTTP operations with the latest channel controller and document token authentication and WebSocket transport.
- Correct request limits, modes, pagination, metadata and title responses; remove unavailable sharing and internal model events.

## Unreleased

- Preserve Python 3.10 async timeout classification in the canonical SDK runtime.

- Add a left-navigation signing guide for clients that call the API with raw HTTP.

## 0.1.5 - 2026-09-27

- Add asynchronous-task sync and subagent list, sync, detail, result, and cancellation operations.
- Correct the workspace non-file artifact schema to match the server DTO.

## 0.1.4 - 2026-09-16

- Add bilingual use-case guides for all ten API groups and structured guidance for all 46 operations.
- Add validated Raw HTTP, cURL, request, and success-response examples for every operation.
- Add a golden-vector-backed local HMAC signing tool and self-contained ReDoc HTML without remote runtime assets.
- Publish the generated reference through GitHub Pages and attach the complete example manifest to releases.

## 0.1.3

- Mark `channelId` as a client-bound SDK parameter without changing the HTTP contract.
- Expand the generated endpoint manifest with groups, typed inputs, responses, parameters, and streaming metadata.

## 0.1.2 - 2026-09-14

- Constrain public pre-signed uploads to the registered `ai-chat-attachments` module verified against the deployed API.
- Add a validated pre-signed upload request and response example.

## 0.1.1 - 2026-09-14

- Correct the Agent configuration response to match the deployed `modelConfig`, attachment metadata, and attachment limit structure.

## 0.1.0 - 2026-09-14

- Publish the initial OpenAPI 3.1 contract for all 46 signed Agent channel operations.
- Define HMAC-SHA256-V1 canonicalization and portable signature test vectors.
- Define typed SSE event variants and forward-compatible unknown events.
