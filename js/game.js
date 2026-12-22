// 遊戲規則：不碰 DOM、不碰網路，方便單獨測試。
export function shuffle(list, rand = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function dealRoles(players, undercover, blank, rand = Math.random) {
  if (undercover + blank >= players / 2) throw new Error('臥底加白板必須少於一半人數');
  const roles = [
    ...Array(undercover).fill('undercover'),
    ...Array(blank).fill('blank'),
    ...Array(players - undercover - blank).fill('civilian'),
  ];
  return shuffle(roles, rand).map((role, i) => ({ no: i + 1, role, alive: true }));
}

// 回傳 'civilian'、'undercover'（含白板陣營）或 null（繼續）
export function winner(players) {
  const alive = players.filter(p => p.alive);
  const civilians = alive.filter(p => p.role === 'civilian').length;
  const others = alive.length - civilians;
  if (others === 0) return 'civilian';
  if (others >= civilians) return 'undercover';
  return null;
}
