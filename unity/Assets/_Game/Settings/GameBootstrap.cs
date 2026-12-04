
using System.Collections.Generic;
using Flaked.Hero;
using Flaked.Platform.PC;
using Flaked.Shared.Simulation;
using Flaked.UI;
using Flaked.Waves;
using UnityEngine;

namespace Flaked.Settings
{
    /// <summary>
    /// 组合根：创建地图、接入平台层、驱动权威模拟。打开 PlayScene 后按 Play 即可试玩。
    /// </summary>
    public sealed class GameBootstrap : MonoBehaviour
    {
        MatchSimulation _sim;
        PcInputService _input;
        GameHud _hud;
        ThirdPersonCameraRig _camRig;
        EnemySpriteAtlas _atlas;
        Transform _pigeon;
        readonly Dictionary<int, GameObject> _enemyViews = new Dictionary<int, GameObject>();
        readonly Dictionary<int, GameObject> _barricadeViews = new Dictionary<int, GameObject>();
        readonly Dictionary<int, GameObject> _dropViews = new Dictionary<int, GameObject>();
        GameObject _ghost;
        int _selectedType = 1;
        int _axisX = 1, _axisY = 0;
        Camera _cam;
        string _hint;

        void Start()
        {
            QualitySettings.vSyncCount = 1;
            if (Camera.main == null)
            {
                var camGo = new GameObject("Main Camera");
                _cam = camGo.AddComponent<Camera>();
                camGo.tag = "MainCamera";
                camGo.AddComponent<AudioListener>();
            }
            else _cam = Camera.main;
            _cam.backgroundColor = new Color(0.15f, 0.18f, 0.2f);
            _cam.nearClipPlane = 0.2f;
            _cam.farClipPlane = 200f;

            if (RenderSettings.sun == null && FindObjectOfType<Light>() == null)
            {
                var sun = new GameObject("Sun");
                var light = sun.AddComponent<Light>();
                light.type = LightType.Directional;
                light.intensity = 1.15f;
                sun.transform.rotation = Quaternion.Euler(50f, -30f, 0f);
            }

            var cfg = MatchConfig.CreateDefault();
            _sim = new MatchSimulation(cfg, new Pathfinder(cfg.GridWidth * cfg.GridHeight));
            _input = new PcInputService(_cam);
            new PcLoginService().EnsureLocalIdentity();
            _camRig = new ThirdPersonCameraRig();
            _atlas = new EnemySpriteAtlas();
            _atlas.Load();
            BuildWorld(cfg);
            _pigeon = PigeonVisual.Build(null).transform;
            _hud = new GameHud(GameHud.LoadChineseFont());
            _ghost = GameObject.CreatePrimitive(PrimitiveType.Cube);
            _ghost.name = "PlaceGhost";
            Object.Destroy(_ghost.GetComponent<Collider>());
            _ghost.GetComponent<Renderer>().material = new Material(Shader.Find("Standard") ?? Shader.Find("Unlit/Color"));
            SetGhostVisible(false);
            Cursor.lockState = CursorLockMode.Confined;
        }

