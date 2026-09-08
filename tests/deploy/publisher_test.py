import ast
import contextlib
import errno
import fcntl
import importlib.util
import io
import json
import os
from pathlib import Path
import shutil
import sys
import tarfile
import tempfile
import threading
import unittest
from unittest.mock import patch
from http.server import HTTPServer, BaseHTTPRequestHandler


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


h5 = load('h5', 'deploy/scripts/publish-h5.py')
space = load('space', 'deploy/scripts/deployment-space.py')
A = 'a' * 40
B = 'b' * 40
C = 'c' * 40


class PublishTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix='lumio-publish-test-')
        self.addCleanup(self.tmp.cleanup)
        self.base = Path(self.tmp.name)
        self.root = self.base / 'web'
        self.root.mkdir()
        self.state = self.base / 'private'
        self.state.mkdir()
        self.home = self.base / 'home'
        self.home.mkdir()
        self.patch_home = patch.object(Path, 'home', return_value=self.home)
        self.patch_home.start()
        self.addCleanup(self.patch_home.stop)
        self.publish(A)

    def artifact(self, revision, missing=False):
        root = self.base / ('source-' + revision)
        root.mkdir(exist_ok=True)
        asset = '_expo/static/js/entry-' + revision[:32] + '.js'
        (root / asset).parent.mkdir(parents=True, exist_ok=True)
        (root / asset).write_text('console.log("' + revision + '")')
        (root / '_expo/.routes.json').write_text(json.dumps({'revision': revision}))
        html = '<html><title>' + revision + '</title><script src="/' + asset + '"></script></html>'
        for name in ('index.html', 'profile/edit.html', 'page.html'):
            path = root / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(html)
        (root / 'deploy-version.txt').write_text(revision + '\n')
        bundle = self.base / (revision + '.tgz')
        manifest = h5.pack(root, revision, bundle)
        return bundle, manifest

    def publish(self, revision, verify=lambda r, m: None, hook=lambda s: None):
        bundle, manifest = self.artifact(revision)
        return h5.publish(self.root, self.state, bundle, revision, verify, hook)

    def live(self):
        return {p.relative_to(self.root).as_posix(): p.read_bytes() for p in self.root.rglob('*') if p.is_file() and not h5.immutable(p.relative_to(self.root).as_posix())}

    def test_complete_publish_keeps_old_assets_and_rolls_back(self):
        before = self.live()
        manifest = self.publish(B)
        h5.validate_tree(self.root, manifest)
        self.assertTrue((self.root / ('_expo/static/js/entry-' + A[:32] + '.js')).exists())
        self.assertEqual((self.root / 'deploy-version.txt').read_text().strip(), B)
        self.assertTrue(h5.recover(self.root, self.state, 'rollback.json'))
        self.assertEqual(self.live(), before)
        self.assertFalse(h5.recover(self.root, self.state, 'rollback.json'))

    def test_corrupt_and_truncated_upload_never_changes_live_files(self):
        before = self.live()
        bundle, _ = self.artifact(B)
        data = bundle.read_bytes()
        bundle.write_bytes(data[:len(data)//2])
        with self.assertRaises(Exception):
            h5.publish(self.root, self.state, bundle, B, lambda r, m: None)
        self.assertEqual(self.live(), before)
        self.assertFalse((self.state / 'pending.json').exists())

    def test_manifest_mismatch_missing_asset_and_symlinks_rejected(self):
        before = self.live()
        for name in ('.env.json', '.git/config.json', 'assets/.secrets.json', 'assets/__node_modules/.pnpm/.secret.json'):
            with self.assertRaises(RuntimeError): h5.safe_name(name)
        bundle, _ = self.artifact(B)
        with self.assertRaisesRegex(RuntimeError, 'REVISION'):
            h5.publish(self.root, self.state, bundle, C, lambda r, m: None)
        source = self.base / ('source-' + B)
        (source / 'index.html').write_text('<script src="/_expo/missing-1234567890abcdef.js"></script>')
        with self.assertRaisesRegex(RuntimeError, 'MISSING_HTML_RESOURCE'):
            h5.pack(source, B, bundle)
        (source / 'index.html').unlink()
        (source / 'index.html').symlink_to(self.root / 'index.html')
        with self.assertRaisesRegex(RuntimeError, 'SYMLINK'):
            h5.pack(source, B, bundle)
        self.assertEqual(self.live(), before)

    def test_archive_traversal_links_duplicates_and_extra_files_rejected(self):
        bundle, manifest = self.artifact(B)
        before = self.live()
        cases = [('../escape.html', tarfile.REGTYPE), ('/escape.html', tarfile.REGTYPE), ('extra.html', tarfile.REGTYPE), ('index.html', tarfile.SYMTYPE), ('index.html', tarfile.LNKTYPE), ('index.html', tarfile.FIFOTYPE)]
        for name, kind in cases:
            with self.subTest(name=name, kind=kind):
                with tarfile.open(str(bundle), 'w:gz') as tar:
                    content = json.dumps(manifest).encode()
                    info = tarfile.TarInfo(h5.MANIFEST); info.size = len(content)
                    tar.addfile(info, io.BytesIO(content))
                    info = tarfile.TarInfo(name); info.type = kind; info.linkname = '/etc/passwd'
                    tar.addfile(info, io.BytesIO(b''))
                with self.assertRaises(RuntimeError):
                    h5.publish(self.root, self.state, bundle, B, lambda r, m: None)
                self.assertEqual(self.live(), before)
        self.assertFalse((self.base / 'escape.html').exists())
        # Duplicate regular members with valid sizes must still be rejected.
        with tarfile.open(str(bundle), 'w:gz') as tar:
            content = json.dumps(manifest).encode()
            info = tarfile.TarInfo(h5.MANIFEST); info.size = len(content)
            tar.addfile(info, io.BytesIO(content))
            for _ in range(2):
                tar.add(str(self.base / ('source-' + B) / 'index.html'), arcname='index.html')
        with self.assertRaisesRegex(RuntimeError, 'UNEXPECTED_ARCHIVE_MEMBER'):
            h5.publish(self.root, self.state, bundle, B, lambda r, m: None)
        self.assertEqual(self.live(), before)

    def test_disk_full_mid_page_restores_old_pages_and_marker(self):
        before = self.live()
        real_copy = h5.atomic_copy
        failed = [False]
        def copy(source, target):
            if target == self.root / 'page.html' and not failed[0]:
                failed[0] = True
                raise OSError(errno.ENOSPC, 'injected no space')
            return real_copy(source, target)
        with patch.object(h5, 'atomic_copy', side_effect=copy):
            with self.assertRaises(OSError):
                self.publish(B)
        self.assertEqual(self.live(), before)
        self.assertFalse((self.state / 'pending.json').exists())
        self.publish(B)

    def test_failure_after_marker_and_http_failure_restore_previous_state(self):
        before = self.live()
        def fail(stage):
            if stage == 'version-installed':
                raise RuntimeError('injected verify failure')
        with self.assertRaisesRegex(RuntimeError, 'injected'):
            self.publish(B, hook=fail)
        self.assertEqual(self.live(), before)
        with self.assertRaisesRegex(RuntimeError, 'http failed'):
            self.publish(B, verify=lambda r, m: (_ for _ in ()).throw(RuntimeError('http failed')))
        self.assertEqual(self.live(), before)
        self.assertEqual(json.loads((self.state / 'current.json').read_text())['revision'], A)

    def test_crash_journal_is_recoverable_before_next_publish(self):
        before = self.live()
        def crash(stage):
            if stage == 'version-installed':
                raise KeyboardInterrupt()
        with self.assertRaises(KeyboardInterrupt):
            self.publish(B, hook=crash)
        self.assertTrue((self.state / 'pending.json').exists())
        self.assertEqual((self.root / 'deploy-version.txt').read_text().strip(), B)
        self.assertTrue(h5.recover(self.root, self.state))
        self.assertEqual(self.live(), before)
        self.publish(C)
        self.assertFalse((self.state / 'pending.json').exists())

    def test_corrupt_backup_stops_recovery_without_partial_changes(self):
        def crash(stage):
            if stage == 'version-installed': raise KeyboardInterrupt()
        with self.assertRaises(KeyboardInterrupt): self.publish(B, hook=crash)
        journal = json.loads((self.state / 'pending.json').read_text())
        backup = self.state / journal['backup'] / 'profile/edit.html'
        # Replace inode rather than modifying a hard-linked live original in place.
        backup.unlink(); backup.write_text('corrupt backup')
        before = self.live()
        with self.assertRaisesRegex(RuntimeError, 'INVALID_RECOVERY_BACKUP'):
            h5.recover(self.root, self.state)
        self.assertEqual(self.live(), before)

    def test_external_edit_stops_recovery_without_partial_changes(self):
        self.publish(B)
        (self.root / 'profile/edit.html').write_text('external change')
        before = self.live()
        with self.assertRaisesRegex(RuntimeError, 'LIVE_FILE_CHANGED_OUTSIDE_DEPLOYMENT'):
            h5.recover(self.root, self.state, 'rollback.json')
        self.assertEqual(self.live(), before)

    def test_cleanup_failure_after_commit_does_not_report_publication_failure(self):
        with patch.object(h5, 'clean_private_state', side_effect=OSError('cleanup failed')):
            manifest = self.publish(B)
        h5.validate_tree(self.root, manifest)
        self.assertFalse((self.state / 'pending.json').exists())
        self.assertTrue((self.state / 'rollback.json').exists())

    def test_immutable_collision_and_live_symlink_never_overwrite_existing_content(self):
        before = self.live()
        resource = self.root / ('_expo/static/js/entry-' + B[:32] + '.js')
        resource.write_text('unexpected different bytes')
        with self.assertRaisesRegex(RuntimeError, 'COLLISION'):
            self.publish(B)
        self.assertEqual(resource.read_text(), 'unexpected different bytes')
        self.assertEqual(self.live(), before)
        resource.unlink()
        (self.root / 'page.html').unlink()
        (self.root / 'page.html').symlink_to(self.base / 'outside.html')
        with self.assertRaisesRegex(RuntimeError, 'SYMLINK'):
            self.publish(C)
        self.assertFalse((self.base / 'outside.html').exists())

    def test_removed_managed_page_restored_on_rollback(self):
        self.publish(B)
        source = self.base / ('source-' + B)
        (source / 'page.html').unlink()
        bundle = self.base / 'no-page.tgz'
        h5.pack(source, B, bundle)
        h5.publish(self.root, self.state, bundle, B, lambda r, m: None)
        self.assertFalse((self.root / 'page.html').exists())
        h5.recover(self.root, self.state, 'rollback.json')
        self.assertTrue((self.root / 'page.html').exists())

    def test_real_http_verifies_html_and_resource_bytes_and_rejects_html_fallback(self):
        root = self.root
        broken = [False]
        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args): pass
            def do_GET(self):
                name = 'index.html' if self.path == '/' else 'profile/edit.html' if self.path == '/profile/edit' else self.path.lstrip('/')
                if broken[0] and name.endswith('.js'): name = 'index.html'
                data = (root / name).read_bytes()
                self.send_response(200); self.end_headers(); self.wfile.write(data)
        server = HTTPServer(('127.0.0.1', 0), Handler)
        worker = threading.Thread(target=server.serve_forever, daemon=True); worker.start()
        try:
            base = 'http://127.0.0.1:' + str(server.server_port)
            self.publish(B, verify=lambda r, m: h5.verify_http(r, m, base))
            before = self.live(); broken[0] = True
            with self.assertRaisesRegex(RuntimeError, 'LIVE_RESOURCE'):
                self.publish(C, verify=lambda r, m: h5.verify_http(r, m, base))
            self.assertEqual(self.live(), before)
            # Exercise the same argument parsing and private upload lifecycle as SSH.
            broken[0] = False
            bundle, _ = self.artifact(C)
            def cli(arguments):
                output = io.StringIO()
                with patch.object(sys, 'argv', ['publish-h5.py'] + arguments), contextlib.redirect_stdout(output):
                    h5.main()
                return output.getvalue().strip()
            upload = Path(cli(['prepare', str(root), '12345-1', str(bundle.stat().st_size)]))
            shutil.copyfile(str(bundle), str(upload))
            result = json.loads(cli(['publish', str(root), '12345-1', C, '--base-url', base]))
            self.assertTrue(result['verified'])
            self.assertFalse(upload.parent.exists())
            self.assertTrue(json.loads(cli(['rollback', str(root)]))['restored'])
            self.assertEqual(self.live(), before)
        finally:
            server.shutdown(); server.server_close(); worker.join()

    def test_prepare_is_private_bounded_and_does_not_touch_web_root(self):
        before = self.live()
        path = h5.prepare(self.root, '123-1', 100)
        self.assertNotIn(str(self.root), str(path))
        self.assertEqual(path.parent.stat().st_mode & 0o777, 0o700)
        with self.assertRaisesRegex(RuntimeError, 'ALREADY_EXISTS'):
            h5.prepare(self.root, '123-1', 100)
        with self.assertRaises(RuntimeError): h5.prepare(self.root, '../x', 100)
        with self.assertRaises(RuntimeError): h5.prepare(self.root, '123-2', h5.MAX_BYTES + 1)
        with patch.object(h5, 'check_space', side_effect=RuntimeError('INSUFFICIENT')):
            with self.assertRaises(RuntimeError): h5.prepare(self.root, '123-3', 100)
        self.assertEqual(self.live(), before)

    def test_private_cleanup_keeps_recovery_and_unmanaged_paths(self):
        protected = json.loads((self.state / 'rollback.json').read_text())['backup']
        orphan = self.state / ('backup-' + 'd' * 32); orphan.mkdir()
        unknown = self.state / 'personal-files'; unknown.mkdir()
        for path in (orphan, unknown, self.state / protected): os.utime(str(path), (1, 1))
        h5.clean_private_state(self.state)
        self.assertFalse(orphan.exists())
        self.assertTrue(unknown.exists())
        self.assertTrue((self.state / protected).exists())


class DiskTests(unittest.TestCase):
    def test_build_uses_verified_revision_after_loading_existing_environment(self):
        with tempfile.TemporaryDirectory(prefix='lumio-revision-test-') as directory:
            root = Path(directory); project = root / 'project'; project.mkdir()
            (project / '.env').write_text('LUMIO_DEPLOY_REVISION=stale\n')
            binary = root / 'docker'
            binary.write_text('#!/bin/sh\ntest "$LUMIO_DEPLOY_REVISION" = ' + A + '\n')
            binary.chmod(0o755)
            real_call = space.subprocess.check_call
            def call(args, **kwargs):
                if args[1] == 'deploy/scripts/ensure-prod-env.sh': return 0
                return real_call(args, **kwargs)
            with patch.object(Path, 'home', return_value=root), patch.object(space, 'guard'), patch.object(space.subprocess, 'check_call', side_effect=call), patch.dict(os.environ, {'PATH':str(root) + os.pathsep + os.environ['PATH']}), patch.object(sys, 'argv', ['deployment-space.py', 'build-api', str(project), '--revision', A]):
                space.main()

    def image(self, i, tagged=False, project='docker', owned=True, service='api'):
        return {'Id': 'sha256:' + str(i), 'Created': '2026-09-09T0%d:00:00Z' % i,
                'RepoTags': ['keep:tag'] if tagged else [],
                'Config': {'Labels': {'io.lumio.application': 'lumio' if owned else 'other', 'io.lumio.component': service,
                'com.docker.compose.project': project, 'com.docker.compose.service': service}}}

    def test_image_retention_protects_running_stopped_tagged_foreign_and_two_fallbacks(self):
        images = [self.image(i) for i in range(6)]
        images += [self.image(6, tagged=True), self.image(7, project='another'), self.image(8, owned=False)]
        candidates = space.image_candidates(images, [{'Image':'sha256:0'}, {'Image':'sha256:5'}], 'docker')
        self.assertEqual([i['Id'] for i in candidates], ['sha256:1', 'sha256:2'])
        images[3]['Created'] = '2026-09-09T12:00:00+08:00'
        self.assertEqual(space.created_key(images[3])[0], space.created_key(images[4])[0])

    def test_capacity_sufficient_runs_no_cleanup(self):
        commands = []
        def run(args):
            commands.append(args)
            return '/var/lib/docker\n' if args[0]=='docker' else 'Filesystem Size Used Avail Use% Mounted\n/dev/x 1 1 1 1% /\n'
        with patch.object(space, 'available', return_value={'bytes':8*space.GIB,'inodes':20000}), patch.object(space, 'run', side_effect=run):
            space.guard('/tmp', 4*space.GIB, '/opt/lumio')
        self.assertFalse(any('prune' in c or 'rm' in c for c in commands))

    def test_low_space_cache_failure_stops_before_any_build_or_volume_operation(self):
        commands = []
        def run(args):
            commands.append(args)
            if 'prune' in args: raise RuntimeError('CACHE_CLEANUP_FAILED')
            return '/var/lib/docker\n' if args[0]=='docker' else 'Filesystem Size Used Avail Use% Mounted\n/dev/x 1 1 1 1% /\n'
        with patch.object(space, 'available', return_value={'bytes':0,'inodes':20000}), patch.object(space, 'run', side_effect=run):
            with self.assertRaisesRegex(RuntimeError, 'CACHE_CLEANUP_FAILED'):
                space.guard('/tmp', 4*space.GIB, '/opt/lumio')
        self.assertIn(['docker','builder','prune','--force','--filter','until=1h'], commands)
        self.assertFalse(any('volume' in c or 'compose' in c or 'image' in c for c in commands))

    def test_inode_shortage_and_insufficient_recovery_fail_closed(self):
        with patch.object(space, 'available', return_value={'bytes':8*space.GIB,'inodes':2}):
            with self.assertRaisesRegex(RuntimeError, 'INSUFFICIENT'):
                space.guard('/tmp', 4*space.GIB)

    def test_python36_syntax_and_no_unsafe_prune_commands(self):
        for name in ('deployment-space.py','publish-h5.py'):
            source = Path('deploy/scripts/' + name).read_text()
            if sys.version_info >= (3, 8):
                ast.parse(source, feature_version=(3,6))
            else:
                ast.parse(source)
            self.assertNotIn('system prune', source)
            self.assertNotIn('volume prune', source)
            self.assertNotIn("'image', 'rm', '--force'", source)


if __name__ == '__main__':
    unittest.main(verbosity=2)
