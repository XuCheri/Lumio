"""Read a synthetic owner's profile without borrowing the app's login session."""
import json
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen


class NativeProfileObserver:
    def __init__(self, api_base, owner, access_token, opener=urlopen):
        assert urlsplit(api_base).hostname == "127.0.0.1", "Observer requires a local test API"
        assert owner.get("id") and owner.get("phone") and owner.get("password")
        assert isinstance(access_token, str) and access_token
        self.api_base = api_base
        self.owner = owner
        self.access_token = access_token
        self.opener = opener

    def check_owner(self, profile):
        assert (isinstance(profile, dict)
                and profile.get("id") == self.owner["id"]
                and profile.get("phone") == self.owner["phone"]), "Native observer identity mismatch"

    def login(self):
        request = Request(f"{self.api_base}/auth/login", method="POST", headers={
            "Content-Type": "application/json",
        }, data=json.dumps({
            "phone": self.owner["phone"], "password": self.owner["password"],
        }).encode())
        with self.opener(request, timeout=10) as response:
            assert response.status == 201, "Native observer login failed"
            session = json.load(response)
        self.check_owner(session.get("user"))
        token = session.get("accessToken")
        assert isinstance(token, str) and token, "Native observer login did not return an access token"
        # This independent session's refresh token is deliberately ignored.
        self.access_token = token

    def read_profile(self):
        for attempt in range(2):
            request = Request(f"{self.api_base}/auth/me", headers={
                "Authorization": f"Bearer {self.access_token}",
            })
            try:
                with self.opener(request, timeout=10) as response:
                    assert response.status == 200, "Native observer profile GET failed"
                    profile = json.load(response)
                self.check_owner(profile)
                return profile
            except HTTPError as error:
                if error.code != 401 or attempt != 0:
                    raise
                error.close()
                self.login()
        raise AssertionError("Native observer exhausted its single retry")
