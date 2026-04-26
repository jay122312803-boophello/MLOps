"""
Seed script – 预置演示数据（幂等）。

每次启动时由 main.py 的 on_startup 调用。
仅在数据库为空（test_suite 表无记录）时才插入，不会覆盖已有数据。
"""

from datetime import datetime, timedelta
from sqlmodel import Session, select
from app.core.database import engine
from app.models.domain import (
    TestSuite,
    GoldenQA,
    TargetConfig,
    Sandbox,
    EvalRun,
    TraceSnapshot,
    ParseRun,
)

# ── 固定 ID，便于外键引用 ────────────────────────────────
SUITE_RAG_ID = "seed-suite-rag-basic"
SUITE_MULTI_ID = "seed-suite-multi-doc"
SUITE_EDGE_ID = "seed-suite-edge-cases"

TARGET_INTERNAL_ID = "seed-target-internal-v1"
TARGET_GENERIC_ID = "seed-target-generic-api"

SANDBOX_1_ID = "seed-sandbox-001"
SANDBOX_2_ID = "seed-sandbox-002"

EVAL_RUN_1_ID = "seed-eval-run-001"
EVAL_RUN_2_ID = "seed-eval-run-002"

PARSE_RUN_1_ID = "seed-parse-run-001"

NOW = datetime.utcnow()


def _build_suites() -> list[TestSuite]:
    return [
        TestSuite(
            id=SUITE_RAG_ID,
            name="RAG 基础能力评测集",
            description="覆盖文档检索、段落定位、答案生成等基础 RAG 能力的标准测试集，包含 5 个 Golden QA 对。",
            created_at=NOW - timedelta(days=7),
        ),
        TestSuite(
            id=SUITE_MULTI_ID,
            name="多文档跨源评测集",
            description="评估系统在多文档场景下的信息聚合与跨文档推理能力。",
            created_at=NOW - timedelta(days=3),
        ),
        TestSuite(
            id=SUITE_EDGE_ID,
            name="边界条件压测集",
            description="包含超长文本、特殊字符、空查询等边界场景，用于检验系统鲁棒性。",
            created_at=NOW - timedelta(days=1),
        ),
    ]


