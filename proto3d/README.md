# What If Wars 3D 시험판
공개 게임(루트)과 별개. 빌드 없음: 이 폴더를 정적 서버로 열면 됨 (`npx vite proto3d` 등).
- `mesh.js` 도형(SDF)을 녹여 붙여 입체로 + 뼈 가중치, `models.js` 유닛·소품 생김새, `pose.js` 걸음·공격 자세와 뼈 행렬
- `ragdoll.js` 날아가는 몸, `sim.js` 전투 규칙(수치는 맨 위 `D`), `rig.js`·`view.js` 대량 그리기(3단계 LOD), `scene.js` 무대, `fx.js`·`sfx.js` 효과
- three.js 0.187.0 (`lib/`, MIT)
