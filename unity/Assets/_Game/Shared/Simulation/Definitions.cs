
namespace Flaked.Shared.Simulation
{
    public enum EnemyKind
    {
        Walker = 0,
        Archer = 1,
        Smasher = 2,
        Flyer = 3
    }

    public enum MatchPhase
    {
        Prep = 0,
        Combat = 1,
        Victory = 2,
        Defeat = 3
    }

    public sealed class BarricadeTypeDef
    {
        public int Id;
        public string Name;
        public int MaxHp;
        public int GoldCost;
        public int MaterialCost;
        public int CellLength;
    }

    public sealed class EnemyTypeDef
    {
        public EnemyKind Kind;
        public string Name;
        public int MaxHp;
        public float Speed;
        public int BaseDamage;
        public int BarricadeDamage;
        public float AttackInterval;
        public int GoldDrop;
        public int MaterialDrop;
        public bool IgnoreBarricades;
        public bool SmashBarricades;
    }

    public sealed class WaveSpawn
    {
        public EnemyKind Kind;
        public int Count;
        public float Interval;
    }

    public sealed class WaveDef
    {
        public int Index;
        public WaveSpawn[] Spawns;
    }
}
