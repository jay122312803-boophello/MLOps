from pymongo import MongoClient, ASCENDING
from pymongo.database import Database
from app.core.settings import settings

class MongoDBClient:
    _client: MongoClient | None = None

    @classmethod
    def get_client(cls) -> MongoClient:
        if cls._client is None:
            cls._client = MongoClient(settings.mongo_url)
        return cls._client

    @classmethod
    def get_db(cls) -> Database:
        return cls.get_client()[settings.mongo_database]

    @classmethod
    def init_indexes(cls) -> None:
        db = cls.get_db()
        db.chunk_snapshots.create_index([("run_id", ASCENDING)])
        db.chunk_snapshots.create_index([("space_id", ASCENDING), ("file_name", ASCENDING)])

    @classmethod
    def close(cls) -> None:
        if cls._client is not None:
            cls._client.close()
            cls._client = None

def get_mongo_db() -> Database:
    return MongoDBClient.get_db()
