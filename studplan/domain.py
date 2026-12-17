"""Правила записи задач и контракты хранения, общие для обоих вариантов запуска."""

import re
from datetime import date
from enum import StrEnum
from typing import Annotated, Protocol

from pydantic import BaseModel, ConfigDict, Field, field_validator


class Status(StrEnum):
    NEW = "Не начата"
    ACTIVE = "В процессе"
    DONE = "Выполнена"


class Priority(StrEnum):
    HIGH = "Высокий"
    MEDIUM = "Средний"
    LOW = "Низкий"


class Form(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")


class TaskForm(Form):
    title: str = Field(min_length=1, max_length=160)
    subject: str = Field(min_length=1, max_length=60)
    due: date
    priority: Priority
    description: str = Field(default="", max_length=4000)

    @field_validator("due", mode="before")
    @classmethod
    def calendar_date(cls, value):
        """Отсекаем метки времени. Существование даты затем проверяет Pydantic."""
        if type(value) is date or (
            isinstance(value, str) and re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value)
        ):
            return value
        raise ValueError("Некорректная дата")


Version = Annotated[int, Field(gt=0, le=2**63 - 1, strict=True)]


class Edit(TaskForm):
    version: Version


class StatusChange(Form):
    status: Status
    version: Version


class Task(Edit):
    id: int
    status: Status


class Conflict(Exception):
    """Запись изменилась с момента загрузки или список уже заполнен."""


class StorageError(Exception):
    """Хранилище не смогло завершить операцию."""


class TaskReader(Protocol):
    def tasks(self) -> list[Task]: ...


class TaskStore(TaskReader, Protocol):
    """Каждая команда возвращает управление после фиксации или вызывает исключение."""

    def create(self, form: TaskForm) -> Task: ...
    def edit(self, task_id: int, form: Edit) -> Task: ...
    def set_status(self, task_id: int, change: StatusChange) -> Task: ...
    def delete(self, task_id: int, version: int) -> None: ...
    def populate(self, examples: list[tuple[TaskForm, Status]]) -> None: ...
