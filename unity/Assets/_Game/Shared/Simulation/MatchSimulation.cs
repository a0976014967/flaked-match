using System;
using System.Collections.Generic;

namespace Flaked.Shared.Simulation
{
    /// <summary>
    /// 单机也运行的权威对局模拟。客户端只提交意图，数值以这里为准。
    /// </summary>
    public sealed class MatchSimulation
    {
        public MatchConfig Config { get; }
        public GridMap Grid { get; }
        public IPathfinder Pathfinder { get; }
        public FlavorBuffer Flavor { get; } = new FlavorBuffer();

        public MatchPhase Phase { get; private set; } = MatchPhase.Prep;
        public int WaveIndex { get; private set; }
        public int BaseHp { get; private set; }
        public float PhaseTimer { get; private set; }
        public string LastError { get; private set; } = string.Empty;
        public int PlacedBarricadeCount { get; private set; }

        public HeroState Hero { get; }
        public IReadOnlyList<BarricadeState> Barricades => _barricades;
        public IReadOnlyList<EnemyState> Enemies => _enemies;
        public IReadOnlyList<DropState> Drops => _drops;

        public int BaseCenterX => (Config.BaseMinX + Config.BaseMaxX) / 2;
        public int BaseCenterY => (Config.BaseMinY + Config.BaseMaxY) / 2;
        public SimVec3 BaseWorldCenter => Grid.CellCenter(BaseCenterX, BaseCenterY);
        public bool ShopAvailable => Hero.Alive && InShopRange(Hero.Position);

        private readonly List<BarricadeState> _barricades = new List<BarricadeState>();
        private readonly List<EnemyState> _enemies = new List<EnemyState>();
        private readonly List<DropState> _drops = new List<DropState>();
        private readonly List<int> _pathBuf = new List<int>();
        private readonly Queue<PendingSpawn> _spawnQueue = new Queue<PendingSpawn>();
        private float _spawnCooldown;
        private int _nextBarricadeId = 1;
        private int _nextEnemyId = 1;
        private int _nextDropId = 1;
        private int _aliveEnemies;
        private bool _waveSpawnDone;

        private struct PendingSpawn
        {
            public EnemyKind Kind;
            public int Entrance;
        }

        public MatchSimulation(MatchConfig config, IPathfinder pathfinder)
        {
            Config = config ?? throw new ArgumentNullException(nameof(config));
            Pathfinder = pathfinder ?? throw new ArgumentNullException(nameof(pathfinder));
            Grid = new GridMap(config.GridWidth, config.GridHeight, config.CellSize, config.Origin);
            BuildPlayableGrid();
            BaseHp = config.BaseMaxHp;
            PhaseTimer = config.PrepDuration;
            Hero = new HeroState
            {
                PlayerId = config.LocalPlayerId,
                Position = BaseWorldCenter + new SimVec3(0f, 0f, 2f),
                Yaw = 0f,
                Hp = config.HeroMaxHp,
                MaxHp = config.HeroMaxHp,
                Gold = config.StartingGold,
                Materials = config.StartingMaterials,
                Alive = true
            };
        }

        public BarricadeTypeDef GetBarricadeType(int id)
        {
            for (int i = 0; i < Config.BarricadeTypes.Length; i++)
                if (Config.BarricadeTypes[i].Id == id) return Config.BarricadeTypes[i];
            return null;
        }

        public EnemyTypeDef GetEnemyType(EnemyKind kind)
        {
            for (int i = 0; i < Config.EnemyTypes.Length; i++)
                if (Config.EnemyTypes[i].Kind == kind) return Config.EnemyTypes[i];
            return null;
        }

        public bool InShopRange(SimVec3 pos)
        {
            return SimVec3.Distance(pos, BaseWorldCenter) <= Config.ShopRange;
        }

