
namespace Flaked.Shared.Simulation
{
    /// <summary>
    /// 「鸽了」提示合并窗口。默认在拾取金币/材料、击倒敌人时触发，可按配置开关。
    /// </summary>
    public sealed class FlavorBuffer
    {
        public const string DefaultText = "鸽了";

        public bool Enabled = true;
        public bool TriggerOnGoldPickup = true;
        public bool TriggerOnMaterialPickup = true;
        public bool TriggerOnEnemyDowned = true;
        public float MergeWindow = 0.35f;
        public float DisplayDuration = 1.1f;

        public bool IsVisible { get; private set; }
        public float VisibleRemaining { get; private set; }
        public string Text { get; private set; } = DefaultText;

        private float _mergeRemaining;

        public void Tick(float dt)
        {
            if (_mergeRemaining > 0f)
            {
                _mergeRemaining -= dt;
                if (_mergeRemaining < 0f) _mergeRemaining = 0f;
            }
            if (VisibleRemaining > 0f)
            {
                VisibleRemaining -= dt;
                if (VisibleRemaining <= 0f)
                {
                    VisibleRemaining = 0f;
                    IsVisible = false;
                }
            }
        }

        public void NotifyGoldPicked()
        {
            if (Enabled && TriggerOnGoldPickup) Show();
        }

        public void NotifyMaterialPicked()
        {
            if (Enabled && TriggerOnMaterialPickup) Show();
        }

        public void NotifyEnemyDowned()
        {
            if (Enabled && TriggerOnEnemyDowned) Show();
        }

        private void Show()
        {
            if (_mergeRemaining > 0f && IsVisible)
            {
                VisibleRemaining = DisplayDuration;
                return;
            }
            IsVisible = true;
            VisibleRemaining = DisplayDuration;
            _mergeRemaining = MergeWindow;
            Text = DefaultText;
        }
    }
}