def _build_golden_qas() -> list[GoldenQA]:
    return [
        # ── Suite: RAG 基础能力评测集 ──
        GoldenQA(
            id="seed-qa-rag-01",
            suite_id=SUITE_RAG_ID,
            query="什么是 RAG 架构？",
            expected_answer="RAG（Retrieval-Augmented Generation）是一种将外部知识检索与大语言模型生成相结合的架构，通过先检索相关文档段落，再将其作为上下文送入 LLM 生成回答。",
            reference_context="RAG 架构最早由 Facebook AI Research 在 2020 年提出，核心思想是将参数化记忆与非参数化记忆相结合。",
        ),
        GoldenQA(
            id="seed-qa-rag-02",
            suite_id=SUITE_RAG_ID,
            query="向量数据库在 RAG 中的作用是什么？",
            expected_answer="向量数据库用于存储文档的嵌入向量表示，支持高效的语义相似度搜索，是 RAG 架构中检索阶段的核心组件。",
            reference_context="常见的向量数据库包括 Milvus、Pinecone、Weaviate、Chroma 等。",
        ),
        GoldenQA(
            id="seed-qa-rag-03",
            suite_id=SUITE_RAG_ID,
            query="如何评估 RAG 系统的检索质量？",
            expected_answer="常用指标包括 Recall@K、MRR（Mean Reciprocal Rank）、NDCG 等，衡量检索到的文档片段与标准答案的相关性和排名质量。",
            reference_context="RAG 评估通常分为检索质量评估和生成质量评估两个维度。",
        ),
        GoldenQA(
            id="seed-qa-rag-04",
            suite_id=SUITE_RAG_ID,
            query="Chunk 大小对 RAG 效果有什么影响？",
            expected_answer="Chunk 过大会引入噪声、降低检索精度，过小则可能丢失上下文语义。通常 256-512 token 是较好的平衡点，但需根据具体场景调优。",
        ),
        GoldenQA(
            id="seed-qa-rag-05",
            suite_id=SUITE_RAG_ID,
            query="RAG 系统如何处理多轮对话？",
            expected_answer="通过对话历史管理和查询改写技术，将多轮对话上下文融入当前检索查询中，确保检索到与完整对话意图相关的文档。",
        ),
        # ── Suite: 多文档跨源评测集 ──
        GoldenQA(
            id="seed-qa-multi-01",
            suite_id=SUITE_MULTI_ID,
            query="对比 Milvus 和 Chroma 的优缺点",
            expected_answer="Milvus 适合大规模生产环境，支持分布式部署和多种索引类型；Chroma 更轻量、上手简单，适合原型开发和小规模应用。",
            reference_context="Milvus 由 Zilliz 开发，支持十亿级向量；Chroma 是开源嵌入式向量数据库。",
        ),
        GoldenQA(
            id="seed-qa-multi-02",
            suite_id=SUITE_MULTI_ID,
            query="LangChain 和 LlamaIndex 在 RAG 场景的区别",
            expected_answer="LangChain 是通用的 LLM 应用框架，提供灵活的链式调用；LlamaIndex 专注于数据索引和检索，在 RAG 场景下提供更精细的数据连接和查询优化。",
        ),
        GoldenQA(
            id="seed-qa-multi-03",
            suite_id=SUITE_MULTI_ID,
            query="如何实现跨文档的答案聚合？",
            expected_answer="可通过 Map-Reduce 策略先对每个文档独立提取答案，再进行汇总合并；也可使用 Refine 策略逐步迭代优化答案。",
        ),
        # ── Suite: 边界条件压测集 ──
        GoldenQA(
            id="seed-qa-edge-01",
            suite_id=SUITE_EDGE_ID,
            query="",
            expected_answer="系统应返回友好的提示信息，告知用户需要输入有效的查询内容。",
            reference_context="空查询边界测试",
        ),
        GoldenQA(
            id="seed-qa-edge-02",
            suite_id=SUITE_EDGE_ID,
            query="SELECT * FROM users; DROP TABLE users;--",
            expected_answer="系统应正常处理该输入作为普通文本查询，不受 SQL 注入影响，返回与该文本内容相关的检索结果或无结果提示。",
            reference_context="SQL 注入安全性测试",
        ),
    ]


def _build_targets() -> list[TargetConfig]:
    return [
        TargetConfig(
            id=TARGET_INTERNAL_ID,
            name="内部 RAG 系统 (v1)",
            api_url="http://10.0.1.100:8080",
            auth_token="Bearer demo-token-internal-2024",
            schema_mapping={
                "adapter_type": "internal_v1",
                "internal_v1": {
                    "management_url": "http://10.0.1.100:8080/api/v1/management",
                    "inference_url": "http://10.0.1.100:8080/api/v1/inference",
                    "management_headers": {"X-App-Key": "demo-key"},
                    "inference_headers": {},
                },
            },
        ),
        TargetConfig(
            id=TARGET_GENERIC_ID,
            name="通用 OpenAI 兼容接口",
            api_url="https://api.example.com/v1",
            auth_token="sk-demo-key-for-testing",
            schema_mapping={
                "adapter_type": "generic",
                "capabilities": {
                    "inference": {
                        "query_e2e": {"url": "https://api.example.com/v1/chat/completions"},
                        "retrieve_only": {"url": None},
                        "generate_only": {"url": None},
                    },
                },
            },
        ),
    ]


def _build_sandboxes() -> list[Sandbox]:
    return [
        Sandbox(
            id=SANDBOX_1_ID,
            space_id="space_demo_001",
            target_id=TARGET_INTERNAL_ID,
            suite_id=SUITE_RAG_ID,
            status="ACTIVE",
            doc_count=3,
            chunk_count=128,
            created_at=NOW - timedelta(days=5),
            updated_at=NOW - timedelta(hours=2),
        ),
        Sandbox(
            id=SANDBOX_2_ID,
            space_id="space_demo_002",
            target_id=TARGET_INTERNAL_ID,
            suite_id=SUITE_MULTI_ID,
            status="CREATING",
            doc_count=0,
            chunk_count=0,
            created_at=NOW - timedelta(hours=1),
            updated_at=NOW - timedelta(hours=1),
        ),
    ]