        public void Tick(float dt, HeroIntent intent)
        {
            if (dt < 0f) dt = 0f;
            if (dt > 0.1f) dt = 0.1f;
            Flavor.Tick(dt);
            if (Phase == MatchPhase.Victory || Phase == MatchPhase.Defeat) return;

            ApplyEconomyIntents(intent);
            TickHero(dt, intent);

            if (Phase == MatchPhase.Prep)
            {
                if (intent.Place) TryPlaceBarricade(Hero.PlayerId, intent.PlaceTypeId, intent.PlaceCellX, intent.PlaceCellY, intent.PlaceAxisX, intent.PlaceAxisY);
                if (intent.Recall) TryRecallBarricade(Hero.PlayerId, intent.RecallBarricadeId);
                PhaseTimer -= dt;
                if (intent.StartWaveEarly || PhaseTimer <= 0f) BeginCombat();
                return;
            }

            if (Phase == MatchPhase.Combat)
            {
                if (intent.Place && Hero.PlacePenaltyTimer <= 0f)
                    TryPlaceBarricade(Hero.PlayerId, intent.PlaceTypeId, intent.PlaceCellX, intent.PlaceCellY, intent.PlaceAxisX, intent.PlaceAxisY);
                TickSpawns(dt);
                TickEnemies(dt);
                TryAutoPickup();
                if (BaseHp <= 0)
                {
                    BaseHp = 0;
                    Phase = MatchPhase.Defeat;
                    return;
                }
                if (_waveSpawnDone && _aliveEnemies <= 0)
                    CompleteWave();
            }
        }

        public bool TryBuy(int playerId, int typeId)
        {
            LastError = string.Empty;
            if (playerId != Hero.PlayerId || !Hero.Alive) { LastError = "无法购买"; return false; }
            if (!ShopAvailable) { LastError = "请回到基地商店"; return false; }
            var def = GetBarricadeType(typeId);
            if (def == null) { LastError = "未知路障"; return false; }
            if (Hero.Gold < def.GoldCost) { LastError = "金币不足"; return false; }
            Hero.Gold -= def.GoldCost;
            Hero.Stock[typeId] += 1;
            return true;
        }

        public bool TryCraft(int playerId, int typeId)
        {
            LastError = string.Empty;
            if (playerId != Hero.PlayerId || !Hero.Alive) { LastError = "无法合成"; return false; }
            if (!ShopAvailable) { LastError = "请回到基地合成"; return false; }
            var def = GetBarricadeType(typeId);
            if (def == null) { LastError = "未知路障"; return false; }
            if (Hero.Materials < def.MaterialCost) { LastError = "材料不足"; return false; }
            Hero.Materials -= def.MaterialCost;
            Hero.Stock[typeId] += 1;
            return true;
        }

        public bool TryPlaceBarricade(int playerId, int typeId, int cellX, int cellY, int axisX, int axisY)
        {
            LastError = string.Empty;
            if (playerId != Hero.PlayerId || !Hero.Alive) { LastError = "无法放置"; return false; }
            if (Hero.PlacePenaltyTimer > 0f) { LastError = "重生后稍后再放置"; return false; }
            var def = GetBarricadeType(typeId);
            if (def == null) { LastError = "未知路障"; return false; }
            if (Hero.Stock[typeId] <= 0) { LastError = "库存不足，请先购买或合成"; return false; }
            if (axisX == 0 && axisY == 0) { axisX = 1; axisY = 0; }
            int length = def.CellLength < 1 ? 1 : def.CellLength;
            if (PlacedBarricadeCount + length > Config.BarricadeCap)
            {
                LastError = "路障已达上限";
                return false;
            }

            var cells = new List<(int x, int y)>();
            for (int i = 0; i < length; i++)
            {
                int x = cellX + axisX * i;
                int y = cellY + axisY * i;
                if (!Grid.CanBuildOn(x, y))
                {
                    LastError = "这里不能放置";
                    return false;
                }
                cells.Add((x, y));
            }

            var temp = new List<int>();
            foreach (var c in cells)
                if (!Grid.TryPlaceBarricade(c.x, c.y, -1))
                {
                    foreach (var u in cells) Grid.ClearBarricade(u.x, u.y);
                    LastError = "这里不能放置";
                    return false;
                }

            if (!AllEntrancesHaveGroundPath())
            {
                foreach (var c in cells) Grid.ClearBarricade(c.x, c.y);
                LastError = "不能封死通往基地的路";
                return false;
            }

            foreach (var c in cells) Grid.ClearBarricade(c.x, c.y);

            int id = _nextBarricadeId++;
            var b = new BarricadeState
            {
                Id = id,
                TypeId = typeId,
                OwnerId = playerId,
                CellX = cellX,
                CellY = cellY,
                Length = length,
                AxisX = axisX,
                AxisY = axisY,
                Hp = def.MaxHp,
                MaxHp = def.MaxHp,
                Alive = true
            };
            foreach (var c in cells) Grid.TryPlaceBarricade(c.x, c.y, id);
            _barricades.Add(b);
            PlacedBarricadeCount += length;
            Hero.Stock[typeId] -= 1;
            RecalculateAllPaths();
            return true;
        }

