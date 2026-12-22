// 상성표: 공격자 종류 → 상대 종류별 피해 배수 (없으면 1).
// 밸런스 기준: 1:1은 덩치 순, 상성이 맞으면 그걸 뒤집을 수 있게. 수치는 이 표 한 곳에서만 고친다.
// (현재 코뿔소만 연결됨. 나머지는 연결하며 채운다)
export const MATCHUP = {
  ballista: { ape: 0.6, rhino: 0.6, dragon: 1.6 },   // 석궁 화살 → 고릴라·코뿔소는 가죽이 두꺼워 덜 박힘, 드래곤은 비늘이 1/4로 깎는 걸 일부 상쇄
  rhino: { ape: 1.6 },   // 코뿔소 → 고릴라 (고릴라 2마리와 5:5)
};
export const matchup = (atk, tgt) => (MATCHUP[atk] && MATCHUP[atk][tgt]) || 1;
