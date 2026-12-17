"""The schema is kept in schema.graphql so changes show up in review. To update it:
DJANGO_SETTINGS_MODULE=config.settings_test uv run python -m config.export_schema"""

from pathlib import Path

from config.schema import schema


def test_schema_file_is_current():
    path = Path(__file__).resolve().parent.parent / "schema.graphql"
    assert path.read_text().strip() == schema.as_str().strip(), "schema changed: re-export schema.graphql (see this file)"