        public bool TryRecallBarricade(int playerId, int barricadeId)
        {
            LastError = string.Empty;
            if (Phase != MatchPhase.Prep) { LastError = "战斗中不能收回"; return false; }
            BarricadeState found = null;
            for (int i = 0; i < _barricades.Count; i++)
                if (_barricades[i].Alive && _barricades[i].Id == barricadeId) found = _barricades[i];
            if (found == null) { LastError = "找不到路障"; return false; }
            if (found.OwnerId != playerId) { LastError = "不能收回别人的路障"; return false; }
            var def = GetBarricadeType(found.TypeId);
            RemoveBarricade(found);
            if (def != null)
            {
                Hero.Gold += def.GoldCost / 2;
                Hero.Materials += def.MaterialCost / 2;
            }
            RecalculateAllPaths();
            return true;
        }

        public bool TryGetCellUnder(SimVec3 world, out int x, out int y) => Grid.WorldToCell(world, out x, out y);

        /// <summary>测试或调试用：跳到指定波次并立即开战。</summary>
        public void ForceBeginWave(int waveIndexZeroBased)
        {
            if (waveIndexZeroBased < 0 || waveIndexZeroBased >= Config.Waves.Length)
                throw new System.ArgumentOutOfRangeException(nameof(waveIndexZeroBased));
            WaveIndex = waveIndexZeroBased;
            BeginCombat();
        }

        /// <summary>测试用：在指定入口生成一只敌人。</summary>
        public int DebugSpawnEnemy(EnemyKind kind, int entrance)
        {
            if (Phase == MatchPhase.Prep) Phase = MatchPhase.Combat;
            SpawnEnemy(kind, entrance);
            return _nextEnemyId - 1;
        }


        private void ApplyEconomyIntents(HeroIntent intent)
        {
            if (intent.Buy) TryBuy(Hero.PlayerId, intent.ShopTypeId);
            if (intent.Craft) TryCraft(Hero.PlayerId, intent.ShopTypeId);
        }

