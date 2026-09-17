#!/usr/bin/env python3
"""Small loopback integration tests for the website publisher (Python 3.6+)."""
import importlib.util
import os
from pathlib import Path
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import unquote, urlsplit


SCRIPT = Path(__file__).resolve().parents[2] / 'deploy/scripts/publish-website.py'
SPEC = importlib.util.spec_from_file_location('website_publisher', str(SCRIPT))
PUBLISHER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(PUBLISHER)


class WebsitePublisherTest(unittest.TestCase):
    def setUp(self):
        # macOS aliases /var and /tmp; resolve that test-only parent because the
        # publisher intentionally refuses symlink ancestors in deployment paths.
        self.temporary = tempfile.TemporaryDirectory(dir=str(Path(tempfile.gettempdir()).resolve()))
        self.base = Path(self.temporary.name)
        self.source = self.base / 'source'
        self.source.mkdir()
        self.root = self.base / 'website'
        self.root.mkdir()
        self.bad_404 = False
        for name in PUBLISHER.REQUIRED_PAGES:
            (self.source / name).write_text('version1', encoding='utf-8')
        (self.source / 'assets').mkdir()
        (self.source / 'assets/site.css').write_text('body { color: black; }', encoding='utf-8')
        (self.source / 'README.md').write_text('Private source instructions', encoding='utf-8')
        fixture = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_GET(self):
                name = unquote(urlsplit(self.path).path).lstrip('/') or 'index.html'
                path = fixture.root / 'current' / name
                if path.is_file():
                    data = path.read_bytes()
                    if name == 'index.html' and data == b'bad':
                        data = b'corrupt'
                    self.send_response(200)
                else:
                    data = b'missing'
                    self.send_response(200 if fixture.bad_404 else 404)
                self.end_headers()
                self.wfile.write(data)

        self.server = HTTPServer(('127.0.0.1', 0), Handler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.url = 'http://127.0.0.1:' + str(self.server.server_port)
        self.lock = PUBLISHER.locked_root(self.root)
        self.lock.__enter__()

    def tearDown(self):
        self.lock.__exit__(None, None, None)
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()
        self.temporary.cleanup()

    def publish(self, version, content='version1'):
        (self.source / 'index.html').write_text(content, encoding='utf-8')
        return PUBLISHER.publish(self.root, self.source, version, self.url)

    def assert_active(self, version):
        self.assertEqual(PUBLISHER.current_target(self.root), 'releases/' + version + '/public')

    def test_success_then_rollback_preserves_history_and_excludes_private_metadata(self):
        self.publish('v1')
        self.publish('v2', 'version2')
        self.assert_active('v2')
        self.assertFalse((self.root / 'current/README.md').exists())
        self.assertFalse((self.root / 'current/manifest.json').exists())
        self.assertEqual((self.root / 'releases/v1/public/index.html').read_text(), 'version1')
        PUBLISHER.activate(self.root, 'releases/v1/public', self.url)
        self.assert_active('v1')
        self.assertTrue((self.root / 'releases/v2/public').is_dir())

    def test_bad_http_content_restores_previous_release(self):
        self.publish('v1')
        with self.assertRaisesRegex(RuntimeError, 'HTTP checksum'):
            self.publish('bad-http', 'bad')
        self.assert_active('v1')
        self.assertFalse((self.root / '.pending.json').exists())
        self.assertTrue((self.root / 'releases/bad-http').is_dir())

    def test_first_release_failure_removes_current(self):
        with self.assertRaisesRegex(RuntimeError, 'HTTP checksum'):
            self.publish('bad-first', 'bad')
        self.assertFalse(os.path.lexists(str(self.root / 'current')))
        self.assertFalse((self.root / '.pending.json').exists())

    def test_wrong_404_keeps_recovery_journal_until_old_release_verifies(self):
        self.publish('v1')
        self.bad_404 = True
        with self.assertRaisesRegex(RuntimeError, 'Missing URL must return 404'):
            self.publish('bad-404')
        self.assert_active('v1')
        self.assertTrue((self.root / '.pending.json').exists())
        self.bad_404 = False
        self.assertTrue(PUBLISHER.recover(self.root, self.url))
        self.assertFalse((self.root / '.pending.json').exists())

    def test_unsafe_sources_versions_and_external_verification_rejected(self):
        manifest = self.publish('v1')
        (self.source / 'assets/leak.css').symlink_to(self.source / 'README.md')
        with self.assertRaisesRegex(RuntimeError, 'Symlink'):
            self.publish('symlink')
        (self.source / 'assets/leak.css').unlink()
        (self.source / '.env').write_text('secret', encoding='utf-8')
        with self.assertRaises(RuntimeError):
            self.publish('dotfile')
        (self.source / '.env').unlink()
        (self.source / 'private').mkdir()
        with self.assertRaisesRegex(RuntimeError, 'Unsafe source directory'):
            self.publish('private-directory')
        (self.source / 'private').rmdir()
        for version in ('../escape', 'v1'):
            with self.assertRaises(RuntimeError):
                self.publish(version)
        with self.assertRaisesRegex(RuntimeError, 'Verification URL'):
            PUBLISHER.verify_http(manifest, 'https://example.com')
        self.assert_active('v1')

    def test_durable_journal_recovers_interrupted_switch(self):
        self.publish('v1')
        self.publish('v2', 'version2')
        PUBLISHER.write_json(self.root / '.pending.json', {
            'previous': 'releases/v1/public', 'candidate': 'releases/v2/public'})
        self.assertTrue(PUBLISHER.recover(self.root, self.url))
        self.assert_active('v1')
        self.assertFalse((self.root / '.pending.json').exists())

    def test_restrictive_umask_still_allows_nginx_to_read_public_files(self):
        previous_umask = os.umask(0o077)
        try:
            self.publish('restricted')
        finally:
            os.umask(previous_umask)
        for relative in ('releases/restricted', 'releases/restricted/public',
                         'releases/restricted/public/assets'):
            self.assertEqual((self.root / relative).stat().st_mode & 0o777, 0o755)
        self.assertEqual((self.root / 'current/assets/site.css').stat().st_mode & 0o777, 0o644)
        self.assertEqual((self.root / 'releases/restricted/manifest.json').stat().st_mode & 0o777, 0o600)


if __name__ == '__main__':
    unittest.main(verbosity=2)
