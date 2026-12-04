
using UnityEngine;

namespace Flaked.Hero
{
    public sealed class ThirdPersonCameraRig
    {
        public float Distance = 9f;
        public float Height = 4.2f;
        public float Yaw;
        public float Pitch = 22f;
        public float MinPitch = 5f;
        public float MaxPitch = 55f;
        public float Sensitivity = 2.4f;

        public void AddLook(float lookX, float lookY)
        {
            Yaw += lookX * Sensitivity;
            Pitch = Mathf.Clamp(Pitch - lookY * Sensitivity, MinPitch, MaxPitch);
        }

        public void Apply(Transform cam, Vector3 target)
        {
            float pitch = Pitch * Mathf.Deg2Rad;
            float yaw = Yaw * Mathf.Deg2Rad;
            var offset = new Vector3(
                Mathf.Sin(yaw) * Mathf.Cos(pitch) * Distance,
                Mathf.Sin(pitch) * Distance + Height * 0.15f,
                -Mathf.Cos(yaw) * Mathf.Cos(pitch) * Distance);
            cam.position = target + offset + Vector3.up * 1.2f;
            cam.LookAt(target + Vector3.up * 1.3f);
        }

        public Vector3 ForwardOnPlane()
        {
            return new Vector3(Mathf.Sin(Yaw * Mathf.Deg2Rad), 0f, Mathf.Cos(Yaw * Mathf.Deg2Rad)).normalized;
        }

        public Vector3 RightOnPlane()
        {
            var f = ForwardOnPlane();
            return new Vector3(f.z, 0f, -f.x);
        }
    }
}
