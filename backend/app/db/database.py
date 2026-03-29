from sqlalchemy import text
from sqlmodel import SQLModel, Session, create_engine
import psycopg2
from psycopg2 import sql
from app.settings import settings

engine = create_engine(settings.database_url, pool_pre_ping=True)
LEGACY_TABLES = ["tracesnapshot", "evalrun", "goldenqa", "targetconfig", "testsuite"]


def ensure_database_exists() -> None:
    connection = psycopg2.connect(
        host=settings.pg_host,
        port=settings.pg_port,
        user=settings.pg_user,
        password=settings.pg_password,
        dbname=settings.pg_admin_db,
    )
    connection.autocommit = True
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1 FROM pg_database WHERE datname = %s", (settings.pg_database,))
            exists = cursor.fetchone() is not None
            if not exists:
                cursor.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(settings.pg_database)))
    finally:
        connection.close()


def create_db_and_tables() -> None:
    with engine.begin() as conn:
        conn.execute(text("SELECT 1"))
        for table_name in LEGACY_TABLES:
            conn.execute(text(f'DROP TABLE IF EXISTS "{table_name}" CASCADE'))
    SQLModel.metadata.create_all(engine)


def get_session():
    with Session(engine) as session:
        yield session
