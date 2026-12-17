"""Strong discriminated event and tool-extension decoding."""

import json
from typing import TypeVar, Union, cast

from pydantic import BaseModel

from lingya_agents_sdk.models.ai_chat_awaiting_client_action_brief_event import AiChatAwaitingClientActionBriefEvent
from lingya_agents_sdk.models.ai_chat_awaiting_input_brief_event import AiChatAwaitingInputBriefEvent
from lingya_agents_sdk.models.ai_chat_brief_event import AiChatBriefEvent as GeneratedAiChatBriefEvent
from lingya_agents_sdk.models.ai_chat_brief_event_list import AiChatBriefEventList
from lingya_agents_sdk.models.ai_chat_compactor_warning_brief_event import AiChatCompactorWarningBriefEvent
from lingya_agents_sdk.models.ai_chat_compressor_context_end_brief_event import AiChatCompressorContextEndBriefEvent
from lingya_agents_sdk.models.ai_chat_compressor_context_start_brief_event import AiChatCompressorContextStartBriefEvent
from lingya_agents_sdk.models.ai_chat_end_brief_event import AiChatEndBriefEvent
from lingya_agents_sdk.models.ai_chat_error_brief_event import AiChatErrorBriefEvent
from lingya_agents_sdk.models.ai_chat_events_batch import AiChatEventsBatch
from lingya_agents_sdk.models.ai_chat_events_batch_skipped import AiChatEventsBatchSkipped
from lingya_agents_sdk.models.ai_chat_manual_interrupt_brief_event import AiChatManualInterruptBriefEvent
from lingya_agents_sdk.models.ai_chat_message_brief_event import AiChatMessageBriefEvent
from lingya_agents_sdk.models.ai_chat_message_event import AiChatMessageEvent
from lingya_agents_sdk.models.ai_chat_start_brief_event import AiChatStartBriefEvent
from lingya_agents_sdk.models.ai_chat_sub_agent_call_brief_event import AiChatSubAgentCallBriefEvent
from lingya_agents_sdk.models.ai_chat_think_brief_event import AiChatThinkBriefEvent
from lingya_agents_sdk.models.ai_chat_tool_execution_brief_event import AiChatToolExecutionBriefEvent
from lingya_agents_sdk.models.ai_chat_user_query_brief_event import AiChatUserQueryBriefEvent
from lingya_agents_sdk.models.ai_chat_user_steer_brief_event import AiChatUserSteerBriefEvent
from lingya_agents_sdk.models.ask_user_question_extension_tool_extension import AskUserQuestionExtensionToolExtension
from lingya_agents_sdk.models.chunk_knowledge_citation import ChunkKnowledgeCitation
from lingya_agents_sdk.models.claim_knowledge_citation import ClaimKnowledgeCitation
from lingya_agents_sdk.models.client_tool_execution_extension_tool_extension import (
    ClientToolExecutionExtensionToolExtension,
)
from lingya_agents_sdk.models.community_knowledge_citation import CommunityKnowledgeCitation
from lingya_agents_sdk.models.conversation_schedule_extension_tool_extension import (
    ConversationScheduleExtensionToolExtension,
)
from lingya_agents_sdk.models.entity_knowledge_citation import EntityKnowledgeCitation
from lingya_agents_sdk.models.image_generation_extension_tool_extension import ImageGenerationExtensionToolExtension
from lingya_agents_sdk.models.js_run_script_extension_tool_extension import JsRunScriptExtensionToolExtension
from lingya_agents_sdk.models.js_run_script_result_extension_tool_extension import (
    JsRunScriptResultExtensionToolExtension,
)
from lingya_agents_sdk.models.knowledge_citation import KnowledgeCitation as GeneratedKnowledgeCitation
from lingya_agents_sdk.models.knowledge_citation_extension_tool_extension import (
    KnowledgeCitationExtensionToolExtension,
)
from lingya_agents_sdk.models.math_formula_extension_tool_extension import MathFormulaExtensionToolExtension
from lingya_agents_sdk.models.math_result_extension_tool_extension import MathResultExtensionToolExtension
from lingya_agents_sdk.models.plan_approval_extension_tool_extension import PlanApprovalExtensionToolExtension
from lingya_agents_sdk.models.skill_resource_extension_tool_extension import SkillResourceExtensionToolExtension
from lingya_agents_sdk.models.sql_chart_dataset import SqlChartDataset
from lingya_agents_sdk.models.sql_chart_result_extension_tool_extension import SqlChartResultExtensionToolExtension
from lingya_agents_sdk.models.sql_query_extension_tool_extension import SqlQueryExtensionToolExtension
from lingya_agents_sdk.models.sql_query_result_extension_tool_extension import SqlQueryResultExtensionToolExtension
from lingya_agents_sdk.models.task_progress_extension_tool_extension import TaskProgressExtensionToolExtension
from lingya_agents_sdk.models.tool_extension import ToolExtension as GeneratedToolExtension
from lingya_agents_sdk.models.unknown_ai_chat_brief_event import UnknownAiChatBriefEvent
from lingya_agents_sdk.models.unknown_knowledge_citation import UnknownKnowledgeCitation
from lingya_agents_sdk.models.unknown_tool_extension import UnknownToolExtension

