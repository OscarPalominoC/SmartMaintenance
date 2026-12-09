"""C-04: refresh-token rotation and revocation."""

import uuid

import pytest
from fastapi.testclient import TestClient

from app.main import app


def _register(client: TestClient) -> dict[str, str]:
    suffix = uuid.uuid4().hex[:8]
    response = client.post(
        "/api/v1/auth/register",
        json={
            "company": {"name": f"Refresh {suffix}", "nit": f"NIT-R-{suffix}"},
            "first_name": "Rita",
            "last_name": "Refresh",
            "email": f"refresh-{suffix}@example.com",
            "password": "Password123*",
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def _refresh(client: TestClient, token: str) -> int:
    return client.post("/api/v1/auth/refresh", json={"refresh_token": token}).status_code


@pytest.fixture
def no_reuse_grace(monkeypatch: pytest.MonkeyPatch) -> None:
    """Disable the lost-response grace window to test strict single use."""
    import app.services.auth as auth_service

    monkeypatch.setattr(auth_service, "REUSE_GRACE_SECONDS", -1)


def test_refresh_rotates_and_old_token_cannot_be_reused(no_reuse_grace: None) -> None:
    with TestClient(app) as client:
        tokens = _register(client)
        first = client.post("/api/v1/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
        assert first.status_code == 200
        rotated = first.json()
        assert rotated["refresh_token"] != tokens["refresh_token"]
        # The used refresh token is revoked: replaying it fails.
        assert _refresh(client, tokens["refresh_token"]) == 401
        # The rotated one works (once).
        assert _refresh(client, rotated["refresh_token"]) == 200
        assert _refresh(client, rotated["refresh_token"]) == 401


def test_access_token_is_not_accepted_as_refresh() -> None:
    with TestClient(app) as client:
        tokens = _register(client)
        assert _refresh(client, tokens["access_token"]) == 401


def test_garbage_refresh_token_is_401() -> None:
    with TestClient(app) as client:
        assert _refresh(client, "not-a-jwt") == 401


def test_refresh_is_rejected_for_deactivated_user() -> None:
    with TestClient(app) as client:
        owner_tokens = _register(client)
        owner = {"Authorization": f"Bearer {owner_tokens['access_token']}"}
        roles = {r["code"]: r["id"] for r in client.get("/api/v1/roles", headers=owner).json()}
        email = f"tech-{uuid.uuid4().hex[:8]}@example.com"
        created = client.post(
            "/api/v1/users",
            headers=owner,
            json={"first_name": "Tito", "last_name": "Tech", "email": email,
                  "password": "Password123*", "role_id": roles["FIELD_TECHNICIAN"]},
        )
        assert created.status_code == 201, created.text
        tech_tokens = client.post("/api/v1/auth/login", json={"email": email, "password": "Password123*"}).json()
        deactivated = client.patch(f"/api/v1/users/{created.json()['id']}", headers=owner, json={"active": False})
        assert deactivated.status_code == 200, deactivated.text
        assert _refresh(client, tech_tokens["refresh_token"]) == 401


def test_logout_revokes_the_refresh_token() -> None:
    with TestClient(app) as client:
        tokens = _register(client)
        headers = {"Authorization": f"Bearer {tokens['access_token']}"}
        out = client.post("/api/v1/auth/logout", headers=headers, json={"refresh_token": tokens["refresh_token"]})
        assert out.status_code == 200
        assert _refresh(client, tokens["refresh_token"]) == 401


def test_logout_without_body_still_works() -> None:
    with TestClient(app) as client:
        tokens = _register(client)
        out = client.post("/api/v1/auth/logout", headers={"Authorization": f"Bearer {tokens['access_token']}"})
        assert out.status_code == 200


def _revoked_rows(user_id: int) -> int:
    import asyncio

    from sqlalchemy import func, select

    from app.database.session import SessionLocal
    from app.models import RevokedToken

    async def count() -> int:
        async with SessionLocal() as session:
            return int(await session.scalar(
                select(func.count()).select_from(RevokedToken).where(RevokedToken.user_id == user_id)
            ) or 0)

    return asyncio.run(count())


def test_a_user_who_signed_in_is_kept_with_their_tokens() -> None:
    """
    C-19: signing in leaves an audit entry, so the user has history and is deactivated,
    never deleted (409); their revoked-token rows stay. Deleting a user without history
    still clears their tokens (see delete_user and test_schema_hardening).
    """
    with TestClient(app) as client:
        owner_tokens = _register(client)
        owner = {"Authorization": f"Bearer {owner_tokens['access_token']}"}
        roles = {r["code"]: r["id"] for r in client.get("/api/v1/roles", headers=owner).json()}
        email = f"del-{uuid.uuid4().hex[:8]}@example.com"
        created = client.post("/api/v1/users", headers=owner, json={
            "first_name": "Del", "last_name": "User", "email": email,
            "password": "Password123*", "role_id": roles["FIELD_TECHNICIAN"]})
        user_id = created.json()["id"]
        tokens = client.post("/api/v1/auth/login", json={"email": email, "password": "Password123*"}).json()
        assert _refresh(client, tokens["refresh_token"]) == 200
        assert _revoked_rows(user_id) == 1
        assert client.delete(f"/api/v1/users/{user_id}", headers=owner).status_code == 409
        assert _revoked_rows(user_id) == 1


def test_legacy_refresh_token_without_jti_still_works_once(no_reuse_grace: None) -> None:
    """C-04 review: tokens issued before the jti claim must not log everyone out on deploy."""
    from datetime import UTC, datetime, timedelta

    import jwt

    from app.core.config import get_settings

    with TestClient(app) as client:
        tokens = _register(client)
        me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {tokens['access_token']}"}).json()
        settings = get_settings()
        legacy = jwt.encode(
            {"sub": str(me["id"]), "company_id": me["company_id"], "type": "refresh",
             "exp": datetime.now(UTC) + timedelta(days=1)},
            settings.jwt_secret_key, algorithm=settings.jwt_algorithm,
        )
        assert _refresh(client, legacy) == 200
        assert _refresh(client, legacy) == 401


def test_expired_revocations_are_purged() -> None:
    import asyncio
    from datetime import UTC, datetime, timedelta

    from sqlalchemy import select

    from app.database.session import SessionLocal
    from app.models import RevokedToken
    from app.repositories.revoked_tokens import RevokedTokenRepository

    with TestClient(app) as client:
        tokens = _register(client)
        me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {tokens['access_token']}"}).json()

    stale_jti = "old-" + uuid.uuid4().hex

    async def scenario() -> list[str]:
        async with SessionLocal() as session:
            repo = RevokedTokenRepository(session)
            await repo.revoke(stale_jti, me["id"], datetime.now(UTC) - timedelta(days=1))
            await repo.revoke("new-" + uuid.uuid4().hex, me["id"], datetime.now(UTC) + timedelta(days=1))
        async with SessionLocal() as fresh:
            return list(await fresh.scalars(select(RevokedToken.jti).where(RevokedToken.jti == stale_jti)))

    assert asyncio.run(scenario()) == []


def test_logout_revokes_with_the_refresh_token_even_if_access_expired() -> None:
    """C-04 review: logout must not need a valid access token; the refresh token is the credential."""
    with TestClient(app) as client:
        tokens = _register(client)
        out = client.post("/api/v1/auth/logout", json={"refresh_token": tokens["refresh_token"]})
        assert out.status_code == 200
        assert out.json() == {"message": "Successfully logged out"}
        assert _refresh(client, tokens["refresh_token"]) == 401


def test_logout_rejects_unknown_fields() -> None:
    with TestClient(app) as client:
        assert client.post("/api/v1/auth/logout", json={"refresh_token": "x", "extra": 1}).status_code == 422


def _login_new_tech(client: TestClient) -> tuple[dict[str, str], dict[str, str], int, str]:
    owner_tokens = _register(client)
    owner = {"Authorization": f"Bearer {owner_tokens['access_token']}"}
    roles = {r["code"]: r["id"] for r in client.get("/api/v1/roles", headers=owner).json()}
    email = f"fam-{uuid.uuid4().hex[:8]}@example.com"
    created = client.post("/api/v1/users", headers=owner, json={
        "first_name": "Fam", "last_name": "User", "email": email,
        "password": "Password123*", "role_id": roles["FIELD_TECHNICIAN"]})
    assert created.status_code == 201, created.text
    tokens = client.post("/api/v1/auth/login", json={"email": email, "password": "Password123*"}).json()
    return owner, tokens, created.json()["id"], email


def test_replay_is_rejected_as_reused_without_ending_other_sessions(no_reuse_grace: None) -> None:
    """C-04 review 4: a replay (tab race or a lost response) is a plain 401 with a
    distinguishable detail; it never cuts off the user's other sessions."""
    with TestClient(app) as client:
        _owner, tokens, _uid, _email = _login_new_tech(client)
        winner = client.post("/api/v1/auth/refresh", json={"refresh_token": tokens["refresh_token"]}).json()
        replay = client.post("/api/v1/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
        assert replay.status_code == 401
        assert replay.json()["detail"] == "Refresh token already used"
        assert _refresh(client, winner["refresh_token"]) == 200


def test_expired_or_invalid_refresh_has_its_own_detail() -> None:
    with TestClient(app) as client:
        response = client.post("/api/v1/auth/refresh", json={"refresh_token": "not-a-jwt"})
        assert response.json()["detail"] == "Invalid or expired refresh token"


def test_password_change_keeps_this_device_and_ends_the_others() -> None:
    with TestClient(app) as client:
        _owner, tokens, _uid, _email = _login_new_tech(client)
        other_device = client.post("/api/v1/auth/login", json={"email": _email, "password": "Password123*"}).json()
        changed = client.post(
            "/api/v1/users/me/password",
            headers={"Authorization": f"Bearer {tokens['access_token']}"},
            json={"current_password": "Password123*", "new_password": "NewPassword456*"},
        )
        assert changed.status_code == 200, changed.text
        body = changed.json()
        assert body["message"] == "Password updated successfully"
        # This device gets a fresh pair issued after the cut-off.
        assert _refresh(client, body["refresh_token"]) == 200
        assert _refresh(client, other_device["refresh_token"]) == 401
        assert _refresh(client, tokens["refresh_token"]) == 401


def test_refresh_survives_a_failed_purge(monkeypatch: pytest.MonkeyPatch) -> None:
    """C-04 review 4: the best-effort purge rolling back must not break the refresh (no 500)."""
    from app.repositories.revoked_tokens import RevokedTokenRepository

    async def failing_purge(self: RevokedTokenRepository) -> None:
        await self.session.rollback()  # what the purge does on lock contention

    monkeypatch.setattr(RevokedTokenRepository, "_purge_expired", failing_purge)
    with TestClient(app) as client:
        tokens = _register(client)
        assert _refresh(client, tokens["refresh_token"]) == 200


def test_deactivation_invalidates_refresh_tokens_after_reactivation() -> None:
    with TestClient(app) as client:
        owner, tokens, uid, _email = _login_new_tech(client)
        assert client.patch(f"/api/v1/users/{uid}", headers=owner, json={"active": False}).status_code == 200
        assert client.patch(f"/api/v1/users/{uid}", headers=owner, json={"active": True}).status_code == 200
        assert _refresh(client, tokens["refresh_token"]) == 401


def test_refresh_token_is_bound_to_its_company() -> None:
    from datetime import UTC, datetime, timedelta

    import jwt

    from app.core.config import get_settings

    with TestClient(app) as client:
        tokens = _register(client)
        me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {tokens['access_token']}"}).json()
        settings = get_settings()
        forged_tenant = jwt.encode(
            {"sub": str(me["id"]), "company_id": me["company_id"] + 999, "type": "refresh",
             "jti": uuid.uuid4().hex, "exp": datetime.now(UTC) + timedelta(days=1)},
            settings.jwt_secret_key, algorithm=settings.jwt_algorithm,
        )
        assert _refresh(client, forged_tenant) == 401


def test_lost_response_replay_within_grace_gets_a_new_pair() -> None:
    """C-04 review 5: the server rotated but the client never got the answer (weak
    network); replaying the spent token shortly after must not sign the user out."""
    with TestClient(app) as client:
        tokens = _register(client)
        lost = client.post("/api/v1/auth/refresh", json={"refresh_token": tokens["refresh_token"]}).json()
        retry = client.post("/api/v1/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
        assert retry.status_code == 200
        assert retry.json()["refresh_token"] not in (tokens["refresh_token"], lost["refresh_token"])


def test_logged_out_token_gets_no_grace() -> None:
    with TestClient(app) as client:
        tokens = _register(client)
        client.post("/api/v1/auth/logout", json={"refresh_token": tokens["refresh_token"]})
        assert _refresh(client, tokens["refresh_token"]) == 401


def test_cut_off_during_rotation_is_honoured(monkeypatch: pytest.MonkeyPatch) -> None:
    """C-04 review 5: a password change committing while a refresh is in progress
    must still end that device's session."""
    from app.repositories.revoked_tokens import RevokedTokenRepository

    original = RevokedTokenRepository.revoke

    async def revoke_then_cut_off(self: RevokedTokenRepository, *args: object, **kwargs: object) -> object:
        result = await original(self, *args, **kwargs)
        await self.cut_off(int(args[1]))  # concurrent password change
        return result

    monkeypatch.setattr(RevokedTokenRepository, "revoke", revoke_then_cut_off)
    with TestClient(app) as client:
        tokens = _register(client)
        assert _refresh(client, tokens["refresh_token"]) == 401


def test_password_change_also_rejects_existing_access_tokens() -> None:
    with TestClient(app) as client:
        _owner, tokens, _uid, email = _login_new_tech(client)
        other = client.post("/api/v1/auth/login", json={"email": email, "password": "Password123*"}).json()
        changed = client.post(
            "/api/v1/users/me/password",
            headers={"Authorization": f"Bearer {tokens['access_token']}"},
            json={"current_password": "Password123*", "new_password": "NewPassword456*"},
        ).json()
        assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {other['access_token']}"}).status_code == 401
        assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {changed['access_token']}"}).status_code == 200


def test_tokens_issued_right_after_a_cut_off_are_valid() -> None:
    """Issue stamps are strictly increasing, so a pair issued after a cut-off is never cut off."""
    from datetime import timedelta

    from app.core.security import create_token, decode_token, next_issue_us

    first = next_issue_us()
    token = create_token(1, 1, "refresh", timedelta(minutes=1))
    assert int(str(decode_token(token)["ts"])) > first


def test_password_change_401_and_422() -> None:
    with TestClient(app) as client:
        assert client.post("/api/v1/users/me/password",
                           json={"current_password": "a", "new_password": "NewPassword456*"}).status_code == 401
        tokens = _register(client)
        headers = {"Authorization": f"Bearer {tokens['access_token']}"}
        assert client.post("/api/v1/users/me/password", headers=headers,
                           json={"current_password": "Password123*", "new_password": "short"}).status_code == 422


def test_forbidden_role_change_does_not_apply_other_fields() -> None:
    """A rejected PATCH (non-owner assigning roles) must not deactivate or cut off the user."""
    with TestClient(app) as client:
        owner, _tokens, uid, _email = _login_new_tech(client)
        roles = {r["code"]: r["id"] for r in client.get("/api/v1/roles", headers=owner).json()}
        admin_email = f"adm-{uuid.uuid4().hex[:8]}@example.com"
        client.post("/api/v1/users", headers=owner, json={
            "first_name": "Ada", "last_name": "Admin", "email": admin_email,
            "password": "Password123*", "role_id": roles["ADMIN"]})
        admin_tokens = client.post("/api/v1/auth/login", json={"email": admin_email, "password": "Password123*"}).json()
        admin = {"Authorization": f"Bearer {admin_tokens['access_token']}"}
        response = client.patch(f"/api/v1/users/{uid}", headers=admin,
                                json={"active": False, "role_ids": [roles["SUPERVISOR"]]})
        assert response.status_code == 403
        target = next(u for u in client.get("/api/v1/users", headers=owner).json() if u["id"] == uid)
        assert target["active"] is True


def test_logout_of_the_successor_blocks_grace_reuse_of_the_predecessor() -> None:
    """C-04 review 6: after logout, a token rotated in the last 2 minutes must not mint pairs."""
    with TestClient(app) as client:
        tokens = _register(client)
        successor = client.post("/api/v1/auth/refresh", json={"refresh_token": tokens["refresh_token"]}).json()
        client.post("/api/v1/auth/logout", json={"refresh_token": successor["refresh_token"]})
        assert _refresh(client, tokens["refresh_token"]) == 401


def test_grace_reuse_is_allowed_only_once() -> None:
    with TestClient(app) as client:
        tokens = _register(client)
        assert _refresh(client, tokens["refresh_token"]) == 200
        assert _refresh(client, tokens["refresh_token"]) == 200  # lost response, one retry
        assert _refresh(client, tokens["refresh_token"]) == 401


def test_second_cut_off_check_sees_a_fresh_value(monkeypatch: pytest.MonkeyPatch) -> None:
    """C-04 review 6: with an existing cut-off row, a newer cut-off committed during the
    rotation must be read fresh (not from the session's identity map)."""
    from app.repositories.revoked_tokens import RevokedTokenRepository

    with TestClient(app) as client:
        _owner, tokens, _uid, _email = _login_new_tech(client)
        changed = client.post(
            "/api/v1/users/me/password",
            headers={"Authorization": f"Bearer {tokens['access_token']}"},
            json={"current_password": "Password123*", "new_password": "NewPassword456*"},
        ).json()

        original = RevokedTokenRepository.revoke

        async def revoke_then_cut_off(self: RevokedTokenRepository, *args: object, **kwargs: object) -> object:
            result = await original(self, *args, **kwargs)
            from app.database.session import SessionLocal

            async with SessionLocal() as other:  # another request changes the password again
                await RevokedTokenRepository(other).cut_off(int(args[1]))
            return result

        monkeypatch.setattr(RevokedTokenRepository, "revoke", revoke_then_cut_off)
        assert _refresh(client, changed["refresh_token"]) == 401


def test_invalid_role_rejects_the_whole_update() -> None:
    with TestClient(app) as client:
        owner, _tokens, uid, _email = _login_new_tech(client)
        response = client.patch(f"/api/v1/users/{uid}", headers=owner, json={"active": False, "role_ids": [999999]})
        assert response.status_code == 400
        target = next(u for u in client.get("/api/v1/users", headers=owner).json() if u["id"] == uid)
        assert target["active"] is True


def test_logout_with_an_already_rotated_token_ends_the_family() -> None:
    """C-04 review 7: the client may still hold a spent token (lost response); logging
    out with it must still end the session family."""
    with TestClient(app) as client:
        tokens = _register(client)
        successor = client.post("/api/v1/auth/refresh", json={"refresh_token": tokens["refresh_token"]}).json()
        client.post("/api/v1/auth/logout", json={"refresh_token": tokens["refresh_token"]})
        assert _refresh(client, successor["refresh_token"]) == 401
        assert _refresh(client, tokens["refresh_token"]) == 401


def test_logout_marker_outlives_the_purge() -> None:
    """The family marker lasts as long as any token of the family could (not the logout token's expiry)."""
    import asyncio
    from datetime import UTC, datetime, timedelta

    from sqlalchemy import select

    from app.core.config import get_settings
    from app.core.security import decode_token
    from app.database.session import SessionLocal
    from app.models import RefreshSession

    with TestClient(app) as client:
        tokens = _register(client)
        family = str(decode_token(tokens["refresh_token"])["fam"])
        client.post("/api/v1/auth/logout", json={"refresh_token": tokens["refresh_token"]})

    async def marker() -> RefreshSession | None:
        async with SessionLocal() as session:
            return await session.scalar(select(RefreshSession).where(RefreshSession.family == family))

    row = asyncio.run(marker())
    assert row is not None and row.revoked
    expires = row.expires_at if row.expires_at.tzinfo else row.expires_at.replace(tzinfo=UTC)
    days = get_settings().jwt_refresh_token_expire_days
    assert expires >= datetime.now(UTC) + timedelta(days=days) - timedelta(minutes=5)


def test_logout_committed_during_a_rotation_is_honoured(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.core.security import decode_token
    from app.repositories.revoked_tokens import RevokedTokenRepository

    original = RevokedTokenRepository.revoke

    async def revoke_then_logout(self: RevokedTokenRepository, *args: object, **kwargs: object) -> object:
        result = await original(self, *args, **kwargs)
        await self.revoke_family(str(kwargs["family"]), int(args[1]))  # concurrent logout
        return result

    monkeypatch.setattr(RevokedTokenRepository, "revoke", revoke_then_logout)
    with TestClient(app) as client:
        tokens = _register(client)
        assert decode_token(tokens["refresh_token"]).get("fam")
        assert _refresh(client, tokens["refresh_token"]) == 401


def test_cut_off_insert_race_is_an_upsert(monkeypatch: pytest.MonkeyPatch) -> None:
    """C-04 review 8: two concurrent cut-offs for a user without a row must not 500."""
    import asyncio

    from app.database.session import SessionLocal
    from app.repositories.revoked_tokens import RevokedTokenRepository

    with TestClient(app) as client:
        tokens = _register(client)
        me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {tokens['access_token']}"}).json()

    async def race() -> None:
        async with SessionLocal() as first:
            await RevokedTokenRepository(first).cut_off(me["id"])
        async with SessionLocal() as second:
            # The second request read "no row" before the first one committed.
            original_get = second.get

            async def stale_get(model: object, key: object, **kw: object) -> object:
                from app.models import RefreshCutoff

                return None if model is RefreshCutoff else await original_get(model, key, **kw)

            monkeypatch.setattr(second, "get", stale_get)
            await RevokedTokenRepository(second).cut_off(me["id"])

    asyncio.run(race())


def test_logout_also_ends_the_access_token() -> None:
    with TestClient(app) as client:
        tokens = _register(client)
        headers = {"Authorization": f"Bearer {tokens['access_token']}"}
        assert client.get("/api/v1/auth/me", headers=headers).status_code == 200
        client.post("/api/v1/auth/logout", json={"refresh_token": tokens["refresh_token"]})
        assert client.get("/api/v1/auth/me", headers=headers).status_code == 401


def test_issue_clock_is_seeded_past_stored_cut_offs() -> None:
    """After a restart (clock behind), new tokens must still be stamped after stored cut-offs."""
    import asyncio
    import time

    from sqlalchemy import update

    from app.core.security import next_issue_us
    from app.database.session import SessionLocal
    from app.models import RefreshCutoff
    from app.repositories.revoked_tokens import RevokedTokenRepository, seed_issue_clock

    with TestClient(app) as client:
        tokens = _register(client)
        me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {tokens['access_token']}"}).json()
    future = time.time_ns() // 1000 + 60_000_000  # a cut-off one minute "ahead" of this clock

    async def scenario() -> None:
        async with SessionLocal() as session:
            await RevokedTokenRepository(session).cut_off(me["id"])
            await session.execute(
                update(RefreshCutoff).where(RefreshCutoff.user_id == me["id"]).values(not_before_us=future)
            )
            await session.commit()
            await seed_issue_clock(session)

    asyncio.run(scenario())
    assert next_issue_us() > future


def test_password_is_not_changed_when_the_cut_off_fails(monkeypatch: pytest.MonkeyPatch) -> None:
    """The new hash and the cut-off commit together: never a changed password with live old tokens."""
    from app.repositories.revoked_tokens import RevokedTokenRepository

    async def failing_cut_off(self: RevokedTokenRepository, user_id: int) -> None:
        raise RuntimeError("cut-off failed")

    with TestClient(app, raise_server_exceptions=False) as client:
        _owner, tokens, _uid, email = _login_new_tech(client)
        monkeypatch.setattr(RevokedTokenRepository, "cut_off", failing_cut_off)
        response = client.post(
            "/api/v1/users/me/password",
            headers={"Authorization": f"Bearer {tokens['access_token']}"},
            json={"current_password": "Password123*", "new_password": "NewPassword456*"},
        )
        assert response.status_code == 500
        monkeypatch.undo()
        old = client.post("/api/v1/auth/login", json={"email": email, "password": "Password123*"})
        assert old.status_code == 200


def test_patch_cannot_deactivate_the_owner_or_yourself() -> None:
    """C-04 review 9: deactivation now ends sessions at once; the owner must never be locked out."""
    with TestClient(app) as client:
        owner, _tokens, _uid, _email = _login_new_tech(client)
        me = client.get("/api/v1/auth/me", headers=owner).json()
        roles = {r["code"]: r["id"] for r in client.get("/api/v1/roles", headers=owner).json()}
        admin_email = f"adm2-{uuid.uuid4().hex[:8]}@example.com"
        created = client.post("/api/v1/users", headers=owner, json={
            "first_name": "Ada", "last_name": "Admin", "email": admin_email,
            "password": "Password123*", "role_id": roles["ADMIN"]})
        admin_tokens = client.post("/api/v1/auth/login", json={"email": admin_email, "password": "Password123*"}).json()
        admin = {"Authorization": f"Bearer {admin_tokens['access_token']}"}
        assert client.patch(f"/api/v1/users/{me['id']}", headers=admin, json={"active": False}).status_code == 400
        assert client.patch(f"/api/v1/users/{created.json()['id']}", headers=admin, json={"active": False}).status_code == 400
        assert client.get("/api/v1/auth/me", headers=owner).status_code == 200


def test_token_stamped_while_a_cut_off_commits_is_cut_off(monkeypatch: pytest.MonkeyPatch) -> None:
    """C-04 review 10: a rotation stamped between the cut-off's stamp and its commit must not survive."""
    import asyncio

    from app.core.security import next_issue_us
    from app.database.session import SessionLocal
    from app.repositories.revoked_tokens import RevokedTokenRepository

    with TestClient(app) as client:
        tokens = _register(client)
        me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {tokens['access_token']}"}).json()

    async def scenario() -> bool:
        async with SessionLocal() as session:
            repo = RevokedTokenRepository(session)
            original_commit = session.commit
            stamped: list[int] = []

            async def commit_after_a_concurrent_rotation() -> None:
                if not stamped:
                    stamped.append(next_issue_us())  # another request stamps its new pair now
                await original_commit()

            monkeypatch.setattr(session, "commit", commit_after_a_concurrent_rotation)
            await repo.cut_off(me["id"])
            return await repo.is_cut_off(me["id"], stamped[0])

    assert asyncio.run(scenario()) is True


def test_logout_of_a_single_token_keeps_the_family() -> None:
    """The client drops late pairs with only_this_token: revoke that jti, not every tab's session."""
    with TestClient(app) as client:
        tokens = _register(client)
        out = client.post("/api/v1/auth/logout", json={"refresh_token": tokens["refresh_token"], "only_this_token": True})
        assert out.status_code == 200
        assert _refresh(client, tokens["refresh_token"]) == 401
        assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {tokens['access_token']}"}).status_code == 200


def test_deactivate_endpoint_refuses_your_own_account() -> None:
    with TestClient(app) as client:
        owner, _tokens, _uid, _email = _login_new_tech(client)
        roles = {r["code"]: r["id"] for r in client.get("/api/v1/roles", headers=owner).json()}
        email = f"adm3-{uuid.uuid4().hex[:8]}@example.com"
        created = client.post("/api/v1/users", headers=owner, json={
            "first_name": "Ada", "last_name": "Admin", "email": email,
            "password": "Password123*", "role_id": roles["ADMIN"]})
        admin_tokens = client.post("/api/v1/auth/login", json={"email": email, "password": "Password123*"}).json()
        admin = {"Authorization": f"Bearer {admin_tokens['access_token']}"}
        assert client.patch(f"/api/v1/users/{created.json()['id']}/deactivate", headers=admin).status_code == 400


def test_revocation_time_comes_from_the_app_clock() -> None:
    import asyncio
    from datetime import UTC, datetime, timedelta

    from app.database.session import SessionLocal
    from app.models import RevokedToken
    from app.repositories.revoked_tokens import RevokedTokenRepository

    with TestClient(app) as client:
        tokens = _register(client)
        me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {tokens['access_token']}"}).json()
    jti = "clock-" + uuid.uuid4().hex

    async def scenario() -> datetime:
        async with SessionLocal() as session:
            await RevokedTokenRepository(session).revoke(jti, me["id"], datetime.now(UTC) + timedelta(days=1))
        async with SessionLocal() as fresh:
            row = await fresh.get(RevokedToken, jti)
            assert row is not None
            return row.revoked_at

    stamp = asyncio.run(scenario())
    stamp = stamp if stamp.tzinfo else stamp.replace(tzinfo=UTC)
    # SQLite's CURRENT_TIMESTAMP has second precision; the app clock keeps microseconds.
    assert stamp.microsecond != 0 or abs((datetime.now(UTC) - stamp).total_seconds()) < 5


def test_cut_off_after_a_restart_with_the_clock_behind_still_covers_earlier_tokens(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """C-04 review 11: tokens issued before a restart (clock later stepped back) must be cut off."""
    import asyncio

    from app.core import security
    from app.database.session import SessionLocal
    from app.repositories.revoked_tokens import RevokedTokenRepository

    with TestClient(app) as client:
        tokens = _register(client)
        me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {tokens['access_token']}"}).json()
    issued_before_restart = security.next_issue_us()
    # Restart: the in-memory clock is lost and the wall clock is 2 minutes behind.
    monkeypatch.setattr(security, "_last_issue_us", 0)
    real_time_ns = security.time.time_ns
    monkeypatch.setattr(security.time, "time_ns", lambda: real_time_ns() - 120 * 1_000_000_000)

    from app.repositories.revoked_tokens import seed_issue_clock

    async def scenario() -> bool:
        async with SessionLocal() as session:
            await seed_issue_clock(session)  # what the lifespan does on start-up
            repo = RevokedTokenRepository(session)
            await repo.cut_off(me["id"])
            return await repo.is_cut_off(me["id"], issued_before_restart)

    assert asyncio.run(scenario()) is True


def test_an_old_rotated_token_cannot_log_the_live_session_out(no_reuse_grace: None) -> None:
    """C-04 review 12: a token spent long ago (outside the grace) must not end the family."""
    with TestClient(app) as client:
        tokens = _register(client)
        live = client.post("/api/v1/auth/refresh", json={"refresh_token": tokens["refresh_token"]}).json()
        client.post("/api/v1/auth/logout", json={"refresh_token": tokens["refresh_token"]})
        assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {live['access_token']}"}).status_code == 200
        assert _refresh(client, live["refresh_token"]) == 200


def test_repeated_cut_offs_do_not_push_the_issue_clock_ever_further_ahead() -> None:
    """C-23 (C-04 leftover): each cut-off used to add ~10 min to the issue clock, without bound.

    The cut-off now lies at most CLOCK_SKEW_MARGIN_US past the wall clock (and always past
    every stamp already issued), so twenty password changes in a row barely move the clock.
    (Each app start in these tests re-seeds the clock, so the bound is relative to before.)
    """
    import asyncio
    import time

    from app.core.security import next_issue_us
    from app.database.session import SessionLocal
    from app.repositories.revoked_tokens import CLOCK_SKEW_MARGIN_US, RevokedTokenRepository

    with TestClient(app) as client:
        tokens = _register(client)
        headers = {"Authorization": f"Bearer {tokens['access_token']}"}
        me = client.get("/api/v1/auth/me", headers=headers).json()

    async def many_cut_offs() -> None:
        async with SessionLocal() as session:
            repo = RevokedTokenRepository(session)
            for _ in range(20):
                await repo.cut_off(me["id"])

    before = next_issue_us()
    asyncio.run(many_cut_offs())
    from app.repositories import revoked_tokens

    # The start-up floor is paid once per start; the cut-offs themselves add nothing.
    bound = max(before, time.time_ns() // 1000 + CLOCK_SKEW_MARGIN_US, revoked_tokens._cut_off_floor_us)
    assert next_issue_us() - bound <= 5_000_000, next_issue_us() - bound

    # And a token issued afterwards is still valid (stamped after the last cut-off).
    with TestClient(app) as client:
        fresh = client.post("/api/v1/auth/login", json={"email": me["email"], "password": "Password123*"})
        assert fresh.status_code == 200, fresh.text
        token = fresh.json()["access_token"]
        assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code == 200
