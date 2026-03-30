import os


class Settings:
    pg_host: str = os.getenv("MLOPS_PG_HOST", "127.0.0.1")
    pg_port: int = int(os.getenv("MLOPS_PG_PORT", "23012"))
    pg_user: str = os.getenv("MLOPS_PG_USER", "postgres")
    pg_password: str = os.getenv("MLOPS_PG_PASSWORD", "metalm2024")
    pg_database: str = os.getenv("MLOPS_PG_DATABASE", "mlops_eval_db")
    pg_admin_db: str = os.getenv("MLOPS_PG_ADMIN_DB", "postgres")
    redis_host: str = os.getenv("MLOPS_REDIS_HOST", "127.0.0.1")
    redis_port: int = int(os.getenv("MLOPS_REDIS_PORT", "23099"))
    redis_password: str = os.getenv("MLOPS_REDIS_PASSWORD", "metalm2024")
    redis_broker_db: int = int(os.getenv("MLOPS_REDIS_BROKER_DB", "12"))
    redis_backend_db: int = int(os.getenv("MLOPS_REDIS_BACKEND_DB", "13"))
    poll_interval_seconds: int = int(os.getenv("MLOPS_POLL_INTERVAL_SECONDS", "2"))
    poll_timeout_seconds: int = int(os.getenv("MLOPS_POLL_TIMEOUT_SECONDS", "300"))
    minio_endpoint: str = os.getenv("MLOPS_MINIO_ENDPOINT", "127.0.0.1:23016")
    minio_access_key: str = os.getenv("MLOPS_MINIO_ACCESS_KEY", "minioadmin")
    minio_secret_key: str = os.getenv("MLOPS_MINIO_SECRET_KEY", "minioadmin")
    minio_secure: bool = os.getenv("MLOPS_MINIO_SECURE", "false").lower() == "true"
    minio_bucket: str = os.getenv("MLOPS_MINIO_BUCKET", "mlops-eval")

    mongo_host: str = os.getenv("MLOPS_MONGO_HOST", "127.0.0.1")
    mongo_port: int = int(os.getenv("MLOPS_MONGO_PORT", "27017"))
    mongo_user: str = os.getenv("MLOPS_MONGO_USER", "root")
    mongo_password: str = os.getenv("MLOPS_MONGO_PASSWORD", "metalm2024")
    mongo_database: str = os.getenv("MLOPS_MONGO_DATABASE", "mlops_eval_db")

    @property
    def database_url(self) -> str:
        return (
            f"postgresql+psycopg2://{self.pg_user}:{self.pg_password}"
            f"@{self.pg_host}:{self.pg_port}/{self.pg_database}"
        )

    @property
    def celery_broker_url(self) -> str:
        return (
            f"redis://:{self.redis_password}@{self.redis_host}:"
            f"{self.redis_port}/{self.redis_broker_db}"
        )

    @property
    def celery_result_backend(self) -> str:
        return (
            f"redis://:{self.redis_password}@{self.redis_host}:"
            f"{self.redis_port}/{self.redis_backend_db}"
        )

    @property
    def mongo_url(self) -> str:
        return (
            f"mongodb://{self.mongo_user}:{self.mongo_password}"
            f"@{self.mongo_host}:{self.mongo_port}/?authSource=admin"
        )

settings = Settings()
