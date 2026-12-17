FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 STUDPLAN_DB=/data/studplan.sqlite3
COPY requirements.txt .
RUN --mount=type=secret,id=pip_ca \
    if [ -f /run/secrets/pip_ca ]; then export PIP_CERT=/run/secrets/pip_ca; fi; \
    pip install --no-cache-dir -r requirements.txt \
    && useradd --system --create-home planner \
    && mkdir /data && chown planner /data
COPY --chown=planner:planner studplan ./studplan
USER planner
EXPOSE 8000
VOLUME ["/data"]
HEALTHCHECK --interval=20s --timeout=4s --start-period=5s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/tasks', timeout=3).close()"
CMD ["python", "-m", "uvicorn", "studplan.api:create_app", "--factory", "--host", "0.0.0.0", "--port", "8000"]