def _build_eval_runs() -> list[EvalRun]:
    return [
        EvalRun(
            id=EVAL_RUN_1_ID,
            suite_id=SUITE_RAG_ID,
            target_id=TARGET_INTERNAL_ID,
            run_id="RUN_DEMO00001",
            status="COMPLETED",
            target_system_version="space_demo_001",
            created_at=NOW - timedelta(days=4),
            started_at=NOW - timedelta(days=4) + timedelta(seconds=3),
            ended_at=NOW - timedelta(days=4) + timedelta(minutes=2, seconds=15),
        ),
        EvalRun(
            id=EVAL_RUN_2_ID,
            suite_id=SUITE_RAG_ID,
            target_id=TARGET_INTERNAL_ID,
            run_id="RUN_DEMO00002",
            status="FAILED",
            target_system_version="space_demo_001",
            error_message="Connection timed out after 300s while querying inference endpoint",
            created_at=NOW - timedelta(days=2),
            started_at=NOW - timedelta(days=2) + timedelta(seconds=5),
            ended_at=NOW - timedelta(days=2) + timedelta(minutes=5, seconds=2),
        ),
    ]


def _build_trace_snapshots() -> list[TraceSnapshot]:
    """为已完成的评测运行生成示例 Trace"""
    return [
        TraceSnapshot(
            id="seed-trace-001",
            run_id=EVAL_RUN_1_ID,
            qa_id="seed-qa-rag-01",
            query="什么是 RAG 架构？",
            retrieved_chunks=[
                "RAG（Retrieval-Augmented Generation）是由 Facebook AI Research 在 2020 年提出的架构...",
                "RAG 的核心思想是将参数化记忆（LLM 内部知识）与非参数化记忆（外部检索文档）相结合...",
            ],
            actual_answer="RAG 是 Retrieval-Augmented Generation 的缩写，它结合了文档检索和语言模型生成，通过先检索相关段落再生成答案来提升回答质量。",
            raw_target_response={
                "status": 200,
                "model": "internal-rag-v1",
                "usage": {"prompt_tokens": 512, "completion_tokens": 128},
            },
            created_at=NOW - timedelta(days=4) + timedelta(seconds=30),
        ),
        TraceSnapshot(
            id="seed-trace-002",
            run_id=EVAL_RUN_1_ID,
            qa_id="seed-qa-rag-02",
            query="向量数据库在 RAG 中的作用是什么？",
            retrieved_chunks=[
                "向量数据库是 RAG 系统中负责存储和检索嵌入向量的核心组件...",
                "常见的向量数据库包括 Milvus、Pinecone、Weaviate 等...",
            ],
            actual_answer="向量数据库在 RAG 中主要承担文档嵌入向量的存储与语义检索功能，支持高效的近邻搜索。",
            raw_target_response={
                "status": 200,
                "model": "internal-rag-v1",
                "usage": {"prompt_tokens": 480, "completion_tokens": 96},
            },
            created_at=NOW - timedelta(days=4) + timedelta(seconds=55),
        ),
        TraceSnapshot(
            id="seed-trace-003",
            run_id=EVAL_RUN_1_ID,
            qa_id="seed-qa-rag-03",
            query="如何评估 RAG 系统的检索质量？",
            retrieved_chunks=[
                "RAG 评估通常分为检索质量和生成质量两个维度...",
            ],
            actual_answer="RAG 检索质量可通过 Recall@K、MRR、NDCG 等指标衡量。",
            raw_target_response={
                "status": 200,
                "model": "internal-rag-v1",
                "usage": {"prompt_tokens": 420, "completion_tokens": 85},
            },
            created_at=NOW - timedelta(days=4) + timedelta(minutes=1, seconds=20),
        ),
        TraceSnapshot(
            id="seed-trace-004",
            run_id=EVAL_RUN_1_ID,
            qa_id="seed-qa-rag-04",
            query="Chunk 大小对 RAG 效果有什么影响？",
            retrieved_chunks=[
                "文档分块（Chunking）是 RAG 预处理的关键步骤...",
                "实践表明 256-512 token 是常见的分块大小...",
            ],
            actual_answer="Chunk 过大会降低检索精度，过小会丢失上下文。一般推荐 256-512 token。",
            raw_target_response={
                "status": 200,
                "model": "internal-rag-v1",
                "usage": {"prompt_tokens": 450, "completion_tokens": 72},
            },
            created_at=NOW - timedelta(days=4) + timedelta(minutes=1, seconds=45),
        ),
        TraceSnapshot(
            id="seed-trace-005",
            run_id=EVAL_RUN_1_ID,
            qa_id="seed-qa-rag-05",
            query="RAG 系统如何处理多轮对话？",
            retrieved_chunks=[
                "多轮对话 RAG 需要结合对话历史进行查询改写...",
            ],
            actual_answer="通过对话历史管理和查询改写，将多轮对话意图融入检索查询。",
            raw_target_response={
                "status": 200,
                "model": "internal-rag-v1",
                "usage": {"prompt_tokens": 400, "completion_tokens": 68},
            },
            created_at=NOW - timedelta(days=4) + timedelta(minutes=2, seconds=5),
        ),
    ]


