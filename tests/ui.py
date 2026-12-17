"""Сквозная проверка в Chromium. Собственные сервер, порт и временная БД."""

import os
import socket
import tempfile
import threading
import time
from datetime import date, timedelta
from pathlib import Path

import uvicorn
from playwright.sync_api import expect, sync_playwright

from studplan.api import create_app
from studplan.storage import SQLiteStore


def check(page):
    find = page.locator
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.wait_for_selector("[data-action=examples]")
    expect(find(".empty h2")).to_have_text("Задач пока нет")
    find("[data-action=create]").click()
    find("[name=title]").fill("Разобрать <графы>")
    find("footer .primary").click()
    expect(find("small.error:not(:empty)")).to_have_count(3)
    expect(find("[name=title]")).to_have_value("Разобрать <графы>")
    find("[name=subject]").fill("Алгебра")
    today = date.fromisoformat(page.evaluate("async () => (await import('/model.js')).localDay()"))
    find("[name=due]").fill((today - timedelta(days=1)).isoformat())
    find("[name=priority]").select_option(label="Высокий")
    find("footer .primary").click()
    expect(find(".late .task-title")).to_have_text("Разобрать <графы>")
    page.reload()
    expect(find(".late .task-title")).to_have_text("Разобрать <графы>")
    find(".task-title").click()
    find("[name=title]").fill("Отменённое изменение")
    find("footer .outline").click()
    expect(find(".task-title")).to_have_text("Разобрать <графы>")
    find(".task-title").click()
    find("[name=title]").fill("Теория графов")
    find("footer .primary").click()
    expect(find(".task-title")).to_have_text("Теория графов")
    find(".status").click()
    find("[data-status='1']").click()
    expect(find(".status")).to_have_text("В процессе")
    find(".tick").click()
    expect(find("article.done")).to_have_count(1)
    find("[data-page=deadlines]").click()
    expect(find(".empty h2")).to_contain_text("Нет просроченных")
    find("nav [data-page=tasks]").click()
    for confirm in [False, True]:
        find(".more").click()
        find("[data-action=delete]").click()
        expect(find("#delete-title")).to_contain_text("Теория графов")
        find("footer .primary" if confirm else "footer .outline").click()
    expect(find("article")).to_have_count(0)
    find("[data-action=examples]").click()
    expect(find("article")).to_have_count(12)
    find("#query").fill("ЛаБоРаТор")
    find("[data-action=filters]").click()
    find("[name=priority]").select_option(label="Высокий")
    find("footer .primary").click()
    expect(find(".empty h2")).to_have_text("Задач не найдено")
    find(".chips [data-action=clear-filters]").click()
    expect(find("#query")).to_have_value("ЛаБоРаТор")
    expect(find("article")).to_have_count(1)
    find("[data-action=clear-search]").click()
    find("[data-sort=priority]").click()
    expect(find(".priority").first).to_have_text("Высокий")
    find("[data-page=deadlines]").click()
    expect(find("article.late")).to_have_count(1)
    expect(find("article.soon")).to_have_count(6)
    find("[data-page=calendar]").click()
    find(".day.current").click()
    expect(find(".day-tasks button")).to_have_count(2)
    find("#modal [data-action=create]").click()
    expect(find("[name=due]")).to_have_value(today.isoformat())
    page.keyboard.press("Escape")
    find("[data-page=stats]").click()
    expect(find(".donut strong")).to_have_text("12")
    find("#theme").click()
    page.reload()
    expect(find("html")).to_have_attribute("data-theme", "dark")
    find("#profile").click()
    find("input[name=name]").fill("Студент")
    find("[name=minutes]").fill("5")
    find("footer .primary").click()
    expect(find("#time")).to_have_text("05:00")
    find("#start").click()
    expect(find("#start")).to_have_attribute("title", "Пауза")
    find("[data-action=reset]").click()
    for width in (1440, 1150, 810, 390):
        page.set_viewport_size({"width": width, "height": 800})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
    find(".mobile").click()
    find("nav [data-page=calendar]").click()
    expect(find(".day.current")).to_be_visible()
    groups = page.evaluate("""async () => {
        const {deadline, shift} = await import('/model.js');
        return [-1,0,7,8].map(n => deadline({due: shift('2024-02-25', n)}, '2024-02-25', 'done'));
    }""")
    assert groups == ["late", "soon", "soon", "later"]
    assert not errors, errors


def main():
    with tempfile.TemporaryDirectory() as tmp, socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
        api = create_app(SQLiteStore(Path(tmp) / "test.sqlite3"))
        server = uvicorn.Server(uvicorn.Config(api, log_level="warning"))
        thread = threading.Thread(target=server.run, kwargs={"sockets": [listener]}, daemon=True)
        thread.start()
        try:
            while not server.started and thread.is_alive():
                time.sleep(0.01)
            with sync_playwright() as driver:
                browser = driver.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
                page = browser.new_page(viewport={"width": 1360, "height": 860})
                page.set_default_timeout(5000)
                page.goto(f"http://127.0.0.1:{port}/")
                check(page)
                browser.close()
                print("Сценарии интерфейса пройдены")
        finally:
            server.should_exit = True
            thread.join(timeout=5)


if __name__ == "__main__":
    main()
