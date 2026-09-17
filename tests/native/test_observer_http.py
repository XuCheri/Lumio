import io
import json
import unittest
from urllib.error import HTTPError

from observer_http import NativeProfileObserver


OWNER = {"id": "synthetic-owner", "phone": "13900000000", "password": "fixture-password"}
PROFILE = {"id": OWNER["id"], "phone": OWNER["phone"], "bio": "unchanged"}


def response(status, value):
    stream = io.BytesIO(json.dumps(value).encode())
    stream.status = status
    return stream


def denied(status=401):
    return HTTPError("http://127.0.0.1:3411/api/auth/me", status, "synthetic", {}, io.BytesIO())


class NativeObserverTests(unittest.TestCase):
    def observer(self, *responses):
        calls = []
        remaining = iter(responses)

        def open_request(request, timeout):
            calls.append(request)
            self.assertEqual(timeout, 10)
            result = next(remaining)
            if isinstance(result, Exception):
                raise result
            return result

        return NativeProfileObserver("http://127.0.0.1:3411/api", OWNER, "old-observer", open_request), calls

    def test_valid_observer_only_reads(self):
        observer, calls = self.observer(response(200, PROFILE))
        self.assertEqual(observer.read_profile(), PROFILE)
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0].get_method(), "GET")
        self.assertEqual(calls[0].get_header("Authorization"), "Bearer old-observer")

    def test_one_401_reauthenticates_the_same_owner_and_reuses_the_new_token(self):
        observer, calls = self.observer(
            denied(),
            response(201, {"user": PROFILE, "accessToken": "new-observer", "refreshToken": "unused"}),
            response(200, PROFILE), response(200, PROFILE),
        )
        self.assertEqual(observer.read_profile(), PROFILE)
        self.assertEqual(observer.read_profile(), PROFILE)
        self.assertEqual([r.get_method() for r in calls], ["GET", "POST", "GET", "GET"])
        self.assertTrue(calls[1].full_url.endswith("/api/auth/login"))
        self.assertEqual(json.loads(calls[1].data), {"phone": OWNER["phone"], "password": OWNER["password"]})
        self.assertEqual(calls[2].get_header("Authorization"), "Bearer new-observer")
        self.assertEqual(calls[3].get_header("Authorization"), "Bearer new-observer")
        self.assertFalse(hasattr(observer, "refresh_token"))

    def test_non_401_errors_never_login_or_retry(self):
        for status in (403, 404, 429, 503):
            with self.subTest(status=status):
                observer, calls = self.observer(denied(status))
                with self.assertRaises(HTTPError) as error:
                    observer.read_profile()
                self.assertEqual(error.exception.code, status)
                self.assertEqual(len(calls), 1)

    def test_second_401_is_a_failure(self):
        observer, calls = self.observer(denied(), response(201, {
            "user": PROFILE, "accessToken": "new-observer",
        }), denied())
        with self.assertRaises(HTTPError) as error:
            observer.read_profile()
        self.assertEqual(error.exception.code, 401)
        self.assertEqual([r.get_method() for r in calls], ["GET", "POST", "GET"])

    def test_different_login_identity_never_installs_a_token_or_retries(self):
        for patch in ({"id": "different-user"}, {"phone": "13900000001"}):
            with self.subTest(field=next(iter(patch))):
                observer, calls = self.observer(denied(), response(201, {
                    "user": {**PROFILE, **patch}, "accessToken": "wrong-owner",
                }))
                with self.assertRaisesRegex(AssertionError, "identity mismatch"):
                    observer.read_profile()
                self.assertEqual(len(calls), 2)
                self.assertEqual(observer.access_token, "old-observer")

    def test_wrong_read_identity_and_missing_login_token_fail(self):
        observer, calls = self.observer(response(200, {**PROFILE, "id": "different-user"}))
        with self.assertRaisesRegex(AssertionError, "identity mismatch"):
            observer.read_profile()
        self.assertEqual(len(calls), 1)
        observer, calls = self.observer(denied(), response(201, {"user": PROFILE}))
        with self.assertRaisesRegex(AssertionError, "access token"):
            observer.read_profile()
        self.assertEqual(len(calls), 2)

    def test_login_failure_and_network_failure_remain_failures(self):
        observer, calls = self.observer(denied(), denied(429))
        with self.assertRaises(HTTPError) as error:
            observer.read_profile()
        self.assertEqual(error.exception.code, 429)
        self.assertEqual(len(calls), 2)
        observer, calls = self.observer(TimeoutError("synthetic timeout"))
        with self.assertRaises(TimeoutError):
            observer.read_profile()
        self.assertEqual(len(calls), 1)


if __name__ == "__main__":
    unittest.main()
