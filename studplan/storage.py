"""SQLite. У каждой операции своё соединение и своя граница транзакции."""

import sqlite3
from contextlib import closing, contextmanager
from pathlib import Path

from .domain import Conflict, Edit, Status, StatusChange, StorageError, Task, TaskForm


class SQLiteStore:
    def __init__(self, path: Path):
        self.path = path
        path.parent.mkdir(parents=True, exist_ok=True)
        with self._connection() as db:
            db.execute("""
                CREATE TABLE IF NOT EXISTS tasks (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    title TEXT NOT NULL, subject TEXT NOT NULL, due TEXT NOT NULL,
                    priority TEXT NOT NULL, description TEXT NOT NULL,
                    status TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1
                )
            """)

    @contextmanager
    def _connection(self):
        # Контекст sqlite3 фиксирует изменения либо откатывает их, в том числе
        # при ошибке commit. Внешний контекст закрывает соединение после этого.
        try:
            with closing(sqlite3.connect(self.path, timeout=3)) as db, db:
                db.row_factory = sqlite3.Row
                yield db
        except sqlite3.Error as error:
            raise StorageError from error

    def tasks(self) -> list[Task]:
        with self._connection() as db:
            return [Task(**row) for row in db.execute("SELECT * FROM tasks ORDER BY id")]

    @staticmethod
    def _insert(db, form: TaskForm, status: Status) -> Task:
        row = db.execute(
            """
            INSERT INTO tasks(title, subject, due, priority, description, status)
            VALUES (:title, :subject, :due, :priority, :description, :status)
            RETURNING *
        """,
            {**form.model_dump(mode="json"), "status": status},
        ).fetchone()
        return Task(**row)

    def create(self, form: TaskForm) -> Task:
        with self._connection() as db:
            return self._insert(db, form, Status.NEW)

    def populate(self, examples: list[tuple[TaskForm, Status]]) -> None:
        """Проверка пустоты и все вставки выполняются под одной блокировкой."""
        with self._connection() as db:
            db.execute("BEGIN IMMEDIATE")
            if db.execute("SELECT 1 FROM tasks LIMIT 1").fetchone():
                raise Conflict
            for form, status in examples:
                self._insert(db, form, status)

    def _update(self, sql: str, task_id: int, change: Edit | StatusChange) -> Task:
        with self._connection() as db:
            row = db.execute(sql, {"id": task_id, **change.model_dump(mode="json")}).fetchone()
            if row is None:
                raise Conflict
            return Task(**row)

    def edit(self, task_id: int, form: Edit) -> Task:
        return self._update(
            """
            UPDATE tasks SET title=:title, subject=:subject, due=:due,
                priority=:priority, description=:description, version=version+1
            WHERE id=:id AND version=:version RETURNING *
        """,
            task_id,
            form,
        )

    def set_status(self, task_id: int, change: StatusChange) -> Task:
        return self._update(
            """
            UPDATE tasks SET status=:status, version=version+1
            WHERE id=:id AND version=:version RETURNING *
        """,
            task_id,
            change,
        )

    def delete(self, task_id: int, version: int) -> None:
        with self._connection() as db:
            result = db.execute("DELETE FROM tasks WHERE id=? AND version=?", (task_id, version))
            if result.rowcount != 1:
                raise Conflict
