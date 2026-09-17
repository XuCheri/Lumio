import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const source = readFileSync("deploy/nginx/lumio-mobile.conf.example", "utf8");
const templates = [
  ...source.matchAll(/location ~ (\S+) \{\s+try_files \$uri (\S+) =404;/g),
].map(([, pattern, target]) => ({ pattern: new RegExp(pattern), target }));
function templateFor(pathname) {
  for (const { pattern, target } of templates) {
    const match = pattern.exec(pathname);
    if (match) return target.replace(/\$(\d)/g, (_, n) => match[Number(n)]);
  }
  return null;
}
function checkPython(script) {
  const result = spawnSync(
    "python3",
    [
      "-B",
      "-c",
      String.raw`
import importlib.util, tempfile
from pathlib import Path
spec = importlib.util.spec_from_file_location('routes', 'deploy/scripts/install-h5-route-templates.py')
routes = importlib.util.module_from_spec(spec)
spec.loader.exec_module(routes)
example = Path('deploy/nginx/lumio-mobile.conf.example').read_text()
` + script,
    ],
    { encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stderr);
}

test("动态 HTML 规则覆盖九类真实业务页面，缺失模板或静态资源均不回退首页", () => {
  assert.equal(templates.length, 2);
  for (const group of [
    "artist",
    "pool",
    "shop",
    "draw",
    "event",
    "topic",
    "u",
    "post",
  ]) {
    const page = `${group}/[id]`;
    assert.ok(existsSync(`apps/mobile/src/app/${page}.tsx`), page);
    for (const id of [
      "pool-daily-free",
      "67fa8e19-7c2f-4d62-b789-7fbd2a9e04bf",
    ]) {
      assert.equal(templateFor(`/${group}/${id}`), `/${page}.html`);
      assert.equal(templateFor(`/${group}/${id}/`), `/${page}.html`);
    }
  }
  assert.ok(existsSync("apps/mobile/src/app/legal/[doc].tsx"));
  for (const doc of ["privacy", "terms"]) {
    assert.equal(templateFor(`/legal/${doc}`), "/legal/[doc].html");
    assert.equal(templateFor(`/legal/${doc}/`), "/legal/[doc].html");
  }
  assert.ok(source.includes("try_files $uri =404;"));
  assert.ok(source.indexOf("location ~ ^/") < source.indexOf("location / {"));
});

test("动态规则拒绝点号、空标识、额外路径段和其他业务路径", () => {
  for (const group of [
    "artist",
    "pool",
    "shop",
    "draw",
    "event",
    "topic",
    "u",
    "post",
    "legal",
  ]) {
    for (const suffix of [
      "",
      ".",
      "..",
      "a.b",
      "id.html",
      "id/extra",
      "id//",
    ]) {
      assert.equal(
        templateFor(`/${group}/${suffix}`),
        null,
        `${group}/${suffix}`,
      );
    }
  }
  for (const path of [
    "/catalog/home",
    "/api/catalog/home",
    "/watermark/editor",
    "/watermark/apply",
    "/profile/edit",
    "/unknown/id",
  ]) {
    assert.equal(templateFor(path), null, path);
  }
});

test("新站初始化保留 API 代理并生成与安装器一致的全部动态规则", () => {
  checkPython(String.raw`
bootstrap = Path('deploy/scripts/bootstrap-ecs-frontend.sh').read_text()
heredoc = bootstrap.split('cat > "$NGINX_CONF" <<EOF\n', 1)[1].split('\nEOF\n', 1)[0]
rendered = heredoc.replace('\\$', '$')
assert routes.BLOCK in rendered
assert 'location /api/ {' in rendered
assert 'proxy_pass http://127.0.0.1:3001;' in rendered
assert 'proxy_set_header Host $host;' in rendered
assert 'try_files $uri =404;' in rendered
assert routes.render(rendered) == rendered
`);
});

test("安装器与完整示例一致，精确旧规则可以升级并保留已有 API 代理", () => {
  checkPython(String.raw`
assert routes.BLOCK in example
original = example.replace(routes.BLOCK, '')
original = original.replace('server_name _;', 'server_name custom.example; # retained')
proxy = '    location /api/ { proxy_pass http://127.0.0.1:3001; }\n'
original = original.replace('    location / {', proxy + '    location / {')
legacy = original.replace('    location / {', routes.LEGACY_BLOCK + '    location / {')
expected = original.replace('    location / {', routes.BLOCK + '    location / {')
assert routes.render(original) == expected
assert routes.render(legacy) == expected
assert routes.render(expected) == expected
with tempfile.TemporaryDirectory() as directory:
 p=Path(directory)/'site.conf'; p.write_text(legacy); p.chmod(0o640)
 calls=[]
 backup=routes.install(p, lambda args: calls.append(args))
 assert backup.read_text()==legacy
 assert p.read_text()==expected
 assert p.stat().st_mode & 0o777 == 0o640
 assert calls == [['nginx','-t'], ['systemctl','reload','nginx']]
 calls.clear()
 assert routes.install(p, lambda args: calls.append(args)) is None
 assert calls == [['nginx','-t']]
 assert p.read_text().count(routes.MARKER)==1
`);
});
test("站点更新保留自定义配置、可重试；验证或重载失败恢复原文件", () => {
  checkPython(String.raw`
original = example.replace(routes.BLOCK, '')
original = original.replace('server_name _;', 'server_name custom.example; # retained')
with tempfile.TemporaryDirectory() as directory:
 p=Path(directory)/'site.conf'; p.write_text(original); p.chmod(0o640)
 calls=[]
 backup=routes.install(p, lambda args: calls.append(args))
 assert backup.read_text()==original
 assert 'custom.example' in p.read_text()
 assert p.stat().st_mode & 0o777 == 0o640
 assert calls == [['nginx','-t'], ['systemctl','reload','nginx']]
 assert routes.install(p, lambda args: None) is None
 assert p.read_text().count(routes.MARKER)==1
 for before in (original, original.replace('    location / {', routes.LEGACY_BLOCK + '    location / {')):
  for failure in (['nginx','-t'], ['systemctl','reload','nginx']):
   p.write_text(before)
   def fail(args):
    if args==failure: raise RuntimeError('injected failure')
   try: routes.install(p, fail)
   except RuntimeError: pass
   else: raise AssertionError('failure must stop installation')
   assert p.read_text()==before
 try: routes.render('server {}')
 except ValueError: pass
 else: raise AssertionError('unknown config must be rejected')
`);
});

test("未知或重复路由块拒绝升级，原文件和 Nginx 均不受影响", () => {
  checkPython(String.raw`
base = example.replace(routes.BLOCK, '')
for block in (
 routes.LEGACY_BLOCK.replace('artist|pool|shop', 'artist|pool|shop|custom'),
 routes.BLOCK.replace('/legal/[doc].html', '/index.html'),
 routes.BLOCK + routes.LEGACY_BLOCK,
 routes.BLOCK + routes.BLOCK,
 routes.MARKER + ' custom rules\n',
):
 before=base.replace('    location / {', block + '    location / {')
 with tempfile.TemporaryDirectory() as directory:
  p=Path(directory)/'site.conf'; p.write_text(before)
  calls=[]
  try: routes.install(p, lambda args: calls.append(args))
  except ValueError: pass
  else: raise AssertionError('unknown block must be rejected')
  assert p.read_text()==before
  assert calls==[]
  assert list(Path(directory).iterdir())==[p]
`);
});