        void Update()
        {
            if (_sim == null) return;
            _input.Tick();
            if (_input.BarricadeHotkey > 0) _selectedType = _input.BarricadeHotkey;
            if (_input.CancelPressed) _selectedType = 0;
            if (_input.InteractPressed) _hud.ShopOpen = !_hud.ShopOpen && _sim.ShopAvailable;

            var fwd = _camRig.ForwardOnPlane();
            var right = _camRig.RightOnPlane();
            var move = right * _input.MoveX + fwd * _input.MoveY;
            _camRig.AddLook(_input.LookX, _input.LookY);

            bool placing = _selectedType > 0 && !_hud.ShopOpen;
            int cx = 0, cy = 0;
            bool hasCell = false;
            if (placing && _input.GroundPointer.Hit)
            {
                var world = new SimVec3(_input.GroundPointer.X, 0f, _input.GroundPointer.Z);
                hasCell = _sim.TryGetCellUnder(world, out cx, out cy);
            }

            var intent = new HeroIntent
            {
                MoveX = move.x,
                MoveZ = move.z,
                Yaw = _camRig.Yaw * Mathf.Deg2Rad,
                Attack = !placing && !_hud.ShopOpen && _input.AttackPressed,
                Skill = !_hud.ShopOpen && _input.SkillPressed,
                Place = placing && hasCell && _input.AttackPressed,
                PlaceTypeId = _selectedType,
                PlaceCellX = cx,
                PlaceCellY = cy,
                PlaceAxisX = _axisX,
                PlaceAxisY = _axisY,
                Buy = _hud.ShopOpen && _input.BuyPressed,
                Craft = _hud.ShopOpen && _input.CraftPressed,
                ShopTypeId = _selectedType > 0 ? _selectedType : 1,
                StartWaveEarly = _sim.Phase == MatchPhase.Prep && _input.StartWavePressed
            };

            // 旋转长路障：滚轮或 R
            if (_input.RotatePressed)
            {
                int tx = _axisX;
                _axisX = -_axisY;
                _axisY = tx;
                if (_axisX == 0 && _axisY == 0) _axisX = 1;
            }

            _sim.Tick(Time.deltaTime, intent);
            if (intent.Place)
                _hint = string.IsNullOrEmpty(_sim.LastError) ? "已放置" : _sim.LastError;

            SyncViews();
            var lookTarget = new Vector3(_sim.Hero.Position.X, 0.6f, _sim.Hero.Position.Z);
            _camRig.Apply(_cam.transform, lookTarget);
            _hud.Render(_sim, _selectedType, ComposeHint(hasCell, cx, cy, placing));
        }

        string ComposeHint(bool hasCell, int cx, int cy, bool placing)
        {
            if (!string.IsNullOrEmpty(_sim.LastError) && placing) return _sim.LastError;
            if (_atlas.UsedPlaceholder) return "敌人图为占位（像素原表尚未导入或未切片）";
            return placing && hasCell ? "点击放置格子 " + cx + "," + cy : "";
        }

        void SyncViews()
        {
            var hp = _sim.Hero.Position;
            if (_sim.Hero.Alive)
            {
                _pigeon.gameObject.SetActive(true);
                _pigeon.position = new Vector3(hp.X, 0f, hp.Z);
                _pigeon.rotation = Quaternion.Euler(0f, _camRig.Yaw, 0f);
            }
            else _pigeon.gameObject.SetActive(false);

            SyncSet(_barricadeViews, CollectIds(_sim.Barricades, b => b.Alive, b => b.Id), id =>
            {
                BarricadeState st = null;
                foreach (var b in _sim.Barricades) if (b.Id == id) st = b;
                if (st == null) return new GameObject();
                return BuildBarricade(st);
            }, (id, go) =>
            {
                foreach (var b in _sim.Barricades)
                    if (b.Id == id)
                    {
                        float k = b.MaxHp <= 0 ? 1f : (float)b.Hp / b.MaxHp;
                        var r = go.GetComponentInChildren<Renderer>();
                        if (r != null) r.material.color = Color.Lerp(new Color(0.4f, 0.15f, 0.1f), new Color(0.55f, 0.38f, 0.22f), k);
                    }
            });

            SyncSet(_enemyViews, CollectIds(_sim.Enemies, e => e.Alive, e => e.Id), id =>
            {
                EnemyState st = null;
                foreach (var e in _sim.Enemies) if (e.Id == id) st = e;
                return BuildEnemy(st);
            }, (id, go) =>
            {
                foreach (var e in _sim.Enemies)
                    if (e.Id == id)
                    {
                        go.transform.position = new Vector3(e.Position.X, e.Position.Y, e.Position.Z);
                        if (_cam != null) go.transform.rotation = Quaternion.LookRotation(_cam.transform.forward, Vector3.up);
                    }
            });

            SyncSet(_dropViews, CollectIds(_sim.Drops, d => d.Alive, d => d.Id), id =>
            {
                var go = GameObject.CreatePrimitive(PrimitiveType.Sphere);
                go.name = "Drop_" + id;
                go.transform.localScale = Vector3.one * 0.35f;
                Object.Destroy(go.GetComponent<Collider>());
                go.GetComponent<Renderer>().material = new Material(Shader.Find("Standard") ?? Shader.Find("Unlit/Color"));
                go.GetComponent<Renderer>().material.color = new Color(1f, 0.84f, 0.2f);
                return go;
            }, (id, go) =>
            {
                foreach (var d in _sim.Drops)
                    if (d.Id == id)
                        go.transform.position = new Vector3(d.Position.X, 0.35f + Mathf.Sin(Time.time * 4f + id) * 0.08f, d.Position.Z);
            });

            UpdateGhost();
        }

