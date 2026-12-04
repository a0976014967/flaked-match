
namespace Flaked.Platform
{
    public interface IStorageService
    {
        void SetString(string key, string value);
        string GetString(string key, string fallback);
    }
}
