from django.conf import settings
from django.contrib import admin
from django.http import HttpResponse
from django.urls import path
from django.views.decorators.csrf import csrf_exempt

from config.schema import GameGraphQLView, schema

urlpatterns = [
    path("admin/", admin.site.urls),
    # Bearer tokens, not cookies, so CSRF does not apply to the API.
    path(
        "graphql",
        csrf_exempt(
            GameGraphQLView.as_view(schema=schema, graphql_ide="graphiql" if settings.DEBUG else None, allow_queries_via_get=False)
        ),
    ),
    path("health", lambda r: HttpResponse("ok")),  # not /healthz: Cloud Run keeps paths ending in z
]
