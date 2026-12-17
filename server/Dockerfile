# The server image. Cloud Run runs it as the service; the same image runs `migrate` as a Cloud Run job.
FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PROJECT_ENVIRONMENT=/venv
COPY --from=ghcr.io/astral-sh/uv:0.11 /uv /usr/local/bin/uv

WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

COPY . .
RUN DJANGO_DEV=1 /venv/bin/python manage.py collectstatic --noinput

ENV PATH="/venv/bin:$PATH" PORT=8080
RUN useradd --system app && chown -R app /app
USER app
CMD exec gunicorn config.wsgi:application --bind :$PORT --workers 2 --threads 4 --timeout 30
