"""The game's API: one GraphQL endpoint. See docs/handoffs/SERVER-DESIGN.md, section 6.

Expected failures come back as an `error` code in the payload, never as free text.
"Device" below means a request carrying a valid device token (Authorization: Bearer ...).
"""

import enum
import uuid
from datetime import datetime

import strawberry
from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone
from graphql.validation import NoSchemaIntrospectionCustomRule
from strawberry.django.views import GraphQLView
from strawberry.extensions import AddValidationRules, MaxTokensLimiter, QueryDepthLimiter
from strawberry.scalars import JSON
from strawberry.types import Info

from accounts import google
from accounts.models import Device, Invite, User
from accounts.ratelimit import allow, client_ip
from gallery import words as W
from gallery.models import (
    MAX_BUILDS,
    MAX_PROFILES,
    MAX_PUBLISHED,
    REPORTS_TO_HIDE,
    Build,
    PlusOne,
    Profile,
    Report,
    bump,
)
from gallery.progress import clean as clean_progress
from gallery.progress import merge as merge_progress
from gallery.validate import check_build_data

HOUR, DAY, MINUTE = 3600, 86400, 60


# ---------- context ----------


class Ctx:
    def __init__(self, request):
        self.request = request
        self._device = False

    @property
    def device(self) -> Device | None:
        if self._device is False:
            auth = self.request.headers.get("Authorization", "")
            token = auth[7:].strip() if auth.startswith("Bearer ") else ""
            self._device = Device.from_token(token)
        return self._device

    @property
    def ip(self) -> str:
        return client_ip(self.request)

    def my_profile(self, profile_id) -> Profile | None:
        if not self.device or profile_id is None:
            return None
        return Profile.objects.filter(pk=_int(profile_id), parent_id=self.device.user_id).first()


def _int(v):
    try:
        return int(v)
    except (TypeError, ValueError):
        return -1


def _uuid(v):
    try:
        return uuid.UUID(str(v))
    except (TypeError, ValueError):
        return None


class GameGraphQLView(GraphQLView):
    def get_context(self, request, response):
        return Ctx(request)


# ---------- types ----------


@strawberry.enum
class ErrorCode(enum.Enum):
    NOT_SIGNED_IN = "NOT_SIGNED_IN"
    SIGN_IN_FAILED = "SIGN_IN_FAILED"
    NOT_INVITED = "NOT_INVITED"
    NAME_TAKEN = "NAME_TAKEN"
    SHARING_OFF = "SHARING_OFF"
    LIMIT = "LIMIT"
    RATE_LIMITED = "RATE_LIMITED"
    NOT_FOUND = "NOT_FOUND"
    INVALID = "INVALID"


@strawberry.enum
class GallerySort(enum.Enum):
    NEWEST = "NEWEST"
    TOP = "TOP"
    RANDOM = "RANDOM"


@strawberry.enum
class ReportReason(enum.Enum):
    RUDE = "RUDE"
    BROKEN = "BROKEN"
    OTHER = "OTHER"


@strawberry.type
class WordLists:
    version: int
    username_adjectives: list[str]
    username_animals: list[str]
    build_name1: list[str]
    build_name2: list[str]
    build_name3: list[str]


@strawberry.type
class BuildType:
    id: strawberry.ID
    client_id: strawberry.ID
    data: JSON
    format: int
    game_version: str
    piece_count: int
    name: str | None
    published: bool
    published_at: datetime | None
    plus_count: int
    play_count: int
    fits: int | None
    checked_version: str | None
    created_at: datetime
    author: str
    profile_id: strawberry.ID | None = None  # only for the family's own builds
    plused_by_me: bool | None = None

    @staticmethod
    def of(b: Build, ctx: Ctx, viewer: Profile | None = None, plused: set | None = None) -> "BuildType":
        mine = ctx.device is not None and b.profile.parent_id == ctx.device.user_id
        return BuildType(
            id=strawberry.ID(str(b.id)),
            client_id=strawberry.ID(str(b.client_id)),
            data=b.data,
            format=b.format,
            game_version=b.game_version,
            piece_count=b.piece_count,
            name=b.name if (b.published or mine) else None,
            published=b.published,
            published_at=b.published_at,
            plus_count=b.plus_count,
            play_count=b.play_count,
            fits=b.fits,
            checked_version=b.checked_version,
            created_at=b.created_at,
            author=b.profile.username,
            profile_id=strawberry.ID(str(b.profile_id)) if mine else None,
            plused_by_me=(b.id in plused) if plused is not None else None,
        )


