
using Flaked.Platform;
using UnityEngine;

namespace Flaked.Platform.PC
{
    public sealed class PcInputService : IInputService
    {
        public float MoveX { get; private set; }
        public float MoveY { get; private set; }
        public float LookX { get; private set; }
        public float LookY { get; private set; }
        public bool AttackPressed { get; private set; }
        public bool SkillPressed { get; private set; }
        public bool InteractPressed { get; private set; }
        public bool StartWavePressed { get; private set; }
        public bool CancelPressed { get; private set; }
        public bool BuyPressed { get; private set; }
        public bool CraftPressed { get; private set; }
        public bool RotatePressed { get; private set; }
        public int BarricadeHotkey { get; private set; }
        public PointerHit GroundPointer { get; private set; }

        private readonly Camera _camera;
        private readonly int _groundMask;

        public PcInputService(Camera camera)
        {
            _camera = camera;
            _groundMask = ~0;
        }

        public void Tick()
        {
            MoveX = Input.GetAxisRaw("Horizontal");
            MoveY = Input.GetAxisRaw("Vertical");
            LookX = Input.GetAxis("Mouse X");
            LookY = Input.GetAxis("Mouse Y");
            AttackPressed = Input.GetMouseButtonDown(0);
            SkillPressed = Input.GetMouseButtonDown(1) || Input.GetKeyDown(KeyCode.Q);
            InteractPressed = Input.GetKeyDown(KeyCode.E);
            StartWavePressed = Input.GetKeyDown(KeyCode.Space);
            CancelPressed = Input.GetKeyDown(KeyCode.Escape);
            BuyPressed = Input.GetKeyDown(KeyCode.B);
            CraftPressed = Input.GetKeyDown(KeyCode.C);
            RotatePressed = Input.GetKeyDown(KeyCode.R) || Mathf.Abs(Input.GetAxis("Mouse ScrollWheel")) > 0.01f;
            BarricadeHotkey = 0;
            if (Input.GetKeyDown(KeyCode.Alpha1)) BarricadeHotkey = 1;
            if (Input.GetKeyDown(KeyCode.Alpha2)) BarricadeHotkey = 2;
            if (Input.GetKeyDown(KeyCode.Alpha3)) BarricadeHotkey = 3;

            var hit = new PointerHit();
            if (_camera != null)
            {
                Ray ray = _camera.ScreenPointToRay(Input.mousePosition);
                if (Physics.Raycast(ray, out var rh, 200f, _groundMask))
                {
                    hit.Hit = true;
                    hit.X = rh.point.x;
                    hit.Y = rh.point.y;
                    hit.Z = rh.point.z;
                }
            }
            GroundPointer = hit;
        }
    }
}
