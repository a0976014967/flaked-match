using System.Collections.Generic;

namespace Flaked.Shared.Simulation
{
    public interface IPathfinder
    {
        bool TryFindPath(GridMap map, int sx, int sy, int tx, int ty, bool ignoreBarricades, List<int> pathCells);
        bool HasPath(GridMap map, int sx, int sy, int tx, int ty, bool ignoreBarricades);
    }

    /// <summary>
    /// 四方向 A* 寻路。路径以「格子线性索引」写入 pathCells。
    /// </summary>
    public sealed class Pathfinder : IPathfinder
    {
        private static readonly int[] Dx = { 1, -1, 0, 0 };
        private static readonly int[] Dy = { 0, 0, 1, -1 };

        private readonly int[] _came;
        private readonly int[] _g;
        private readonly int[] _closedStamp;
        private readonly int[] _openStamp;
        private int _stamp = 1;
        private readonly List<int> _heap = new List<int>();
        private readonly int[] _f;

        public Pathfinder(int maxCells)
        {
            _came = new int[maxCells];
            _g = new int[maxCells];
            _f = new int[maxCells];
            _closedStamp = new int[maxCells];
            _openStamp = new int[maxCells];
        }

        public bool HasPath(GridMap map, int sx, int sy, int tx, int ty, bool ignoreBarricades)
        {
            return TryFindPath(map, sx, sy, tx, ty, ignoreBarricades, null);
        }

        public bool TryFindPath(GridMap map, int sx, int sy, int tx, int ty, bool ignoreBarricades, List<int> pathCells)
        {
            if (pathCells != null) pathCells.Clear();
            if (!map.InBounds(sx, sy) || !map.InBounds(tx, ty)) return false;
            bool Walk(int x, int y) => ignoreBarricades ? map.IsWalkableIgnoringBarricades(x, y) : map.IsWalkableGround(x, y);
            if (!Walk(sx, sy) || !Walk(tx, ty)) return false;

            int w = map.Width;
            int start = map.Index(sx, sy);
            int goal = map.Index(tx, ty);
            if (start == goal)
            {
                if (pathCells != null) pathCells.Add(start);
                return true;
            }

            _stamp++;
            if (_stamp == int.MaxValue)
            {
                System.Array.Clear(_closedStamp, 0, _closedStamp.Length);
                System.Array.Clear(_openStamp, 0, _openStamp.Length);
                _stamp = 1;
            }

            _heap.Clear();
            _g[start] = 0;
            _f[start] = Heuristic(sx, sy, tx, ty);
            _came[start] = -1;
            HeapPush(start);
            _openStamp[start] = _stamp;

            while (_heap.Count > 0)
            {
                int cur = HeapPop();
                if (_closedStamp[cur] == _stamp) continue;
                _closedStamp[cur] = _stamp;
                if (cur == goal)
                {
                    if (pathCells != null) Reconstruct(pathCells, goal);
                    return true;
                }

                int cx = cur % w;
                int cy = cur / w;
                for (int k = 0; k < 4; k++)
                {
                    int nx = cx + Dx[k];
                    int ny = cy + Dy[k];
                    if (!Walk(nx, ny)) continue;
                    int ni = map.Index(nx, ny);
                    if (_closedStamp[ni] == _stamp) continue;
                    int ng = _g[cur] + 1;
                    if (_openStamp[ni] != _stamp || ng < _g[ni])
                    {
                        _g[ni] = ng;
                        _f[ni] = ng + Heuristic(nx, ny, tx, ty);
                        _came[ni] = cur;
                        _openStamp[ni] = _stamp;
                        HeapPush(ni);
                    }
                }
            }

            return false;
        }

        private void Reconstruct(List<int> path, int goal)
        {
            var tmp = new List<int>();
            int cur = goal;
            while (cur != -1)
            {
                tmp.Add(cur);
                cur = _came[cur];
            }
            for (int i = tmp.Count - 1; i >= 0; i--) path.Add(tmp[i]);
        }

        private static int Heuristic(int x, int y, int tx, int ty)
        {
            int dx = x - tx;
            if (dx < 0) dx = -dx;
            int dy = y - ty;
            if (dy < 0) dy = -dy;
            return dx + dy;
        }

        private void HeapPush(int i)
        {
            _heap.Add(i);
            int c = _heap.Count - 1;
            while (c > 0)
            {
                int p = (c - 1) / 2;
                if (_f[_heap[p]] <= _f[_heap[c]]) break;
                int t = _heap[p];
                _heap[p] = _heap[c];
                _heap[c] = t;
                c = p;
            }
        }

        private int HeapPop()
        {
            int root = _heap[0];
            int last = _heap[_heap.Count - 1];
            _heap.RemoveAt(_heap.Count - 1);
            if (_heap.Count == 0) return root;
            _heap[0] = last;
            int i = 0;
            while (true)
            {
                int l = i * 2 + 1;
                int r = l + 1;
                int s = i;
                if (l < _heap.Count && _f[_heap[l]] < _f[_heap[s]]) s = l;
                if (r < _heap.Count && _f[_heap[r]] < _f[_heap[s]]) s = r;
                if (s == i) break;
                int t = _heap[i];
                _heap[i] = _heap[s];
                _heap[s] = t;
                i = s;
            }
            return root;
        }
    }
}