        private void TickHero(float dt, HeroIntent intent)
        {
            if (!Hero.Alive)
            {
                Hero.RespawnTimer -= dt;
                if (Hero.RespawnTimer <= 0f)
                {
                    Hero.Alive = true;
                    Hero.Hp = Hero.MaxHp;
                    Hero.Position = BaseWorldCenter + new SimVec3(0f, 0f, 2f);
                    Hero.PlacePenaltyTimer = Config.PlacePenaltyAfterRespawn;
                }
                return;
            }

            if (Hero.PlacePenaltyTimer > 0f)
            {
                Hero.PlacePenaltyTimer -= dt;
                if (Hero.PlacePenaltyTimer < 0f) Hero.PlacePenaltyTimer = 0f;
            }
            if (Hero.AttackCd > 0f) Hero.AttackCd -= dt;
            if (Hero.SkillCd > 0f) Hero.SkillCd -= dt;
            if (Hero.ContactTimer > 0f) Hero.ContactTimer -= dt;

            Hero.Yaw = intent.Yaw;
            float mx = intent.MoveX;
            float mz = intent.MoveZ;
            float mag = (float)Math.Sqrt(mx * mx + mz * mz);
            if (mag > 1f)
            {
                mx /= mag;
                mz /= mag;
            }
            if (mag > 0.01f)
            {
                var dest = Hero.Position + new SimVec3(mx, 0f, mz) * (Config.HeroSpeed * dt);
                if (CanHeroStand(dest)) Hero.Position = dest;
                else
                {
                    var onlyX = new SimVec3(dest.X, Hero.Position.Y, Hero.Position.Z);
                    var onlyZ = new SimVec3(Hero.Position.X, Hero.Position.Y, dest.Z);
                    if (CanHeroStand(onlyX)) Hero.Position = onlyX;
                    else if (CanHeroStand(onlyZ)) Hero.Position = onlyZ;
                }
            }

            if (intent.Skill && Hero.SkillCd <= 0f) DoSkill();
            else if (intent.Attack && Hero.AttackCd <= 0f) DoAttack();

            if (Hero.ContactTimer <= 0f)
            {
                for (int i = 0; i < _enemies.Count; i++)
                {
                    var e = _enemies[i];
                    if (!e.Alive) continue;
                    if (SimVec3.Distance(e.Position, Hero.Position) <= Config.HeroRadius + 0.55f)
                    {
                        DamageHero(Config.HeroContactDamage);
                        Hero.ContactTimer = Config.HeroContactDamageInterval;
                        break;
                    }
                }
            }
        }

        private bool CanHeroStand(SimVec3 pos)
        {
            if (!Grid.WorldToCell(pos, out int x, out int y)) return false;
            var block = Grid.GetBlock(x, y);
            return block != CellBlockKind.Solid && block != CellBlockKind.Barricade;
        }

        private void DoAttack()
        {
            Hero.AttackCd = Config.AttackCooldown;
            var target = FindEnemyInRange(Config.AttackRange);
            if (target == null) return;
            ApplyDamageToEnemy(target, Config.AttackDamage);
        }

        private void DoSkill()
        {
            Hero.SkillCd = Config.SkillCooldown;
            var target = FindEnemyInRange(Config.SkillRange);
            if (target == null) return;
            ApplyDamageToEnemy(target, Config.SkillDamage);
            var dir = (target.Position - Hero.Position);
            dir.Y = 0f;
            var n = dir.Normalized;
            var pushed = target.Position + n * Config.SkillKnockback;
            if (Grid.WorldToCell(pushed, out int x, out int y) &&
                (target.IgnoreBarricades ? Grid.IsWalkableIgnoringBarricades(x, y) : Grid.IsWalkableGround(x, y)))
            {
                target.Position = new SimVec3(pushed.X, target.Position.Y, pushed.Z);
            }
        }

        private EnemyState FindEnemyInRange(float range)
        {
            EnemyState best = null;
            float bestDot = -999f;
            float fx = (float)Math.Sin(Hero.Yaw);
            float fz = (float)Math.Cos(Hero.Yaw);
            for (int i = 0; i < _enemies.Count; i++)
            {
                var e = _enemies[i];
                if (!e.Alive) continue;
                float d = SimVec3.Distance(e.Position, Hero.Position);
                if (d > range) continue;
                var dir = e.Position - Hero.Position;
                float dot = dir.X * fx + dir.Z * fz;
                if (best == null || dot > bestDot || (Math.Abs(dot - bestDot) < 0.01f && d < SimVec3.Distance(best.Position, Hero.Position)))
                {
                    best = e;
                    bestDot = dot;
                }
            }
            return best;
        }

        private void ApplyDamageToEnemy(EnemyState e, int damage)
        {
            if (!e.Alive) return;
            e.Hp -= damage;
            if (e.Hp <= 0)
            {
                e.Hp = 0;
                e.Alive = false;
                _aliveEnemies--;
                Flavor.NotifyEnemyDowned();
                SpawnDrop(e);
            }
        }

        private void DamageHero(int amount)
        {
            if (!Hero.Alive) return;
            Hero.Hp -= amount;
            if (Hero.Hp <= 0)
            {
                Hero.Hp = 0;
                Hero.Alive = false;
                Hero.RespawnTimer = Config.RespawnDelay;
            }
        }

