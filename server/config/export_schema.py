"""Write the API schema to schema.graphql: `DJANGO_SETTINGS_MODULE=config.settings_test uv run python -m config.export_schema`."""

from pathlib import Path

import django

django.setup()

from config.schema import schema  # noqa: E402

Path(__file__).resolve().parent.parent.joinpath("schema.graphql").write_text(schema.as_str() + "\n")