        void UpdateGhost()
        {
            if (_selectedType <= 0 || !_input.GroundPointer.Hit)
            {
                SetGhostVisible(false);
                return;
            }
            var world = new SimVec3(_input.GroundPointer.X, 0f, _input.GroundPointer.Z);
            if (!_sim.TryGetCellUnder(world, out int cx, out int cy))
            {
                SetGhostVisible(false);
                return;
            }
            var def = _sim.GetBarricadeType(_selectedType);
            int len = def == null ? 1 : def.CellLength;
            var c = _sim.Grid.CellCenter(cx, cy);
            var c2 = _sim.Grid.CellCenter(cx + _axisX * (len - 1), cy + _axisY * (len - 1));
            _ghost.transform.position = new Vector3((c.X + c2.X) * 0.5f, 0.6f, (c.Z + c2.Z) * 0.5f);
            _ghost.transform.localScale = new Vector3(
                (_axisX != 0 ? _sim.Config.CellSize * len : _sim.Config.CellSize) * 0.9f,
                1.1f,
                (_axisY != 0 ? _sim.Config.CellSize * len : _sim.Config.CellSize) * 0.9f);
            bool ok = _sim.Grid.CanBuildOn(cx, cy);
            _ghost.GetComponent<Renderer>().material.color = ok ? new Color(0.2f, 0.8f, 0.3f, 0.4f) : new Color(0.8f, 0.2f, 0.2f, 0.4f);
            SetGhostVisible(true);
        }

        void SetGhostVisible(bool v)
        {
            if (_ghost != null) _ghost.SetActive(v);
        }

        GameObject BuildBarricade(BarricadeState b)
        {
            var go = GameObject.CreatePrimitive(PrimitiveType.Cube);
            go.name = "Barricade_" + b.Id;
            var c1 = _sim.Grid.CellCenter(b.CellX, b.CellY);
            var c2 = _sim.Grid.CellCenter(b.CellX + b.AxisX * (b.Length - 1), b.CellY + b.AxisY * (b.Length - 1));
            go.transform.position = new Vector3((c1.X + c2.X) * 0.5f, 0.7f, (c1.Z + c2.Z) * 0.5f);
            float sx = (b.AxisX != 0 ? _sim.Config.CellSize * b.Length : _sim.Config.CellSize) * 0.9f;
            float sz = (b.AxisY != 0 ? _sim.Config.CellSize * b.Length : _sim.Config.CellSize) * 0.9f;
            go.transform.localScale = new Vector3(sx, 1.3f, sz);
            go.GetComponent<Renderer>().material = new Material(Shader.Find("Standard") ?? Shader.Find("Unlit/Color"));
            go.GetComponent<Renderer>().material.color = new Color(0.55f, 0.38f, 0.22f);
            return go;
        }

        GameObject BuildEnemy(EnemyState e)
        {
            var go = new GameObject("Enemy_" + (e == null ? 0 : e.Id));
            var quad = GameObject.CreatePrimitive(PrimitiveType.Quad);
            quad.name = "Sprite";
            quad.transform.SetParent(go.transform, false);
            quad.transform.localScale = e != null && e.Kind == EnemyKind.Flyer ? new Vector3(1.8f, 1.8f, 1.8f) :
                (e != null && e.Kind == EnemyKind.Smasher ? new Vector3(1.6f, 1.6f, 1.6f) : new Vector3(1.2f, 1.2f, 1.2f));
            Object.Destroy(quad.GetComponent<Collider>());
            var r = quad.GetComponent<Renderer>();
            var sh = Shader.Find("Sprites/Default") ?? Shader.Find("Unlit/Transparent") ?? Shader.Find("Unlit/Texture") ?? Shader.Find("Standard");
            r.material = new Material(sh);
            var tex = e == null ? null : _atlas.Get(e.Kind);
            if (tex != null)
            {
                r.material.mainTexture = tex;
                if (r.material.HasProperty("_Color")) r.material.color = Color.white;
            }
            return go;
        }