        private void SpawnDrop(EnemyState e)
        {
            if (e.GoldDrop <= 0 && e.MaterialDrop <= 0) return;
            _drops.Add(new DropState
            {
                Id = _nextDropId++,
                Position = e.Position,
                Gold = e.GoldDrop,
                Materials = e.MaterialDrop,
                Alive = true
            });
        }

        private void TryAutoPickup()
        {
            if (!Hero.Alive) return;
            for (int i = 0; i < _drops.Count; i++)
            {
                var d = _drops[i];
                if (!d.Alive) continue;
                if (SimVec3.Distance(d.Position, Hero.Position) > Config.PickupRange) continue;
                d.Alive = false;
                if (d.Gold > 0)
                {
                    Hero.Gold += d.Gold;
                    Flavor.NotifyGoldPicked();
                }
                if (d.Materials > 0)
                {
                    Hero.Materials += d.Materials;
                    Flavor.NotifyMaterialPicked();
                }
            }
        }

        private void BeginCombat()
        {
            Phase = MatchPhase.Combat;
            PhaseTimer = 0f;
            _spawnQueue.Clear();
            _spawnCooldown = 0.3f;
            _waveSpawnDone = false;
            var wave = Config.Waves[WaveIndex];
            int entranceCount = Config.EntranceX.Length;
            for (int s = 0; s < wave.Spawns.Length; s++)
            {
                var sp = wave.Spawns[s];
                for (int n = 0; n < sp.Count; n++)
                {
                    _spawnQueue.Enqueue(new PendingSpawn
                    {
                        Kind = sp.Kind,
                        Entrance = (s + n) % entranceCount
                    });
                }
            }
        }

        private void TickSpawns(float dt)
        {
            if (_waveSpawnDone) return;
            _spawnCooldown -= dt;
            if (_spawnQueue.Count == 0)
            {
                _waveSpawnDone = true;
                return;
            }
            var wave = Config.Waves[WaveIndex];
            float interval = 0.5f;
            if (_spawnQueue.Count > 0)
            {
                // use first remaining kind interval approximately
                interval = wave.Spawns[0].Interval;
            }
            if (_spawnCooldown > 0f) return;
            var pending = _spawnQueue.Dequeue();
            SpawnEnemy(pending.Kind, pending.Entrance);
            var defInterval = IntervalOf(pending.Kind);
            _spawnCooldown = defInterval;
        }

        private float IntervalOf(EnemyKind kind)
        {
            var wave = Config.Waves[WaveIndex];
            for (int i = 0; i < wave.Spawns.Length; i++)
                if (wave.Spawns[i].Kind == kind) return wave.Spawns[i].Interval;
            return 0.5f;
        }

        private void SpawnEnemy(EnemyKind kind, int entrance)
        {
            var def = GetEnemyType(kind);
            if (def == null) return;
            int ex = Config.EntranceX[entrance];
            int ey = Config.EntranceY[entrance];
            int hp = MatchConfig.ScaleHp(def.MaxHp, WaveIndex, Config.WaveHpGrowth);
            int dmg = MatchConfig.ScaleDamage(def.BaseDamage, WaveIndex, Config.WaveDamageGrowth);
            int smash = MatchConfig.ScaleDamage(def.BarricadeDamage, WaveIndex, Config.WaveDamageGrowth);
            var e = new EnemyState
            {
                Id = _nextEnemyId++,
                Kind = kind,
                Position = Grid.CellCenter(ex, ey) + new SimVec3(0f, def.Kind == EnemyKind.Flyer ? 1.4f : 0.6f, 0f),
                Hp = hp,
                MaxHp = hp,
                Speed = def.Speed,
                BaseDamage = Math.Max(1, dmg),
                BarricadeDamage = smash,
                AttackInterval = def.AttackInterval,
                AttackTimer = 0.2f,
                GoldDrop = def.GoldDrop,
                MaterialDrop = def.MaterialDrop,
                IgnoreBarricades = def.IgnoreBarricades,
                SmashBarricades = def.SmashBarricades,
                SpawnEntrance = entrance,
                Alive = true,
                BaseY = def.Kind == EnemyKind.Flyer ? 1.4f : 0.6f
            };
            e.Position = new SimVec3(e.Position.X, e.BaseY, e.Position.Z);
            AssignPath(e);
            _enemies.Add(e);
            _aliveEnemies++;
        }

