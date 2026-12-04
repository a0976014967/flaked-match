
using System.Collections.Generic;
using System.IO;
using Flaked.Shared.Simulation;
using UnityEngine;

namespace Flaked.Waves
{
    /// <summary>
    /// 运行时从 StreamingAssets 加载像素风敌人图（点过滤，保持像素感）。
    /// 原表若尚未切片，则使用占位色块。
    /// </summary>
    public sealed class EnemySpriteAtlas
    {
        private readonly Dictionary<EnemyKind, Texture2D> _tex = new Dictionary<EnemyKind, Texture2D>();
        public bool UsedPlaceholder { get; private set; }

        public static string FileName(EnemyKind kind)
        {
            switch (kind)
            {
                case EnemyKind.Walker: return "shield_swordsman.png";
                case EnemyKind.Archer: return "archer.png";
                case EnemyKind.Smasher: return "executioner.png";
                case EnemyKind.Flyer: return "bone_dragon.png";
                default: return "unknown.png";
            }
        }

        public void Load()
        {
            LoadKind(EnemyKind.Walker, new Color(0.75f, 0.78f, 0.72f));
            LoadKind(EnemyKind.Archer, new Color(0.65f, 0.7f, 0.55f));
            LoadKind(EnemyKind.Smasher, new Color(0.45f, 0.42f, 0.4f));
            LoadKind(EnemyKind.Flyer, new Color(0.85f, 0.85f, 0.8f));
        }

        public Texture2D Get(EnemyKind kind) => _tex.TryGetValue(kind, out var t) ? t : null;

        void LoadKind(EnemyKind kind, Color fallback)
        {
            string name = FileName(kind);
            string path = Path.Combine(Application.streamingAssetsPath, "Enemies", name);
            if (File.Exists(path))
            {
                var data = File.ReadAllBytes(path);
                var tex = new Texture2D(2, 2, TextureFormat.RGBA32, false);
                tex.filterMode = FilterMode.Point;
                tex.wrapMode = TextureWrapMode.Clamp;
                if (tex.LoadImage(data))
                {
                    tex.filterMode = FilterMode.Point;
                    tex.wrapMode = TextureWrapMode.Clamp;
                    tex.anisoLevel = 0;
                    _tex[kind] = tex;
                    return;
                }
            }
            UsedPlaceholder = true;
            _tex[kind] = MakePlaceholder(fallback, kind.ToString());
        }

        static Texture2D MakePlaceholder(Color color, string _)
        {
            const int s = 32;
            var tex = new Texture2D(s, s, TextureFormat.RGBA32, false);
            tex.filterMode = FilterMode.Point;
            for (int y = 0; y < s; y++)
            for (int x = 0; x < s; x++)
            {
                bool border = x == 0 || y == 0 || x == s - 1 || y == s - 1;
                tex.SetPixel(x, y, border ? Color.black : color);
            }
            tex.Apply();
            return tex;
        }
    }
}