@strawberry.type
class BuildPage:
    items: list[BuildType]
    next: str | None


@strawberry.type
class ProfileType:
    id: strawberry.ID
    username: str
    can_publish: bool
    created_at: datetime

    @strawberry.field
    def published_builds(self, info: Info) -> list[BuildType]:
        qs = Build.objects.select_related("profile").filter(profile_id=int(self.id), published=True)
        return [BuildType.of(b, info.context) for b in qs]

    @staticmethod
    def of(p: Profile) -> "ProfileType":
        return ProfileType(id=strawberry.ID(str(p.id)), username=p.username, can_publish=p.can_publish, created_at=p.created_at)


@strawberry.type
class DeviceType:
    id: strawberry.ID
    kind: str
    created_at: datetime
    last_used_at: datetime
    this_device: bool


@strawberry.type
class Me:
    email: str
    profiles: list[ProfileType]
    devices: list[DeviceType]

    @staticmethod
    def of(ctx: Ctx, device: Device) -> "Me":
        user = device.user
        return Me(
            email=user.email,
            profiles=[ProfileType.of(p) for p in user.profiles.all()],
            devices=[
                DeviceType(
                    id=strawberry.ID(str(d.id)),
                    kind=d.get_kind_display(),
                    created_at=d.created_at,
                    last_used_at=d.last_used_at,
                    this_device=d.pk == device.pk,
                )
                for d in user.devices.filter(revoked_at__isnull=True).order_by("-last_used_at")
            ],
        )


@strawberry.type
class Result:
    error: ErrorCode | None = None


@strawberry.type
class SignInResult:
    error: ErrorCode | None = None
    token: str | None = None
    me: Me | None = None


@strawberry.type
class ProfileResult:
    error: ErrorCode | None = None
    profile: ProfileType | None = None


@strawberry.type
class ProgressResult:
    error: ErrorCode | None = None
    progress: JSON | None = None


@strawberry.type
class BuildResult:
    error: ErrorCode | None = None
    build: BuildType | None = None


@strawberry.input
class FitInput:
    build_id: strawberry.ID
    fits: int
    checked_version: str


def _err(cls, code: ErrorCode):
    return cls(error=code)


# ---------- queries ----------


def _visible(qs):
    """Builds strangers may see: published, not hidden, parent not deactivated."""
    return qs.filter(published=True, hidden=False, profile__parent__is_active=True)


def _plused(profile: Profile | None, builds) -> set | None:
    if not profile:
        return None
    return set(PlusOne.objects.filter(profile=profile, build__in=[b.id for b in builds]).values_list("build_id", flat=True))


def _page(qs, first: int, after: str | None):
    start = max(0, _int(after or 0))
    rows = list(qs[start : start + first + 1])
    nxt = str(start + first) if len(rows) > first else None
    return rows[:first], nxt


def _free_usernames(count: int) -> list[str]:
    out: list[str] = []
    for _ in range(count * 10):
        name = W.random_username()
        if name not in out and not Profile.objects.filter(username=name).exists():
            out.append(name)
        if len(out) >= count:
            break
    return out


def _free_build_names(count: int) -> list[list[str]]:
    out: list[list[str]] = []
    for _ in range(count * 10):
        parts = W.random_build_name()
        if parts not in out and not Build.objects.filter(name=W.join(parts)).exists():
            out.append(parts)
        if len(out) >= count:
            break
    return out


