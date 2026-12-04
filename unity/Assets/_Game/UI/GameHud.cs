
using Flaked.Shared.Simulation;
using UnityEngine;
using UnityEngine.UI;

namespace Flaked.UI
{
    public sealed class GameHud
    {
        public Font Font { get; }
        readonly Text _status;
        readonly Text _flavor;
        readonly Text _message;
        readonly Text _help;
        readonly GameObject _shopPanel;
        readonly Text _shopText;
        public bool ShopOpen { get; set; }

        public GameHud(Font font)
        {
            Font = font;
            var canvasGo = new GameObject("HUD");
            var canvas = canvasGo.AddComponent<Canvas>();
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            canvas.pixelPerfect = true;
            var scaler = canvasGo.AddComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = new Vector2(1920, 1080);
            canvasGo.AddComponent<GraphicRaycaster>();

            _status = MakeText(canvasGo.transform, "Status", 28, TextAnchor.UpperLeft, new Vector2(24, -20), new Vector2(900, 280));
            _flavor = MakeText(canvasGo.transform, "Flavor", 64, TextAnchor.MiddleCenter, new Vector2(0, 120), new Vector2(600, 140));
            _flavor.alignment = TextAnchor.MiddleCenter;
            var frt = _flavor.GetComponent<RectTransform>();
            frt.anchorMin = frt.anchorMax = new Vector2(0.5f, 0.55f);
            frt.anchoredPosition = new Vector2(0, 80);
            _flavor.color = new Color(1f, 0.92f, 0.35f);
            _flavor.fontStyle = FontStyle.Bold;

            _message = MakeText(canvasGo.transform, "Message", 42, TextAnchor.MiddleCenter, Vector2.zero, new Vector2(1000, 200));
            var mrt = _message.GetComponent<RectTransform>();
            mrt.anchorMin = mrt.anchorMax = new Vector2(0.5f, 0.5f);
            _message.fontStyle = FontStyle.Bold;

            _help = MakeText(canvasGo.transform, "Help", 22, TextAnchor.LowerLeft, new Vector2(24, 20), new Vector2(1100, 160));
            var hrt = _help.GetComponent<RectTransform>();
            hrt.anchorMin = new Vector2(0, 0);
            hrt.anchorMax = new Vector2(0, 0);
            hrt.pivot = new Vector2(0, 0);
            _help.text = "WASD 移动  鼠标视角  左键攻击/放置  右键或Q 振翅  1/2/3 选路障  E 商店/合成  空格 提前开战  Esc 取消选择";
            _help.color = new Color(0.9f, 0.9f, 0.9f);

            _shopPanel = new GameObject("ShopPanel", typeof(RectTransform));
            _shopPanel.transform.SetParent(canvasGo.transform, false);
            var srt = _shopPanel.GetComponent<RectTransform>();
            srt.anchorMin = new Vector2(1, 1);
            srt.anchorMax = new Vector2(1, 1);
            srt.pivot = new Vector2(1, 1);
            srt.anchoredPosition = new Vector2(-24, -20);
            srt.sizeDelta = new Vector2(420, 280);
            var img = _shopPanel.AddComponent<Image>();
            img.color = new Color(0.08f, 0.08f, 0.1f, 0.82f);
            _shopText = MakeText(_shopPanel.transform, "Shop", 24, TextAnchor.UpperLeft, new Vector2(16, -16), new Vector2(390, 250));
            var tr = _shopText.GetComponent<RectTransform>();
            tr.anchorMin = new Vector2(0, 0);
            tr.anchorMax = new Vector2(1, 1);
            tr.offsetMin = new Vector2(16, 12);
            tr.offsetMax = new Vector2(-16, -12);
            _shopPanel.SetActive(false);
        }

