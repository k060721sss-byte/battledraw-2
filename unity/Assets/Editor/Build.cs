// 명령줄: Unity.exe -batchmode -quit -projectPath <unity 폴더> -executeMethod Build.Win -logFile build.log
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using System.Linq;
public static class Build {
  [MenuItem("Wiw/Build Windows")] public static void Win() {
    PlayerSettings.colorSpace = ColorSpace.Linear; PlayerSettings.companyName = "WhatIfWars"; PlayerSettings.productName = "What If Wars 3D"; PlayerSettings.allowUnsafeCode = false; PlayerSettings.fullScreenMode = FullScreenMode.Windowed; PlayerSettings.defaultScreenWidth = 1920; PlayerSettings.defaultScreenHeight = 1080; PlayerSettings.resizableWindow = true;
    bool il = System.Environment.GetCommandLineArgs().Contains("-il2cpp"); PlayerSettings.SetScriptingBackend(UnityEditor.Build.NamedBuildTarget.Standalone, il ? ScriptingImplementation.IL2CPP : ScriptingImplementation.Mono2x);
    var s = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single); System.IO.Directory.CreateDirectory("Assets/Scenes"); EditorSceneManager.SaveScene(s, "Assets/Scenes/Main.unity");
    var r = BuildPipeline.BuildPlayer(new[] { "Assets/Scenes/Main.unity" }, "Build/WhatIfWars3D.exe", BuildTarget.StandaloneWindows64, BuildOptions.None); Debug.Log("BUILD " + r.summary.result + " errors=" + r.summary.totalErrors); if (Application.isBatchMode) EditorApplication.Exit(r.summary.result == UnityEditor.Build.Reporting.BuildResult.Succeeded ? 0 : 1);
  }
}
