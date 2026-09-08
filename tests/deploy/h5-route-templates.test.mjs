import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const source = readFileSync("deploy/nginx/lumio-mobile.conf.example", "utf8");
test("动态 HTML 规则在初始化脚本与站点示例一致，缺失静态资源不回退 HTML", () => {
  assert.match(
    source,
    /location ~ \^\/\(artist\|pool\|shop\)\/\[\^\/\.\]\+\/\?\$/,
  );
  assert.ok(source.includes("try_files $uri /$1/[id].html =404;"));
  assert.ok(
    readFileSync("deploy/scripts/bootstrap-ecs-frontend.sh", "utf8").includes(
      "try_files \\$uri /\\$1/[id].html =404;",
    ),
  );
  assert.ok(source.includes("try_files $uri =404;"));
});
test("站点更新保留自定义配置、可重试；验证或重载失败恢复原文件", () => {
  const result = spawnSync(
    "python3",
    [
      "-c",
      String.raw`
import importlib.util, tempfile
from pathlib import Path
spec = importlib.util.spec_from_file_location('routes', 'deploy/scripts/install-h5-route-templates.py')
routes = importlib.util.module_from_spec(spec)
spec.loader.exec_module(routes)
original = Path('deploy/nginx/lumio-mobile.conf.example').read_text().replace(routes.BLOCK, '')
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
 for failure in (['nginx','-t'], ['systemctl','reload','nginx']):
  p.write_text(original)
  def fail(args):
   if args==failure: raise RuntimeError('injected failure')
  try: routes.install(p, fail)
  except RuntimeError: pass
  else: raise AssertionError('failure must stop installation')
  assert p.read_text()==original
 try: routes.render('server {}')
 except ValueError: pass
 else: raise AssertionError('unknown config must be rejected')
`,
    ],
    { encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stderr);
});