AiChatBriefEvent = Union[
    AiChatUserQueryBriefEvent,
    AiChatCompressorContextStartBriefEvent,
    AiChatCompressorContextEndBriefEvent,
    AiChatCompactorWarningBriefEvent,
    AiChatManualInterruptBriefEvent,
    AiChatErrorBriefEvent,
    AiChatStartBriefEvent,
    AiChatThinkBriefEvent,
    AiChatMessageBriefEvent,
    AiChatToolExecutionBriefEvent,
    AiChatSubAgentCallBriefEvent,
    AiChatAwaitingInputBriefEvent,
    AiChatAwaitingClientActionBriefEvent,
    AiChatUserSteerBriefEvent,
    AiChatEndBriefEvent,
    UnknownAiChatBriefEvent,
]

ToolExtension = Union[
    PlanApprovalExtensionToolExtension,
    AskUserQuestionExtensionToolExtension,
    ImageGenerationExtensionToolExtension,
    SqlQueryExtensionToolExtension,
    SqlQueryResultExtensionToolExtension,
    SqlChartResultExtensionToolExtension,
    MathFormulaExtensionToolExtension,
    MathResultExtensionToolExtension,
    JsRunScriptExtensionToolExtension,
    JsRunScriptResultExtensionToolExtension,
    SkillResourceExtensionToolExtension,
    TaskProgressExtensionToolExtension,
    ConversationScheduleExtensionToolExtension,
    KnowledgeCitationExtensionToolExtension,
    ClientToolExecutionExtensionToolExtension,
    UnknownToolExtension,
]


class _EventEnvelope(BaseModel):
    type: str


def decode_ai_chat_brief_event(raw_json: str) -> AiChatBriefEvent:
    """按 type 解码事件，未知分支保留完整 JSON。 / Decode by type with an exact fallback.

    Args:
        raw_json: 一个完整事件对象的 JSON 原文。

    Returns:
        15 种已知事件之一，或包含 type 与输入原文的未知事件。
    """
    event_type = _EventEnvelope.model_validate_json(raw_json).type
    if event_type == "tool-execution":
        return _decode_tool_execution_event(raw_json)
    model = _event_model(event_type)
    if model is None:
        return UnknownAiChatBriefEvent(type=event_type, rawJson=raw_json)
    return cast(AiChatBriefEvent, model.model_validate_json(raw_json))


def decode_tool_extension(raw_json: str) -> ToolExtension:
    """按 category 解码工具扩展。 / Decode an extension by category.

    Args:
        raw_json: 一个完整工具扩展对象的 JSON 原文。

    Returns:
        15 种已知扩展之一，或包含 category 与输入原文的未知扩展。
    """
    category = _ToolExtensionEnvelope.model_validate_json(raw_json).category
    if category == "knowledgeCitation":
        return _decode_knowledge_citation_extension(raw_json)
    model = _tool_extension_model(category)
    if model is None:
        return UnknownToolExtension(category=category, rawJson=raw_json)
    return cast(ToolExtension, model.model_validate_json(raw_json))


def _decode_tool_execution_event(raw_json: str) -> AiChatToolExecutionBriefEvent:
    payload = json.loads(raw_json)
    raw_extension = payload.get("extension")
    decoded_extension = (
        GeneratedToolExtension(decode_tool_extension(json.dumps(raw_extension))) if raw_extension is not None else None
    )
    return AiChatToolExecutionBriefEvent.model_validate(
        {
            "type": payload.get("type"),
            "toolId": payload.get("toolId"),
            "toolName": payload.get("toolName"),
            "status": payload.get("status"),
            "action": payload.get("action"),
            "summary": payload.get("summary"),
            "extension": decoded_extension,
        }
    )


def _decode_knowledge_citation_extension(raw_json: str) -> KnowledgeCitationExtensionToolExtension:
    payload = json.loads(raw_json)
    citations = [_decode_knowledge_citation(json.dumps(item)) for item in payload.get("content", [])]
    return KnowledgeCitationExtensionToolExtension.model_validate(
        {
            "category": payload.get("category"),
            "content": citations,
            "specialRender": payload.get("specialRender"),
        }
    )


def _decode_knowledge_citation(raw_json: str) -> GeneratedKnowledgeCitation:
    citation_type = _EventEnvelope.model_validate_json(raw_json).type
    model = cast(
        type[BaseModel] | None,
        {
            "CHUNK": ChunkKnowledgeCitation,
            "ENTITY": EntityKnowledgeCitation,
            "COMMUNITY": CommunityKnowledgeCitation,
            "CLAIM": ClaimKnowledgeCitation,
        }.get(citation_type),
    )
    if model is None:
        return GeneratedKnowledgeCitation(UnknownKnowledgeCitation(type=citation_type, rawJson=raw_json))
    return GeneratedKnowledgeCitation(model.model_validate_json(raw_json))


