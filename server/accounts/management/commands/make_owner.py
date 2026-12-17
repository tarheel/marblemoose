"""Make (or update) the owner's admin login, and invite that email to sign in to the game.

DJANGO_SUPERUSER_PASSWORD=... python manage.py make_owner you@example.com
"""

import os

from django.core.management.base import BaseCommand, CommandError

from accounts.models import Invite, User


class Command(BaseCommand):
    help = "Create or update the owner's admin login and invite the email."

    def add_arguments(self, parser):
        parser.add_argument("email")

    def handle(self, email, **opts):
        password = os.environ.get("DJANGO_SUPERUSER_PASSWORD", "")
        if len(password) < 10:
            raise CommandError("Set DJANGO_SUPERUSER_PASSWORD to at least 10 characters.")
        email = email.strip().lower()
        user = User.objects.filter(email=email).first() or User.objects.create_user(email)
        user.is_staff = user.is_superuser = user.is_active = True
        user.set_password(password)
        user.save()
        Invite.objects.get_or_create(email=email)
        self.stdout.write(f"{email} can now sign in to /admin, and is invited to the game.")