@strawberry.type
class Query:
    @strawberry.field
    def word_lists(self) -> WordLists:
        return WordLists(
            version=W.words()["version"],
            username_adjectives=W.offered("usernameAdjectives"),
            username_animals=W.offered("usernameAnimals"),
            build_name1=W.offered("buildName1"),
            build_name2=W.offered("buildName2"),
            build_name3=W.offered("buildName3"),
        )

    @strawberry.field
    def me(self, info: Info) -> Me | None:
        d = info.context.device
        return Me.of(info.context, d) if d else None

    @strawberry.field
    def username_suggestions(self, info: Info, count: int = 6) -> list[str]:
        if not info.context.device:
            return []
        return _free_usernames(min(max(count, 1), 12))

    @strawberry.field
    def build_name_suggestions(self, info: Info, count: int = 3) -> list[list[str]]:
        if not info.context.device:
            return []
        return _free_build_names(min(max(count, 1), 12))

    @strawberry.field
    def my_builds(self, info: Info, profile_id: strawberry.ID, first: int = 50, after: str | None = None) -> BuildPage:
        p = info.context.my_profile(profile_id)
        if not p:
            return BuildPage(items=[], next=None)
        rows, nxt = _page(Build.objects.select_related("profile").filter(profile=p), min(max(first, 1), 100), after)
        return BuildPage(items=[BuildType.of(b, info.context) for b in rows], next=nxt)

    @strawberry.field
    def build(self, info: Info, id: strawberry.ID, viewer_profile_id: strawberry.ID | None = None) -> BuildType | None:
        u = _uuid(id)
        if not u:
            return None
        b = Build.objects.select_related("profile", "profile__parent").filter(pk=u).first()
        if not b:
            return None
        ctx = info.context
        mine = ctx.device is not None and b.profile.parent_id == ctx.device.user_id
        if not mine and not _visible(Build.objects.filter(pk=b.pk)).exists():
            return None
        viewer = ctx.my_profile(viewer_profile_id)
        return BuildType.of(b, ctx, viewer, _plused(viewer, [b]))

    @strawberry.field
    def build_by_name(self, info: Info, words: list[str]) -> BuildType | None:
        if len(words) != 3:
            return None
        b = _visible(Build.objects.select_related("profile")).filter(name=W.join([w.strip().capitalize() for w in words])).first()
        return BuildType.of(b, info.context) if b else None

    @strawberry.field
    def gallery(
        self,
        info: Info,
        sort: GallerySort = GallerySort.NEWEST,
        first: int = 12,
        after: str | None = None,
        viewer_profile_id: strawberry.ID | None = None,
    ) -> BuildPage:
        ctx = info.context
        if not allow("gallery", ctx.ip, 120, MINUTE):
            return BuildPage(items=[], next=None)
        first = min(max(first, 1), 24)
        qs = _visible(Build.objects.select_related("profile"))
        if sort == GallerySort.TOP:
            qs = qs.order_by("-plus_count", "-published_at")
        elif sort == GallerySort.RANDOM:
            qs = qs.order_by("?")
            after = None
        else:
            qs = qs.order_by("-published_at")
        rows, nxt = _page(qs, first, after)
        if sort == GallerySort.RANDOM:
            nxt = None
        viewer = ctx.my_profile(viewer_profile_id)
        plused = _plused(viewer, rows)
        return BuildPage(items=[BuildType.of(b, ctx, viewer, plused) for b in rows], next=nxt)


# ---------- mutations ----------


