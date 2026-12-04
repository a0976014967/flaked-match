namespace Flaked.Shared.Simulation
{
    public enum CellBlockKind
    {
        None = 0,
        Barricade = 1,
        Base = 2,
        Entrance = 3,
        Solid = 4
    }

    public sealed class GridMap
    {
        public int Width { get; }
        public int Height { get; }
        public float CellSize { get; }
        public SimVec3 Origin { get; }

        private readonly bool[] _walkable;
        private readonly CellBlockKind[] _block;
        private readonly int[] _barricadeId;

        public GridMap(int width, int height, float cellSize, SimVec3 origin)
        {
            Width = width;
            Height = height;
            CellSize = cellSize;
            Origin = origin;
            int n = width * height;
            _walkable = new bool[n];
            _block = new CellBlockKind[n];
            _barricadeId = new int[n];
            for (int i = 0; i < n; i++)
            {
                _walkable[i] = true;
                _block[i] = CellBlockKind.None;
                _barricadeId[i] = 0;
            }
        }

        public bool InBounds(int x, int y) => x >= 0 && y >= 0 && x < Width && y < Height;

        public int Index(int x, int y) => y * Width + x;

        public bool IsWalkableGround(int x, int y)
        {
            if (!InBounds(x, y)) return false;
            int i = Index(x, y);
            if (!_walkable[i]) return false;
            var b = _block[i];
            return b != CellBlockKind.Barricade && b != CellBlockKind.Solid;
        }

        public bool IsWalkableIgnoringBarricades(int x, int y)
        {
            if (!InBounds(x, y)) return false;
            int i = Index(x, y);
            if (!_walkable[i]) return false;
            return _block[i] != CellBlockKind.Solid;
        }

        public CellBlockKind GetBlock(int x, int y) => InBounds(x, y) ? _block[Index(x, y)] : CellBlockKind.Solid;

        public int GetBarricadeId(int x, int y) => InBounds(x, y) ? _barricadeId[Index(x, y)] : 0;

        public void SetSolid(int x, int y, bool solid)
        {
            if (!InBounds(x, y)) return;
            int i = Index(x, y);
            if (solid)
            {
                _walkable[i] = false;
                _block[i] = CellBlockKind.Solid;
                _barricadeId[i] = 0;
            }
            else if (_block[i] == CellBlockKind.Solid)
            {
                _walkable[i] = true;
                _block[i] = CellBlockKind.None;
            }
        }

        public void MarkBase(int x, int y)
        {
            if (!InBounds(x, y)) return;
            int i = Index(x, y);
            _walkable[i] = true;
            _block[i] = CellBlockKind.Base;
            _barricadeId[i] = 0;
        }

        public void MarkEntrance(int x, int y)
        {
            if (!InBounds(x, y)) return;
            int i = Index(x, y);
            _walkable[i] = true;
            _block[i] = CellBlockKind.Entrance;
            _barricadeId[i] = 0;
        }

        public bool TryPlaceBarricade(int x, int y, int barricadeId)
        {
            if (!InBounds(x, y)) return false;
            int i = Index(x, y);
            if (_block[i] != CellBlockKind.None) return false;
            _block[i] = CellBlockKind.Barricade;
            _barricadeId[i] = barricadeId;
            return true;
        }

        public void ClearBarricade(int x, int y)
        {
            if (!InBounds(x, y)) return;
            int i = Index(x, y);
            if (_block[i] != CellBlockKind.Barricade) return;
            _block[i] = CellBlockKind.None;
            _barricadeId[i] = 0;
        }

        public SimVec3 CellCenter(int x, int y)
        {
            float s = CellSize;
            return new SimVec3(Origin.X + (x + 0.5f) * s, Origin.Y, Origin.Z + (y + 0.5f) * s);
        }

        public bool WorldToCell(SimVec3 world, out int x, out int y)
        {
            float s = CellSize;
            x = (int)System.Math.Floor((world.X - Origin.X) / s);
            y = (int)System.Math.Floor((world.Z - Origin.Z) / s);
            return InBounds(x, y);
        }

        public bool CanBuildOn(int x, int y)
        {
            if (!InBounds(x, y)) return false;
            return _block[Index(x, y)] == CellBlockKind.None && _walkable[Index(x, y)];
        }
    }
}