        public void Render(MatchSimulation sim, int selectedType, string placementHint)
        {
            var h = sim.Hero;
            string phase;
            switch (sim.Phase)
            {
                case MatchPhase.Prep: phase = "整备 " + Mathf.CeilToInt(sim.PhaseTimer) + " 秒"; break;
                case MatchPhase.Combat: phase = "战斗中"; break;
                case MatchPhase.Victory: phase = "胜利"; break;
                default: phase = "失败"; break;
            }
            string sel = selectedType <= 0 ? "未选择" : TypeName(sim, selectedType);
            _status.text =
                "基地生命  " + sim.BaseHp + " / " + sim.Config.BaseMaxHp + "\n" +
                "金币  " + h.Gold + "    材料  " + h.Materials + "\n" +
                "路障  " + sim.PlacedBarricadeCount + " / " + sim.Config.BarricadeCap + "\n" +
                "库存  标准 " + h.Stock[1] + "  加固 " + h.Stock[2] + "  长 " + h.Stock[3] + "\n" +
                "鸽子生命  " + (h.Alive ? h.Hp + " / " + h.MaxHp : "倒地") + "\n" +
                "波次  " + (sim.WaveIndex + 1) + " / " + sim.Config.Waves.Length + "    " + phase + "\n" +
                "当前选择  " + sel + (string.IsNullOrEmpty(placementHint) ? "" : "\n" + placementHint);

            if (sim.Flavor.IsVisible)
            {
                _flavor.text = sim.Flavor.Text;
                var c = _flavor.color;
                c.a = Mathf.Clamp01(sim.Flavor.VisibleRemaining / 0.4f);
                if (c.a > 1f) c.a = 1f;
                if (sim.Flavor.VisibleRemaining > 0.4f) c.a = 1f;
                _flavor.color = c;
                _flavor.enabled = true;
            }
            else
            {
                _flavor.enabled = false;
            }

            if (sim.Phase == MatchPhase.Victory)
            {
                _message.enabled = true;
                _message.text = "守住了！鸽子没有鸽。";
            }
            else if (sim.Phase == MatchPhase.Defeat)
            {
                _message.enabled = true;
                _message.text = "基地失守……这次真的鸽了。";
            }
            else
            {
                _message.enabled = false;
            }

            bool showShop = ShopOpen && sim.ShopAvailable && sim.Phase != MatchPhase.Victory && sim.Phase != MatchPhase.Defeat;
            _shopPanel.SetActive(showShop);
            if (showShop)
            {
                var lines = new System.Text.StringBuilder();
                lines.AppendLine("基地商店 / 合成");
                lines.AppendLine("（数字键选择，E 关闭）");
                foreach (var t in sim.Config.BarricadeTypes)
                {
                    lines.AppendLine();
                    lines.Append(t.Id).Append(". ").Append(t.Name);
                    lines.Append("  生命").Append(t.MaxHp);
                    lines.Append("  购 ").Append(t.GoldCost).Append(" 金");
                    lines.Append("  合成 ").Append(t.MaterialCost).Append(" 材");
                }
                lines.AppendLine();
                lines.AppendLine();
                lines.AppendLine("B 购买当前选择    C 合成当前选择");
                _shopText.text = lines.ToString();
            }
        }

        static string TypeName(MatchSimulation sim, int id)
        {
            var d = sim.GetBarricadeType(id);
            return d == null ? "-" : d.Name;
        }

        Text MakeText(Transform parent, string name, int size, TextAnchor anchor, Vector2 pos, Vector2 sizeDelta)
        {
            var go = new GameObject(name, typeof(RectTransform));
            go.transform.SetParent(parent, false);
            var rt = go.GetComponent<RectTransform>();
            rt.anchorMin = new Vector2(0, 1);
            rt.anchorMax = new Vector2(0, 1);
            rt.pivot = new Vector2(0, 1);
            rt.anchoredPosition = pos;
            rt.sizeDelta = sizeDelta;
            var tx = go.AddComponent<Text>();
            tx.font = Font;
            tx.fontSize = size;
            tx.color = Color.white;
            tx.alignment = anchor;
            tx.horizontalOverflow = HorizontalWrapMode.Wrap;
            tx.verticalOverflow = VerticalWrapMode.Overflow;
            tx.raycastTarget = false;
            return tx;
        }

        public static Font LoadChineseFont()
        {
            string[] names =
            {
                "Microsoft YaHei", "微软雅黑", "PingFang SC", "Noto Sans CJK SC",
                "Noto Serif CJK SC", "Source Han Sans SC", "WenQuanYi Zen Hei",
                "Droid Sans Fallback", "SimHei", "Arial Unicode MS"
            };
            foreach (var n in names)
            {
                var f = Font.CreateDynamicFontFromOSFont(n, 32);
                if (f != null && f.dynamic) return f;
                if (f != null) return f;
            }
            return Resources.GetBuiltinResource<Font>("Arial.ttf");
        }
    }
}
