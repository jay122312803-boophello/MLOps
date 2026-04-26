from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from .core.database import create_db_and_tables, ensure_database_exists
from .core.mongo import MongoDBClient
from .utils.file_storage import storage
from .seed import seed_if_empty
from .api import router as api_router

app = FastAPI(title="MLOps RAG Eval Platform API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("startup")
def on_startup():
    ensure_database_exists()
    create_db_and_tables()
    seed_if_empty()
    storage.ensure_ready()
    # 提前初始化一下 MongoDB 连接与索引
    MongoDBClient.get_client()
    MongoDBClient.init_indexes()

@app.on_event("shutdown")
def on_shutdown():
    MongoDBClient.close()

app.include_router(api_router, prefix="/api")

@app.get("/")
def read_root():
    return {"message": "Welcome to MLOps Eval Platform API"}
