"""Настольный запуск. Сервер работает только на loopback и живёт до закрытия окна."""

import socket
import sys
import threading
import time
from pathlib import Path

import uvicorn
from PyQt6.QtCore import QUrl
from PyQt6.QtGui import QIcon
from PyQt6.QtWebEngineWidgets import QWebEngineView
from PyQt6.QtWidgets import QApplication, QFileDialog, QMessageBox

from .api import STATIC, create_app
from .domain import StorageError


def save_download(download):
    path, _ = QFileDialog.getSaveFileName(
        None, "Экспорт задач", download.downloadFileName(), "CSV (*.csv)"
    )
    if path:
        download.setDownloadDirectory(str(Path(path).parent))
        download.setDownloadFileName(Path(path).name)
        download.accept()


def main() -> int:
    app = QApplication(sys.argv)
    app.setApplicationName("StudPlan")
    app.setWindowIcon(QIcon(str(STATIC / "logo.svg")))
    host, port = "127.0.0.1", 8765
    with socket.socket() as listener:
        try:
            listener.bind((host, port))
            api = create_app()
        except (OSError, StorageError) as error:
            QMessageBox.critical(
                None, "StudPlan", f"Ошибка запуска. Проверьте порт {port} и доступ к базе.\n{error}"
            )
            return 1
        server = uvicorn.Server(uvicorn.Config(api, log_level="warning"))
        thread = threading.Thread(target=server.run, kwargs={"sockets": [listener]}, daemon=True)
        thread.start()
        try:
            while thread.is_alive() and not server.started:
                time.sleep(0.01)
            if not server.started:
                QMessageBox.critical(None, "StudPlan", "Не удалось запустить локальный сервер.")
                return 1
            view = QWebEngineView()
            view.setWindowTitle("StudPlan")
            view.resize(1360, 860)
            view.setMinimumSize(720, 520)
            view.page().profile().downloadRequested.connect(save_download)
            view.load(QUrl(f"http://{host}:{port}/"))
            view.show()
            return app.exec()
        finally:
            server.should_exit = True
            thread.join(timeout=5)


if __name__ == "__main__":
    sys.exit(main())
