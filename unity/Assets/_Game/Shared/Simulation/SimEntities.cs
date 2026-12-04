
using System.Collections.Generic;

namespace Flaked.Shared.Simulation
{
    public sealed class HeroState
    {
        public int PlayerId;
        public SimVec3 Position;
        public float Yaw;
        public int Hp;
        public int MaxHp;
        public int Gold;
        public int Materials;
        public int[] Stock = new int[8];
        public float AttackCd;
        public float SkillCd;
        public float RespawnTimer;
        public float PlacePenaltyTimer;
        public float ContactTimer;
        public bool Alive = true;
    }

    public sealed class BarricadeState
    {
        public int Id;
        public int TypeId;
        public int OwnerId;
        public int CellX;
        public int CellY;
        public int Length;
        public int AxisX = 1;
        public int AxisY;
        public int Hp;
        public int MaxHp;
        public bool Alive = true;
    }

    public sealed class EnemyState
    {
        public int Id;
        public EnemyKind Kind;
        public SimVec3 Position;
        public int Hp;
        public int MaxHp;
        public float Speed;
        public int BaseDamage;
        public int BarricadeDamage;
        public float AttackInterval;
        public float AttackTimer;
        public int GoldDrop;
        public int MaterialDrop;
        public bool IgnoreBarricades;
        public bool SmashBarricades;
        public int PathIndex;
        public readonly List<int> Path = new List<int>();
        public int TargetBarricadeId;
        public int SpawnEntrance;
        public bool Alive = true;
        public float BaseY = 0.6f;
    }

    public sealed class DropState
    {
        public int Id;
        public SimVec3 Position;
        public int Gold;
        public int Materials;
        public bool Alive = true;
    }

    public struct HeroIntent
    {
        public float MoveX;
        public float MoveZ;
        public float Yaw;
        public bool Attack;
        public bool Skill;
        public bool Place;
        public int PlaceTypeId;
        public int PlaceCellX;
        public int PlaceCellY;
        public int PlaceAxisX;
        public int PlaceAxisY;
        public bool Buy;
        public bool Craft;
        public int ShopTypeId;
        public bool StartWaveEarly;
        public bool Recall;
        public int RecallBarricadeId;
    }
}
