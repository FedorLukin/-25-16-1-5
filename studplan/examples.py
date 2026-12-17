"""Учебный набор для демонстрации. Даты считаются от дня запуска примера."""

from datetime import date, timedelta

from .domain import Priority, Status, TaskForm


def sample_tasks(today: date) -> list[tuple[TaskForm, Status]]:
    data = [
        ("Решить задачи по интегралам", "Математика", -2, Priority.HIGH, Status.ACTIVE),
        ("Подготовить UML-диаграммы", "Программирование", 0, Priority.HIGH, Status.ACTIVE),
        ("Сдать лабораторную № 4", "Физика", 0, Priority.MEDIUM, Status.NEW),
        ("Выучить слова из Unit 6", "Английский", 1, Priority.LOW, Status.NEW),
        ("Написать эссе о реформах", "История", 2, Priority.MEDIUM, Status.ACTIVE),
        ("Реализовать класс Task", "Программирование", 3, Priority.HIGH, Status.NEW),
        ("Повторить ряды Фурье", "Математика", 5, Priority.LOW, Status.NEW),
        ("Подготовить доклад об оптике", "Физика", 9, Priority.MEDIUM, Status.NEW),
        ("Составить глоссарий", "Английский", -4, Priority.LOW, Status.DONE),
        ("Оформить конспект лекции", "История", -3, Priority.MEDIUM, Status.DONE),
        ("Пройти тест по механике", "Физика", -1, Priority.HIGH, Status.DONE),
        ("Сдать практическую работу", "Программирование", 1, Priority.MEDIUM, Status.DONE),
    ]
    return [
        (
            TaskForm(
                title=title, subject=subject, due=today + timedelta(days=offset), priority=priority
            ),
            status,
        )
        for title, subject, offset, priority, status in data
    ]
