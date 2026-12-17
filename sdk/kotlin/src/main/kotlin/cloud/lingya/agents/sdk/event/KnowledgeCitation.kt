package cloud.lingya.agents.sdk.event

import cloud.lingya.agents.sdk.generated.model.ChunkKnowledgeCitation
import cloud.lingya.agents.sdk.generated.model.ClaimKnowledgeCitation
import cloud.lingya.agents.sdk.generated.model.CommunityKnowledgeCitation
import cloud.lingya.agents.sdk.generated.model.EntityKnowledgeCitation
import com.fasterxml.jackson.core.JsonParser
import com.fasterxml.jackson.databind.DeserializationContext
import com.fasterxml.jackson.databind.JsonDeserializer
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.annotation.JsonDeserialize

/** 知识库检索工具扩展中的强类型引用项。 / Strongly typed citation item inside a knowledgeCitation tool extension. */
@JsonDeserialize(using = KnowledgeCitationDeserializer::class)
public sealed interface KnowledgeCitation {
    /** 知识引用类型判别值。 / Knowledge-citation type discriminator. */
    public val type: String

    /** 文档块引用。 / Chunk citation. */
    public data class Chunk(public val value: ChunkKnowledgeCitation) : KnowledgeCitation { override val type: String = "CHUNK" }

    /** 图谱实体引用。 / Knowledge-graph entity citation. */
    public data class Entity(public val value: EntityKnowledgeCitation) : KnowledgeCitation { override val type: String = "ENTITY" }

    /** 图谱社区引用。 / Knowledge-graph community citation. */
    public data class Community(public val value: CommunityKnowledgeCitation) : KnowledgeCitation { override val type: String = "COMMUNITY" }

    /** 图谱事实引用。 / Knowledge-graph claim citation. */
    public data class Claim(public val value: ClaimKnowledgeCitation) : KnowledgeCitation { override val type: String = "CLAIM" }

    /** 未知引用类型，保留完整原始 JSON。 / Unknown future citation type retaining raw JSON. */
    public data class Unknown(override val type: String, public val rawJson: String) : KnowledgeCitation
}

internal class KnowledgeCitationDeserializer : JsonDeserializer<KnowledgeCitation>() {
    override fun deserialize(parser: JsonParser, context: DeserializationContext): KnowledgeCitation {
        val document = parser.captureRawJson(context)
        return decodeKnowledgeCitation(document.objectMapper, document.rawJson)
    }
}

private fun decodeKnowledgeCitation(mapper: ObjectMapper, rawJson: String): KnowledgeCitation {
    val type = mapper.readValue(rawJson, CitationTypeEnvelope::class.java).type
    return when (type) {
        "CHUNK" -> KnowledgeCitation.Chunk(mapper.readValue(rawJson, ChunkKnowledgeCitation::class.java))
        "ENTITY" -> KnowledgeCitation.Entity(mapper.readValue(rawJson, EntityKnowledgeCitation::class.java))
        "COMMUNITY" -> KnowledgeCitation.Community(mapper.readValue(rawJson, CommunityKnowledgeCitation::class.java))
        "CLAIM" -> KnowledgeCitation.Claim(mapper.readValue(rawJson, ClaimKnowledgeCitation::class.java))
        else -> KnowledgeCitation.Unknown(type, rawJson)
    }
}

private data class CitationTypeEnvelope(val type: String = "")