        private void TickEnemies(float dt)
        {
            for (int i = 0; i < _enemies.Count; i++)
            {
                var e = _enemies[i];
                if (!e.Alive) continue;
                if (e.AttackTimer > 0f) e.AttackTimer -= dt;

                if (e.SmashBarricades && TrySmash(e, dt)) continue;

                if (ReachedBase(e))
                {
                    BaseHp -= e.BaseDamage;
                    if (BaseHp < 0) BaseHp = 0;
                    e.Alive = false;
                    _aliveEnemies--;
                    continue;
                }

                if (e.Path.Count == 0 || e.PathIndex >= e.Path.Count)
                {
                    AssignPath(e);
                    if (e.Path.Count == 0)
                    {
                        if (e.SmashBarricades) TrySmashNearest(e, dt);
                        continue;
                    }
                }

                int cell = e.Path[Math.Min(e.PathIndex, e.Path.Count - 1)];
                int cx = cell % Grid.Width;
                int cy = cell / Grid.Width;
                var target = Grid.CellCenter(cx, cy);
                target = new SimVec3(target.X, e.BaseY, target.Z);

                if (!e.IgnoreBarricades && !e.SmashBarricades)
                {
                    int bid = Grid.GetBarricadeId(cx, cy);
                    if (bid > 0)
                    {
                        AssignPath(e);
                        continue;
                    }
                }

                var delta = new SimVec3(target.X - e.Position.X, 0f, target.Z - e.Position.Z);
                float dist = delta.Magnitude;
                float step = e.Speed * dt;
                if (dist <= step + 0.05f)
                {
                    e.Position = target;
                    e.PathIndex++;
                }
                else
                {
                    var n = delta.Normalized;
                    e.Position = new SimVec3(e.Position.X + n.X * step, e.BaseY, e.Position.Z + n.Z * step);
                }
            }
        }

        private bool TrySmash(EnemyState e, float dt)
        {
            if (e.PathIndex < e.Path.Count)
            {
                int cell = e.Path[e.PathIndex];
                int cx = cell % Grid.Width;
                int cy = cell / Grid.Width;
                int bid = Grid.GetBarricadeId(cx, cy);
                if (bid > 0)
                {
                    AttackBarricade(e, bid);
                    return true;
                }
            }
            // also smash if standing next to a barricade on the way
            if (Grid.WorldToCell(e.Position, out int x, out int y))
            {
                int bid = Grid.GetBarricadeId(x, y);
                if (bid > 0)
                {
                    AttackBarricade(e, bid);
                    return true;
                }
            }
            return false;
        }

        private void TrySmashNearest(EnemyState e, float dt)
        {
            int bestId = 0;
            float best = 9999f;
            for (int i = 0; i < _barricades.Count; i++)
            {
                var b = _barricades[i];
                if (!b.Alive) continue;
                var p = Grid.CellCenter(b.CellX, b.CellY);
                float d = SimVec3.Distance(p, e.Position);
                if (d < best) { best = d; bestId = b.Id; }
            }
            if (bestId > 0) AttackBarricade(e, bestId);
        }

        private void AttackBarricade(EnemyState e, int barricadeId)
        {
            if (e.AttackTimer > 0f) return;
            var b = FindBarricade(barricadeId);
            if (b == null || !b.Alive) return;
            e.AttackTimer = e.AttackInterval;
            b.Hp -= e.BarricadeDamage;
            if (b.Hp <= 0)
            {
                RemoveBarricade(b);
                RecalculateAllPaths();
            }
        }

        private BarricadeState FindBarricade(int id)
        {
            for (int i = 0; i < _barricades.Count; i++)
                if (_barricades[i].Id == id) return _barricades[i];
            return null;
        }