_ResponseModelT = TypeVar("_ResponseModelT", bound=BaseModel)


def decode_ai_chat_brief_event_list(raw_json: str) -> AiChatBriefEventList:
    """按统一事件解码器解析单消息事件列表（保留未知事件与未知扩展原文）。"""
    payload = json.loads(raw_json)
    if not isinstance(payload, dict) or not isinstance(payload.get("records"), list):
        raise ValueError("Invalid AiChatBriefEventList payload")
    records = [GeneratedAiChatBriefEvent(decode_ai_chat_brief_event(json.dumps(item))) for item in payload["records"]]
    return AiChatBriefEventList.model_validate({"records": records})


def decode_ai_chat_events_batch(raw_json: str) -> AiChatEventsBatch:
    """按统一事件解码器解析批量消息事件响应（保留未知事件与未知扩展原文）。"""
    payload = json.loads(raw_json)
    if (
        not isinstance(payload, dict)
        or not isinstance(payload.get("records"), list)
        or not isinstance(payload.get("skipped"), list)
    ):
        raise ValueError("Invalid AiChatEventsBatch payload")
    records = [
        AiChatMessageEvent.model_validate(
            {
                "messageId": entry.get("messageId"),
                "events": [
                    GeneratedAiChatBriefEvent(decode_ai_chat_brief_event(json.dumps(event)))
                    for event in entry.get("events", [])
                ],
            }
        )
        for entry in payload["records"]
    ]
    skipped = [AiChatEventsBatchSkipped.model_validate(item) for item in payload["skipped"]]
    return AiChatEventsBatch.model_validate({"records": records, "skipped": skipped})


def decode_response_model(response_type: type[_ResponseModelT], content: bytes) -> _ResponseModelT:
    """将 HTTP JSON 响应体解析为强类型模型，对多态事件与图表列使用安全解码器。"""
    if response_type is AiChatBriefEventList:
        return cast(_ResponseModelT, decode_ai_chat_brief_event_list(content.decode("utf-8")))
    if response_type is AiChatEventsBatch:
        return cast(_ResponseModelT, decode_ai_chat_events_batch(content.decode("utf-8")))
    if response_type is SqlChartDataset:
        parsed = SqlChartDataset.from_json(content.decode("utf-8"))
        if parsed is None:
            raise ValueError("Invalid SqlChartDataset payload")
        return cast(_ResponseModelT, parsed)
    return response_type.model_validate_json(content)


class _ToolExtensionEnvelope(BaseModel):
    category: str


def _event_model(event_type: str) -> type[BaseModel] | None:
    match event_type:
        case "user-query":
            return AiChatUserQueryBriefEvent
        case "compressor-context-start":
            return AiChatCompressorContextStartBriefEvent
        case "compressor-context-end":
            return AiChatCompressorContextEndBriefEvent
        case "compactor-warning":
            return AiChatCompactorWarningBriefEvent
        case "manual-interrupt":
            return AiChatManualInterruptBriefEvent
        case "error":
            return AiChatErrorBriefEvent
        case "start":
            return AiChatStartBriefEvent
        case "think":
            return AiChatThinkBriefEvent
        case "message":
            return AiChatMessageBriefEvent
        case "tool-execution":
            return AiChatToolExecutionBriefEvent
        case "tool-execution-sub-agent-call":
            return AiChatSubAgentCallBriefEvent
        case "tool-execution-awaiting-user-input":
            return AiChatAwaitingInputBriefEvent
        case "tool-execution-awaiting-client-action":
            return AiChatAwaitingClientActionBriefEvent
        case "user-steer":
            return AiChatUserSteerBriefEvent
        case "end":
            return AiChatEndBriefEvent
        case _:
            return None


def _tool_extension_model(category: str) -> type[BaseModel] | None:
    model = {
        "planApproval": PlanApprovalExtensionToolExtension,
        "askUserQuestion": AskUserQuestionExtensionToolExtension,
        "imageGeneration": ImageGenerationExtensionToolExtension,
        "sqlQuery": SqlQueryExtensionToolExtension,
        "sqlQueryResult": SqlQueryResultExtensionToolExtension,
        "sqlChartResult": SqlChartResultExtensionToolExtension,
        "mathFormula": MathFormulaExtensionToolExtension,
        "mathResult": MathResultExtensionToolExtension,
        "jsRunScript": JsRunScriptExtensionToolExtension,
        "jsRunScriptResult": JsRunScriptResultExtensionToolExtension,
        "skillResource": SkillResourceExtensionToolExtension,
        "taskProgress": TaskProgressExtensionToolExtension,
        "conversationSchedule": ConversationScheduleExtensionToolExtension,
        "knowledgeCitation": KnowledgeCitationExtensionToolExtension,
        "clientToolExecution": ClientToolExecutionExtensionToolExtension,
    }.get(category)
    return cast(type[BaseModel] | None, model)
