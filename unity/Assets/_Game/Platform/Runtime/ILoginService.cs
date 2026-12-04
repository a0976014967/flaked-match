
namespace Flaked.Platform
{
    public interface ILoginService
    {
        int LocalPlayerId { get; }
        string DisplayName { get; }
        void EnsureLocalIdentity();
    }
}