        private void RemoveBarricade(BarricadeState b)
        {
            if (!b.Alive) return;
            b.Alive = false;
            b.Hp = 0;
            for (int i = 0; i < b.Length; i++)
            {
                int x = b.CellX + b.AxisX * i;
                int y = b.CellY + b.AxisY * i;
                if (Grid.GetBarricadeId(x, y) == b.Id) Grid.ClearBarricade(x, y);
            }
            PlacedBarricadeCount -= b.Length;
            if (PlacedBarricadeCount < 0) PlacedBarricadeCount = 0;
        }

        private bool ReachedBase(EnemyState e)
        {
            if (!Grid.WorldToCell(e.Position, out int x, out int y)) return false;
            return Grid.GetBlock(x, y) == CellBlockKind.Base;
        }

        private void AssignPath(EnemyState e)
        {
            e.Path.Clear();
            e.PathIndex = 0;
            if (!Grid.WorldToCell(e.Position, out int sx, out int sy))
            {
                sx = Config.EntranceX[e.SpawnEntrance];
                sy = Config.EntranceY[e.SpawnEntrance];
            }
            bool ignore = e.IgnoreBarricades;
            if (!Pathfinder.TryFindPath(Grid, sx, sy, BaseCenterX, BaseCenterY, ignore, e.Path))
            {
                // try any base cell
                for (int y = Config.BaseMinY; y <= Config.BaseMaxY && e.Path.Count == 0; y++)
                for (int x = Config.BaseMinX; x <= Config.BaseMaxX; x++)
                {
                    if (Pathfinder.TryFindPath(Grid, sx, sy, x, y, ignore, e.Path)) break;
                }
            }
        }

        private void RecalculateAllPaths()
        {
            for (int i = 0; i < _enemies.Count; i++)
                if (_enemies[i].Alive) AssignPath(_enemies[i]);
        }

        private bool AllEntrancesHaveGroundPath()
        {
            for (int i = 0; i < Config.EntranceX.Length; i++)
            {
                int sx = Config.EntranceX[i];
                int sy = Config.EntranceY[i];
                if (!Pathfinder.HasPath(Grid, sx, sy, BaseCenterX, BaseCenterY, false))
                    return false;
            }
            return true;
        }

        private void CompleteWave()
        {
            if (WaveIndex >= 0 && WaveIndex < Config.WaveClearGold.Length)
                Hero.Gold += Config.WaveClearGold[WaveIndex];
            WaveIndex++;
            if (WaveIndex >= Config.Waves.Length)
            {
                Phase = MatchPhase.Victory;
                return;
            }
            // cleanup dead
            _enemies.RemoveAll(e => !e.Alive);
            _drops.RemoveAll(d => !d.Alive);
            _barricades.RemoveAll(b => !b.Alive);
            Phase = MatchPhase.Prep;
            PhaseTimer = Config.PrepDuration;
            _waveSpawnDone = false;
        }

        private void BuildPlayableGrid()
        {
            // outer walls
            for (int x = 0; x < Grid.Width; x++)
            {
                Grid.SetSolid(x, 0, true);
                Grid.SetSolid(x, Grid.Height - 1, true);
            }
            for (int y = 0; y < Grid.Height; y++)
            {
                Grid.SetSolid(0, y, true);
                Grid.SetSolid(Grid.Width - 1, y, true);
            }
            for (int y = Config.BaseMinY; y <= Config.BaseMaxY; y++)
            for (int x = Config.BaseMinX; x <= Config.BaseMaxX; x++)
                Grid.MarkBase(x, y);
            for (int i = 0; i < Config.EntranceX.Length; i++)
            {
                int ex = Config.EntranceX[i];
                int ey = Config.EntranceY[i];
                Grid.SetSolid(ex, Grid.Height - 1, false);
                Grid.MarkEntrance(ex, ey);
                if (ey + 1 < Grid.Height) Grid.SetSolid(ex, ey + 1, false);
            }
        }
    }
}
