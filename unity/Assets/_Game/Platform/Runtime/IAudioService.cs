
namespace Flaked.Platform
{
    public interface IAudioService
    {
        void Play(string id);
        void SetVolume(float volume);
    }
}
