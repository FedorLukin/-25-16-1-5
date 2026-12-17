"""HTTP-интерфейс для окна Qt и браузера. Все маршруты используют одно хранилище."""

import csv
import os
from datetime import date
from io import StringIO
from pathlib import Path
from typing import Annotated

from fastapi import FastAPI, Query, Request, Response
from fastapi import Path as PathParam
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .domain import (
    Conflict,
    Edit,
    Priority,
    Status,
    StatusChange,
    StorageError,
    Task,
    TaskForm,
    TaskReader,
    TaskStore,
)
from .examples import sample_tasks
from .storage import SQLiteStore

STATIC = Path(__file__).parent / "static"
TaskId = Annotated[int, PathParam(gt=0, le=2**63 - 1)]


def task_csv(reader: TaskReader) -> str:
    """Разделитель для русской локали Excel. Текст задач не должен стать формулой."""
    output = StringIO()
    writer = csv.writer(output, delimiter=";")
    writer.writerow(["Задача", "Предмет", "Срок", "Приоритет", "Статус", "Описание"])
    for task in reader.tasks():
        values = [
            task.title,
            task.subject,
            task.due.isoformat(),
            task.priority,
            task.status,
            task.description,
        ]
        writer.writerow(["'" + s if s.startswith(("=", "+", "-", "@")) else s for s in values])
    return "\ufeff" + output.getvalue()


def create_app(store: TaskStore | None = None) -> FastAPI:
    if store is None:
        store = SQLiteStore(
            Path(os.getenv("STUDPLAN_DB", Path.home() / ".studplan" / "tasks.sqlite3"))
        )

    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    app.add_middleware(
        TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", "testserver"]
    )

    @app.middleware("http")
    async def local_requests(request: Request, call_next):
        # Сторонняя страница не может послать этот заголовок без разрешения CORS.
        if request.method not in {"GET", "HEAD"} and request.headers.get("X-StudPlan") != "1":
            return Response(status_code=403)
        response = await call_next(request)
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.exception_handler(Conflict)
    async def conflict(request, error):
        return JSONResponse(
            {"message": "Список изменился. Обновите страницу и повторите действие."}, 409
        )

    @app.exception_handler(StorageError)
    async def storage_error(request, error):
        action = "загрузить" if request.method == "GET" else "сохранить"
        return JSONResponse({"message": f"Не удалось {action} данные. Попробуйте ещё раз."}, 503)

    @app.exception_handler(RequestValidationError)
    async def input_errors(request, error):
        messages = {
            "title": "Укажите название (до 160 символов)",
            "subject": "Укажите предмет (до 60 символов)",
            "priority": "Выберите приоритет",
            "description": "Сократите описание до 4000 символов",
            "due": "Некорректная дата",
        }
        errors = {}
        for issue in error.errors():
            key = str(issue["loc"][-1])
            errors[key] = messages.get(key, "Проверьте значение")
            if key == "due" and not issue.get("input"):
                errors[key] = "Укажите срок"
        return JSONResponse({"message": "Проверьте введённые данные", "fields": errors}, 422)

    @app.get("/api/tasks")
    def tasks() -> list[Task]:
        return store.tasks()

    @app.get("/api/options")
    def options():
        return {
            "statuses": list(Status),
            "initial": Status.NEW,
            "completed": Status.DONE,
            "priorities": list(Priority),
        }

    @app.post("/api/tasks", status_code=201)
    def create(form: TaskForm) -> Task:
        return store.create(form)

    @app.put("/api/tasks/{task_id}")
    def edit(task_id: TaskId, form: Edit) -> Task:
        return store.edit(task_id, form)

    @app.patch("/api/tasks/{task_id}/status")
    def change_status(task_id: TaskId, change: StatusChange) -> Task:
        return store.set_status(task_id, change)

    @app.delete("/api/tasks/{task_id}", status_code=204)
    def delete(task_id: TaskId, version: Annotated[int, Query(gt=0, le=2**63 - 1)]):
        store.delete(task_id, version)

    @app.post("/api/examples", status_code=204)
    def examples(today: Annotated[date, Query(ge=date(1, 1, 5), le=date(9999, 12, 22))]):
        store.populate(sample_tasks(today))

    @app.get("/api/export")
    def export():
        return Response(
            task_csv(store),
            media_type="text/csv",
            headers={"Content-Disposition": 'attachment; filename="StudPlan.csv"'},
        )

    app.mount("/", StaticFiles(directory=STATIC, html=True))
    return app
