
using UnityEngine;

namespace Flaked.Hero
{
    public static class PigeonVisual
    {
        public static GameObject Build(Transform parent)
        {
            var root = new GameObject("Pigeon");
            root.transform.SetParent(parent, false);

            CreatePart(root.transform, "Body", new Vector3(0f, 0.55f, 0f), new Vector3(0.55f, 0.45f, 0.7f), new Color(0.92f, 0.92f, 0.9f));
            CreatePart(root.transform, "Head", new Vector3(0f, 0.95f, 0.28f), new Vector3(0.36f, 0.36f, 0.36f), new Color(0.95f, 0.95f, 0.93f));
            CreatePart(root.transform, "Beak", new Vector3(0f, 0.9f, 0.5f), new Vector3(0.12f, 0.1f, 0.22f), new Color(0.92f, 0.55f, 0.15f));
            CreatePart(root.transform, "WingL", new Vector3(-0.4f, 0.6f, 0f), new Vector3(0.12f, 0.35f, 0.5f), new Color(0.8f, 0.8f, 0.82f));
            CreatePart(root.transform, "WingR", new Vector3(0.4f, 0.6f, 0f), new Vector3(0.12f, 0.35f, 0.5f), new Color(0.8f, 0.8f, 0.82f));
            CreatePart(root.transform, "Tail", new Vector3(0f, 0.55f, -0.42f), new Vector3(0.3f, 0.08f, 0.28f), new Color(0.7f, 0.7f, 0.75f));
            CreatePart(root.transform, "EyeL", new Vector3(-0.1f, 1.02f, 0.42f), new Vector3(0.07f, 0.07f, 0.07f), Color.black);
            CreatePart(root.transform, "EyeR", new Vector3(0.1f, 1.02f, 0.42f), new Vector3(0.07f, 0.07f, 0.07f), Color.black);
            return root;
        }

        static void CreatePart(Transform parent, string name, Vector3 local, Vector3 scale, Color color)
        {
            var go = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            go.name = name;
            go.transform.SetParent(parent, false);
            go.transform.localPosition = local;
            go.transform.localScale = scale;
            var col = go.GetComponent<Collider>();
            if (col != null) Object.Destroy(col);
            var r = go.GetComponent<Renderer>();
            r.material = new Material(Shader.Find("Standard") ?? Shader.Find("Unlit/Color"));
            r.material.color = color;
        }
    }
}