        void BuildWorld(MatchConfig cfg)
        {
            float w = cfg.GridWidth * cfg.CellSize;
            float h = cfg.GridHeight * cfg.CellSize;
            var center = new Vector3(cfg.Origin.X + w * 0.5f, 0f, cfg.Origin.Z + h * 0.5f);

            var ground = GameObject.CreatePrimitive(PrimitiveType.Cube);
            ground.name = "Ground";
            ground.transform.position = new Vector3(center.x, -0.1f, center.z);
            ground.transform.localScale = new Vector3(w, 0.2f, h);
            ground.GetComponent<Renderer>().material = new Material(Shader.Find("Standard") ?? Shader.Find("Unlit/Color"));
            ground.GetComponent<Renderer>().material.color = new Color(0.23f, 0.32f, 0.22f);
            ground.layer = 0;

            // grid lines mildly via darker tiles around base / entrances
            var baseMin = _sim.Grid.CellCenter(cfg.BaseMinX, cfg.BaseMinY);
            var baseMax = _sim.Grid.CellCenter(cfg.BaseMaxX, cfg.BaseMaxY);
            var baseGo = GameObject.CreatePrimitive(PrimitiveType.Cube);
            baseGo.name = "Base";
            baseGo.transform.position = new Vector3((baseMin.X + baseMax.X) * 0.5f, 0.25f, (baseMin.Z + baseMax.Z) * 0.5f);
            baseGo.transform.localScale = new Vector3(
                (cfg.BaseMaxX - cfg.BaseMinX + 1) * cfg.CellSize * 0.9f,
                0.5f,
                (cfg.BaseMaxY - cfg.BaseMinY + 1) * cfg.CellSize * 0.9f);
            Object.Destroy(baseGo.GetComponent<Collider>());
            baseGo.GetComponent<Renderer>().material = new Material(Shader.Find("Standard") ?? Shader.Find("Unlit/Color"));
            baseGo.GetComponent<Renderer>().material.color = new Color(0.7f, 0.55f, 0.2f);

            for (int i = 0; i < cfg.EntranceX.Length; i++)
            {
                var p = _sim.Grid.CellCenter(cfg.EntranceX[i], cfg.EntranceY[i]);
                var door = GameObject.CreatePrimitive(PrimitiveType.Cube);
                door.name = "Entrance_" + (i + 1);
                door.transform.position = new Vector3(p.X, 1.0f, p.Z);
                door.transform.localScale = new Vector3(cfg.CellSize * 0.8f, 2f, 0.4f);
                Object.Destroy(door.GetComponent<Collider>());
                door.GetComponent<Renderer>().material = new Material(Shader.Find("Standard") ?? Shader.Find("Unlit/Color"));
                door.GetComponent<Renderer>().material.color = new Color(0.45f, 0.12f, 0.12f);
            }

            // stone border
            for (int x = 0; x < cfg.GridWidth; x++)
            for (int y = 0; y < cfg.GridHeight; y++)
            {
                if (_sim.Grid.GetBlock(x, y) != Flaked.Shared.Simulation.CellBlockKind.Solid) continue;
                var p = _sim.Grid.CellCenter(x, y);
                var wall = GameObject.CreatePrimitive(PrimitiveType.Cube);
                wall.name = "Wall";
                wall.transform.position = new Vector3(p.X, 0.8f, p.Z);
                wall.transform.localScale = new Vector3(cfg.CellSize, 1.6f, cfg.CellSize);
                wall.GetComponent<Renderer>().material = new Material(Shader.Find("Standard") ?? Shader.Find("Unlit/Color"));
                wall.GetComponent<Renderer>().material.color = new Color(0.28f, 0.28f, 0.3f);
            }
        }

        static List<int> CollectIds<T>(IReadOnlyList<T> list, System.Func<T, bool> alive, System.Func<T, int> id)
        {
            var ids = new List<int>();
            for (int i = 0; i < list.Count; i++)
                if (alive(list[i])) ids.Add(id(list[i]));
            return ids;
        }

        static void SyncSet(Dictionary<int, GameObject> map, List<int> live, System.Func<int, GameObject> create, System.Action<int, GameObject> update)
        {
            var remove = new List<int>();
            foreach (var kv in map)
                if (!live.Contains(kv.Key))
                {
                    if (kv.Value != null) Object.Destroy(kv.Value);
                    remove.Add(kv.Key);
                }
            foreach (var id in remove) map.Remove(id);
            foreach (var id in live)
            {
                if (!map.ContainsKey(id) || map[id] == null) map[id] = create(id);
                update(id, map[id]);
            }
        }
    }
}
