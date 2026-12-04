
namespace Flaked.Platform
{
    public struct PointerHit
    {
        public bool Hit;
        public float X;
        public float Y;
        public float Z;
    }

    public interface IInputService
    {
        float MoveX { get; }
        float MoveY { get; }
        float LookX { get; }
        float LookY { get; }
        bool AttackPressed { get; }
        bool SkillPressed { get; }
        bool InteractPressed { get; }
        bool StartWavePressed { get; }
        bool CancelPressed { get; }
        bool BuyPressed { get; }
        bool CraftPressed { get; }
        bool RotatePressed { get; }
        int BarricadeHotkey { get; }
        PointerHit GroundPointer { get; }
        void Tick();
    }
}
