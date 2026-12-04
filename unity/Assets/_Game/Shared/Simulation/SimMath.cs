namespace Flaked.Shared.Simulation
{
    public struct SimVec3
    {
        public float X;
        public float Y;
        public float Z;

        public SimVec3(float x, float y, float z)
        {
            X = x;
            Y = y;
            Z = z;
        }

        public static SimVec3 operator +(SimVec3 a, SimVec3 b) => new SimVec3(a.X + b.X, a.Y + b.Y, a.Z + b.Z);
        public static SimVec3 operator -(SimVec3 a, SimVec3 b) => new SimVec3(a.X - b.X, a.Y - b.Y, a.Z - b.Z);
        public static SimVec3 operator *(SimVec3 a, float s) => new SimVec3(a.X * s, a.Y * s, a.Z * s);

        public float SqrMagnitude => X * X + Y * Y + Z * Z;

        public float Magnitude
        {
            get
            {
                double n = (double)X * X + (double)Y * Y + (double)Z * Z;
                return (float)System.Math.Sqrt(n);
            }
        }

        public static float Distance(SimVec3 a, SimVec3 b) => (a - b).Magnitude;

        public static SimVec3 Lerp(SimVec3 a, SimVec3 b, float t)
        {
            if (t < 0f) t = 0f;
            if (t > 1f) t = 1f;
            return a + (b - a) * t;
        }

        public SimVec3 Normalized
        {
            get
            {
                float m = Magnitude;
                if (m <= 0.0001f) return new SimVec3(0f, 0f, 0f);
                return this * (1f / m);
            }
        }

        public static SimVec3 Zero => new SimVec3(0f, 0f, 0f);
    }
}