@strawberry.type
class Mutation:
    @strawberry.mutation
    def sign_in_with_google(self, info: Info, id_token: str, touch: bool = False) -> SignInResult:
        ctx = info.context
        if not allow("signin", ctx.ip, 10, HOUR):
            return _err(SignInResult, ErrorCode.RATE_LIMITED)
        try:
            claims = google.verify(id_token)
        except google.GoogleError:
            return _err(SignInResult, ErrorCode.SIGN_IN_FAILED)
        email, sub = claims["email"].lower(), claims["sub"]
        user = User.objects.filter(google_sub=sub).first() or User.objects.filter(email=email).first()
        if not user:
            if settings.SIGNIN_INVITE_ONLY and not Invite.objects.filter(email=email).exists():
                return _err(SignInResult, ErrorCode.NOT_INVITED)
            user = User.objects.create_user(email)
        if not user.is_active:
            return _err(SignInResult, ErrorCode.SIGN_IN_FAILED)
        user.google_sub, user.email, user.last_login = sub, email, timezone.now()
        user.save(update_fields=["google_sub", "email", "last_login"])
        ua = ctx.request.headers.get("User-Agent", "")
        device, token = Device.issue(user, ua)
        if touch and device.kind == Device.Kind.MAC:  # iPadOS Safari says it is a Mac
            device.kind = Device.Kind.IPAD
            device.save(update_fields=["kind"])
        return SignInResult(token=token, me=Me.of(ctx, device))

    @strawberry.mutation
    def sign_out_device(self, info: Info) -> Result:
        d = info.context.device
        if not d:
            return _err(Result, ErrorCode.NOT_SIGNED_IN)
        d.revoke()
        return Result()

    @strawberry.mutation
    def revoke_device(self, info: Info, device_id: strawberry.ID) -> Result:
        d = info.context.device
        if not d:
            return _err(Result, ErrorCode.NOT_SIGNED_IN)
        other = Device.objects.filter(pk=_int(device_id), user_id=d.user_id, revoked_at__isnull=True).first()
        if not other:
            return _err(Result, ErrorCode.NOT_FOUND)
        other.revoke()
        return Result()

    @strawberry.mutation
    def create_profile(self, info: Info, username: str, can_publish: bool = True) -> ProfileResult:
        d = info.context.device
        if not d:
            return _err(ProfileResult, ErrorCode.NOT_SIGNED_IN)
        if not W.valid_username(username):
            return _err(ProfileResult, ErrorCode.INVALID)
        if d.user.profiles.count() >= MAX_PROFILES:
            return _err(ProfileResult, ErrorCode.LIMIT)
        try:
            with transaction.atomic():
                p = Profile.objects.create(parent=d.user, username=username, can_publish=can_publish)
        except IntegrityError:
            return _err(ProfileResult, ErrorCode.NAME_TAKEN)
        return ProfileResult(profile=ProfileType.of(p))

    @strawberry.mutation
    def update_profile(self, info: Info, profile_id: strawberry.ID, can_publish: bool) -> ProfileResult:
        p = info.context.my_profile(profile_id)
        if not p:
            return _err(ProfileResult, ErrorCode.NOT_FOUND if info.context.device else ErrorCode.NOT_SIGNED_IN)
        p.can_publish = can_publish
        p.save(update_fields=["can_publish"])
        return ProfileResult(profile=ProfileType.of(p))

    @strawberry.mutation
    def save_progress(self, info: Info, profile_id: strawberry.ID, progress: JSON) -> ProgressResult:
        """Merges a device's game progress into the player's and returns the merge (gallery/progress.py)."""
        ctx = info.context
        mine = ctx.my_profile(profile_id)
        if not mine:
            return _err(ProgressResult, ErrorCode.NOT_FOUND if ctx.device else ErrorCode.NOT_SIGNED_IN)
        new = clean_progress(progress)
        if new is None:
            return _err(ProgressResult, ErrorCode.INVALID)
        if not allow("progress", str(mine.pk), 120, HOUR):
            return _err(ProgressResult, ErrorCode.RATE_LIMITED)
        with transaction.atomic():
            p = Profile.objects.select_for_update().get(pk=mine.pk)
            p.progress = merge_progress(p.progress, new)
            p.save(update_fields=["progress"])
        return ProgressResult(progress=p.progress)

    @strawberry.mutation
    def delete_profile(self, info: Info, profile_id: strawberry.ID) -> Result:
        p = info.context.my_profile(profile_id)
        if not p:
            return _err(Result, ErrorCode.NOT_FOUND if info.context.device else ErrorCode.NOT_SIGNED_IN)
        _delete_profiles(Profile.objects.filter(pk=p.pk))
        return Result()

    @strawberry.mutation
    def delete_account(self, info: Info, id_token: str) -> Result:
        d = info.context.device
        if not d:
            return _err(Result, ErrorCode.NOT_SIGNED_IN)
        try:
            claims = google.verify(id_token)
        except google.GoogleError:
            return _err(Result, ErrorCode.SIGN_IN_FAILED)
        if claims["sub"] != d.user.google_sub:
            return _err(Result, ErrorCode.SIGN_IN_FAILED)
        with transaction.atomic():
            _delete_profiles(d.user.profiles.all())
            d.user.delete()
        return Result()

    @strawberry.mutation
    def save_build(
        self,
        info: Info,
        profile_id: strawberry.ID,
        client_id: strawberry.ID,
        data: JSON,
        format: int,
        game_version: str,
    ) -> BuildResult:
        ctx = info.context
        p = ctx.my_profile(profile_id)
        if not p:
            return _err(BuildResult, ErrorCode.NOT_FOUND if ctx.device else ErrorCode.NOT_SIGNED_IN)
        cid = _uuid(client_id)
        if not cid or not check_build_data(data) or not (1 <= format <= 1000) or not (0 < len(game_version) <= 40):
            return _err(BuildResult, ErrorCode.INVALID)
        existing = Build.objects.select_related("profile").filter(profile=p, client_id=cid).first()
        if existing:  # saving the same build twice (a retry) returns the first copy
            return BuildResult(build=BuildType.of(existing, ctx))
        if not allow("save", str(p.pk), 60, HOUR):
            return _err(BuildResult, ErrorCode.RATE_LIMITED)
        if p.builds.count() >= MAX_BUILDS:
            return _err(BuildResult, ErrorCode.LIMIT)
        try:
            with transaction.atomic():
                b = Build.objects.create(
                    profile=p, client_id=cid, data=data, format=format, game_version=game_version, piece_count=len(data["ids"])
                )
        except IntegrityError:
            b = Build.objects.get(profile=p, client_id=cid)
        return BuildResult(build=BuildType.of(b, ctx))

    @strawberry.mutation
    def delete_build(self, info: Info, build_id: strawberry.ID) -> Result:
        b = _my_build(info.context, build_id)
        if not b:
            return _err(Result, ErrorCode.NOT_FOUND if info.context.device else ErrorCode.NOT_SIGNED_IN)
        b.delete()
        return Result()

    @strawberry.mutation
    def publish_build(self, info: Info, build_id: strawberry.ID, name: list[str]) -> BuildResult:
        ctx = info.context
        b = _my_build(ctx, build_id)
        if not b:
            return _err(BuildResult, ErrorCode.NOT_FOUND if ctx.device else ErrorCode.NOT_SIGNED_IN)
        if not b.profile.can_publish:
            return _err(BuildResult, ErrorCode.SHARING_OFF)
        if b.published:
            return BuildResult(build=BuildType.of(b, ctx))
        # A build keeps its name once it has one (reserved through unpublish).
        full = b.name
        if not full:
            if not W.valid_build_name(name):
                return _err(BuildResult, ErrorCode.INVALID)
            full = W.join(name)
        if Build.objects.filter(profile=b.profile, published=True).count() >= MAX_PUBLISHED:
            return _err(BuildResult, ErrorCode.LIMIT)
        if not allow("publish", str(b.profile_id), 10, DAY):
            return _err(BuildResult, ErrorCode.RATE_LIMITED)
        try:
            with transaction.atomic():
                b.name, b.published, b.published_at = full, True, timezone.now()
                b.save(update_fields=["name", "published", "published_at", "updated_at"])
        except IntegrityError:
            return _err(BuildResult, ErrorCode.NAME_TAKEN)
        return BuildResult(build=BuildType.of(b, ctx))

    @strawberry.mutation
    def unpublish_build(self, info: Info, build_id: strawberry.ID) -> BuildResult:
        ctx = info.context
        b = _my_build(ctx, build_id)
        if not b:
            return _err(BuildResult, ErrorCode.NOT_FOUND if ctx.device else ErrorCode.NOT_SIGNED_IN)
        b.published = False
        b.save(update_fields=["published", "updated_at"])
        return BuildResult(build=BuildType.of(b, ctx))

    @strawberry.mutation
    def plus_one(self, info: Info, build_id: strawberry.ID, profile_id: strawberry.ID) -> BuildResult:
        return _plus(info.context, build_id, profile_id, add=True)

    @strawberry.mutation
    def remove_plus_one(self, info: Info, build_id: strawberry.ID, profile_id: strawberry.ID) -> BuildResult:
        return _plus(info.context, build_id, profile_id, add=False)

    @strawberry.mutation
    def record_play(self, info: Info, build_id: strawberry.ID) -> Result:
        ctx = info.context
        u = _uuid(build_id)
        if not u or not _visible(Build.objects.filter(pk=u)).exists():
            return _err(Result, ErrorCode.NOT_FOUND)
        if not allow("play", ctx.ip, 60, MINUTE):
            return _err(Result, ErrorCode.RATE_LIMITED)
        bump(Build, u, "play_count")
        return Result()

    @strawberry.mutation
    def report_build(self, info: Info, build_id: strawberry.ID, reason: ReportReason, profile_id: strawberry.ID | None = None) -> Result:
        ctx = info.context
        u = _uuid(build_id)
        b = _visible(Build.objects.select_related("profile")).filter(pk=u).first() if u else None
        if not b:
            return _err(Result, ErrorCode.NOT_FOUND)
        who = ctx.my_profile(profile_id)
        if not allow("report", str(who.pk) if who else ctx.ip, 10, DAY):
            return _err(Result, ErrorCode.RATE_LIMITED)
        try:
            with transaction.atomic():
                Report.objects.create(build=b, profile=who, reason=reason.value)
        except IntegrityError:
            return Result()  # already reported by this profile
        bump(Build, b.pk, "report_count")
        # Reports from different families hide a build until the owner looks. Anonymous ones never count.
        families = (
            Report.objects.filter(build=b, resolved=False, profile__isnull=False)
            .exclude(profile__parent_id=b.profile.parent_id)
            .values("profile__parent_id")
            .distinct()
            .count()
        )
        if families >= REPORTS_TO_HIDE:
            Build.objects.filter(pk=b.pk).update(hidden=True)
        return Result()

    @strawberry.mutation
    def record_fit(self, info: Info, key: str, fits: list[FitInput]) -> Result:
        if not settings.CHECKER_KEY or key != settings.CHECKER_KEY:
            return _err(Result, ErrorCode.NOT_SIGNED_IN)
        for f in fits[:1000]:
            u = _uuid(f.build_id)
            if u:
                Build.objects.filter(pk=u).update(fits=max(0, f.fits), checked_version=f.checked_version[:40])
        return Result()


