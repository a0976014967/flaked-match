namespace Flaked.Shared.Simulation
{
    public sealed class MatchConfig
    {
        public int GridWidth = 24;
        public int GridHeight = 24;
        public float CellSize = 2f;
        public SimVec3 Origin = new SimVec3(-24f, 0f, -24f);

        public int BaseMinX = 10;
        public int BaseMinY = 1;
        public int BaseMaxX = 13;
        public int BaseMaxY = 4;
        public int BaseMaxHp = 100;

        public int[] EntranceX = { 3, 12, 20 };
        public int[] EntranceY = { 22, 22, 22 };

        public int BarricadeCap = 16;
        public int StartingGold = 50;
        public int StartingMaterials = 4;
        public float PrepDuration = 35f;
        public float ShopRange = 5f;
        public float PickupRange = 1.6f;

        public int HeroMaxHp = 50;
        public float HeroSpeed = 8f;
        public float HeroRadius = 0.45f;
        public float AttackRange = 2.6f;
        public float AttackCooldown = 0.4f;
        public int AttackDamage = 8;
        public float SkillRange = 3.2f;
        public float SkillCooldown = 5f;
        public int SkillDamage = 16;
        public float SkillKnockback = 3f;
        public float RespawnDelay = 3f;
        public float PlacePenaltyAfterRespawn = 3f;
        public float HeroContactDamageInterval = 0.7f;
        public int HeroContactDamage = 6;

        public int LocalPlayerId = 1;

        public float WaveHpGrowth = 0.06f;
        public float WaveDamageGrowth = 0.04f;

        public BarricadeTypeDef[] BarricadeTypes;
        public EnemyTypeDef[] EnemyTypes;
        public WaveDef[] Waves;
        public int[] WaveClearGold;

        public static MatchConfig CreateDefault()
        {
            var c = new MatchConfig();
            c.BarricadeTypes = new[]
            {
                new BarricadeTypeDef { Id = 1, Name = "标准路障", MaxHp = 40, GoldCost = 20, MaterialCost = 2, CellLength = 1 },
                new BarricadeTypeDef { Id = 2, Name = "加固路障", MaxHp = 80, GoldCost = 40, MaterialCost = 4, CellLength = 1 },
                new BarricadeTypeDef { Id = 3, Name = "长路障", MaxHp = 50, GoldCost = 30, MaterialCost = 3, CellLength = 2 }
            };
            // 基础值参考《余烬酒馆玩法与数值手册》：行尸 30/6、尸群 22/5、巨尸 192/16（处决者生命按单人作战下调）、扑袭者 70。
            c.EnemyTypes = new[]
            {
                new EnemyTypeDef
                {
                    Kind = EnemyKind.Walker, Name = "盾剑士", MaxHp = 30, Speed = 3.0f, BaseDamage = 6,
                    BarricadeDamage = 0, AttackInterval = 0.8f, GoldDrop = 2, MaterialDrop = 0,
                    IgnoreBarricades = false, SmashBarricades = false
                },
                new EnemyTypeDef
                {
                    Kind = EnemyKind.Archer, Name = "弓箭手", MaxHp = 22, Speed = 4.0f, BaseDamage = 5,
                    BarricadeDamage = 0, AttackInterval = 0.8f, GoldDrop = 2, MaterialDrop = 0,
                    IgnoreBarricades = false, SmashBarricades = false
                },
                new EnemyTypeDef
                {
                    Kind = EnemyKind.Smasher, Name = "处决者", MaxHp = 96, Speed = 2.0f, BaseDamage = 12,
                    BarricadeDamage = 16, AttackInterval = 0.9f, GoldDrop = 4, MaterialDrop = 1,
                    IgnoreBarricades = true, SmashBarricades = true
                },
                new EnemyTypeDef
                {
                    Kind = EnemyKind.Flyer, Name = "骨龙", MaxHp = 70, Speed = 4.4f, BaseDamage = 10,
                    BarricadeDamage = 0, AttackInterval = 0.8f, GoldDrop = 3, MaterialDrop = 1,
                    IgnoreBarricades = true, SmashBarricades = false
                }
            };
            c.Waves = new[]
            {
                Wave(1, Spawn(EnemyKind.Walker, 6, 0.7f)),
                Wave(2, Spawn(EnemyKind.Walker, 2, 0.7f), Spawn(EnemyKind.Archer, 8, 0.4f)),
                Wave(3, Spawn(EnemyKind.Walker, 4, 0.55f), Spawn(EnemyKind.Archer, 2, 0.5f), Spawn(EnemyKind.Smasher, 1, 1.2f)),
                Wave(4, Spawn(EnemyKind.Walker, 4, 0.5f), Spawn(EnemyKind.Smasher, 2, 1.1f)),
                Wave(5, Spawn(EnemyKind.Walker, 6, 0.5f), Spawn(EnemyKind.Archer, 4, 0.45f), Spawn(EnemyKind.Smasher, 1, 1.0f)),
                Wave(6, Spawn(EnemyKind.Walker, 6, 0.45f), Spawn(EnemyKind.Archer, 4, 0.45f), Spawn(EnemyKind.Flyer, 2, 0.8f)),
                Wave(7, Spawn(EnemyKind.Walker, 6, 0.45f), Spawn(EnemyKind.Archer, 4, 0.4f), Spawn(EnemyKind.Smasher, 2, 0.9f), Spawn(EnemyKind.Flyer, 2, 0.8f)),
                Wave(8, Spawn(EnemyKind.Walker, 6, 0.4f), Spawn(EnemyKind.Archer, 2, 0.4f), Spawn(EnemyKind.Smasher, 3, 0.85f)),
                Wave(9, Spawn(EnemyKind.Walker, 6, 0.4f), Spawn(EnemyKind.Archer, 4, 0.4f), Spawn(EnemyKind.Smasher, 2, 0.8f), Spawn(EnemyKind.Flyer, 3, 0.7f)),
                Wave(10, Spawn(EnemyKind.Walker, 8, 0.35f), Spawn(EnemyKind.Archer, 4, 0.35f), Spawn(EnemyKind.Smasher, 3, 0.7f), Spawn(EnemyKind.Flyer, 3, 0.6f))
            };
            c.WaveClearGold = new[] { 4, 4, 5, 5, 5, 5, 5, 6, 6, 0 };
            return c;
        }

        public static int ScaleHp(int baseHp, int waveIndexZeroBased, float growth)
        {
            return (int)System.Math.Round(baseHp * (1.0 + growth * waveIndexZeroBased));
        }

        public static int ScaleDamage(int baseDamage, int waveIndexZeroBased, float growth)
        {
            return (int)System.Math.Round(baseDamage * (1.0 + growth * waveIndexZeroBased));
        }

        private static WaveDef Wave(int index, params WaveSpawn[] spawns) => new WaveDef { Index = index, Spawns = spawns };

        private static WaveSpawn Spawn(EnemyKind kind, int count, float interval) =>
            new WaveSpawn { Kind = kind, Count = count, Interval = interval };
    }
}
