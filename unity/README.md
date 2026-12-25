# What If Wars 3D 유니티 비교판
웹 시험판(`../proto3d`)과 같은 모델·규칙·동작을 유니티로 옮긴 것. 목적은 같은 PC에서 마릿수 비교.
- `Assets/Scripts/Core` 전투 규칙·자세·래그돌 (유니티 없이 dotnet으로도 돌아감), `Draw.cs` 대량 그리기, `Game.cs` 화면·카메라·측정
- 빌드: `Unity.exe -batchmode -quit -projectPath . -executeMethod Build.Win -logFile build.log` → `Build/WhatIfWars3D.exe`
- 측정: `WhatIfWars3D.exe -bench 결과.json`, 장면 사진: `-shot 폴더`
- 기본(Built-in) 렌더 파이프라인을 씀. 유니티 6.5부터 지원 종료 예정이라, 정식으로 가면 URP로 옮겨야 함.