def _my_build(ctx: Ctx, build_id) -> Build | None:
    u = _uuid(build_id)
    if not ctx.device or not u:
        return None
    return Build.objects.select_related("profile").filter(pk=u, profile__parent_id=ctx.device.user_id).first()


def _plus(ctx: Ctx, build_id, profile_id, add: bool) -> BuildResult:
    p = ctx.my_profile(profile_id)
    if not p:
        return _err(BuildResult, ErrorCode.NOT_FOUND if ctx.device else ErrorCode.NOT_SIGNED_IN)
    u = _uuid(build_id)
    b = _visible(Build.objects.select_related("profile")).filter(pk=u).first() if u else None
    if not b:
        return _err(BuildResult, ErrorCode.NOT_FOUND)
    if b.profile.parent_id == p.parent_id:
        return _err(BuildResult, ErrorCode.INVALID)  # no +1s within a family
    if not allow("plus", str(p.pk), 120, HOUR):
        return _err(BuildResult, ErrorCode.RATE_LIMITED)
    if add:
        PlusOne.objects.get_or_create(profile=p, build=b)
    else:
        PlusOne.objects.filter(profile=p, build=b).delete()
    b.recount_plus()
    b.refresh_from_db()
    return BuildResult(build=BuildType.of(b, ctx, p, _plused(p, [b])))


def _delete_profiles(profiles):
    """Delete profiles for real, and recount the +1s of other builds that lose one."""
    touched = set(PlusOne.objects.filter(profile__in=profiles).values_list("build_id", flat=True))
    profiles.delete()
    for b in Build.objects.filter(pk__in=touched):
        b.recount_plus()


extensions = [lambda: QueryDepthLimiter(max_depth=8), lambda: MaxTokensLimiter(max_token_count=2000)]
if not settings.DEBUG:  # no schema browsing in production
    extensions.append(lambda: AddValidationRules([NoSchemaIntrospectionCustomRule]))

schema = strawberry.Schema(query=Query, mutation=Mutation, extensions=extensions)
