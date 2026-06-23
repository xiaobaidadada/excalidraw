#!/usr/bin/env node
/**
 * 用法：
 *   export NPM_TOKEN="你的npm token"
 *   node publish-all.js
 *
 * 在 packages 目录下执行，按依赖顺序依次处理每个子包：
 * npm install -> npm run build:esm-npm（如果存在）-> npm publish
 * 任意一步失败立即停止，避免发出依赖还没修好版本号的半成品包。
 *
 * token 不会写死在脚本里，运行时从环境变量读取，
 * 临时写入每个包目录下的 .npmrc.tmp，发布完立即删除。
 */

const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const NPM_TOKEN = process.env.NPM_TOKEN;

if (!NPM_TOKEN) {
  console.error("错误：请先 export NPM_TOKEN=你的token 再运行此脚本");
  process.exit(1);
}

// 按发布前后顺序排列：被依赖的包先发
const PACKAGES = [
  "common",
  "math",
  "fractional-indexing",
  "element",
  "utils",
  "excalidraw",
];

const ROOT_DIR = process.cwd();

function run(command, cwd, env) {
  console.log(`--> ${command}`);
  execSync(command, {
    cwd,
    env: env || process.env,
    stdio: "inherit",
  });
}

function hasBuildScript(pkgJsonPath) {
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgJsonPath, "utf8"));
    return Boolean(pkg.scripts && pkg.scripts["build:esm-npm"]);
  } catch (err) {
    console.warn(`警告：无法读取 ${pkgJsonPath} (${err.message})`);
    return false;
  }
}

for (const pkg of PACKAGES) {
  const pkgDir = path.join(ROOT_DIR, pkg);

  if (!fs.existsSync(pkgDir)) {
    console.log(`跳过：目录 ${pkg} 不存在`);
    continue;
  }

  console.log("");
  console.log("================================================");
  console.log(`处理包：${pkg}`);
  console.log("================================================");

  // 1. npm install
  run("npm install", pkgDir);

  // 2. npm run build:esm-npm（如果存在）
  const pkgJsonPath = path.join(pkgDir, "package.json");
  if (hasBuildScript(pkgJsonPath)) {
    run("npm run build:esm-npm", pkgDir);
  } else {
    console.log("（跳过 build：package.json 没有 build:esm-npm 脚本）");
  }

  // 3. npm publish — token 通过临时 .npmrc 注入，不落地到 git 历史
  const npmrcTmpPath = path.join(pkgDir, ".npmrc.tmp");
  fs.writeFileSync(
    npmrcTmpPath,
    `//registry.npmjs.org/:_authToken=${NPM_TOKEN}\n`,
  );

  try {
    run("npm publish --access public", pkgDir, {
      ...process.env,
      NPM_CONFIG_USERCONFIG: npmrcTmpPath,
    });
  } finally {
    // 无论成功失败都清理掉临时 token 文件
    fs.unlinkSync(npmrcTmpPath);
  }

  console.log(`完成：${pkg}`);
}

console.log("");
console.log("全部包处理完毕。");
