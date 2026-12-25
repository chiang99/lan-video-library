// 仅允许在 project 所在电脑上交互运行；不会读取、显示或保存原密码。
const path = require('path');
const readline = require('readline');
const bcrypt = require('bcryptjs');

process.chdir(path.resolve(__dirname, '..'));
const db = require('../server/db');
const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  terminal: Boolean(process.stdin.isTTY),
});
const defaultWrite = rl._writeToOutput;

function ask(prompt, { hidden = false } = {}) {
  return new Promise((resolve) => {
    if (hidden && process.stdin.isTTY) {
      rl._writeToOutput = function write(s) {
        if (s.includes(prompt)) this.output.write(s);
      };
    } else {
      rl._writeToOutput = defaultWrite;
    }
    rl.question(prompt, (answer) => {
      rl._writeToOutput = defaultWrite;
      if (hidden && process.stdin.isTTY) process.stdout.write('\n');
      resolve(answer);
    });
  });
}

async function main() {
  console.log('\n局域网片库 - 管理员密码重置工具');
  console.log('此工具只能在项目所在电脑上使用，原密码不会被读取或显示。\n');
  const admins = db.prepare("SELECT id, username, status, token_version FROM users WHERE role='admin' ORDER BY id ASC").all();
  if (!admins.length) throw new Error('数据库中没有管理员账号');

  console.log('管理员账号：');
  admins.forEach((user, index) => {
    console.log(`  ${index + 1}. ${user.username}${user.status === 'active' ? '' : '（已禁用）'}`);
  });
  const defaultName = admins.length === 1 ? admins[0].username : '';
  const input = (await ask(`\n请输入账号或序号${defaultName ? ` [${defaultName}]` : ''}：`)).trim();
  const selected = input || defaultName;
  const user = admins.find((item, index) => item.username === selected || String(index + 1) === selected);
  if (!user) throw new Error('没有找到该管理员账号');

  const password = await ask('请输入新密码（至少 8 位）：', { hidden: true });
  if (password.length < 8) throw new Error('新密码至少需要 8 位');
  const confirmation = await ask('请再次输入新密码：', { hidden: true });
  if (password !== confirmation) throw new Error('两次输入的密码不一致');

  let enable = user.status === 'active';
  if (!enable) {
    const answer = (await ask('该账号当前已禁用，是否同时启用？(y/N)：')).trim().toLowerCase();
    enable = answer === 'y' || answer === 'yes';
  }

  const hash = bcrypt.hashSync(password, 12);
  const run = db.transaction(() => {
    db.prepare(`UPDATE users SET password_hash=?, token_version=token_version+1,
      status=CASE WHEN ? THEN 'active' ELSE status END WHERE id=? AND role='admin'`)
      .run(hash, enable ? 1 : 0, user.id);
    db.prepare(`INSERT INTO activity_logs (user_id, username, action, detail, ip)
      VALUES (NULL, '本机重置工具', '本机重置管理员密码', ?, '')`).run(JSON.stringify({ username: user.username }));
  });
  run();
  console.log(`\n重置成功：${user.username}`);
  console.log('请使用新密码登录，该账号此前的登录令牌已全部失效。');
  if (!enable) console.log('账号仍保持禁用状态，如需登录请由其他管理员启用。');
}

main()
  .catch((error) => {
    console.error(`\n重置失败：${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => {
    rl.close();
    try { db.close(); } catch { /* 已关闭 */ }
  });