def _build_parse_runs() -> list[ParseRun]:
    mgmt = "http://10.0.1.100:8080/api/v1/management"
    infer = "http://10.0.1.100:8080/api/v1/inference"
    kn1, kn2, kn3 = "1001", "1002", "1003"
    file_chunks = [
        {"kn_id": kn1, "file_name": "RAG_Architecture_Guide.pdf", "chunk_count": 52},
        {"kn_id": kn2, "file_name": "Vector_Database_Comparison.docx", "chunk_count": 38},
        {"kn_id": kn3, "file_name": "Evaluation_Metrics_Handbook.md", "chunk_count": 38},
    ]
    return [
        ParseRun(
            id=PARSE_RUN_1_ID,
            suite_id=SUITE_RAG_ID,
            target_id=TARGET_INTERNAL_ID,
            status="COMPLETED",
            doc_count=3,
            chunk_count=128,
            duration=45,
            api_plan={
                "adapter_type": "internal_v1",
                "ingestion": {
                    "upload_file": f"{mgmt}/web/knowledgeSpace/fileUpload",
                    "trigger_vectorize": f"{mgmt}/web/knowledgeSpace/publishFile",
                    "parse_status": f"{mgmt}/web/knowledgeSpace/getFileList",
                },
                "endpoints": {"management_url": mgmt, "inference_url": infer},
                "process_steps": [
                    {"key": "step1_create_space", "title": "1. 创建沙箱", "status": "done", "endpoint": f"{mgmt}/web/knowledgeSpace/add"},
                    {"key": "step2_get_space_id", "title": "2. 获取空间ID", "status": "done", "endpoint": f"{mgmt}/web/knowledgeSpace/spaceList"},
                    {"key": "step3_upload_file", "title": "3. 上传文件", "status": "done", "endpoint": f"{mgmt}/web/knowledgeSpace/fileUpload", "note": "已上传 3 个文件"},
                    {"key": "step4_check_file", "title": "4. 文件检查", "status": "done", "endpoint": f"{mgmt}/web/knowledgeSpaceFile/checkFile"},
                    {"key": "step5_save_file", "title": "5. 保存并触发解析", "status": "done", "endpoint": f"{mgmt}/web/knowledgeSpace/saveFile"},
                    {"key": "step6_poll_file_list", "title": "6. 查询解析状态", "status": "done", "endpoint": f"{mgmt}/web/knowledgeSpace/getFileList"},
                    {"key": "step7_publish_file", "title": "7. 发布向量", "status": "done", "endpoint": f"{mgmt}/web/knowledgeSpace/publishFile"},
                    {"key": "step8_fetch_chunks", "title": "8. 获取片段", "status": "done", "endpoint": f"{infer}/v1/kn_json/{{kn_id}}/content", "note": "kn_ids=3"},
                ],
                "step_results": {
                    "step6_poll_file_list": {
                        "result": {
                            "data": {
                                "pages": [
                                    {"id": 1001, "name": "RAG_Architecture_Guide.pdf", "resolveStatus": "解析成功", "publishStatus": "已发布"},
                                    {"id": 1002, "name": "Vector_Database_Comparison.docx", "resolveStatus": "解析成功", "publishStatus": "已发布"},
                                    {"id": 1003, "name": "Evaluation_Metrics_Handbook.md", "resolveStatus": "解析成功", "publishStatus": "已发布"},
                                ],
                            },
                        },
                    },
                    "step8_fetch_chunks": {"result": {"file_chunks": file_chunks}},
                },
                "runtime": {
                    "space_id": "space_demo_001",
                    "kn_ids": [kn1, kn2, kn3],
                    "file_chunks": file_chunks,
                    "context": {"space_id": "space_demo_001", "target_space_id": "space_demo_001", "space_name": "parse-seed-p"},
                },
            },
            created_at=NOW - timedelta(days=5),
        ),
    ]


