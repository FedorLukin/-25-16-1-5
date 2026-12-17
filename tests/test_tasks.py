"""Проверки HTTP-контракта на временной SQLite, включая сбои внутри транзакции."""

import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from fastapi.testclient import TestClient

from studplan.api import create_app, task_csv
from studplan.domain import Conflict, Status, StatusChange, TaskForm
from studplan.storage import SQLiteStore

FORM = {"subject": "Алгебра", "title": "Интегралы", "due": "2028-02-29", "priority": "Средний"}


class TaskTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "db.sqlite3"
        self.store = SQLiteStore(self.path)
        self.client = TestClient(create_app(self.store), headers={"X-StudPlan": "1"})
        self.addCleanup(self.client.close)

    def create(self):
        result = self.client.post("/api/tasks", json=FORM)
        self.assertEqual(result.status_code, 201)
        return result.json()

    def test_create_and_restart(self):
        self.assertEqual(self.client.get("/api/tasks").json(), [])
        task = self.create()
        self.assertEqual(task["status"], "Не начата")
        self.assertEqual(task["description"], "")
        with TestClient(create_app(SQLiteStore(self.path))) as reopened:
            self.assertEqual(reopened.get("/api/tasks").json(), [task])

    def test_shared_validation(self):
        task = self.create()
        invalid = {"title": "   ", "subject": "", "priority": "???", "due": "2025-02-29"}
        for response in (
            self.client.post("/api/tasks", json=invalid),
            self.client.put("/api/tasks/1", json={**invalid, "version": 1}),
        ):
            self.assertEqual(response.status_code, 422)
            self.assertEqual(set(response.json()["fields"]), set(invalid))
        for due in ("", "01.03.2026", "2024-02-31", 0, "2024-01-01T00:00:00"):
            response = self.client.post("/api/tasks", json={**FORM, "due": due})
            self.assertEqual(response.status_code, 422)
        self.assertEqual(self.client.get("/api/tasks").json(), [task])

    def test_edit_status_delete_and_stale_version(self):
        task = self.create()
        url = f"/api/tasks/{task['id']}"
        status = self.client.patch(
            url + "/status", json={"version": 1, "status": "В процессе"}
        ).json()
        self.assertEqual(status["version"], 2)
        edit = {**FORM, "version": 2, "title": "Теория", "description": "Конспект"}
        new = self.client.put(url, json=edit).json()
        self.assertEqual(new["status"], "В процессе")
        self.assertEqual(new["id"], task["id"])
        self.assertEqual(new["title"], "Теория")
        self.assertEqual(self.client.put(url, json=edit).status_code, 409)
        self.assertEqual(self.client.delete(url + "?version=1").status_code, 409)
        self.assertEqual(self.client.get("/api/tasks").json(), [new])
        self.assertEqual(self.client.delete(url + "?version=3").status_code, 204)
        self.assertEqual(SQLiteStore(self.path).tasks(), [])

    def test_concurrent_updates(self):
        task = self.create()

        def apply(status):
            try:
                self.store.set_status(task["id"], StatusChange(status=status, version=1))
                return "saved"
            except Conflict:
                return "conflict"

        with ThreadPoolExecutor(2) as pool:
            outcomes = list(pool.map(apply, [Status.ACTIVE, Status.DONE]))
        self.assertCountEqual(outcomes, ["saved", "conflict"])

    def test_failed_statement(self):
        task = self.create()
        with sqlite3.connect(self.path) as db:
            db.execute("""
                CREATE TRIGGER fail AFTER UPDATE ON tasks
                BEGIN SELECT RAISE(FAIL, 'test failure'); END
            """)
        result = self.client.patch(
            "/api/tasks/1/status", json={"version": 1, "status": "Выполнена"}
        )
        self.assertEqual(result.status_code, 503)
        self.assertEqual(self.client.get("/api/tasks").json(), [task])

    def test_failed_commit(self):
        # SQLite-авторизатор отклоняет только COMMIT, сам INSERT проходит.
        from unittest.mock import patch

        connect = sqlite3.connect
        attempts = []

        def guarded(*args, **kwargs):
            def authorize(action, arg, *unused):
                if action == sqlite3.SQLITE_TRANSACTION:
                    attempts.append(arg)
                    if arg == "COMMIT":
                        return sqlite3.SQLITE_DENY
                return sqlite3.SQLITE_OK

            db = connect(*args, **kwargs)
            db.set_authorizer(authorize)
            return db

        with patch("studplan.storage.sqlite3.connect", guarded):
            result = self.client.post("/api/tasks", json=FORM)
        self.assertEqual(result.status_code, 503)
        self.assertEqual(attempts, ["BEGIN", "COMMIT", "ROLLBACK"])
        self.assertEqual(self.store.tasks(), [])

    def test_examples_are_atomic(self):
        url = "/api/examples?today=2026-03-20"
        with sqlite3.connect(self.path) as db:
            db.execute("""
                CREATE TRIGGER fail AFTER INSERT ON tasks WHEN NEW.id=3
                BEGIN SELECT RAISE(FAIL, 'test failure'); END
            """)
        self.assertEqual(self.client.post(url).status_code, 503)
        self.assertEqual(self.store.tasks(), [])
        with sqlite3.connect(self.path) as db:
            db.execute("DROP TRIGGER fail")
        self.assertEqual(self.client.post(url).status_code, 204)
        self.assertEqual(self.client.post(url).status_code, 409)
        self.assertEqual(len(self.store.tasks()), 12)

    def test_export_only_requires_read_access(self):
        class SampleReader:
            def tasks(self):
                from studplan.domain import Task

                form = TaskForm(**{**FORM, "title": "=2+3"})
                return [Task(**form.model_dump(), status=Status.NEW, id=1, version=1)]

        self.assertIn("'=2+3;Алгебра;2028-02-29", task_csv(SampleReader()))
        self.create()
        self.assertIn("Интегралы;Алгебра", self.client.get("/api/export").text)

    def test_cross_origin_write_rejected(self):
        with TestClient(create_app(self.store)) as client:
            self.assertEqual(client.post("/api/tasks", json=FORM).status_code, 403)
            self.assertEqual(
                client.get("/api/tasks", headers={"Host": "example.org"}).status_code, 400
            )
