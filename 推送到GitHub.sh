#!/usr/bin/env bash
# 一键推送到你自己的 GitHub 仓库
#
# 用法：
#   bash 推送到GitHub.sh 你的GitHub用户名 [仓库名]
#   例：bash 推送到GitHub.sh zhangweiqi starlit-christmas-tree
#
# 推送时如果提示要密码，密码填 GitHub 个人访问令牌（PAT），不是账号密码。
# 令牌创建地址：https://github.com/settings/tokens/new
#   勾选 repo 权限即可，有效期随意。
#
# 前置条件：先在浏览器里建好一个同名空仓库（不要勾 README / .gitignore / license）。

set -e

USER_NAME="$1"
REPO_NAME="${2:-starlit-christmas-tree}"

if [ -z "$USER_NAME" ]; then
  echo "用法：bash 推送到GitHub.sh 你的GitHub用户名 [仓库名]"
  echo "例如：bash 推送到GitHub.sh zhangweiqi starlit-christmas-tree"
  exit 1
fi

cd "$(dirname "$0")"

echo "================================================"
echo "  目标仓库：https://github.com/$USER_NAME/$REPO_NAME"
echo "================================================"
echo

# ---- 1. 填 NOTICE 的「修改者」（Apache-2.0 合规要求）----
if grep -q "修改者：____________________" NOTICE; then
  python - "$USER_NAME" <<'PY'
import io, sys
name = sys.argv[1]
p = 'NOTICE'
s = io.open(p, encoding='utf-8').read()
old = '修改者：____________________（请替换为你的名字或 GitHub 用户名）'
new = '修改者：%s（GitHub: https://github.com/%s）' % (name, name)
assert old in s, 'NOTICE 里的占位符没找到'
io.open(p, 'w', encoding='utf-8', newline='').write(s.replace(old, new))
print('NOTICE 的修改者已填为：' + name)
PY
else
  echo "NOTICE 的修改者已填过，跳过"
fi
echo

# ---- 2. 配 git 身份（只作用于本仓库，不改全局配置）----
git config user.name "$USER_NAME" 2>/dev/null || true
git config user.email "$USER_NAME@users.noreply.github.com" 2>/dev/null || true
echo "git 身份已配置（仅本仓库）：$USER_NAME"
echo

# ---- 3. 重建一份干净的提交历史 ----
# 这个目录是从上游浅克隆来的，只有 1 个提交且带 .git/shallow 标记。
# GitHub 会拒绝来自浅克隆的推送（shallow update not allowed），
# 所以这里丢掉旧历史、重新初始化成一个全新的单提交仓库。
# 上游的 LICENSE 与 NOTICE 文件都还在工作区里，署名不会丢；
# 旧历史会留一份备份在 .git-upstream-backup，确认推送成功后可以删掉。
if [ -d .git ] && [ -f .git/shallow ]; then
  echo "检测到浅克隆历史，重建为全新仓库..."
  if [ -d .git-upstream-backup ]; then rm -rf .git-upstream-backup; fi
  mv .git .git-upstream-backup
  git init -q -b main
  echo "已重建（旧历史备份在 .git-upstream-backup/）"
else
  echo "已有完整历史，直接提交"
fi
echo

# ---- 4. 提交全部改动 ----
git add -A
if git diff --cached --quiet; then
  echo "没有待提交的改动"
else
  git commit -q -m "二次开发：自适应画质、极夜蓝配色、螺旋灯带树形、个人主页

- 新增 site/perf.js：画质分级 + 帧率自适应降档，弱设备帧率提升 13~30 倍
- 新增 site/polar.html：极夜蓝主题
- 三棵星光树加入螺旋灯带，与粒子云共用 uMorph，手势散开/聚合不受影响
- 移除球状风格的 classic.html 与 ice.html
- 首页改造为个人主页入口
- 保留上游 Apache-2.0 许可与署名，改动说明见 NOTICE"
  echo "已提交"
fi
echo

# ---- 5. 检查目标仓库是否已建好 ----
# 走 api.github.com 而不是 github.com：部分网络环境下 github.com 主站连不上，API 却通
CODE=$(curl -s -o /dev/null -w "%{http_code}" --max-time 25 \
  "https://api.github.com/repos/$USER_NAME/$REPO_NAME")
if [ "$CODE" != "200" ]; then
  echo "⚠️  仓库 $USER_NAME/$REPO_NAME 还不存在，或当前网络访问不到（HTTP $CODE）"
  echo
  echo "请先在浏览器里建一个空仓库："
  echo "  1. 打开 https://github.com/new"
  echo "  2. Repository name 填：$REPO_NAME"
  echo "  3. 不要勾选 Add a README / .gitignore / license（保持空仓库）"
  echo "  4. 点 Create repository"
  echo
  echo "建好后重新运行本脚本。"
  exit 1
fi
echo "目标仓库已存在，开始推送"
echo

# ---- 6. 指向你的仓库并推送 ----
git remote remove origin 2>/dev/null || true
git remote add origin "https://github.com/$USER_NAME/$REPO_NAME.git"

echo "开始推送。"
echo "如果提示 Username / Password："
echo "  Username 填 $USER_NAME"
echo "  Password 填 GitHub 个人访问令牌（不是账号密码）"
echo "  令牌创建：https://github.com/settings/tokens/new  勾选 repo 权限"
echo
git push -u origin main --force

echo
echo "================================================"
echo "  推送完成"
echo "  仓库地址：https://github.com/$USER_NAME/$REPO_NAME"
echo "================================================"
echo
echo "下一步——开启 GitHub Pages（让网址能直接打开）："
echo "  1. 打开 https://github.com/$USER_NAME/$REPO_NAME/settings/pages"
echo "  2. Build and deployment 下的 Source 选「GitHub Actions」"
echo "     （不要选 Deploy from a branch —— 仓库里已带 .github/workflows/deploy.yml，"
echo "      它会自动把 site/ 目录发布出去）"
echo "  3. 保存后等 1~2 分钟，网址就是："
echo "     https://$USER_NAME.github.io/$REPO_NAME/"
echo
echo "  确认网址能打开后，可以删掉 .git-upstream-backup/ 目录。"