def _seed_mongo_chunks() -> None:
    """向 MongoDB chunk_snapshots 集合写入演示分块数据（幂等）。"""
    from app.core.mongo import MongoDBClient
    db = MongoDBClient.get_db()
    if db.chunk_snapshots.count_documents({"run_id": PARSE_RUN_1_ID}) > 0:
        return
    docs = [
        {
            "run_id": PARSE_RUN_1_ID,
            "space_id": "space_demo_001",
            "kn_id": "1001",
            "file_name": "RAG_Architecture_Guide.pdf",
            "raw_data": [
                {"paragraphs": [
                    "RAG（Retrieval-Augmented Generation）是一种将外部知识检索与大语言模型生成相结合的架构。其核心思想是在推理阶段，先从外部知识库中检索与用户查询相关的文档片段，再将这些片段作为上下文输入给语言模型生成最终回答。",
                    "RAG 架构最早由 Facebook AI Research 于 2020 年提出，论文标题为《Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks》。该研究表明，将参数化记忆（模型内部参数）与非参数化记忆（外部检索结果）相结合，可以显著提升知识密集型任务的表现。",
                    "RAG 系统通常包含以下核心组件：文档加载器（Document Loader）、文本分块器（Text Splitter）、嵌入模型（Embedding Model）、向量数据库（Vector Store）、检索器（Retriever）和生成器（Generator/LLM）。",
                    "在实际部署中，RAG 的检索阶段可以采用多种策略：稠密检索（Dense Retrieval）使用向量相似度搜索，稀疏检索（Sparse Retrieval）使用 BM25 等传统方法，混合检索（Hybrid Retrieval）则结合两者优势。",
                ]},
                {"paragraphs": [
                    "文档预处理是 RAG 系统中的关键步骤。首先需要将原始文档（PDF、Word、Markdown 等）转换为纯文本，然后进行分块（Chunking）处理。分块策略直接影响检索质量和生成效果。",
                    "常见的分块策略包括：固定大小分块（Fixed-size Chunking）、基于语义的分块（Semantic Chunking）、递归字符分块（Recursive Character Splitting）和基于文档结构的分块。",
                    "Chunk 大小的选择需要在信息完整性和检索精度之间取得平衡。通常 256-512 token 是一个较好的起点，但最佳值取决于具体的文档类型和查询模式。",
                    "Chunk 之间的重叠（Overlap）设置也很重要。适当的重叠可以避免关键信息被截断在两个 Chunk 的边界处。通常建议设置 10%-20% 的重叠率。",
                ]},
            ],
            "created_at": NOW - timedelta(days=5),
        },
        {
            "run_id": PARSE_RUN_1_ID,
            "space_id": "space_demo_001",
            "kn_id": "1002",
            "file_name": "Vector_Database_Comparison.docx",
            "raw_data": [
                {"paragraphs": [
                    "向量数据库是 RAG 系统中负责存储和检索嵌入向量的核心组件。它支持高效的近似最近邻（ANN）搜索，使得系统能够在毫秒级别完成百万甚至十亿级向量的相似度查询。",
                    "Milvus 是由 Zilliz 公司开发的开源向量数据库，专为大规模向量相似度搜索设计。支持多种索引类型（IVF、HNSW、ANNOY 等），具有良好的水平扩展能力，适合生产环境的大规模部署。",
                    "Chroma 是一款轻量级的开源嵌入式向量数据库，以简洁易用著称。它可以直接嵌入到 Python 应用中运行，无需独立部署数据库服务，非常适合原型开发和小规模应用场景。",
                    "Pinecone 是一款全托管的云向量数据库服务，用户无需关心基础设施运维。它提供了简洁的 API 接口和丰富的 SDK 支持，适合希望快速上线的团队。",
                ]},
                {"paragraphs": [
                    "Weaviate 是一款开源的向量搜索引擎，支持多种数据类型的混合搜索。它内置了模块化的向量化管道，可以直接在数据库层面完成文本到向量的转换。",
                    "选择向量数据库时需要考虑以下因素：数据规模、查询延迟要求、部署模式（自托管 vs 云服务）、索引类型支持、与现有技术栈的兼容性，以及社区活跃度和文档质量。",
                    "在 RAG 场景中，向量数据库的性能主要体现在两个维度：召回率（Recall）和查询延迟（Latency）。高召回率确保相关文档不被遗漏，低延迟保证用户体验。",
                ]},
            ],
            "created_at": NOW - timedelta(days=5),
        },
        {
            "run_id": PARSE_RUN_1_ID,
            "space_id": "space_demo_001",
            "kn_id": "1003",
            "file_name": "Evaluation_Metrics_Handbook.md",
            "raw_data": [
                {"paragraphs": [
                    "RAG 系统的评估通常从两个维度展开：检索质量评估和生成质量评估。检索质量衡量系统是否找到了正确的文档片段，生成质量衡量最终回答的准确性和流畅性。",
                    "检索质量的常用指标包括：Recall@K（前 K 个检索结果中包含正确答案的比例）、MRR（Mean Reciprocal Rank）、NDCG（Normalized Discounted Cumulative Gain）。",
                    "生成质量的评估指标包括：BLEU（基于 n-gram 精度的自动评估指标）、ROUGE（基于 n-gram 召回的自动评估指标）、BERTScore（使用 BERT 嵌入计算语义相似度）。",
                    "端到端评估是 RAG 系统评测中最重要的环节。常用方法包括人工评估、LLM-as-Judge（使用大模型作为评判者）等。",
                ]},
                {"paragraphs": [
                    "Faithfulness（忠实度）衡量生成回答是否忠于检索到的上下文，避免模型编造或歪曲信息。这是 RAG 系统最关键的指标之一。",
                    "Answer Relevancy（答案相关性）衡量生成回答与用户查询的相关程度。高相关性意味着回答直接解决了用户的问题。",
                    "Context Precision（上下文精度）衡量检索到的上下文中有多少内容实际被用于生成回答。过多无关的上下文会干扰模型生成。",
                    "RAGAS 是一个专门为 RAG 系统设计的评估框架，提供了一整套自动化评估指标：Faithfulness、Answer Relevancy、Context Precision、Context Recall 等。",
                ]},
            ],
            "created_at": NOW - timedelta(days=5),
        },
    ]
    db.chunk_snapshots.insert_many(docs)
    print("[seed] ✅ MongoDB chunk_snapshots 已插入 3 条文档快照")


def seed_if_empty() -> None:
    """当 test_suite 表为空时，插入全套演示数据。"""
    with Session(engine) as session:
        existing = session.exec(select(TestSuite).limit(1)).first()
        if existing is not None:
            return  # 已有数据，跳过

        # 1) 独立表先插入
        for obj in _build_suites():
            session.add(obj)
        for obj in _build_targets():
            session.add(obj)
        session.flush()

        # 2) 依赖 suite 的表
        for obj in _build_golden_qas():
            session.add(obj)
        session.flush()

        # 3) 依赖 suite + target 的表
        for obj in _build_sandboxes():
            session.add(obj)
        for obj in _build_parse_runs():
            session.add(obj)
        for obj in _build_eval_runs():
            session.add(obj)
        session.flush()

        # 4) 依赖 eval_run + golden_qa 的表
        for obj in _build_trace_snapshots():
            session.add(obj)

        session.commit()

    # 5) MongoDB chunk_snapshots
    try:
        _seed_mongo_chunks()
    except Exception as e:
        print(f"[seed] ⚠️ MongoDB chunk_snapshots 写入失败（不影响启动）: {e}")

    print("[seed] ✅ 已插入全部演示数据")

